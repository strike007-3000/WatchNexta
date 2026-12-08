// Cloudflare Worker on a Cron Trigger: pushes new seasons and new episodes airing today to every profile that turned notifications on.
// Reads the synced library from the Pages project's KV; never writes `wc:*` keys (the app's last-write-wins sync owns those).
import { alertsFor, combine, watched, type Alert } from '../src/lib/alerts'
import { readProfiles, storeKey } from '../src/server/profiles'
import { gone, sendPush, type Sub } from '../src/server/webpush'
import type { Library, Show } from '../src/lib/types'

interface Env { STORE: KVNamespace; TMDB_READ_TOKEN: string; VAPID_PUBLIC_KEY: string; VAPID_PRIVATE_KEY: string; VAPID_SUBJECT: string; TZ?: string }
/** Today's progress, so later runs pick up where this one stopped and nothing is sent twice. `queue`: notifications not delivered yet. */
interface State { day: string; done: number[]; sent: string[]; queue: Job[] }
interface Job { u: string | null; sub: Sub; msg: Alert; tries: number }

const BUDGET = 45 // the free plan allows 50 outside requests per run, shared by TMDB lookups and pushes
const RESERVE = 15 // pushes kept free for this run's alerts; any beyond wait in the queue for the next run
const MAX_TRIES = 4 // a push that keeps failing (429, 5xx, network) is given up after this many runs

const json = async <T,>(kv: KVNamespace, k: string): Promise<T | null> => JSON.parse((await kv.get(k)) ?? 'null')

export async function run(env: Env, now = new Date()) {
  if (!env.VAPID_SUBJECT) throw new Error('VAPID_SUBJECT not set')
  const date = now.toLocaleDateString('en-CA', { timeZone: env.TZ || 'UTC' })
  const old = await json<State>(env.STORE, 'push:state')
  const state: State = old?.day === date ? { ...old, queue: old.queue ?? [] } : { day: date, done: [], sent: [], queue: [] } // yesterday's undelivered news is dropped

  const ended = new Set((await json<number[]>(env.STORE, 'push:ended')) ?? [])
  const profiles = await readProfiles(env.STORE)
  const subsKey = (id: string | null) => storeKey(profiles, id, 'push:subs')!
  const users: { id: string | null; subs: Sub[]; shows: Show[]; hide: Set<string> }[] = []
  for (const id of profiles.length ? profiles.map(p => p.id) : [null]) {
    const key = (k: string) => storeKey(profiles, id, k)!
    const subs = (await json<Sub[]>(env.STORE, key('push:subs'))) ?? []
    if (!subs.length) continue
    const lib = await json<Library>(env.STORE, key('wc:library'))
    users.push({ id, subs, shows: watched(lib?.shows ?? [], ended, now), hide: new Set((await json<string[]>(env.STORE, key('wc:seasonDismissed'))) ?? []) })
  }

  const vapid = { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT }
  let left = BUDGET
  const dead: Job[] = []
  /** Sends what the budget allows; returns jobs to try again next run. */
  async function deliver(jobs: Job[]) {
    const rest: Job[] = []
    for (const j of jobs) {
      if (left <= 0) { rest.push(j); continue }
      left--
      const status = await sendPush(j.sub, j.msg, vapid).catch(() => 0)
      if (status >= 200 && status < 300) continue
      if (gone(status)) dead.push(j) // phone uninstalled or turned it off
      else if (j.tries + 1 < MAX_TRIES) rest.push({ ...j, tries: j.tries + 1 })
    }
    return rest
  }

  // Retries first, only for devices still signed up.
  const current = (j: Job) => users.find(u => u.id === j.u)?.subs.find(s => s.endpoint === j.sub.endpoint)
  state.queue = await deliver(state.queue.flatMap(j => { const sub = current(j); return sub ? [{ ...j, sub }] : [] }))

  const devices = users.reduce((n, u) => n + u.subs.length, 0)
  const ids = [...new Set(users.flatMap(u => u.shows.map(s => s.tmdbId!)))].filter(id => !state.done.includes(id)).slice(0, Math.max(0, left - Math.min(devices, RESERVE)))
  const tv = new Map<number, unknown>()
  await Promise.all(ids.map(async id => {
    const r = await fetch(`https://api.themoviedb.org/3/tv/${id}`, { headers: { Authorization: `Bearer ${env.TMDB_READ_TOKEN}` } }).catch(() => null)
    if (r?.ok) tv.set(id, await r.json())
  }))
  left -= ids.length
  const over = [...tv].filter(([, d]: [number, any]) => /^(Ended|Canceled)$/.test(d.status)).map(([id]) => id)
  if (over.length) await env.STORE.put('push:ended', JSON.stringify([...ended, ...over])) // never looked up again
  state.done.push(...tv.keys()) // failed lookups are retried by the next run

  const fresh: Job[] = []
  for (const u of users) {
    const alerts = u.shows.filter(s => tv.has(s.tmdbId!)).flatMap(s => alertsFor(s, tv.get(s.tmdbId!), date, u.hide)).filter(a => !state.sent.includes(`${u.id}|${a.key}`))
    if (!alerts.length) continue
    const msg = combine(alerts)
    fresh.push(...u.subs.map(sub => ({ u: u.id, sub, msg, tries: 0 })))
    state.sent.push(...alerts.map(a => `${u.id}|${a.key}`)) // queued counts as sent: the queue owns delivery from here
  }
  state.queue.push(...await deliver(fresh))

  for (const id of new Set(dead.map(j => j.u))) {
    const gone = new Set(dead.filter(j => j.u === id).map(j => j.sub.endpoint))
    await env.STORE.put(subsKey(id), JSON.stringify(users.find(u => u.id === id)!.subs.filter(s => !gone.has(s.endpoint))))
  }
  await env.STORE.put('push:state', JSON.stringify(state))
}

export default { scheduled: (_e, env, ctx) => ctx.waitUntil(run(env)) } satisfies ExportedHandler<Env>
