// Cloudflare Pages Function: one copy of the library per profile in KV, behind the SITE_PASSPHRASE gate in _middleware.ts.
import { validShape } from '../../../src/lib/shape'
import { profileFromCookie, readProfiles, storeKey } from '../../../src/server/profiles'

interface Env { STORE?: KVNamespace; PROFILE_SECRET?: string }

// Settings stay per-browser on purpose: they can hold API keys.
const SYNCED = new Set(['wc:library', 'wc:upNext', 'wc:dismissed', 'wc:seasons', 'wc:seasonDismissed', 'wc:visits'])
const MAX = 20 * 1024 * 1024 // KV allows 25 MiB per value

export const onRequest: PagesFunction<Env, 'key'> = async ({ request, env, params }) => {
  const key = String(params.key)
  if (!env.STORE) return Response.json({ error: 'STORE binding not set' }, { status: 503 })
  if (!SYNCED.has(key)) return Response.json({ error: 'Unknown key' }, { status: 404 })
  // Each profile reads and writes only its own copy; which one comes from the signed cookie, never the URL.
  const profiles = await readProfiles(env.STORE), me = await profileFromCookie(env.PROFILE_SECRET ?? '', request.headers.get('cookie'))
  const kvKey = storeKey(profiles, me, key)
  if (!kvKey) return Response.json({ error: 'Pick a profile first' }, { status: 401 })
  if (request.method === 'GET') {
    const v = await env.STORE.get(kvKey) // `{}` = never stored; `{"v":null}` = cleared on purpose
    return new Response(v == null ? '{}' : `{"v":${v}}`, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
  }
  if (request.method !== 'PUT') return new Response(null, { status: 405 })
  // The tab says which profile queued this write; after a profile switch in another tab the cookie no longer matches.
  if (profiles.length && request.headers.get('x-profile') !== me) return Response.json({ error: 'Profile changed' }, { status: 409 })
  const body = await request.text()
  if (Number(request.headers.get('content-length')) > MAX) return Response.json({ error: 'Too large' }, { status: 413 })
  if (body.length > MAX) return Response.json({ error: 'Too large' }, { status: 413 })
  let v: unknown
  try { v = JSON.parse(body) } catch { return Response.json({ error: 'Not JSON' }, { status: 400 }) }
  if (!validShape(key, v)) return Response.json({ error: 'Wrong shape for this key' }, { status: 422 })
  await env.STORE.put(kvKey, body) // 'null' is kept, not deleted, so other devices see the clear instead of re-uploading
  return new Response(null, { status: 204 })
}
