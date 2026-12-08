// The daily push Worker against fake KV, TMDB and push services.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { run } from '../workers/notify.ts'
import { b64u } from '../src/server/webpush.ts'

async function setup(devices: number, push: (n: number) => number) {
  const kv = new Map<string, string>()
  const STORE: any = { get: async (k: string) => kv.get(k) ?? null, put: async (k: string, v: string) => void kv.set(k, v) }
  const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair
  const p256dh = b64u(new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey)))
  kv.set('push:subs', JSON.stringify(Array.from({ length: devices }, (_, i) => ({ endpoint: `https://web.push.apple.com/${i}`, keys: { p256dh, auth: b64u(new Uint8Array(16)) } }))))
  kv.set('wc:library', JSON.stringify({ region: 'US', shows: [{ id: 'tt1', tmdbId: 1, title: 'A', kind: 'series', genres: [] }] }))
  const vk = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']) as CryptoKeyPair
  const env: any = { STORE, TMDB_READ_TOKEN: 't', VAPID_PUBLIC_KEY: b64u(new Uint8Array(await crypto.subtle.exportKey('raw', vk.publicKey))), VAPID_PRIVATE_KEY: (await crypto.subtle.exportKey('jwk', vk.privateKey)).d, VAPID_SUBJECT: 'https://x', TZ: 'UTC' }
  const calls = { tmdb: 0, push: 0 }
  globalThis.fetch = (async (u: string) => {
    if (u.includes('themoviedb')) { calls.tmdb++; return Response.json({ seasons: [{ season_number: 2, air_date: '2026-12-08' }] }) }
    return new Response(null, { status: push(++calls.push) })
  }) as any
  const at = (min: number) => run(env, new Date(Date.UTC(2026, 11, 8, 7, min)))
  return { kv, calls, at, state: () => JSON.parse(kv.get('push:state')!) }
}

test('a temporary push failure is retried on the next run, once', async () => {
  const t = await setup(1, n => (n === 1 ? 503 : 201))
  await t.at(0)
  assert.equal(t.state().queue.length, 1, 'kept for retry')
  await t.at(20)
  assert.equal(t.calls.push, 2)
  assert.equal(t.state().queue.length, 0)
  await t.at(40)
  assert.equal(t.calls.push, 2, 'nothing sent twice')
})

test('a gone subscription is removed and not retried', async () => {
  const t = await setup(2, n => (n === 1 ? 410 : 201))
  await t.at(0)
  assert.equal(JSON.parse(t.kv.get('push:subs')!).length, 1)
  assert.equal(t.state().queue.length, 0)
})

test('many devices still get looked up and delivered across runs, within 50 requests a run', async () => {
  const t = await setup(60, () => 201)
  let before = 0
  for (const m of [0, 20, 40]) {
    await t.at(m)
    const used = t.calls.tmdb + t.calls.push - before
    assert.ok(used <= 45, `run used ${used} requests`)
    before = t.calls.tmdb + t.calls.push
  }
  assert.equal(t.calls.tmdb, 1)
  assert.equal(t.calls.push, 60, 'every device got it once')
  assert.equal(t.state().queue.length, 0)
})
