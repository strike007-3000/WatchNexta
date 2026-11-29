// Family profiles, server side: list, create, edit, unlock with a PIN, sign out. Used by functions/api/profiles and functions/api/store.
// Profiles live in KV under `profiles`. The owner (first profile) keeps the original unprefixed keys; others use `p:<id>:<key>`.

export interface Profile { id: string; name: string; avatar: string; owner?: boolean; salt: string; hash: string }
export type PublicProfile = Pick<Profile, 'id' | 'name' | 'avatar' | 'owner'>
interface KV { get(k: string): Promise<string | null>; put(k: string, v: string, o?: { expirationTtl?: number }): Promise<void>; delete?(k: string): Promise<void> }

export const PROFILE_COOKIE = 'wc_prof'
const DAYS = 30
const MAX_PROFILES = 8
const MAX_FAILS = 5 // wrong PINs per profile per 15 minutes
const enc = new TextEncoder()
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')

// shortcut: 10k PBKDF2 rounds keeps us under the free plan's 10 ms CPU; a 4–6 digit PIN is guarded by the lockout, not the hash.
export async function hashPin(pin: string, salt: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits'])
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 10_000 }, k, 256))
}
async function hmac(secret: string, msg: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(`watchcue-profile:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(`profile:${msg}`))) // own key and prefix, so a wc_pass signature never passes here
}

/** Cookie value `<id>.<issued ms>.<signature>`. */
export const signProfile = async (secret: string, id: string, now = Date.now()) => `${id}.${now}.${await hmac(secret, `${id}.${now}`)}`
export async function profileFromCookie(secret: string, cookie: string | null, now = Date.now()) {
  if (!secret) return null // an empty key would let anyone sign a cookie
  const t = (cookie ?? '').split(/;\s*/).find(c => c.startsWith(`${PROFILE_COOKIE}=`))?.slice(PROFILE_COOKIE.length + 1)
  const [id, ts, sig] = (t ?? '').split('.')
  const age = now - Number(ts)
  return id && sig && age >= 0 && age < DAYS * 864e5 && sig === await hmac(secret, `${id}.${ts}`) ? id : null
}

// Throws on a KV error or corrupt JSON: treating that as "no profiles" would open the owner's data to anyone.
export const readProfiles = async (kv: KV): Promise<Profile[]> => JSON.parse((await kv.get('profiles')) ?? '[]')
const pub = ({ id, name, avatar, owner }: Profile): PublicProfile => ({ id, name, avatar, owner })
/** Re-reads `profiles` just before writing and applies one change, so a slow request (PIN hashing) can't put back a stale list over another request's edit. */
// shortcut: KV has no compare-and-swap, so two writes within the same few ms can still clash; fine for a household, use a Durable Object if that changes.
async function saveProfiles(kv: KV, change: (ps: Profile[]) => void) {
  const ps = await readProfiles(kv)
  change(ps)
  await kv.put('profiles', JSON.stringify(ps))
}

/** The KV key a synced value lives under for this profile, or null when the caller has no right to it. No profiles yet = single-user mode, as before. */
export function storeKey(profiles: Profile[], me: string | null, key: string) {
  if (!profiles.length) return key
  const p = profiles.find(x => x.id === me)
  return !p ? null : p.owner ? key : `p:${p.id}:${key}`
}
/** Is the signed-in profile the owner (or are there no profiles yet)? Gates the owner's hosted Gemini key. */
export async function isOwner(kv: KV | undefined, secret: string, cookie: string | null) {
  if (!kv) return true
  const ps = await readProfiles(kv)
  if (!ps.length) return true
  const me = await profileFromCookie(secret, cookie)
  return !!ps.find(p => p.id === me)?.owner
}

const json = (v: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(v, { status, headers: { 'cache-control': 'no-store', ...headers } })
const cookie = (v: string, age: number) => `${PROFILE_COOKIE}=${v}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`
const NAME = /^[^<>]{1,24}$/, SEED = /^(?:[a-z-]{1,20}:)?[\w-]{1,32}$/, PIN = /^\d{4,6}$/ // SEED: `style:seed`

/** GET /api/profiles · POST /api/profiles (create) · POST /api/profiles/unlock · POST /api/profiles/pin (owner resets a PIN) · POST /api/profiles/me (edit own name and avatar) · POST /api/profiles/logout */
export async function handleProfiles(request: Request, kv: KV, secret: string, now = Date.now()): Promise<Response> {
  const action = new URL(request.url).pathname.replace(/^\/api\/profiles\/?/, '')
  const profiles = await readProfiles(kv)
  const me = await profileFromCookie(secret, request.headers.get('cookie'), now)
  const signedIn = profiles.some(p => p.id === me) ? me : null

  if (request.method === 'GET' && !action) return json({ profiles: profiles.map(pub), me: signedIn })
  if (request.method !== 'POST') return json({ error: 'Not found' }, 404)
  if (action === 'logout') return json({}, 200, { 'set-cookie': cookie('', 0) })
  if (Number(request.headers.get('content-length')) > 2000) return json({ error: 'Too large' }, 413)
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
  const pin = String(body.pin ?? '')

  if (action === 'unlock') {
    const p = profiles.find(x => x.id === body.id)
    if (!p) return json({ error: 'No such profile' }, 404)
    const failKey = `pinfail:${p.id}`, fails = Number((await kv.get(failKey)) ?? 0)
    if (fails >= MAX_FAILS) return json({ error: 'Too many wrong PINs. Try again in 15 minutes.' }, 429)
    if ((await hashPin(pin, p.salt)) !== p.hash) {
      // shortcut: KV has no atomic increment, so simultaneous tries can undercount; fine for a household, use a Durable Object if that changes.
      await kv.put(failKey, String(fails + 1), { expirationTtl: 900 }).catch(() => {}) // KV allows ~1 write/s per key; a lost count beats a 500
      return json({ error: `Wrong PIN. ${MAX_FAILS - fails - 1} tries left.` }, 401)
    }
    await kv.delete?.(failKey)
    return json({ me: p.id }, 200, { 'set-cookie': cookie(await signProfile(secret, p.id, now), DAYS * 86400) })
  }

  if (action === 'pin') {
    // Owner-only PIN reset. Keeps the profile id, so the profile's data (`p:<id>:…`) stays attached.
    if (!profiles.find(p => p.id === signedIn)?.owner) return json({ error: 'Only the owner can reset PINs' }, 403)
    const p = profiles.find(x => x.id === body.id)
    if (!p) return json({ error: 'No such profile' }, 404)
    if (!PIN.test(pin)) return json({ error: 'PIN must be 4–6 digits' }, 400)
    const salt = crypto.randomUUID(), hash = await hashPin(pin, salt)
    await saveProfiles(kv, ps => Object.assign(ps.find(x => x.id === p.id) ?? {}, { salt, hash }))
    await kv.delete?.(`pinfail:${p.id}`)
    return json({ profile: pub(p) })
  }

  if (action === 'me') {
    // Anyone signed in can rename themselves or change their avatar; the PIN stays (only the owner resets PINs).
    const p = profiles.find(x => x.id === signedIn)
    if (!p) return json({ error: 'Sign in to a profile first' }, 401)
    const name = String(body.name ?? '').trim(), avatar = String(body.avatar ?? '')
    if (!NAME.test(name) || !SEED.test(avatar)) return json({ error: 'Name (up to 24 characters) and avatar are required' }, 400)
    if (profiles.some(x => x.id !== p.id && x.name.toLowerCase() === name.toLowerCase())) return json({ error: 'That name is taken' }, 400)
    await saveProfiles(kv, ps => Object.assign(ps.find(x => x.id === p.id) ?? {}, { name, avatar }))
    return json({ profile: pub({ ...p, name, avatar }) })
  }

  if (!action) {
    // The first profile is the owner and keeps today's data; after that only the owner can add profiles.
    if (profiles.length && !profiles.find(p => p.id === signedIn)?.owner) return json({ error: 'Only the owner can add profiles' }, 403)
    if (profiles.length >= MAX_PROFILES) return json({ error: `Up to ${MAX_PROFILES} profiles` }, 400)
    const name = String(body.name ?? '').trim(), avatar = String(body.avatar ?? '')
    if (!NAME.test(name) || !SEED.test(avatar) || !PIN.test(pin)) return json({ error: 'Name (up to 24 characters), avatar and a 4–6 digit PIN are required' }, 400)
    if (profiles.some(p => p.name.toLowerCase() === name.toLowerCase())) return json({ error: 'That name is taken' }, 400)
    const salt = crypto.randomUUID()
    const p: Profile = { id: crypto.randomUUID().slice(0, 8), name, avatar, salt, hash: await hashPin(pin, salt), ...(profiles.length ? {} : { owner: true }) }
    await saveProfiles(kv, ps => { ps.push(p) })
    // Creating the owner signs you in; adding someone else leaves you as you are.
    return json({ profile: pub(p) }, 201, p.owner ? { 'set-cookie': cookie(await signProfile(secret, p.id, now), DAYS * 86400) } : {})
  }
  return json({ error: 'Not found' }, 404)
}
