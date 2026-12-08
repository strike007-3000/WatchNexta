// /api/push with two profiles sharing one phone: sign-up and turning off are per profile.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { onRequest } from '../functions/api/push.ts'
import { PROFILE_COOKIE, signProfile } from '../src/server/profiles.ts'
import { b64u } from '../src/server/webpush.ts'

test('a device signed up by one profile is not shown as on for another', async () => {
  const kv = new Map<string, string>()
  kv.set('profiles', JSON.stringify([{ id: 'a', name: 'A', avatar: 'x', owner: true, salt: '', hash: '' }, { id: 'b', name: 'B', avatar: 'y', salt: '', hash: '' }]))
  const vk = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']) as CryptoKeyPair
  const env = {
    STORE: { get: async (k: string) => kv.get(k) ?? null, put: async (k: string, v: string) => void kv.set(k, v) },
    PROFILE_SECRET: 's', VAPID_SUBJECT: 'https://x',
    VAPID_PUBLIC_KEY: b64u(new Uint8Array(await crypto.subtle.exportKey('raw', vk.publicKey))), VAPID_PRIVATE_KEY: (await crypto.subtle.exportKey('jwk', vk.privateKey)).d,
  }
  globalThis.fetch = (async () => new Response(null, { status: 201 })) as any
  const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair
  const sub = { endpoint: 'https://web.push.apple.com/phone', keys: { p256dh: b64u(new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey))), auth: b64u(new Uint8Array(16)) } }
  const call = async (who: string, method: string, body?: unknown) => {
    const url = `https://site/api/push${method === 'GET' ? `?endpoint=${encodeURIComponent(sub.endpoint)}` : ''}`
    const request = new Request(url, { method, body: body && JSON.stringify(body), headers: { cookie: `${PROFILE_COOKIE}=${await signProfile('s', who)}` } })
    return (onRequest as any)({ request, env })
  }
  const enrolled = async (who: string) => (await (await call(who, 'GET')).json()).enrolled

  assert.equal((await call('a', 'POST', sub)).status, 204)
  assert.equal(await enrolled('a'), true)
  assert.equal(await enrolled('b'), false, 'B has not signed up on this phone')
  assert.equal((await call('b', 'POST', sub)).status, 204)
  assert.equal((await call('b', 'DELETE', { endpoint: sub.endpoint })).status, 204)
  assert.equal(await enrolled('b'), false)
  assert.equal(await enrolled('a'), true, "B turning off leaves A's notifications on")
})
