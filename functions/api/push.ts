// Cloudflare Pages Function: push notification sign-up, behind the SITE_PASSPHRASE gate.
// GET ?endpoint= → VAPID public key and whether this profile gets pushes on that device · POST {subscription} → save it for this profile and send a test notification · DELETE {endpoint} → remove it.
import { gone, sendPush, validSub, type Sub } from '../../src/server/webpush'
import { profileFromCookie, readProfiles, storeKey } from '../../src/server/profiles'

interface Env { STORE?: KVNamespace; PROFILE_SECRET?: string; VAPID_PUBLIC_KEY?: string; VAPID_PRIVATE_KEY?: string; VAPID_SUBJECT?: string }
const MAX_DEVICES = 10

export const onRequest: PagesFunction<Env> = async ({ request, env }) => {
  const { STORE, VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = env
  if (!STORE || !publicKey || !privateKey) return Response.json({ error: 'Push is not set up on this site' }, { status: 503 })
  const profiles = await readProfiles(STORE), me = await profileFromCookie(env.PROFILE_SECRET ?? '', request.headers.get('cookie'))
  const kvKey = storeKey(profiles, me, 'push:subs')
  if (request.method === 'GET') {
    // The browser's subscription is shared by every profile on the device; sign-up is per profile.
    const ep = new URL(request.url).searchParams.get('endpoint')
    const mine: Sub[] = kvKey && ep ? JSON.parse((await STORE.get(kvKey)) ?? '[]') : []
    return Response.json({ key: publicKey, enrolled: mine.some(s => s.endpoint === ep) }, { headers: { 'cache-control': 'no-store' } })
  }
  if (!kvKey) return Response.json({ error: 'Pick a profile first' }, { status: 401 })
  if (Number(request.headers.get('content-length')) > 4000) return Response.json({ error: 'Too large' }, { status: 413 })
  const body = (await request.json().catch(() => null)) as any
  const subs: Sub[] = JSON.parse((await STORE.get(kvKey)) ?? '[]')
  const others = subs.filter(s => s.endpoint !== body?.endpoint)

  if (request.method === 'DELETE') { await STORE.put(kvKey, JSON.stringify(others)); return new Response(null, { status: 204 }) }
  if (request.method !== 'POST') return new Response(null, { status: 405 })
  if (!validSub(body)) return Response.json({ error: 'Not a push subscription' }, { status: 422 })
  const sub: Sub = { endpoint: body.endpoint, keys: { p256dh: body.keys.p256dh, auth: body.keys.auth } } // only the fields we need
  await STORE.put(kvKey, JSON.stringify([...others, sub].slice(-MAX_DEVICES)))
  const status = await sendPush(sub, { title: 'WatchNexta', body: 'Notifications are on. You\'ll hear about new seasons and episodes on the day they air.', url: '/' },
    { publicKey, privateKey, subject: env.VAPID_SUBJECT || new URL(request.url).origin })
  if (gone(status)) await STORE.put(kvKey, JSON.stringify(others))
  return status < 300 ? new Response(null, { status: 204 }) : Response.json({ error: `Push service answered ${status}` }, { status: 502 })
}
