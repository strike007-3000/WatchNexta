// Server-side checks: run by `npm test` (tsx, no type-check; functions/ has its own tsconfig).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { issue, valid } from '../functions/_middleware.ts'
import { validShape } from '../src/lib/shape.ts'

test('session cookie: valid when fresh, rejected when expired, forged or for another passphrase', async () => {
  const now = Date.now(), t = await issue('pass', now)
  assert.ok(await valid('pass', t, now + 1000))
  assert.ok(!(await valid('pass', t, now + 31 * 864e5)), 'expires server-side after 30 days')
  assert.ok(!(await valid('other', t, now)), 'rotating the passphrase signs everyone out')
  assert.ok(!(await valid('pass', `${now + 5}.${t.split('.')[1]}`, now + 10)), 'timestamp is signed')
  assert.ok(!(await valid('pass', 'deadbeef', now)), 'old unsigned cookies are rejected')
})

test('validShape blocks values that would crash the app', () => {
  assert.ok(validShape('wc:library', null))
  assert.ok(validShape('wc:library', { shows: [{ id: 'tt1' }] }))
  assert.ok(!validShape('wc:library', { shows: 'x' }))
  assert.ok(!validShape('wc:upNext', { tmdbId: 1 }))
  assert.ok(validShape('wc:upNext', [{ tmdbId: 1 }]))
  assert.ok(!validShape('wc:dismissed', ['1']))
  assert.ok(!validShape('wc:visits', []))
  assert.ok(!validShape('wc:unknown', {}))
})

test('profiles: owner first, PIN unlock with lockout, each profile sees only its own keys', async () => {
  const { handleProfiles, profileFromCookie, storeKey, readProfiles, isOwner, PROFILE_COOKIE } = await import('../src/server/profiles.ts')
  const m = new Map<string, string>()
  const kv = { get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v) }, delete: async (k: string) => { m.delete(k) } }
  const call = (path: string, body?: object, cookie = '') => handleProfiles(new Request(`https://x/api/profiles${path}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { cookie } }), kv, 's')
  const cookieOf = (r: Response) => r.headers.get('set-cookie')!.split(';')[0]

  assert.equal(storeKey([], null, 'wc:library'), 'wc:library', 'no profiles yet: works as before')
  const owner = await call('', { name: 'Shreyas', avatar: 'a1', pin: '1234' })
  assert.equal(owner.status, 201)
  const oc = cookieOf(owner)
  assert.equal((await call('', { name: 'Kid', avatar: 'b2', pin: '1111' })).status, 403, 'only the owner adds profiles')
  assert.equal((await call('', { name: 'Kid', avatar: 'b2', pin: '12' }, oc)).status, 400, 'PIN must be 4–6 digits')
  const kid = (await (await call('', { name: 'Kid', avatar: 'b2', pin: '1111' }, oc)).json()).profile

  for (let i = 0; i < 5; i++) assert.equal((await call('/unlock', { id: kid.id, pin: '0000' })).status, 401)
  assert.equal((await call('/unlock', { id: kid.id, pin: '1111' })).status, 429, 'locked after 5 wrong PINs')
  m.delete(`pinfail:${kid.id}`)
  const kc = cookieOf(await call('/unlock', { id: kid.id, pin: '1111' }))

  const ps = await readProfiles(kv)
  assert.ok(!JSON.stringify(await (await call('')).json()).includes('hash'), 'PIN hashes never leave the server')
  assert.equal(storeKey(ps, await profileFromCookie('s', oc), 'wc:library'), 'wc:library', 'owner keeps the original keys')
  assert.equal(storeKey(ps, await profileFromCookie('s', kc), 'wc:library'), `p:${kid.id}:wc:library`)
  assert.equal(storeKey(ps, null, 'wc:library'), null, 'no profile cookie, no data once profiles exist')
  assert.equal(await profileFromCookie('s', `${PROFILE_COOKIE}=${kid.id}.${Date.now()}.forged`), null)
  assert.equal(await profileFromCookie('other', kc), null, 'signed with PROFILE_SECRET only')
  assert.equal(await profileFromCookie('', kc), null, 'no secret configured: nobody is signed in')
  assert.ok(await isOwner(kv, 's', oc))
  assert.ok(!(await isOwner(kv, 's', kc)), 'hosted Gemini is owner-only')

  assert.equal((await call('/pin', { id: kid.id, pin: '2222' }, kc)).status, 403, 'only the owner resets PINs')
  assert.equal((await call('/pin', { id: kid.id, pin: '2222' }, oc)).status, 200)
  assert.equal((await call('/unlock', { id: kid.id, pin: '1111' })).status, 401, 'old PIN stops working')
  const kc2 = cookieOf(await call('/unlock', { id: kid.id, pin: '2222' }))
  assert.equal(await profileFromCookie('s', kc2), kid.id, 'reset keeps the profile id, so its data stays attached')

  m.set('profiles', '{corrupt')
  await assert.rejects(readProfiles(kv), 'corrupt profiles fail closed instead of reading as single-user')
})

test('avatar: style:seed picks a no-credit style; old bare seeds and unknown styles fall back to Lorelei', async () => {
  const { avatarUrl } = await import('../src/components/Profiles.tsx')
  assert.equal(avatarUrl('notionists:ab12'), 'https://api.dicebear.com/11.x/notionists/svg?seed=ab12')
  assert.equal(avatarUrl('ab12'), 'https://api.dicebear.com/11.x/lorelei/svg?seed=ab12')
  assert.equal(avatarUrl('adventurer:ab12'), 'https://api.dicebear.com/11.x/lorelei/svg?seed=ab12', 'credit-line styles are not offered')
})
