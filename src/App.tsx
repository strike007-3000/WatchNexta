import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Ambient } from './components/Ambient'
import { Detail } from './components/DetailSheet'
import { ForYouDeck } from './components/ForYouDeck'
import { AddShow, ImportPanel, SettingsPanel, type Settings } from './components/Panels'
import { PosterGrid, type Tile } from './components/PosterGrid'
import { Sheet } from './components/Sheet'
import { TasteDNA } from './components/TasteDNA'
import { NO_FILTERS, pass, type Filters } from './lib/filters'
import { enrichShow, pool, probeTmdb, tmdbClient, tmdbDetails } from './lib/enrich'
import { due, newSeasons, nextVisits, providersIn, seasonInfo, seasonLabel, today, type SeasonMap, type Visits } from './lib/seasons'
import { mergeLibrary } from './lib/library'
import { recommend } from './lib/score'
import { KEYS, useLocal } from './lib/store'
import type { Library, Rec, Show } from './lib/types'
import { rerank } from './services/aiRecommender'

type Tab = 'library' | 'seasons' | 'foryou' | 'upnext'
type Open = { kind: 'show'; id: string } | { kind: 'rec'; rec: Rec; from: 'deck' | 'upnext' } | { kind: 'import' | 'add' | 'settings' } | null

const recToShow = (r: Rec): Show => ({ id: `tmdb:${r.tmdbId}`, tmdbId: r.tmdbId, title: r.title, kind: 'series', year: r.year, genres: r.genres, tmdbRating: r.rating, overview: r.overview, poster: r.poster, backdrop: r.backdrop })
const SORTS = { rating: 'Top rated', year: 'Newest', title: 'A–Z' } as const
const score = (s: Show) => s.yourRating ?? s.imdbRating ?? s.tmdbRating ?? 0

export default function App() {
  const [settings, setSettings, settingsReady] = useLocal<Settings>(KEYS.settings, { region: '', ai: { preset: '' } })
  const [localLib, setLocalLib, libReady] = useLocal<Library | null>(KEYS.library, null)
  const [seasonMap, setSeasonMap, seasonsReady] = useLocal<SeasonMap>(KEYS.seasons, {})
  const [seasonHidden, setSeasonHidden] = useLocal<string[]>(KEYS.seasonDismissed, [])
  const [visits, setVisits, visitsReady] = useLocal<Visits>(KEYS.visits, {})
  // Bumps when the tab comes back into view, so a tab left open for days re-checks seasons and the visit date.
  const [wake, setWake] = useState(0)
  useEffect(() => { const f = () => document.visibilityState === 'visible' && setWake(w => w + 1); document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f) }, [])
  useEffect(() => { if (visitsReady) setVisits(v => nextVisits(v, today())) }, [visitsReady, wake]) // eslint-disable-line react-hooks/exhaustive-deps
  const [upNext, setUpNext] = useLocal<Rec[]>(KEYS.upNext, [])
  const [dismissed, setDismissed] = useLocal<number[]>(KEYS.dismissed, [])
  const [siteLib, setSiteLib] = useState<Library | null>(null)
  const [loading, setLoading] = useState(true)
  const [hasProxy, setHasProxy] = useState(false)
  const [tab, setTab] = useState<Tab>('library')
  const [open, setOpen] = useState<Open>(null)
  const [f, setF] = useState<Filters>(NO_FILTERS)
  const [sort, setSort] = useState<keyof typeof SORTS>('rating')
  const [focus, setFocus] = useState<string>()
  const [aiWhy, setAiWhy] = useState<Record<number, string>>({})
  const [aiOrder, setAiOrder] = useState<number[] | null>(null)
  const [aiAsk, setAiAsk] = useState('')
  const [removed, setRemoved] = useState<{ show: Show; at: number } | null>(null)
  useEffect(() => { if (!removed) return; const t = setTimeout(() => setRemoved(null), 6000); return () => clearTimeout(t) }, [removed])
  const [aiState, setAiState] = useState<{ busy?: boolean; err?: string }>({})

  useEffect(() => {
    Promise.all([
      fetch('/library.json', { signal: AbortSignal.timeout(8000) }).then(r => (r.ok ? r.json() : null)).catch(() => null).then(setSiteLib),
      fetch('/api/tmdb/genre/tv/list', { signal: AbortSignal.timeout(8000) }).then(r => setHasProxy(r.ok)).catch(() => {}),
    ]).finally(() => setLoading(false))
  }, [])

  const lib = localLib ?? siteLib
  const shows = lib?.shows ?? []
  const region = settings.region || lib?.region || 'US'
  const tmdb = useMemo(() => (!import.meta.env.PROD && settings.tmdbToken ? tmdbClient({ token: settings.tmdbToken }) : hasProxy ? tmdbClient() : null), [settings.tmdbToken, hasProxy])
  // Always edits the library as it is now, so a slow request can't overwrite changes made while it ran.
  const saveShows = (edit: (cur: Show[]) => Show[]) => setLocalLib(l => {
    const base = l ?? siteLib ?? { generatedAt: new Date().toISOString(), region, source: tmdb ? 'tmdb' : 'tvmaze' as const, shows: [] }
    return { ...base, shows: edit(base.shows) }
  })
  const importLib = (l: Library) => setLocalLib(cur => mergeLibrary(cur ?? siteLib, l))
  // Replaces any copy already in the library (same id or TMDB id) and clears it from Up next.
  const addShow = (s: Show) => {
    saveShows(cur => [s, ...cur.filter(x => x.id !== s.id && (!s.tmdbId || x.tmdbId !== s.tmdbId))])
    if (s.tmdbId) setUpNext(u => u.filter(x => x.tmdbId !== s.tmdbId))
  }
  // Looks up TMDB ids for shows imported without one (e.g. via TVmaze), so they get recommendations and season checks.
  const rematch = async () => {
    const missing = shows.filter(s => !s.tmdbId && s.imdbId)
    const genreMap = tmdb && await probeTmdb(tmdb)
    if (!tmdb || !genreMap || !missing.length) return { found: 0, of: missing.length }
    const got = new Map((await pool(missing, 4, s => enrichShow(s, { tmdb, genreMap, region }))).filter(s => s.tmdbId).map(s => [s.id, s]))
    if (got.size) setLocalLib(l => { const base = l ?? siteLib; return base && { ...base, shows: base.shows.map(s => got.get(s.id) ?? s) } })
    return { found: got.size, of: missing.length }
  }
  const watched = async (r: Rec) => {
    let s = recToShow(r)
    if (tmdb) try { const d = await tmdbDetails(tmdb, r.tmdbId, s, (await probeTmdb(tmdb)) ?? {}, region); s = { ...d, id: d.imdbId ?? d.id } } catch { /* keep the basic copy */ }
    addShow(s)
  }

  const visible = useMemo(() => {
    const out = shows.filter(s => pass(s, f))
    return out.sort(sort === 'title' ? (a, b) => a.title.localeCompare(b.title) : sort === 'year' ? (a, b) => (b.year ?? 0) - (a.year ?? 0) : (a, b) => score(b) - score(a))
  }, [shows, f, sort])

  const recs = useMemo(() => {
    const r = recommend(shows, new Set([...dismissed, ...upNext.map(u => u.tmdbId)]))
    if (!aiOrder) return r
    const pos = new Map(aiOrder.map((id, i) => [id, i]))
    return [...r].sort((a, b) => (pos.get(a.tmdbId) ?? 1e3) - (pos.get(b.tmdbId) ?? 1e3))
  }, [shows, dismissed, upNext, aiOrder])

  // Once a day per show, ask TMDB for its next season. Runs in the background; failures just retry tomorrow's check.
  useEffect(() => {
    if (!tmdb || !seasonsReady) return
    const ids = due(shows, seasonMap)
    if (!ids.length) return
    let live = true
    pool(ids, 4, id => tmdb(`/tv/${id}`).then(d => [id, seasonInfo(d)] as const, () => null))
      .then(rs => { if (live) setSeasonMap(m => ({ ...m, ...Object.fromEntries(rs.filter(r => r !== null)) })) })
    return () => { live = false }
  }, [tmdb, shows, seasonsReady, wake]) // eslint-disable-line react-hooks/exhaustive-deps -- seasonMap is written here; re-running on it would loop
  const fresh = useMemo(() => newSeasons(shows, seasonMap, seasonHidden, new Date(), visits.prev), [shows, seasonMap, seasonHidden, visits.prev])
  // Aired since your last visit: the catch-up for days the app was closed.
  const away = visits.prev ? fresh.filter(x => x.days < 0 && x.air >= visits.prev!) : []
  const now = fresh.filter(x => !away.includes(x))
  const seasonTiles = (xs: typeof fresh): Tile[] => xs.map(x => ({ key: x.show.id, title: x.show.title, poster: x.show.poster, sub: seasonLabel(x, providersIn(x.show, region, lib?.region)?.[0]?.name) }))

  const byId = useMemo(() => new Map(shows.map(s => [s.id, s])), [shows])
  const focused = tab === 'foryou' ? recs[0] : tab === 'upnext' ? upNext.find(u => String(u.tmdbId) === focus) ?? upNext[0] : byId.get(focus ?? '') ?? visible[0]
  const onFocus = useCallback((k: string) => setFocus(k), [])

  // Keyboard: "/" adds a show; ←/→ step through the library while a show is open.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input,textarea,select')) return
      if (e.key === '/' && !open && lib) { e.preventDefault(); setOpen({ kind: 'add' }) }
      if (open?.kind === 'show' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        const i = visible.findIndex(s => s.id === open.id), n = visible[i + (e.key === 'ArrowRight' ? 1 : -1)]
        if (n) { setOpen({ kind: 'show', id: n.id }); setFocus(n.id) }
      }
    }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [open, visible, lib])

  const save = (r: Rec) => setUpNext(u => [r, ...u.filter(x => x.tmdbId !== r.tmdbId)])
  const dismiss = (r: Rec) => setDismissed(d => [...new Set([...d, r.tmdbId])])
  const close = useCallback(() => setOpen(null), [])

  async function runAi(e: React.FormEvent) {
    e.preventDefault()
    setAiState({ busy: true })
    try {
      const top = recommend(shows, new Set([...dismissed, ...upNext.map(u => u.tmdbId)])).slice(0, 40)
      const liked = [...shows].sort((a, b) => score(b) - score(a)).map(s => s.yourRating ? `${s.title} (${s.yourRating}/10)` : s.title)
      const picks = await rerank(settings.ai, aiAsk, liked, top.map(r => ({ id: r.tmdbId, title: r.title, genres: r.genres, year: r.year })))
      setAiOrder(picks.map(p => p.id)); setAiWhy(Object.fromEntries(picks.map(p => [p.id, p.why]))); setAiState({})
    } catch (err) { setAiState({ err: (err as Error).message }) }
  }

  const topGenres = useMemo(() => {
    const c = new Map<string, number>(); for (const s of shows) for (const g of s.genres) c.set(g, (c.get(g) ?? 0) + 1)
    return [...c].sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0])
  }, [shows])

  const libTiles: Tile[] = visible.map(s => ({ key: s.id, title: s.title, year: s.year, poster: s.poster, rating: s.imdbRating ?? s.tmdbRating, mine: s.yourRating, badge: s.kind === 'mini' ? 'Mini' : s.kind === 'special' ? 'Special' : undefined }))
  const upTiles: Tile[] = upNext.map(r => ({ key: String(r.tmdbId), title: r.title, year: r.year, poster: r.poster, rating: r.rating }))
  const openShow = open?.kind === 'show' ? byId.get(open.id) : undefined
  const openNew = fresh.find(x => x.show.id === openShow?.id)
  // Saved providers may be for another country; tag them so Detail refetches for this one.
  const openShowHere = useMemo(() => openShow && { ...openShow, providers: providersIn(openShow, region, lib?.region), providersRegion: providersIn(openShow, region, lib?.region) ? region : undefined }, [openShow, region, lib?.region])

  const tabs: [Tab, string, number?][] = [['library', 'Library', shows.length], ['seasons', 'New', fresh.length], ['foryou', 'For you'], ['upnext', 'Up next', upNext.length]]
  const icon = (d: string) => <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>

  return (
    <>
      <Ambient image={focused?.backdrop ?? focused?.poster} title={focused?.title} />

      <header className="sticky top-0 z-30 border-b border-line/50 bg-ink/40 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-6 px-4 md:px-8">
          <a href="/" className="-mx-2 flex min-h-11 items-center gap-2.5 px-2" aria-label="WatchCue home">
            <span className="relative grid size-3 place-items-center"><span className="absolute size-3 animate-ping rounded-full amb-bg opacity-40 motion-reduce:hidden" /><span className="size-2.5 rounded-full amb-bg" /></span>
            <span className="display text-2xl" style={{ fontVariationSettings: '"wdth" 100, "opsz" 24' }}>WatchCue</span>
          </a>
          {lib && (
            <nav className="hidden gap-1 md:flex" aria-label="Sections">
              {tabs.map(([t, label, n]) => (
                <button key={t} onClick={() => setTab(t)} aria-current={tab === t ? 'page' : undefined} className={`relative rounded-full px-4 py-2 text-sm transition ${tab === t ? 'text-ink' : 'text-paper/70 hover:text-paper'}`}>
                  {tab === t && <motion.span layoutId="tab" className="absolute inset-0 rounded-full amb-bg" transition={{ type: 'spring', damping: 30, stiffness: 400 }} />}
                  <span className="relative">{label} {n !== undefined && <span className="num text-xs opacity-60">{n}</span>}</span>
                </button>
              ))}
            </nav>
          )}
          <div className="ml-auto flex items-center gap-1">
            {lib && <button onClick={() => setOpen({ kind: 'add' })} aria-label="Add show" className="flex min-h-11 min-w-11 justify-center items-center gap-2 rounded-full px-3 text-sm text-paper/80 hover:bg-paper/10 hover:text-paper" title="Add a show (/)">{icon('M10 4v12M4 10h12')}<span className="hidden sm:inline">Add show</span></button>}
            {lib && <button onClick={() => setOpen({ kind: 'import' })} aria-label="Import" className="flex min-h-11 min-w-11 justify-center items-center gap-2 rounded-full px-3 text-sm text-paper/80 hover:bg-paper/10 hover:text-paper">{icon('M10 3v10m0 0l-4-4m4 4l4-4M4 16h12')}<span className="hidden sm:inline">Import</span></button>}
            <button onClick={() => setOpen({ kind: 'settings' })} aria-label="Settings" className="grid size-11 place-items-center rounded-full text-paper/80 hover:bg-paper/10 hover:text-paper">{icon('M4 6h8m4 0h0M4 14h2m4 0h6M14 4v4M8 12v4')}</button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-4 pb-32 md:px-8">
        {loading || !libReady || !settingsReady ? null : !lib ? (
          <section className="mx-auto grid min-h-[80dvh] max-w-5xl items-center gap-10 py-10 md:grid-cols-[1.1fr_1fr]">
            <div>
              <p className="eyebrow mb-5">Your next series, from your own history</p>
              <h1 className="display text-[clamp(3.5rem,11vw,8.5rem)]">What you watched<br />picks <span className="amb-text">what's next.</span></h1>
              <p className="mt-6 max-w-md text-lg text-paper/70">Import your IMDb history to see your taste laid out, then swipe through series picked from the shows you already love.</p>
            </div>
            <div className="rounded-[28px] bg-ink-2/80 ring-1 ring-line backdrop-blur-xl"><ImportPanel tmdb={tmdb} region={region} onDone={l => setLocalLib(l)} /></div>
          </section>
        ) : tab === 'library' ? (
          <>
            <section className="pb-8 pt-10 md:pb-6 md:pt-10">
              <p className="eyebrow mb-4">Your library</p>
              <h1 className="display max-w-5xl text-[clamp(3rem,9vw,4.5rem)]">
                <span className="num amb-text" style={{ fontFamily: 'inherit' }}>{shows.length}</span> series.{' '}
                {topGenres.length > 0 && <span className="text-paper/45">Mostly {topGenres.slice(0, -1).join(', ')}{topGenres.length > 1 ? ' & ' : ''}{topGenres.at(-1)}.</span>}
              </h1>
            </section>
            <div className="mb-6 rounded-[28px] bg-ink-2/55 px-5 py-3 ring-1 ring-line backdrop-blur-xl md:px-8 md:py-4">
              <TasteDNA shows={shows} f={f} set={setF} shown={visible.length} />
            </div>
            <div className="mb-6 flex flex-wrap items-center gap-3">
              <input value={f.q} onChange={e => setF({ ...f, q: e.target.value })} placeholder="Find a title" aria-label="Find a title"
                className="min-h-11 flex-1 rounded-full bg-ink-2/70 px-5 text-[15px] ring-1 ring-line backdrop-blur placeholder:text-dim focus:outline-none focus:ring-2 focus:ring-cue sm:max-w-xs" />
              <div className="flex rounded-full bg-ink-2/70 p-1 ring-1 ring-line" role="group" aria-label="Sort">
                {(Object.keys(SORTS) as (keyof typeof SORTS)[]).map(k => (
                  <button key={k} onClick={() => setSort(k)} aria-pressed={sort === k} className={`min-h-11 rounded-full px-3.5 text-sm transition ${sort === k ? 'bg-paper text-ink' : 'text-paper/70 hover:text-paper'}`}>{SORTS[k]}</button>
                ))}
              </div>
            </div>
            <PosterGrid tiles={libTiles} onFocus={onFocus} onOpen={id => setOpen({ kind: 'show', id })}
              empty={<p className="py-20 text-center text-dim">No shows match these filters. <button className="amb-text underline" onClick={() => setF(NO_FILTERS)}>Reset filters</button></p>} />
          </>
        ) : tab === 'seasons' ? (
          <section className="pt-10">
            <p className="eyebrow mb-4">New seasons</p>
            <h1 className="display mb-10 text-[clamp(3rem,9vw,4.5rem)]">Back <span className="amb-text">on air.</span></h1>
            {away.length > 0 && <>
              <h2 className="eyebrow mb-4">While you were away <span className="text-dim">· since {new Date(visits.prev + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span></h2>
              <div className="mb-12"><PosterGrid tiles={seasonTiles(away)} onFocus={onFocus} onOpen={id => setOpen({ kind: 'show', id })} /></div>
              {now.length > 0 && <h2 className="eyebrow mb-4">Around now</h2>}
            </>}
            <PosterGrid tiles={seasonTiles(now)} onFocus={onFocus} onOpen={id => setOpen({ kind: 'show', id })}
              empty={away.length > 0 ? null : <p className="py-20 text-center text-dim">No new seasons from your library in the past or next two weeks.{!tmdb && ' Season dates need TMDB.'}</p>} />
          </section>
        ) : tab === 'foryou' ? (
          <section className="grid gap-6 md:grid-cols-[1fr_minmax(0,28rem)] pt-6 md:gap-16 md:pt-10">
            <div className="md:sticky md:top-28 md:self-start">
              <p className="eyebrow mb-4">For you</p>
              <h1 className="display text-[clamp(3rem,9vw,4.5rem)]">Your next<br className="hidden md:block" /> <span className="amb-text">binge.</span></h1>
              <p className="mt-5 hidden max-w-sm text-paper/70 md:block">Picked from what people who watched your shows went on to watch. Swipe right to save to Up next, left to skip.</p>
              {!recs.length && !tmdb && <p className="mt-4 max-w-sm text-sm text-cue">Recommendations need TMDB. Add a free read access token in Settings, then re-import.</p>}
              {settings.ai.preset && (
                <form onSubmit={runAi} className="mt-8 max-w-sm space-y-3">
                  <label className="eyebrow block" htmlFor="ai">Ask AI for something specific</label>
                  <div className="flex gap-2">
                    <input id="ai" value={aiAsk} onChange={e => setAiAsk(e.target.value)} placeholder="Short, funny, like Gullak" className="min-h-11 flex-1 rounded-full bg-ink-2/70 px-4 text-sm ring-1 ring-line placeholder:text-dim focus:outline-none focus:ring-2 focus:ring-cue" />
                    <button disabled={aiState.busy} className="min-h-11 rounded-full amb-bg px-4 text-sm font-medium text-ink disabled:opacity-50">{aiState.busy ? 'Thinking…' : 'Re-rank'}</button>
                  </div>
                  {aiOrder && <button type="button" onClick={() => { setAiOrder(null); setAiWhy({}) }} className="text-xs text-dim underline">Back to the standard order</button>}
                  {aiState.err && <p role="alert" className="text-sm text-cut">{aiState.err}</p>}
                </form>
              )}
            </div>
            <ForYouDeck recs={recs} why={aiWhy} onSave={save} onDismiss={dismiss} onOpen={r => setOpen({ kind: 'rec', rec: r, from: 'deck' })} />
          </section>
        ) : (
          <section className="pt-10">
            <p className="eyebrow mb-4">Up next</p>
            <h1 className="display mb-10 text-[clamp(3rem,9vw,4.5rem)]">Saved for <span className="amb-text">later.</span></h1>
            <PosterGrid tiles={upTiles} onFocus={onFocus} onOpen={k => { const r = upNext.find(u => String(u.tmdbId) === k); if (r) setOpen({ kind: 'rec', rec: r, from: 'upnext' }) }}
              empty={<p className="py-20 text-center text-dim">Nothing saved yet. <button className="amb-text underline" onClick={() => setTab('foryou')}>Swipe through your picks</button></p>} />
          </section>
        )}
      </main>

      {lib && (
        <nav className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 flex rounded-full bg-ink-2/80 p-1.5 shadow-2xl ring-1 ring-line backdrop-blur-xl md:hidden" aria-label="Sections">
          {tabs.map(([t, label, n]) => (
            <button key={t} onClick={() => setTab(t)} aria-current={tab === t ? 'page' : undefined} className={`relative min-h-12 flex-1 rounded-full text-sm font-medium ${tab === t ? 'text-ink' : 'text-paper/70'}`}>
              {tab === t && <motion.span layoutId="mtab" className="absolute inset-0 rounded-full amb-bg" transition={{ type: 'spring', damping: 30, stiffness: 400 }} />}
              <span className="relative">{label} {n !== undefined && <span className="num text-[11px] opacity-60">{n}</span>}</span>
            </button>
          ))}
        </nav>
      )}

      <Sheet open={!!openShow} onClose={close} label={openShow?.title ?? 'Show'} wide>
        {openShowHere && <Detail show={openShowHere} tmdb={tmdb} region={region} actions={openNew && (
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={() => { setSeasonHidden(h => [...h, `${openNew.show.tmdbId}:${openNew.n}`]); close() }} className="min-h-11 rounded-full amb-bg px-5 text-sm font-medium text-ink">
              {openNew.days <= 0 ? `I've watched S${openNew.n}` : `Skip S${openNew.n}`}
            </button>
            <span className="text-sm text-dim">Removes it from New seasons until S{openNew.n + 1}.</span>
          </div>
        )} footer={<div className="flex flex-wrap gap-6">
          <button onClick={() => { setRemoved({ show: openShow!, at: shows.indexOf(openShow!) }); saveShows(cur => cur.filter(s => s.id !== openShowHere.id)); close() }} className="text-sm text-dim underline-offset-4 hover:text-cut hover:underline">Remove from library</button>
        </div>} />}
      </Sheet>

      <Sheet open={open?.kind === 'rec'} onClose={close} label={open?.kind === 'rec' ? open.rec.title : 'Show'} wide>
        {open?.kind === 'rec' && <Detail show={recToShow(open.rec)} tmdb={tmdb} region={region} why={open.from === 'deck' ? aiWhy[open.rec.tmdbId] : undefined} actions={
          <div className="flex flex-wrap gap-3">
            {open.from === 'deck' ? <>
              <button onClick={() => { save(open.rec); close() }} className="min-h-11 rounded-full amb-bg px-5 text-sm font-medium text-ink">Save to Up next</button>
              <button onClick={() => { dismiss(open.rec); close() }} className="min-h-11 rounded-full bg-paper/8 px-5 text-sm ring-1 ring-line hover:text-cut">Not for me</button>
            </> : <>
              <button onClick={() => { watched(open.rec); close() }} className="min-h-11 rounded-full amb-bg px-5 text-sm font-medium text-ink">Watched it: add to library</button>
              <button onClick={() => { setUpNext(u => u.filter(x => x.tmdbId !== open.rec.tmdbId)); close() }} className="min-h-11 rounded-full bg-paper/8 px-5 text-sm ring-1 ring-line hover:text-cut">Remove from Up next</button>
            </>}
          </div>
        } />}
      </Sheet>

      <AnimatePresence>
        {removed && (
          <motion.div role="status" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }}
            className="fixed inset-x-3 bottom-24 z-50 mx-auto flex max-w-sm items-center gap-4 rounded-full bg-ink-2/95 py-2 pl-5 pr-2 text-sm shadow-2xl ring-1 ring-line backdrop-blur-xl md:bottom-8">
            <span className="min-w-0 flex-1 truncate">Removed {removed.show.title}</span>
            <button onClick={() => { saveShows(cur => cur.toSpliced(removed.at, 0, removed.show)); setRemoved(null) }} className="min-h-10 rounded-full amb-bg px-4 font-medium text-ink">Undo</button>
          </motion.div>
        )}
      </AnimatePresence>

      <Sheet open={open?.kind === 'import'} onClose={close} label="Import">
        <ImportPanel tmdb={tmdb} region={region} onDone={l => { importLib(l); close(); setTab('library') }} />
      </Sheet>
      <Sheet open={open?.kind === 'add'} onClose={close} label="Add a show">
        <AddShow tmdb={tmdb} region={region} owned={new Set(shows.flatMap(s => [s.id, `tmdb:${s.tmdbId}`]))} onAdd={s => { addShow(s); setFocus(s.id); close(); setTab('library') }} />
      </Sheet>
      <Sheet open={open?.kind === 'settings'} onClose={close} label="Settings">
        <SettingsPanel s={{ ...settings, region }} set={setSettings} hasProxy={hasProxy} local={!!localLib} onRematch={tmdb ? rematch : undefined}
          onResetDismissed={() => setDismissed([])} onClear={() => { setLocalLib(null); close() }}
          onExport={() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(lib, null, 1)], { type: 'application/json' })); a.download = 'watchcue-library.json'; a.click() }} />
      </Sheet>
    </>
  )
}
