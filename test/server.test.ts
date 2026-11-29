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
  const show = { id: 'tt1', title: 'A', kind: 'series', genres: ['Drama'] }
  assert.ok(validShape('wc:library', { region: 'US', shows: [show] }))
  assert.ok(validShape('wc:library', { region: 'US', shows: [{ ...show, year: null, extra: 1 }] }), 'null optionals and unknown fields are fine')
  assert.ok(!validShape('wc:library', { region: 'US', shows: 'x' }))
  assert.ok(!validShape('wc:library', { region: 'US', shows: [{ id: 'tt1' }] }), 'record missing title, kind, genres')
  assert.ok(!validShape('wc:library', { region: 'US', shows: [{ ...show, genres: 'Drama' }] }))
  assert.ok(!validShape('wc:library', { region: 'US', shows: [{ ...show, providers: [{ name: 'N' }] }] }), 'nested records are checked')
  assert.ok(!validShape('wc:library', { region: 'US', shows: [{ ...show, vote: 2 }] }))
  assert.ok(validShape('wc:library', { region: 'US', shows: [{ ...show, vote: null }] }), 'null vote = no vote')
  const rec = { tmdbId: 1, title: 'B', genres: [], score: 1, because: [] }
  assert.ok(!validShape('wc:upNext', rec))
  assert.ok(validShape('wc:upNext', [rec]))
  assert.ok(!validShape('wc:upNext', [{ tmdbId: 1 }]))
  assert.ok(validShape('wc:seasons', { 5: { s: [[1, '2024-01-01']], at: 1 } }))
  assert.ok(!validShape('wc:seasons', { 5: { s: [[1]], at: 1 } }))
  assert.ok(!validShape('wc:dismissed', ['1']))
  assert.ok(!validShape('wc:visits', []))
  assert.ok(!validShape('wc:unknown', {}))
})

test('mergeLibrary folds duplicates within one import and across exports', async () => {
  const { mergeLibrary } = await import('../src/lib/library.ts')
  const s = (id: string, extra = {}) => ({ id, title: id, kind: 'series' as const, genres: [], ...extra })
  const lib = (shows: ReturnType<typeof s>[]) => ({ generatedAt: '', region: 'US', source: 'csv' as const, shows })
  const a = mergeLibrary(null, lib([s('tt1', { tmdbId: 9, yourRating: 8 }), s('tt2')]))
  const out = mergeLibrary(a, lib([s('tt1', { tmdbId: 9 }), s('tmdb:9', { tmdbId: 9, title: 'New' })]))
  assert.equal(out.shows.length, 2, 'same id or TMDB id counts once')
  assert.equal(out.shows[0].title, 'New', 'newest copy wins')
  assert.equal(out.shows[0].yourRating, 8, 'rating kept when the newer copy has none')
  const bridged = mergeLibrary(null, lib([s('tt5', { yourRating: 7 }), s('tmdb:5', { tmdbId: 5 }), s('tt5', { tmdbId: 5 })]))
  assert.equal(bridged.shows.length, 1, 'a record with both ids folds the two partial copies')
  assert.equal(bridged.shows[0].yourRating, 7)
  const hand = mergeLibrary(lib([s('tt7', { addedAt: '2026-11-29T10:00:00.000Z' })]), lib([s('tt7', { title: 'Re-imported' })]))
  assert.equal(hand.shows[0].addedAt, '2026-11-29T10:00:00.000Z', 'an import keeps the date a show was added by hand')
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

  assert.equal((await call('/me', { name: 'Kiddo', avatar: 'thumbs:c3' })).status, 401, 'editing needs a signed-in profile')
  assert.equal((await call('/me', { name: 'shreyas', avatar: 'thumbs:c3' }, kc2)).status, 400, "can't take another profile's name")
  assert.equal((await call('/me', { name: 'Kiddo', avatar: '<x>' }, kc2)).status, 400, 'avatar must be a style:seed')
  assert.deepEqual((await (await call('/me', { name: 'Kiddo', avatar: 'thumbs:c3' }, kc2)).json()).profile, { id: kid.id, name: 'Kiddo', avatar: 'thumbs:c3' })
  assert.equal((await call('/unlock', { id: kid.id, pin: '2222' })).status, 200, 'editing keeps the PIN')
  assert.equal(storeKey(await readProfiles(kv), kid.id, 'wc:library'), `p:${kid.id}:wc:library`, 'and the data')

  // Another request adds a profile after this one read the list: the edit must not drop it.
  const before = m.get('profiles')!, late = { id: 'late', name: 'Late', avatar: 'x', salt: 's', hash: 'h' }
  const racy = { ...kv, get: async (k: string) => { if (k === 'profiles' && m.get(k) === before) { m.set(k, JSON.stringify([...JSON.parse(before), late])); return before } return kv.get(k) } }
  await handleProfiles(new Request('https://x/api/profiles/me', { method: 'POST', body: JSON.stringify({ name: 'Kid', avatar: 'thumbs:c3' }), headers: { cookie: kc2 } }), racy, 's')
  const after = await readProfiles(kv)
  assert.ok(after.some(p => p.id === 'late'), 'a profile added mid-request survives an edit')
  assert.equal(after.find(p => p.id === kid.id)?.name, 'Kid')

  m.set('profiles', '{corrupt')
  await assert.rejects(readProfiles(kv), 'corrupt profiles fail closed instead of reading as single-user')
})

test('avatar: style:seed picks a no-credit style; old bare seeds and unknown styles fall back to Lorelei', async () => {
  const { avatarUrl } = await import('../src/components/Profiles.tsx')
  assert.equal(avatarUrl('notionists:ab12'), 'https://api.dicebear.com/11.x/notionists/svg?seed=ab12')
  assert.equal(avatarUrl('ab12'), 'https://api.dicebear.com/11.x/lorelei/svg?seed=ab12')
  assert.equal(avatarUrl('adventurer:ab12'), 'https://api.dicebear.com/11.x/lorelei/svg?seed=ab12', 'credit-line styles are not offered')
})
