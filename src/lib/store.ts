import { useEffect, useRef, useState } from 'react'
import { validShape } from './shape'

// One IndexedDB object store of key → value. No size cap worth worrying about, unlike localStorage's ~5 MB.
let dbp: Promise<IDBDatabase> | undefined
const db = () => (dbp ??= new Promise((res, rej) => {
  const r = indexedDB.open('watchcue', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('kv')
  r.onsuccess = () => res(r.result)
  r.onerror = () => rej(r.error)
}))
const tx = <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest) => db().then(d => new Promise<T>((res, rej) => {
  const t = d.transaction('kv', mode), q = fn(t.objectStore('kv'))
  t.oncomplete = () => res(q.result)
  t.onerror = t.onabort = () => rej(t.error)
}))
// Per-profile local keys, set once before the app mounts (a profile switch reloads the page). The owner keeps the original keys.
let prefix = '', profileId = ''
export const setProfilePrefix = (p: string, id = '') => { prefix = p; profileId = id }
const idbGet = (k: string) => tx<unknown>('readonly', s => s.get(prefix + k))
const idbSet = (k: string, v: unknown) => tx('readwrite', s => (v === null ? s.delete(prefix + k) : s.put(v, prefix + k)))

// Keys mirrored to the server (functions/api/store) when it exists. Settings stay per-browser.
const SYNCED = new Set(['wc:library', 'wc:upNext', 'wc:dismissed', 'wc:seasons', 'wc:seasonDismissed', 'wc:visits'])
/** Server copy: { v } when the server holds the key (v may be null = cleared), {} when it never did, undefined when there is no server store (local dev, or STORE not bound), 'error' when the server exists but couldn't answer. */
async function remoteGet(key: string): Promise<{ v?: unknown } | undefined | 'error'> {
  try {
    const r = await fetch(`/api/store/${key}`, { signal: AbortSignal.timeout(8000) }) // a hung server must not block startup
    if (r.status === 503 || (r.ok && !r.headers.get('content-type')?.includes('json'))) return undefined
    return r.ok ? await r.json() : 'error'
  } catch { return 'error' }
}
class ProfileChanged extends Error {}
// x-profile binds the write to this tab's profile; the server refuses it (409) if the cookie now names another one.
const remotePut = (key: string, v: unknown) => fetch(`/api/store/${key}`, { method: 'PUT', headers: { 'x-profile': profileId }, body: JSON.stringify(v) })
  .then(r => { if (r.status === 409) throw new ProfileChanged(); if (!r.ok) throw new Error(`HTTP ${r.status}`) })
const hasServer: Record<string, boolean> = {}

// A local change the server hasn't confirmed yet. While set, the local copy wins over the server on load.
const PENDING = (key: string) => `pending:${key}`
const timers: Record<string, ReturnType<typeof setTimeout>> = {}
const version: Record<string, number> = {}
const queued: Record<string, () => void> = {}
/** Debounced upload: 60 s batches swipes into one KV write (the free plan allows 1,000 writes a day). Retries every 60 s until the server accepts it. */
function scheduleSync(key: string, v: unknown, delay = 60_000) {
  clearTimeout(timers[key])
  const mine = version[key] = (version[key] ?? 0) + 1
  const run = () => { delete queued[key]; remotePut(key, v).then(
    () => { if (version[key] === mine) idbSet(PENDING(key), null) }, // a newer change is still queued otherwise
    e => {
      // The pending flag stays, so this profile re-uploads its local copy next time it opens.
      if (e instanceof ProfileChanged) return console.warn(`Not syncing ${key}: another tab switched profile`)
      if (version[key] !== mine) return // a newer value is queued and will carry this change; retrying would overwrite it
      console.warn(`Could not sync ${key}, retrying:`, e); scheduleSync(key, v, 60_000)
    },
  ) }
  queued[key] = run
  timers[key] = setTimeout(run, delay)
}
// Send waiting changes as soon as the tab is hidden. If the page dies first, the pending flag re-uploads them on the next load.
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') for (const [k, run] of Object.entries(queued)) { clearTimeout(timers[k]); run() }
})

/** Local copy (IndexedDB, or a pre-IndexedDB localStorage copy moved over once) unless the server holds a newer one. Unsynced local changes always win. */
async function load<T>(key: string): Promise<T | undefined> {
  const got = SYNCED.has(key) ? await remoteGet(key) : undefined
  hasServer[key] = !!got // on 'error' too, so edits made now are marked pending and uploaded later instead of lost
  const rem = got === 'error' ? undefined : got
  const local = await loadLocal<T>(key).then(x => (x === undefined || validShape(key, x) ? x : (console.warn(`Ignoring malformed local ${key}`), undefined)))
  if (rem && 'v' in rem && !validShape(key, rem.v)) { console.warn(`Ignoring malformed server ${key}`); delete rem.v }
  if (!rem) return local
  // Upload this browser's copy if it has unsynced changes, or if the server has never held this key (first run).
  if (await idbGet(PENDING(key)) || (local !== undefined && !('v' in rem))) { scheduleSync(key, local ?? null, 0); return local }
  if ('v' in rem) return (rem.v ?? null) as T // null = cleared on another device; don't resurrect a local copy
  return local
}

async function loadLocal<T>(key: string): Promise<T | undefined> {
  const v = await idbGet(key)
  if (v !== undefined) return v as T
  if (prefix) return undefined // old localStorage data is the owner's
  const s = localStorage.getItem(key)
  if (s == null) return undefined
  const old = JSON.parse(s) as T
  await idbSet(key, old)
  localStorage.removeItem(key) // only after the IndexedDB write succeeded, so nothing is lost
  return old
}

/** useState that persists to IndexedDB, and to the server store for SYNCED keys. `ready` is false until the saved value has loaded. */
export function useLocal<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(initial)
  const [ready, setReady] = useState(false)
  const loaded = useRef<unknown>(initial) // nothing loaded = v is still `initial`; never upload that default over real server data
  useEffect(() => {
    let live = true // a stale load finishing late must not overwrite newer state
    load<T>(key).then(x => { if (live && x !== undefined) { loaded.current = x; setV(x) } }, e => console.warn(`Could not load ${key}:`, e)).finally(() => { if (live) setReady(true) })
    return () => { live = false }
  }, [key])
  useEffect(() => {
    if (!ready) return
    idbSet(key, v).catch(e => { console.warn(`Could not save ${key}:`, e); alert('WatchNexta could not save your changes. Export your library from Settings to keep a copy.') })
    // Skip echoing the value we just loaded back to the server; send only real changes.
    if (hasServer[key] && v !== loaded.current) { idbSet(PENDING(key), true); scheduleSync(key, v) }
    loaded.current = undefined
  }, [key, v, ready])
  return [v, setV, ready] as const
}

export const KEYS = { library: 'wc:library', upNext: 'wc:upNext', dismissed: 'wc:dismissed', settings: 'wc:settings', seasons: 'wc:seasons', seasonDismissed: 'wc:seasonDismissed', visits: 'wc:visits', recInfo: 'wc:recInfo' }
