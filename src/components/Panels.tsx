import { useEffect, useRef, useState } from 'react'
import { parseImdbCsv } from '../lib/csv'
import { enrichShow, img, pool, probeTmdb, stripTags, tmdbDetails, type Tmdb } from '../lib/enrich'
import { mergeLibrary } from '../lib/library'
import { currentSub, disablePush, enablePush, pushSupport } from '../lib/push'
import { validLibrary } from '../lib/shape'
import type { Library, Show } from '../lib/types'
import { ask, PRESETS, presetOf, type AiSettings } from '../services/aiRecommender'

export interface Settings { tmdbToken?: string; region: string; ai: AiSettings; services?: string[] }

const Btn = ({ primary, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) => (
  <button {...p} className={`btn ${primary ? 'btn-main' : 'btn-2'} ${p.className ?? ''}`} />
)
const ADDON = / channel$| with ads$/i // store add-ons only; keeps "Channel 4"
const Field = ({ label, hint, children }: { label: string; hint?: React.ReactNode; children: React.ReactNode }) => (
  <label className="block space-y-1.5"><span className="eyebrow">{label}</span>{children}{hint && <span className="block text-xs text-dim">{hint}</span>}</label>
)
// Every ISO region the browser can name, A–Z by name. shortcut: built from the browser's names, so very new codes may be missing.
const regions = (() => {
  try {
    const dn = new Intl.DisplayNames(undefined, { type: 'region', fallback: 'none' })
    const codes = Array.from({ length: 676 }, (_, i) => String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26)))
    return codes.flatMap(c => { const n = !/^(AA|Q[M-Z]|X[A-Z]|ZZ|EU|EZ|UN)$/.test(c) && dn.of(c); return n ? [[c, n] as const] : [] }).sort((a, b) => a[1].localeCompare(b[1]))
  } catch { return [] }
})()
const input = 'field w-full'

/* ------------------------------------------------------------------ Import */

export function ImportPanel({ tmdb, region, onDone }: { tmdb: Tmdb | null; region: string; onDone: (lib: Library) => void }) {
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [err, setErr] = useState('')
  const [over, setOver] = useState(false)

  async function run(texts: string[], names: string[] = []) {
    setErr('')
    // WatchNexta exports (Settings → Export library) restore as-is, no re-fetching; CSVs in the same drop are imported too.
    const isJson = names.map(n => n.endsWith('.json'))
    let lib: Library | null = null
    try {
      for (const t of texts.filter((_, i) => isJson[i])) {
        const l: unknown = JSON.parse(t)
        if (!validLibrary(l)) throw new Error()
        lib = mergeLibrary(lib, l as Library) // also folds duplicates across several exports
      }
    } catch { return setErr('That JSON file is not a WatchNexta library export.') }
    const csv = texts.filter((_, i) => !isJson[i])
    const shows = csv.length ? parseImdbCsv(csv) : []
    if (!shows.length) {
      if (lib) return onDone(lib)
      return setErr('No TV series found. On IMDb open your list, choose Export, then drop the CSV here. Movies are skipped.')
    }
    setProgress({ done: 0, total: shows.length })
    const genreMap = tmdb ? await probeTmdb(tmdb) : null
    const out = await pool(shows, genreMap ? 6 : 2, s => enrichShow(s, { tmdb: tmdb ?? undefined, genreMap, region }), done => setProgress({ done, total: shows.length }))
    onDone(mergeLibrary(lib, { generatedAt: new Date().toISOString(), region, source: genreMap ? 'tmdb' : 'tvmaze', shows: out }))
    setProgress(null)
  }
  const files = async (fl: FileList | null) => fl?.length && run(await Promise.all([...fl].map(f => f.text())), [...fl].map(f => f.name.toLowerCase()))

  return (
    <div className="space-y-6 p-6 md:p-8">
      <header className="pr-10">
        <h2 className="display text-5xl">Bring your history</h2>
        <p className="mt-3 text-base text-paper/75">Export any IMDb list (watch history, watchlist or ratings) as CSV and drop it here, or drop a WatchNexta JSON export. Imports are added to your current library. Your file is read in this browser and never uploaded.</p>
      </header>

      {progress ? (
        <div className="space-y-3 rounded-2xl bg-paper/5 p-6 ring-1 ring-line" role="status">
          <p className="text-sm">Fetching posters and recommendations… <span className="num amb-text">{progress.done}/{progress.total}</span></p>
          <div className="h-1.5 overflow-hidden rounded-full bg-paper/10"><div className="h-full amb-bg transition-[width]" style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div>
        </div>
      ) : (
        <label onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); files(e.dataTransfer.files) }}
          className={`grid min-h-48 cursor-pointer place-items-center rounded-2xl border-2 border-dashed p-6 text-center transition has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-3 has-[input:focus-visible]:outline-cue ${over ? 'border-cue bg-cue/10' : 'border-line hover:border-paper/30 hover:bg-paper/5'}`}>
          <input type="file" accept=".csv,text/csv,.json,application/json" multiple className="sr-only" onChange={e => files(e.target.files)} />
          <span><span className="display block text-3xl">Drop your export</span><span className="mt-1 block text-sm text-dim">IMDb CSV or WatchNexta JSON · or tap to choose</span></span>
        </label>
      )}
      {err && <p role="alert" className="text-sm text-cut">{err}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <Btn disabled={!!progress} onClick={async () => run([await (await fetch('/sample.csv')).text()])}>Try with sample shows</Btn>
        {!tmdb && <span className="text-xs text-dim">No TMDB access: posters come from TVmaze and recommendations are off.</span>}
      </div>
      <p className="text-xs text-dim">Where to export: imdb.com → your profile → Watch history (or Your lists) → ⋯ → Export.</p>
    </div>
  )
}

/* ------------------------------------------------------------------ Add a show */

interface Hit { key: string; title: string; year?: number; poster?: string; big?: string; overview?: string; country?: string; load: () => Promise<Show> }

export function AddShow({ tmdb, region, owned, onAdd }: { tmdb: Tmdb | null; region: string; owned: Set<string>; onAdd: (s: Show) => void }) {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<Hit[]>([])
  const [busy, setBusy] = useState<string>()
  const [open, setOpen] = useState<string>()
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => ref.current?.focus(), [])

  useEffect(() => {
    if (q.trim().length < 2) return setHits([])
    let live = true
    const t = setTimeout(async () => {
      try {
        if (tmdb) {
          const { results } = await tmdb(`/search/tv?query=${encodeURIComponent(q)}`)
          if (live) setHits(results.slice(0, 12).map((r: any): Hit => ({
            key: `tmdb:${r.id}`, title: r.name, year: +r.first_air_date?.slice(0, 4) || undefined, poster: img(r.poster_path, 'w154'), big: img(r.poster_path, 'w342'), overview: r.overview || undefined, country: r.origin_country?.join(', ') || undefined,
            load: async () => {
              const s = await tmdbDetails(tmdb, r.id, { id: `tmdb:${r.id}`, title: r.name, kind: 'series', genres: [] }, (await probeTmdb(tmdb)) ?? {}, region)
              return { ...s, id: s.imdbId ?? s.id }
            },
          })))
        } else {
          const res = await (await fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`)).json()
          if (live) setHits(res.slice(0, 12).map(({ show: t }: any): Hit => ({
            key: t.externals?.imdb ?? `tvmaze:${t.id}`, title: t.name, year: +t.premiered?.slice(0, 4) || undefined, poster: t.image?.medium, big: t.image?.medium, overview: stripTags(t.summary) || undefined, country: t.network?.country?.code ?? t.webChannel?.country?.code ?? undefined,
            load: async () => ({ id: t.externals?.imdb ?? `tvmaze:${t.id}`, imdbId: t.externals?.imdb ?? undefined, title: t.name, kind: 'series', year: +t.premiered?.slice(0, 4) || undefined, genres: t.genres ?? [], overview: stripTags(t.summary), poster: t.image?.medium, backdrop: t.image?.original, network: t.network?.name ?? t.webChannel?.name }),
          })))
        }
      } catch { if (live) setHits([]) }
    }, 300)
    return () => { live = false; clearTimeout(t) }
  }, [q, tmdb, region])

  return (
    <div className="space-y-5 p-6 md:p-8">
      <h2 className="display pr-10 text-5xl">Add a show</h2>
      <input ref={ref} value={q} onChange={e => setQ(e.target.value)} placeholder="Search by title" className={input} aria-label="Search shows" />
      <ul className="space-y-1">
        {hits.map(h => {
          const have = owned.has(h.key)
          return (
            <li key={h.key} className={`rounded-xl transition ${open === h.key ? 'bg-paper/8' : ''}`}>
              <div className="flex items-center gap-3 p-2">
                {/* Row tap previews (two posters with one name are hard to tell apart); the Add button adds in one tap. */}
                <button aria-expanded={open === h.key} onClick={() => setOpen(open === h.key ? undefined : h.key)}
                  className="flex min-w-0 flex-1 items-center gap-4 rounded-lg text-left transition hover:opacity-80">
                  <span className="h-16 w-11 shrink-0 overflow-hidden rounded-md bg-paper/10">{h.poster && <img src={h.poster} alt="" className="h-full w-full object-cover" />}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{h.title}</span><span className="num text-xs text-dim">{[h.year ?? 'Unaired', h.country].filter(Boolean).join(' · ')}</span></span>
                </button>
                <Btn primary={!have} disabled={have || !!busy} onClick={async () => { setBusy(h.key); try { onAdd(await h.load()) } finally { setBusy(undefined) } }} className="shrink-0">
                  {have ? 'In library' : busy === h.key ? 'Adding…' : '+ Add'}
                </Btn>
              </div>
              {open === h.key && (
                <div className="flex gap-4 px-2 pb-3">
                  {h.big && <img src={h.big} alt={`${h.title} poster`} className="w-28 shrink-0 self-start rounded-lg" />}
                  <p className="text-sm text-paper/80">{h.overview ?? 'No synopsis available.'}</p>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {q.length >= 2 && !hits.length && <p className="text-sm text-dim">No matches yet. Try the original title.</p>}
    </div>
  )
}

/* ------------------------------------------------------------------ Settings */

function Notifications() {
  const support = pushSupport()
  const [on, setOn] = useState<boolean>()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  useEffect(() => { if (support === 'ok') currentSub().then(s => setOn(!!s && Notification.permission === 'granted'), () => setOn(false)) }, [support])
  const act = (fn: () => Promise<void>, done: string, next: boolean) => async () => {
    setBusy(true); setMsg('')
    try { await fn(); setOn(next); setMsg(done) } catch (e) { setMsg((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <section className="space-y-3">
      <h3 className="text-lg font-semibold">Notifications</h3>
      <p className="text-sm text-dim">On the day it airs: a new season or a new episode of any show in your library, unless you've already marked it watched. Sent each morning to this device.</p>
      {support === 'install' ? <p className="text-sm">On iPhone, open this site in Safari, tap Share → <b>Add to Home Screen</b>, then open it from the Home Screen and come back here.</p>
        : support === 'no' ? <p className="text-sm text-dim">This browser can't receive notifications.</p>
        : on === undefined ? null
        : <div className="flex flex-wrap gap-3">
          {on ? <>
            <Btn disabled={busy} onClick={act(enablePush, 'Test sent. It should arrive in a few seconds.', true)}>Send test notification</Btn>
            <Btn disabled={busy} onClick={act(disablePush, 'Notifications are off on this device.', false)}>Turn off</Btn>
          </> : <Btn primary disabled={busy} onClick={act(enablePush, 'Notifications are on. A test is on its way.', true)}>Turn on notifications</Btn>}
        </div>}
      {msg && <p role="status" className="text-sm text-dim">{msg}</p>}
    </section>
  )
}

export function SettingsPanel({ s, set, hasProxy, onResetDismissed, onExport, onClear, local, onRematch, providerNames = [], owner = true }: {
  owner?: boolean; providerNames?: string[]; s: Settings; set: (s: Settings) => void; hasProxy: boolean; onResetDismissed: () => number; onExport: () => void; onClear: () => void; local: boolean
  onRematch?: () => Promise<{ found: number; of: number }>
}) {
  const [rematched, setRematched] = useState('')
  const p = presetOf(s.ai) ?? PRESETS[1]
  const [test, setTest] = useState('')
  const [testing, setTesting] = useState(false)
  const [matching, setMatching] = useState(false)
  const [note, setNote] = useState('')
  // Clearing takes a second tap within 5 s instead of a browser confirm() box.
  const [arm, setArm] = useState(false)
  useEffect(() => { if (!arm) return; const t = setTimeout(() => setArm(false), 5000); return () => clearTimeout(t) }, [arm])
  // Store add-ons ("… Amazon Channel", "… with Ads") crowd out the real services; tucked behind a toggle unless picked.
  const [allSvc, setAllSvc] = useState(false)
  const addons = providerNames.filter(n => ADDON.test(n) && !s.services?.includes(n)).length
  const ai = (patch: Partial<AiSettings>) => set({ ...s, ai: { ...s.ai, ...patch } })

  return (
    <div className="space-y-10 p-6 md:p-8">
      <h2 className="display pr-10 text-5xl">Settings</h2>

      <section className="space-y-4">
        <h3 className="text-lg font-semibold">Show data</h3>
        {!import.meta.env.PROD && <Field label="TMDB read access token" hint={hasProxy ? 'This site already has TMDB access. Only add your own if you want to.' : <>Free at themoviedb.org → Settings → API. Stored only in this browser.</>}>
          <input type="password" autoComplete="off" className={input} value={s.tmdbToken ?? ''} onChange={e => set({ ...s, tmdbToken: e.target.value.trim() || undefined })} placeholder="eyJhbGciOi…" />
        </Field>}
        <Field label="Streaming country">
          {regions.length ? (
            <select className={input} value={s.region} onChange={e => set({ ...s, region: e.target.value })}>
              {!regions.some(([c]) => c === s.region) && <option value={s.region}>{s.region}</option>}
              {regions.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
            </select>
          ) : <input className={`${input} num`} maxLength={2} value={s.region} onChange={e => set({ ...s, region: e.target.value.toUpperCase() })} />}
        </Field>
        {providerNames.length > 0 && <fieldset className="space-y-2">
          <legend className="eyebrow">My services</legend>
          <p className="text-sm text-dim">Pick what you subscribe to, then use “On my services” to see only shows you can watch now.</p>
          <div className="flex flex-wrap gap-2">
            {providerNames.filter(n => allSvc || s.services?.includes(n) || !ADDON.test(n)).map(n => { const on = s.services?.includes(n); return (
              <button key={n} type="button" aria-pressed={on} onClick={() => set({ ...s, services: on ? s.services!.filter(x => x !== n) : [...(s.services ?? []), n] })}
                className="chip">{n}</button>
            ) })}
            {addons > 0 && <button type="button" onClick={() => setAllSvc(v => !v)} aria-expanded={allSvc} className="btn btn-ghost text-dim">{allSvc ? 'Fewer' : `+${addons} add-on channels`}</button>}
          </div>
        </fieldset>}
      </section>

      <section className="space-y-4">
        <h3 className="text-lg font-semibold">AI picks <span className="text-sm font-normal text-dim">optional</span></h3>
        <p className="text-sm text-dim">AI re-ranks your recommendations and explains them. It sees the titles of shows you watched with your ratings, what you type, and candidate titles, years and genres. {import.meta.env.PROD ? 'This site uses Cloudflare Workers AI; no key needed.' : 'Keys stay in this browser, so use a key with a spending limit.'}</p>
        <Field label="Provider">
          <select className={input} value={s.ai.preset} onChange={e => ai({ preset: e.target.value, model: undefined, baseUrl: undefined, apiKey: undefined /* never send one provider's key to another */ })}>
            <option value="">Off</option>
            {PRESETS.filter(x => !(import.meta.env.PROD && x.needsKey) && (owner || x.id !== 'gemini-hosted')).map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </Field>
        {s.ai.preset && <>
          {p.needsKey && <Field label="API key"><input type="password" autoComplete="off" className={input} value={s.ai.apiKey ?? ''} onChange={e => ai({ apiKey: e.target.value.trim() || undefined })} /></Field>}
          <Field label="Model"><input className={`${input} num text-sm`} value={s.ai.model ?? p.model} onChange={e => ai({ model: e.target.value })} /></Field>
          {p.kind === 'openai' && <Field label="Endpoint" hint={p.id === 'ollama' ? 'Start Ollama with OLLAMA_ORIGINS=* so the browser can reach it.' : undefined}><input className={`${input} num text-sm`} value={s.ai.baseUrl ?? p.baseUrl} onChange={e => ai({ baseUrl: e.target.value })} /></Field>}
          <div className="flex items-center gap-3">
            <Btn disabled={testing} onClick={async () => { setTesting(true); setTest('Testing…'); try { setTest(`Connected: “${(await ask(s.ai, 'Reply with one word.', 'Say ready')).trim().slice(0, 40)}”`) } catch (e) { setTest(`Couldn't connect: ${(e as Error).message}. Check the key, model and endpoint.`) } finally { setTesting(false) } }}>Test connection</Btn>
            <span className="text-sm text-dim" role="status">{test}</span>
          </div>
        </>}
      </section>

      <section className="space-y-3 max-md:hidden">
        <h3 className="text-lg font-semibold">Keyboard shortcuts</h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          {([['/', 'Add a show'], ['← →', 'Previous / next show in a library show\'s sheet; skip / save in For you'], ['Z', 'Undo the last swipe in For you'], ['Esc', 'Close a sheet']] as const).map(([k, v]) => (
            <div key={k} className="contents"><dt><kbd className="num rounded-md bg-paper/8 px-2 py-0.5 text-xs ring-1 ring-line">{k}</kbd></dt><dd className="text-paper/80">{v}</dd></div>
          ))}
        </dl>
      </section>

      <Notifications />

      <section className="space-y-3">
        <h3 className="text-lg font-semibold">Your data</h3>
        <div className="flex flex-wrap gap-3">
          <Btn onClick={onExport}>Export library (JSON)</Btn>
          <Btn onClick={() => { const n = onResetDismissed(); setNote(n ? `Brought back ${n} ${n === 1 ? 'pick' : 'picks'} you marked Not for me.` : 'No Not for me picks to bring back.') }}>Bring back Not for me picks</Btn>
          {onRematch && <Btn disabled={matching} onClick={async () => { setMatching(true); setRematched('Matching…'); try { const r = await onRematch(); setRematched(r.of ? `Matched ${r.found} of ${r.of} shows` : 'Every show already has TMDB data.') } catch { setRematched('Matching failed. Try again.') } finally { setMatching(false) } }}>Re-match shows missing TMDB data</Btn>}
          {local && <Btn className="!text-cut" onClick={() => (arm ? (setArm(false), onClear()) : setArm(true))}>{arm ? 'Tap again to clear' : 'Clear my library'}</Btn>}
        </div>
        {arm && <p role="alert" className="text-sm text-cut">This removes your imported library and added shows, including the copy saved on your site if there is one.</p>}
        {rematched && <p role="status" className="text-sm text-dim">{rematched}</p>}
        {note && <p role="status" className="text-sm text-dim">{note}</p>}
      </section>

      <footer className="space-y-1 border-t border-line pt-6 text-xs text-dim">
        <a href="https://www.themoviedb.org" target="_blank" rel="noreferrer" className="inline-block pb-1"><img src="/tmdb-logo.svg" alt="TMDB" className="h-3" /></a>
        <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
        <p>Streaming availability from JustWatch, via TMDB.</p>
        <p>Show data also from TVmaze (CC BY-SA). Not affiliated with IMDb.</p>
      </footer>
    </div>
  )
}
