// Cloudflare Worker on a Cron Trigger: pushes new seasons and new episodes airing today to every profile that turned notifications on.
// Reads the synced library from the Pages project's KV; never writes `wc:*` keys (the app's last-write-wins sync owns those).
import { alertsFor, combine, watched } from '../src/lib/alerts'
import { readProfiles, storeKey } from '../src/server/profiles'
import { gone, sendPush, type Sub } from '../src/server/webpush'
import type { Library } from '../src/lib/types'

interface Env { STORE: KVNamespace; TMDB_READ_TOKEN: string; VAPID_PUBLIC_KEY: string; VAPID_PRIVATE_KEY: string; VAPID_SUBJECT: string; TZ?: string }
/** Today's progress, so later runs pick up where this one stopped and nothing is sent twice. */
interface State { day: string; done: number[]; sent: string[] }

const BUDGET = 45 // the free plan allows 50 outside requests per run: TMDB lookups + one push per device

const json = async <T,>(kv: KVNamespace, k: string): Promise<T | null> => JSON.parse((await kv.get(k)) ?? 'null')

export async function run(env: Env, now = new Date()) {
  if (!env.VAPID_SUBJECT) throw new Error('VAPID_SUBJECT not set')
  const date = now.toLocaleDateString('en-CA', { timeZone: env.TZ || 'UTC' })
  const old = await json<State>(env.STORE, 'push:state')
  const state: State = old?.day === date ? old : { day: date, done: [], sent: [] }

  const ended = new Set((await json<number[]>(env.STORE, 'push:ended')) ?? [])
  const profiles = await readProfiles(env.STORE)
  const users = []
  for (const id of profiles.length ? profiles.map(p => p.id) : [null]) {
    const key = (k: string) => storeKey(profiles, id, k)!
    const subs = (await json<Sub[]>(env.STORE, key('push:subs'))) ?? []
    if (!subs.length) continue
    const lib = await json<Library>(env.STORE, key('wc:library'))
    users.push({ id, key, subs, shows: watched(lib?.shows ?? [], ended, now), hide: new Set((await json<string[]>(env.STORE, key('wc:seasonDismissed'))) ?? []) })
  }
  const devices = users.reduce((n, u) => n + u.subs.length, 0)
  const ids = [...new Set(users.flatMap(u => u.shows.map(s => s.tmdbId!)))].filter(id => !state.done.includes(id)).slice(0, Math.max(0, BUDGET - devices))
  if (!ids.length) return

  const tv = new Map<number, unknown>()
  await Promise.all(ids.map(async id => {
    const r = await fetch(`https://api.themoviedb.org/3/tv/${id}`, { headers: { Authorization: `Bearer ${env.TMDB_READ_TOKEN}` } }).catch(() => null)
    if (r?.ok) tv.set(id, await r.json())
  }))
  const over = [...tv].filter(([, d]: [number, any]) => /^(Ended|Canceled)$/.test(d.status)).map(([id]) => id)
  if (over.length) await env.STORE.put('push:ended', JSON.stringify([...ended, ...over])) // never looked up again
  state.done.push(...tv.keys()) // failed lookups are retried by the next run

  const vapid = { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT }
  for (const u of users) {
    const alerts = u.shows.filter(s => tv.has(s.tmdbId!)).flatMap(s => alertsFor(s, tv.get(s.tmdbId!), date, u.hide)).filter(a => !state.sent.includes(`${u.id}|${a.key}`))
    if (!alerts.length) continue
    const msg = combine(alerts), keep: Sub[] = []
    for (const sub of u.subs) if (!gone(await sendPush(sub, msg, vapid).catch(() => 0))) keep.push(sub)
    if (keep.length !== u.subs.length) await env.STORE.put(u.key('push:subs'), JSON.stringify(keep)) // phone uninstalled or turned it off
    state.sent.push(...alerts.map(a => `${u.id}|${a.key}`))
  }
  await env.STORE.put('push:state', JSON.stringify(state))
}

export default { scheduled: (_e, env, ctx) => ctx.waitUntil(run(env)) } satisfies ExportedHandler<Env>
