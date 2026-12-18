import { AnimatePresence, motion } from 'motion/react'
import { createPortal } from 'react-dom'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type ComponentType } from 'react'
import { Ambient } from './components/Ambient'
import { ContinueRow } from './components/ContinueRow'
import { Detail } from './components/DetailSheet'
import { ForYouDeck } from './components/ForYouDeck'
import type { Settings } from './components/Panels'
import { PosterGrid, type Tile } from './components/PosterGrid'
import { Avatar, changeProfile, Loading, ProfileForm, ResetPin, type PublicProfile } from './components/Profiles'
import { Sheet } from './components/Sheet'
import { TasteDNA } from './components/TasteDNA'
import { inProgress } from './lib/continue'
import { NO_FILTERS, pass, type Filters } from './lib/filters'
import { enrichShow, pool, probeTmdb, recInfoOf, tmdbClient, tmdbDetails } from './lib/enrich'
import { progressLabel, type Progress } from './lib/progress'
import { ProgressPanel } from './components/Progress'
import { due, episodeLabel, newSeasons, nextVisits, providersIn, seasonInfo, seasonLabel, thisWeek, today, type SeasonMap, type Visits } from './lib/seasons'
import { mergeLibrary } from './lib/library'
import { recommend } from './lib/score'
import { KEYS, useLocal } from './lib/store'
import type { Candidate, Library, Provider, Rec, RecInfo, Show } from './lib/types'
import { rerank } from './services/aiRecommender'

type Tab = 'library' | 'seasons' | 'foryou' | 'upnext'
type Panel = 'import' | 'add' | 'settings' | 'addProfile' | 'editProfile'
// recId: a pick opened from a link, resolved against Up next / the deck once they've loaded.
type Open = { kind: 'show'; id: string } | { kind: 'rec'; rec: Rec; from: 'deck' | 'upnext' } | { kind: 'recId'; id: number } | { kind: Panel } | null

const recToShow = (r: Rec): Show => ({ id: `tmdb:${r.tmdbId}`, tmdbId: r.tmdbId, title: r.title, kind: 'series', year: r.year, genres: r.genres, tmdbRating: r.rating, overview: r.overview, poster: r.poster, backdrop: r.backdrop })
const SORTS = { rating: 'Top rated', year: 'Newest', added: 'Recently added', title: 'A–Z' } as const
const score = (s: Show) => s.yourRating ?? s.imdbRating ?? s.tmdbRating ?? 0
const MOODS = ['Short & finished', 'Light & funny', 'Dark thriller', 'Hidden gem']
const WEEK = 7 * 864e5
// Native focusgroup gives the profile menu its roles and arrow keys; elsewhere the app adds both itself.
const FOCUSGROUP = 'focusGroup' in HTMLElement.prototype
// Import, Add a show and Settings load on first use, keeping them (and the CSV parser) out of the first download.
type PanelsMod = typeof import('./components/Panels')
function lazyPanel<K extends 'ImportPanel' | 'AddShow' | 'SettingsPanel'>(k: K) {
  const L = lazy(() => import('./components/Panels').then(m => ({ default: m[k] as ComponentType<any> })))
  return (p: ComponentProps<PanelsMod[K]>) => <Suspense fallback={<Loading />}><L {...p} /></Suspense>
}
const ImportPanel = lazyPanel('ImportPanel'), AddShow = lazyPanel('AddShow'), SettingsPanel = lazyPanel('SettingsPanel')
// The ambient background is blurred by 40–70px, so a 300px TMDB image looks the same as the full one at a fraction of the bytes.
const small = (url?: string) => url?.replace(/\/t\/p\/(w\d+|original)\//, '/t/p/w300/')
const TABS: Tab[] = ['library', 'seasons', 'foryou', 'upnext']
const PANELS: Panel[] = ['import', 'add', 'settings', 'addProfile', 'editProfile']
/**
 * `#/<tab>` plus the open sheet, so refresh, links and Back work: `/<show id>` for a library show,
 * `/~rec:<tmdb id>` for a pick, `/~settings` (or ~import, ~add, ~addProfile, ~editProfile) for a panel.
 */
const readHash = (): { tab: Tab; open: Open } => {
  const [t, raw] = location.hash.replace(/^#\/?/, '').split('/')
  const seg = raw ? decodeURIComponent(raw) : ''
  const open: Open = !seg ? null
    : seg.startsWith('~rec:') ? (+seg.slice(5) > 0 ? { kind: 'recId', id: +seg.slice(5) } : null)
    : seg.startsWith('~') ? (PANELS.includes(seg.slice(1) as Panel) ? { kind: seg.slice(1) as Panel } : null)
    : { kind: 'show', id: seg }
  return { tab: TABS.includes(t as Tab) ? (t as Tab) : 'library', open }
}
const hashOf = (tab: Tab, open: Open) => `#/${tab}${!open ? '' : open.kind === 'show' ? `/${encodeURIComponent(open.id)}` : open.kind === 'rec' ? `/~rec:${open.rec.tmdbId}` : open.kind === 'recId' ? `/~rec:${open.id}` : `/~${open.kind}`}`

export default function App({ me }: { me: PublicProfile | null }) {
  const menuRef = useRef<HTMLDivElement>(null)
  const menuBtn = useRef<HTMLButtonElement>(null)
  // CSS anchors the profile menu to its button (index.css); this places it where anchor positioning is missing.
  // Only a keyboard open moves focus into the menu; a click leaves it on the button (arrow keys still enter).
  const byPointer = useRef(false)
  useEffect(() => {
    const m = menuRef.current
    if (!m) return
    const anchored = CSS.supports('position-area: block-end')
    const place = () => {
      if (anchored || !menuBtn.current) return
      const r = menuBtn.current.getBoundingClientRect()
      m.style.top = `${r.bottom + 8}px`; m.style.right = `${document.documentElement.clientWidth - r.right}px`
    }
    const f = (e: Event) => {
      if ((e as ToggleEvent).newState !== 'open') { byPointer.current = false; removeEventListener('resize', place); return }
      place(); addEventListener('resize', place)
      if (!byPointer.current) m.querySelector<HTMLElement>('button')?.focus()
      byPointer.current = false
    }
    m.addEventListener('toggle', f)
    return () => { m.removeEventListener('toggle', f); removeEventListener('resize', place) }
  }, [me])
  const [added, setAdded] = useState('')
  const [settings, setSettings, settingsReady] = useLocal<Settings>(KEYS.settings, { region: '', ai: { preset: '' } })
  const [localLib, setLocalLib, libReady] = useLocal<Library | null>(KEYS.library, null)
  const [seasonMap, setSeasonMap, seasonsReady] = useLocal<SeasonMap>(KEYS.seasons, {})
  const [seasonHidden, setSeasonHidden] = useLocal<string[]>(KEYS.seasonDismissed, [])
  const [visits, setVisits, visitsReady] = useLocal<Visits>(KEYS.visits, {})
  // Bumps when the tab comes back into view, so a tab left open for days re-checks seasons and the visit date.
  const [wake, setWake] = useState(0)
  useEffect(() => { const f = () => document.visibilityState === 'visible' && setWake(w => w + 1); document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f) }, [])
  // Today's date, re-read every minute and when the tab comes back, so a tab left open rolls over at midnight.
  const [day, setDay] = useState(today)
  useEffect(() => {
    const tick = () => setDay(today())
    const t = setInterval(tick, 60_000); document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick) }
  }, [])
  useEffect(() => { if (visitsReady) setVisits(v => nextVisits(v, today())) }, [visitsReady, wake, day]) // day: a tab open past midnight starts a new visit // eslint-disable-line react-hooks/exhaustive-deps
  const [upNext, setUpNext, upReady] = useLocal<Rec[]>(KEYS.upNext, [])
  const [dismissed, setDismissed] = useLocal<number[]>(KEYS.dismissed, [])
  const [recInfo, setRecInfo, infoReady] = useLocal<Record<number, RecInfo>>(KEYS.recInfo, {})
  const [onMine, setOnMine] = useState(false)
  const [siteLib, setSiteLib] = useState<Library | null>(null)
  const [loading, setLoading] = useState(true)
  const [hasProxy, setHasProxy] = useState(false)
  const [tab, setTab] = useState<Tab>(() => readHash().tab)
  const [open, setOpen] = useState<Open>(() => readHash().open)
  // History: a tab switch is a step, an open sheet is a step (so Back closes it), switching sheets replaces it.
  const prevNav = useRef<{ tab: Tab; open: Open }>({ tab, open: null })
  const after = useRef<string | undefined>(undefined) // URL to land on once a history.back() for a closed sheet settles
  useEffect(() => {
    const p = prevNav.current; prevNav.current = { tab, open }
    const url = hashOf(tab, open)
    if (!location.hash.startsWith('#/')) history.replaceState(null, '', `#/${tab}`) // first load with no hash
    else if (open && !p.open && !history.state?.sheet && location.hash !== `#/${tab}`) history.replaceState(null, '', `#/${tab}`) // a base entry under a linked sheet, so Back closes it
    if (location.hash === url && !!history.state?.sheet === !!open) return // already there (Back/Forward)
    if (!p.open && open) history.pushState({ sheet: 1 }, '', url)
    else if (p.open && !open) { if (history.state?.sheet) { after.current = url; history.back() } else history.replaceState(null, '', url) }
    else if (open) history.replaceState({ sheet: 1 }, '', url)
    else if (p.tab !== tab) history.pushState(null, '', url)
  }, [tab, open])
  useEffect(() => {
    const f = () => {
      if (after.current !== undefined) { const u = after.current; after.current = undefined; if (u !== location.hash) history.replaceState(null, '', u); return }
      const h = readHash(); setTab(h.tab); setOpen(h.open)
    }
    addEventListener('popstate', f); return () => removeEventListener('popstate', f)
  }, [])
  const [f, setF] = useState<Filters>(NO_FILTERS)
  const [sort, setSort] = useState<keyof typeof SORTS>('rating')
  const [focus, setFocus] = useState<string>()
  const [aiWhy, setAiWhy] = useState<Record<number, string>>({})
  const [aiOrder, setAiOrder] = useState<number[] | null>(null)
  const [aiAsk, setAiAsk] = useState('')
  // One undo toast for removals: library, Up next, and skipped seasons.
  const [toast, setToast] = useState<{ text: string; undo: () => void; at: number } | null>(null)
  const notify = (text: string, undo: () => void) => setToast({ text, undo, at: Date.now() })
  // Stays while hovered or focused, so there's time to reach Undo by keyboard (WCAG 2.2.1).
  const [hold, setHold] = useState(false)
  useEffect(() => { if (!toast || hold) return; const t = setTimeout(() => setToast(null), 8000); return () => clearTimeout(t) }, [toast, hold])
  useEffect(() => { if (!toast) setHold(false) }, [toast])
  const [aiState, setAiState] = useState<{ busy?: boolean; err?: string }>({})

  useEffect(() => {
    Promise.all([
      // The built-in library.json is the owner's; other profiles start empty.
      (me && !me.owner ? Promise.resolve(null) : fetch('/library.json', { signal: AbortSignal.timeout(8000) }).then(r => (r.ok ? r.json() : null)).catch(() => null)).then(setSiteLib),
      fetch('/api/tmdb/genre/tv/list', { signal: AbortSignal.timeout(8000) }).then(r => setHasProxy(r.ok)).catch(() => {}),
    ]).finally(() => setLoading(false))
  }, [me])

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
    saveShows(cur => [{ ...s, addedAt: new Date().toISOString() }, ...cur.filter(x => x.id !== s.id && (!s.tmdbId || x.tmdbId !== s.tmdbId))])
    if (s.tmdbId) setUpNext(u => u.filter(x => x.tmdbId !== s.tmdbId))
  }
  // Looks up TMDB ids for shows imported without one (e.g. via TVmaze), so they get recommendations and season checks.
  const rematch = async () => {
    const missing = shows.filter(s => !s.tmdbId && s.imdbId)
    const genreMap = tmdb && await probeTmdb(tmdb)
    if (!tmdb || !genreMap || !missing.length) return { found: 0, of: missing.length }
    const got = new Map((await pool(missing, 4, s => enrichShow(s, { tmdb, genreMap, region }))).filter(s => s.tmdbId).map(s => [s.id, s]))
    if (got.size) setLocalLib(l => { const base = l ?? siteLib; return base && { ...base, shows: base.shows.map(s => { const g = got.get(s.id); return g ? { ...g, yourRating: s.yourRating, vote: s.vote, progress: s.progress } : s }) } }) // keep votes and ratings changed while TMDB answered
    return { found: got.size, of: missing.length }
  }
  const watched = async (r: Rec) => {
    let s = recToShow(r)
    if (tmdb) try { const d = await tmdbDetails(tmdb, r.tmdbId, s, (await probeTmdb(tmdb)) ?? {}, region); s = { ...d, id: d.imdbId ?? d.id } } catch { /* keep the basic copy */ }
    addShow(s)
  }

  const mine = useMemo(() => new Set(settings.services ?? []), [settings.services])
  const mineOn = onMine && mine.size > 0
  const onSvc = (p?: Provider[]) => !!p?.some(x => mine.has(x.name))
  // Services not known for this country yet (e.g. after a country change) don't hide a show you own or saved.
  const maybeOnSvc = (p?: Provider[]) => !p || onSvc(p)
  const infoHere = (id: number) => (recInfo[id]?.r === region ? recInfo[id] : undefined)

  const visible = useMemo(() => {
    const out = shows.filter(s => pass(s, f) && (!mineOn || maybeOnSvc(providersIn(s, region, lib?.region))))
    return out.sort(sort === 'title' ? (a, b) => a.title.localeCompare(b.title) : sort === 'year' ? (a, b) => (b.year ?? 0) - (a.year ?? 0) : sort === 'added' ? (a, b) => (b.addedAt ?? '').localeCompare(a.addedAt ?? '') : (a, b) => score(b) - score(a))
  }, [shows, f, sort, mineOn, mine, region, lib?.region]) // eslint-disable-line react-hooks/exhaustive-deps -- onSvc reads mine

  const allRecs = useMemo(() => {
    const r = recommend(shows, new Set([...dismissed, ...upNext.map(u => u.tmdbId)]))
    if (!aiOrder) return r
    const pos = new Map(aiOrder.map((id, i) => [id, i]))
    return [...r].sort((a, b) => (pos.get(a.tmdbId) ?? 1e3) - (pos.get(b.tmdbId) ?? 1e3))
  }, [shows, dismissed, upNext, aiOrder])
  // shortcut: the deck only shows picks with known services, fetched for the top 60; widen the window if the filtered deck runs dry.
  const recs = useMemo(() => (mineOn ? allRecs.filter(r => onSvc(infoHere(r.tmdbId)?.p)) : allRecs), [allRecs, mineOn, mine, recInfo, region]) // eslint-disable-line react-hooks/exhaustive-deps

  // Status, seasons and services for Up next and the top picks; the top 60 when filtering by service, so the deck has enough to show.
  const infoIds = [...new Set([...upNext, ...allRecs.slice(0, mineOn ? 60 : 10)].map(r => r.tmdbId))].join()
  useEffect(() => {
    if (!tmdb || !infoReady) return
    const now = Date.now(), ids = infoIds.split(',').filter(Boolean).map(Number).filter(id => { const i = recInfo[id]; return !i || i.r !== region || now - i.at > WEEK })
    if (!ids.length) return
    let live = true
    pool(ids, 4, id => tmdb(`/tv/${id}?append_to_response=watch/providers`).then(d => [id, recInfoOf(d, region)] as const, () => null))
      .then(rs => { if (live) setRecInfo(m => Object.fromEntries([...Object.entries(m).filter(([, v]) => now - v.at < WEEK), ...rs.filter(r => r !== null)])) })
    return () => { live = false }
  }, [tmdb, infoReady, infoIds, region]) // eslint-disable-line react-hooks/exhaustive-deps -- recInfo is written here

  // Once a day per show, ask TMDB for its next season. Runs in the background; failures just retry tomorrow's check.
  useEffect(() => {
    if (!tmdb || !seasonsReady) return
    const ids = due(shows, seasonMap)
    if (!ids.length) return
    let live = true
    pool(ids, 4, id => tmdb(`/tv/${id}`).then(d => [id, seasonInfo(d)] as const, () => null))
      .then(rs => { if (live) setSeasonMap(m => ({ ...m, ...Object.fromEntries(rs.filter(r => r !== null)) })) })
    return () => { live = false }
  }, [tmdb, shows, seasonsReady, wake, day]) // eslint-disable-line react-hooks/exhaustive-deps -- seasonMap is written here; re-running on it would loop
  const fresh = useMemo(() => newSeasons(shows, seasonMap, seasonHidden, new Date(), visits.prev), [shows, seasonMap, seasonHidden, visits.prev, day]) // eslint-disable-line react-hooks/exhaustive-deps -- day re-runs it at midnight
  // Aired since your last visit: the catch-up for days the app was closed.
  const away = visits.prev ? fresh.filter(x => x.days < 0 && x.air >= visits.prev!) : []
  const now = fresh.filter(x => !away.includes(x))
  const later = useMemo(() => newSeasons(shows, seasonMap, seasonHidden, new Date(), undefined, true).filter(x => !fresh.some(y => y.show.id === x.show.id)), [shows, seasonMap, seasonHidden, fresh, day]) // eslint-disable-line react-hooks/exhaustive-deps -- day re-runs it at midnight
  // Next episodes of shows you're on, minus shows already in the season lists above.
  const week = useMemo(() => thisWeek(shows, seasonMap, new Date()).filter(x => !fresh.some(y => y.show.id === x.show.id)), [shows, seasonMap, fresh, day]) // eslint-disable-line react-hooks/exhaustive-deps -- day re-runs it at midnight
  // Continue watching: in-flight progress with something to watch now (a backlog or an episode that already aired), most overdue first. day re-runs it at midnight.
  const cont = useMemo(() => inProgress(shows, seasonMap), [shows, seasonMap, day]) // eslint-disable-line react-hooks/exhaustive-deps -- day re-runs it at midnight
  const weekTiles: Tile[] = week.map(x => ({ key: x.show.id, title: x.show.title, poster: x.show.poster, sub: episodeLabel(x, providersIn(x.show, region, lib?.region)?.[0]?.name) }))
  const seasonTiles = (xs: typeof fresh): Tile[] => xs.map(x => ({ key: x.show.id, title: x.show.title, poster: x.show.poster, sub: seasonLabel(x, providersIn(x.show, region, lib?.region)?.[0]?.name) }))

  const byId = useMemo(() => new Map(shows.map(s => [s.id, s])), [shows])
  // A linked show that isn't in this library (another profile's link, or removed): drop it once the library has loaded.
  useEffect(() => { if (!loading && libReady && open?.kind === 'show' && !byId.has(open.id)) setOpen(null) }, [loading, libReady, open, byId])
  // Managing profiles is the owner's; a link can't open it for anyone else.
  useEffect(() => { if (open?.kind === 'addProfile' && !me?.owner) setOpen(null) }, [open, me])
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

  const deckActions = useRef<{ keep: (r: Rec) => void; skip: (r: Rec) => void }>(undefined)
  const save = (r: Rec) => setUpNext(u => [r, ...u.filter(x => x.tmdbId !== r.tmdbId)])
  const dismiss = (r: Rec) => setDismissed(d => [...new Set([...d, r.tmdbId])])
  const close = useCallback(() => setOpen(null), [])

  async function runAi(e?: React.FormEvent, ask = aiAsk) {
    e?.preventDefault()
    setAiAsk(ask); setAiState({ busy: true })
    try {
      const top = (mineOn ? recs : allRecs).slice(0, 40)
      const liked = [...shows].filter(s => s.vote !== -1).sort((a, b) => (b.vote ?? 0) - (a.vote ?? 0) || score(b) - score(a)).map(s => s.yourRating ? `${s.title} (${s.yourRating}/10)` : s.vote === 1 ? `${s.title} (loved)` : s.title)
      const picks = await rerank(settings.ai, ask, liked, top.map(r => ({ id: r.tmdbId, title: r.title, genres: r.genres, year: r.year })))
      setAiOrder(picks.map(p => p.id)); setAiWhy(Object.fromEntries(picks.map(p => [p.id, p.why]))); setAiState({})
    } catch (err) { setAiState({ err: `Couldn't re-rank with AI right now (${(err as Error).message}). Your normal picks are still here; try again or change the provider in Settings.` }) }
  }

  const topGenres = useMemo(() => {
    const c = new Map<string, number>(); for (const s of shows) for (const g of s.genres) c.set(g, (c.get(g) ?? 0) + 1)
    return [...c].sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0])
  }, [shows])

  const libTiles: Tile[] = visible.map(s => ({ key: s.id, title: s.title, year: s.year, poster: s.poster, rating: s.imdbRating ?? s.tmdbRating, mine: s.yourRating, sub: s.progress && progressLabel(s.progress), done: s.progress?.[2] ? s.progress[1] / s.progress[2] : undefined, badge: s.kind === 'mini' ? 'Mini' : s.kind === 'special' ? 'Special' : undefined }))
  const upTiles: Tile[] = upNext.filter(r => !mineOn || maybeOnSvc(infoHere(r.tmdbId)?.p)).map(r => ({ key: String(r.tmdbId), title: r.title, year: r.year, poster: r.poster, rating: r.rating, sub: [infoHere(r.tmdbId)?.p.find(p => mine.has(p.name))?.name, infoHere(r.tmdbId)?.st === 'Canceled' && 'Canceled'].filter(Boolean).join(' · ') || undefined }))
  const openShow = open?.kind === 'show' ? byId.get(open.id) : undefined
  const openRec = open?.kind === 'rec' ? open : open?.kind === 'recId' ? (() => {
    const u = upNext.find(x => x.tmdbId === open.id); if (u) return { rec: u, from: 'upnext' as const }
    const r = allRecs.find(x => x.tmdbId === open.id); return r && { rec: r, from: 'deck' as const }
  })() : undefined
  // Each view gets its own title, so tabs, history and screen readers can tell them apart.
  useEffect(() => {
    const names: Record<Tab, string> = { library: 'Library', seasons: 'On air', foryou: 'For you', upnext: 'Watchlist' }
    const panel: Record<string, string> = { settings: 'Settings', import: 'Import', add: 'Add a show', addProfile: 'Manage profiles', editProfile: 'Edit profile' }
    const sheet = openShow?.title ?? openRec?.rec.title ?? (open && panel[open.kind])
    document.title = [sheet, lib ? names[tab] : undefined, 'WatchNexta'].filter(Boolean).join(' · ')
  })
  // A linked pick that's no longer in Up next or the deck: drop it once the library and Up next have loaded.
  useEffect(() => { if (open?.kind === 'recId' && !loading && libReady && upReady && !openRec) setOpen(null) }, [open, openRec, loading, libReady, upReady])
  const openNew = [...fresh, ...later].find(x => x.show.id === openShow?.id) // Coming later cards get Skip too
  // Saved providers may be for another country; tag them so Detail refetches for this one.
  const ownedIds = useMemo(() => new Set([...shows.map(s => s.tmdbId), ...dismissed]), [shows, dismissed])
  const moreLike = openShow?.recs?.filter(c => !ownedIds.has(c.tmdbId) && (!openShow.genres.length || c.genres.some(g => openShow.genres.includes(g)))).slice(0, 12)
  const openCandidate = (c: Candidate) => setOpen({ kind: 'rec', rec: upNext.find(u => u.tmdbId === c.tmdbId) ?? { ...c, score: 0, because: openShow ? [{ title: openShow.title }] : [] }, from: upNext.some(u => u.tmdbId === c.tmdbId) ? 'upnext' : 'deck' })
  const vote = (v: 1 | -1) => openShow && saveShows(cur => cur.map(s => (s.id === openShow.id ? { ...s, vote: s.vote === v ? undefined : v } : s)))
  const trackShow = (show: Show, p?: Progress, quiet?: boolean) => {
    const id = show.id, was = show.progress, put = (v?: Progress) => saveShows(cur => cur.map(s => (s.id === id ? { ...s, progress: v } : s)))
    put(p)
    if (!quiet) notify(`${show.title}: ${p ? progressLabel(p) : 'progress cleared'}`, () => put(was))
  }
  const track = (p?: Progress, quiet?: boolean) => { if (openShow) trackShow(openShow, p, quiet) }
  const rate = (r?: number) => openShow && saveShows(cur => cur.map(s => (s.id === openShow.id ? { ...s, yourRating: r } : s)))
  const servicesChip = mine.size > 0 && (
    <button onClick={() => setOnMine(m => !m)} aria-pressed={onMine} className="chip bg-ink-2/70">On my services</button>
  )
  const openShowHere = useMemo(() => openShow && { ...openShow, providers: providersIn(openShow, region, lib?.region), providersRegion: providersIn(openShow, region, lib?.region) ? region : undefined }, [openShow, region, lib?.region])

  const tabs: [Tab, string, number?][] = [['library', 'Library', shows.length], ['seasons', 'On air', fresh.length], ['foryou', 'For you'], ['upnext', 'Watchlist', upNext.length]]
  // Thumb outline; flipped for thumbs-down.
  const thumb = (down?: boolean) => <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={down ? 'rotate-180' : undefined}><path d="M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" /></svg>
  const icon = (d: string) => <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>

  return (
    <>
      <a href="#main" onClick={e => { e.preventDefault(); document.getElementById('main')?.focus() }} className="sr-only z-50 rounded-full amb-bg px-4 py-2 text-sm font-medium text-ink focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:px-4 focus:py-2">Skip to content</a>
      <Ambient image={small(focused?.backdrop ?? focused?.poster)} title={focused?.title} />

      <header className="sticky top-0 z-30 border-b border-line/50 bg-ink/40 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-6 px-4 md:px-8">
          <a href="/" className="-mx-2 flex min-h-11 items-center gap-2.5 px-2" aria-label="WatchNexta home">
            <svg aria-hidden width="28" height="28" viewBox="0 0 32 32" className="shrink-0">
              {/* Same mark as favicon.svg; the front arrow takes the focused show's accent. */}
              <rect x=".75" y=".75" width="30.5" height="30.5" rx="7.25" strokeWidth="1.5" className="fill-ink stroke-paper/15" />
              <path d="M7 10 16.5 16 7 22Z" strokeWidth="2.4" strokeLinejoin="round" className="fill-paper/40 stroke-paper/40" />
              <path d="M14 10 24.5 16 14 22Z" strokeWidth="2.4" strokeLinejoin="round" className="fill-cue stroke-cue transition-[fill,stroke] duration-700" />
            </svg>
            <span className="display text-2xl" style={{ fontVariationSettings: '"wdth" 100, "opsz" 24' }}>WatchNexta</span>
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
            {me ? (
              <div className="relative">
                <button ref={menuBtn} popoverTarget="profile-menu" aria-haspopup="menu" onPointerDown={() => { byPointer.current = true }}
                  onKeyDown={e => { if (e.key === 'ArrowDown' && menuRef.current?.matches(':popover-open')) { e.preventDefault(); menuRef.current.querySelector<HTMLElement>('button')?.focus() } }}
                  style={{ anchorName: '--profile' } as React.CSSProperties} className="flex min-h-11 items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm text-paper/85 hover:bg-paper/10 hover:text-paper">
                  <Avatar seed={me.avatar} size={34} /><span className="hidden max-w-[8rem] truncate sm:inline">{me.name}</span>
                </button>
                {/* Popover: top layer, light dismiss and Escape built in, focus goes back to the avatar button on close. */}
                <div ref={menuRef} id="profile-menu" popover="auto" role={FOCUSGROUP ? undefined : 'menu'} aria-label="Profile" {...{ focusgroup: 'menu nomemory' }}
                  onKeyDown={e => {
                    if (FOCUSGROUP) { if (e.key === 'Tab') e.currentTarget.hidePopover(); return } // the browser moves focus and sets the roles
                    const items = [...e.currentTarget.querySelectorAll<HTMLElement>('button')], i = items.indexOf(document.activeElement as HTMLElement)
                    const to = ({ ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 } as Record<string, number>)[e.key]
                    if (to !== undefined) { e.preventDefault(); items[(to + items.length) % items.length]?.focus() }
                    if (e.key === 'Tab') e.currentTarget.hidePopover()
                  }}
                  className="fixed inset-auto m-0 w-52 overflow-hidden rounded-2xl border-0 bg-ink-2/95 p-1.5 text-paper shadow-2xl ring-1 ring-line backdrop-blur-xl">
                  <p className="truncate px-3 py-2 text-xs text-dim">Signed in as {me.name}</p>
                  {[['Edit profile', () => setOpen({ kind: 'editProfile' })], ['Settings', () => setOpen({ kind: 'settings' })], ...(me.owner ? [['Manage profiles', () => setOpen({ kind: 'addProfile' })]] : []), ['Change profile', changeProfile]].map(([label, go]) => (
                    <button key={label as string} role={FOCUSGROUP ? undefined : 'menuitem'} tabIndex={-1} onClick={() => { menuRef.current?.hidePopover(); (go as () => void)() }} className="block min-h-11 w-full rounded-xl px-3 text-left text-sm hover:bg-paper/10 focus-visible:bg-paper/10">{label as string}</button>
                  ))}
                </div>
              </div>
            ) : <button onClick={() => setOpen({ kind: 'settings' })} aria-label="Settings" className="grid size-11 place-items-center rounded-full text-paper/80 hover:bg-paper/10 hover:text-paper"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg></button>}
          </div>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="mx-auto max-w-[1400px] outline-none px-4 pb-32 md:px-8">
        {loading || !libReady || !settingsReady ? <Loading label="Loading your library…" /> : !lib ? (
          <section className="mx-auto grid min-h-[80dvh] max-w-5xl items-center gap-10 py-10 md:grid-cols-[1.1fr_1fr]">
            <div>
              <p className="eyebrow mb-5">Your next series, from your own history</p>
              <h1 className="display text-[clamp(3.5rem,11vw,8.5rem)]">What you watched<br />picks <span className="amb-text">what's next</span></h1>
              <p className="mt-6 max-w-md text-lg text-paper/70">Import your IMDb history to see your taste laid out, then swipe through series picked from the shows you already love.</p>
            </div>
            <div className="rounded-card bg-ink-2/80 ring-1 ring-line backdrop-blur-xl"><ImportPanel tmdb={tmdb} region={region} onDone={l => setLocalLib(l)} /></div>
          </section>
        ) : tab === 'library' ? (
          <>
            <section className="pb-8 pt-10 md:pb-6 md:pt-10">
              <p className="eyebrow mb-4">Your library</p>
              <h1 className="display max-w-5xl text-[clamp(3rem,9vw,4.5rem)]">
                <span className="num amb-text" style={{ fontFamily: 'inherit' }}>{shows.length}</span> series.{' '}
                {topGenres.length > 0 && <span className="text-paper/65">Mostly {topGenres.slice(0, -1).join(', ')}{topGenres.length > 1 ? ' & ' : ''}{topGenres.at(-1)}</span>}
              </h1>
            </section>
            <ContinueRow items={cont} onOpen={id => setOpen({ kind: 'show', id })} onWatched={x => trackShow(x.show, x.next)} onFocus={onFocus} />
            <div className="mb-6 rounded-card bg-ink-2/55 px-5 py-3 ring-1 ring-line backdrop-blur-xl md:px-8 md:py-4">
              <TasteDNA shows={shows} f={f} set={setF} shown={visible.length} />
            </div>
            <div className="mb-6 flex flex-wrap items-center gap-3">
              <input value={f.q} onChange={e => setF({ ...f, q: e.target.value })} placeholder="Find a title…" aria-label="Find a title"
                className="field flex-1 bg-ink-2/70 backdrop-blur sm:max-w-xs" />
              <div className="flex rounded-full bg-ink-2/70 p-1 ring-1 ring-line" role="group" aria-label="Sort">
                {(Object.keys(SORTS) as (keyof typeof SORTS)[]).map(k => (
                  <button key={k} onClick={() => setSort(k)} aria-pressed={sort === k} className="chip ring-0">{k === 'added' ? <><span className="sm:hidden">Added</span><span className="hidden sm:inline">{SORTS[k]}</span></> : SORTS[k]}</button>
                ))}
              </div>
              {servicesChip}
            </div>
            <PosterGrid tiles={libTiles} onFocus={onFocus} onOpen={id => setOpen({ kind: 'show', id })}
              empty={<p className="py-20 text-center text-dim">No shows match these filters. <button className="link amb-text" onClick={() => setF(NO_FILTERS)}>Reset filters</button></p>} />
          </>
        ) : tab === 'seasons' ? (
          <section className="pt-10">
            <p className="eyebrow mb-4">On air</p>
            <h1 className="display mb-10 text-[clamp(3rem,9vw,4.5rem)]">What's <span className="amb-text">new</span></h1>
            {away.length > 0 && <>
              <h2 className="eyebrow mb-4">While you were away <span className="text-dim">· since {new Date(visits.prev + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span></h2>
              <div className="mb-12"><PosterGrid tiles={seasonTiles(away)} onFocus={onFocus} onOpen={id => setOpen({ kind: 'show', id })} /></div>
              {now.length > 0 && <h2 className="eyebrow mb-4">Around now</h2>}
            </>}
            <PosterGrid tiles={seasonTiles(now)} onFocus={onFocus} onOpen={id => setOpen({ kind: 'show', id })}
              empty={away.length > 0 ? null : <p className="py-20 text-center text-dim">No new seasons from your library in the past or next two weeks.{!tmdb && ' Season dates need TMDB.'}</p>} />
            {week.length > 0 && <>
              <h2 className="eyebrow mb-4 mt-12">This week <span className="text-dim">· new episodes</span></h2>
              <PosterGrid tiles={weekTiles} onFocus={onFocus} onOpen={id => setOpen({ kind: 'show', id })} />
            </>}
            {later.length > 0 && <>
              <h2 className="eyebrow mb-4 mt-12">Coming later</h2>
              <PosterGrid tiles={seasonTiles(later)} onFocus={onFocus} onOpen={id => setOpen({ kind: 'show', id })} />
            </>}
          </section>
        ) : tab === 'foryou' ? (
          <section className="grid gap-6 md:grid-cols-[1fr_minmax(0,28rem)] pt-6 md:gap-16 md:pt-10">
            <div className="md:sticky md:top-28 md:self-start">
              <p className="eyebrow mb-4">For you</p>
              <h1 className="display text-[clamp(3rem,9vw,4.5rem)]">Your next<br className="hidden md:block" /> <span className="amb-text">binge</span></h1>
              <p className="mt-5 hidden max-w-sm text-paper/70 md:block">Picked from what people who watched your shows went on to watch. Swipe right to add to your watchlist, left to skip.</p>
              {servicesChip && <div className="mt-5">{servicesChip}</div>}
              {!recs.length && !tmdb && <p className="mt-4 max-w-sm text-sm text-cue">{import.meta.env.PROD ? "Recommendations can't load right now. Try again in a little while." : 'Recommendations need TMDB. Add a free read access token in Settings, then re-import.'}</p>}
              {settings.ai.preset && (
                <form onSubmit={runAi} className="mt-8 max-w-sm space-y-3">
                  <label className="eyebrow block" htmlFor="ai">Ask AI for something specific</label>
                  <div className="flex gap-2">
                    <input id="ai" value={aiAsk} onChange={e => setAiAsk(e.target.value)} placeholder="Short, funny, like Gullak" className="field flex-1 bg-ink-2/70" />
                    <button disabled={aiState.busy} className="btn btn-main">{aiState.busy ? 'Thinking…' : 'Re-rank'}</button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {MOODS.map(m => <button key={m} type="button" disabled={aiState.busy} onClick={() => runAi(undefined, m)} className="chip">{m}</button>)}
                  </div>
                  {aiOrder && <button type="button" onClick={() => { setAiOrder(null); setAiWhy({}) }} className="link text-sm text-dim hover:text-paper">Back to the standard order</button>}
                  {aiState.err && <p role="alert" className="text-sm text-cut">{aiState.err}</p>}
                </form>
              )}
            </div>
            <ForYouDeck key={String(mineOn)} recs={recs} why={aiWhy} info={recInfo} mine={mineOn ? mine : undefined} actions={deckActions} onSave={save} onDismiss={dismiss} onOpen={r => setOpen({ kind: 'rec', rec: r, from: 'deck' })}
              onUndo={(r, saved) => saved ? setUpNext(u => u.filter(x => x.tmdbId !== r.tmdbId)) : setDismissed(d => d.filter(id => id !== r.tmdbId))} />
          </section>
        ) : (
          <section className="pt-10">
            <p className="eyebrow mb-4">Watchlist</p>
            <h1 className="display mb-10 text-[clamp(3rem,9vw,4.5rem)]">Saved for <span className="amb-text">later.</span></h1>
            {servicesChip && <div className="-mt-4 mb-6">{servicesChip}</div>}
            <PosterGrid tiles={upTiles} onFocus={onFocus} onOpen={k => { const r = upNext.find(u => String(u.tmdbId) === k); if (r) setOpen({ kind: 'rec', rec: r, from: 'upnext' }) }}
              empty={<p className="py-20 text-center text-dim">Nothing saved yet. <button className="link amb-text" onClick={() => setTab('foryou')}>Swipe through your picks</button></p>} />
          </section>
        )}
      </main>

      {lib && (
        <nav className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 flex rounded-full bg-ink-2/80 p-1.5 shadow-2xl ring-1 ring-line backdrop-blur-xl md:hidden" aria-label="Sections">
          {tabs.map(([t, label, n]) => (
            <button key={t} onClick={() => setTab(t)} aria-current={tab === t ? 'page' : undefined} className={`relative min-h-12 flex-1 rounded-full text-sm font-medium ${tab === t ? 'text-ink' : 'text-paper/70'}`}>
              {tab === t && <motion.span layoutId="mtab" className="absolute inset-0 rounded-full amb-bg" transition={{ type: 'spring', damping: 30, stiffness: 400 }} />}
              <span className="relative">{label} {n !== undefined && <span className="num text-xs opacity-60 max-[380px]:hidden">{n}</span>}</span>
            </button>
          ))}
        </nav>
      )}

      <Sheet open={!!openShow} onClose={close} label={openShow?.title ?? 'Show'} wide>
        {openShowHere && <Detail services={settings.services} show={openShowHere} tmdb={tmdb} region={region} more={moreLike} onMore={openCandidate} actions={<div className="space-y-4">
          <ProgressPanel upTo={openNew && openNew.n - 1} tmdbId={openShow?.tmdbId} tmdb={tmdb} value={openShow?.progress} onChange={track} ended={openShow?.status === 'Ended' || openShow?.status === 'Canceled' || openShow?.kind !== 'series'} />
          {openNew && openNew.days > 0 && <div className="flex flex-wrap items-center gap-3">
            <button onClick={() => { const key = `${openNew.show.tmdbId}:${openNew.n}`; setSeasonHidden(h => [...h, key]); notify(`Skipped: ${openNew.show.title} S${openNew.n}`, () => setSeasonHidden(h => h.filter(x => x !== key))); close() }} className="btn btn-2">
              Skip S{openNew.n}
            </button>
            <span className="text-sm text-dim">Removes it from On air until S{openNew.n + 1}.</span>
          </div>}
        </div>} rate={<div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="How did you feel about it?">
            <button onClick={() => vote(1)} aria-pressed={openShow?.vote === 1} className="chip">
              {thumb()} Loved it</button>
            <button onClick={() => vote(-1)} aria-pressed={openShow?.vote === -1} className="chip">
              {thumb(true)} Not for me</button>
            <span className="text-sm text-dim">{openShow?.vote === 1 ? 'Counts double for your picks.' : openShow?.vote === -1 ? 'Its picks are pushed down; no new-season alerts.' : 'Loved counts double for picks. Not for me hides its picks and season alerts.'}</span>
          </div>
          {/* Ten segments that fill up to your rating; native radios underneath give arrow keys and screen-reader support for free. */}
          <fieldset className="space-y-2">
            <legend className="flex w-full max-w-md items-baseline justify-between gap-3 text-sm text-paper/80">
              <span className="eyebrow">Your rating <span className="num text-mine">{openShow?.yourRating != null ? `${openShow.yourRating}/10` : ''}</span></span>
              {openShow?.yourRating != null && <button type="button" onClick={() => rate(undefined)} className="link min-h-11 px-1 text-sm text-dim hover:text-paper">Clear rating</button>}
            </legend>
            <div className="flex max-w-md gap-px">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => {
                const on = (openShow?.yourRating ?? 0) >= n
                return (
                  <label key={n} className={`num grid min-h-11 flex-1 cursor-pointer place-items-center rounded-none text-xs transition first:rounded-l-full last:rounded-r-full has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-cue ${on ? 'bg-mine font-medium text-ink' : 'bg-paper/8 text-paper/60 hover:bg-paper/15 hover:text-paper'}`}>
                    <input type="radio" name="your-rating" value={n} checked={openShow?.yourRating === n} onChange={() => rate(n)} aria-label={`${n} out of 10`} className="sr-only" />{n}
                  </label>
                )
              })}
            </div>
          </fieldset>
        </div>} footer={<div className="flex flex-wrap gap-6">
          <button onClick={() => { const show = openShow!, at = shows.indexOf(show); notify(`Removed ${show.title}`, () => saveShows(cur => cur.toSpliced(at, 0, show))); saveShows(cur => cur.filter(s => s.id !== openShowHere.id)); close() }} className="link text-sm text-dim hover:text-cut">Remove from library</button>
        </div>} />}
      </Sheet>

      <Sheet open={!!openRec} onClose={close} label={openRec?.rec.title ?? 'Show'} wide>
        {openRec && <Detail services={settings.services} show={recToShow(openRec.rec)} tmdb={tmdb} region={region} why={openRec.from === 'deck' ? aiWhy[openRec.rec.tmdbId] : undefined} actions={
          <div className="flex flex-wrap gap-3">
            {openRec.from === 'deck' ? <>
              <button onClick={() => { (deckActions.current?.keep ?? save)(openRec.rec); close() }} className="btn btn-main">Add to watchlist</button>
              <button onClick={() => { (deckActions.current?.skip ?? dismiss)(openRec.rec); close() }} className="btn btn-2">Not for me</button>
            </> : <>
              <button onClick={() => { watched(openRec.rec); close() }} className="btn btn-main">Watched it: add to library</button>
              <button onClick={() => { const r = openRec.rec, at = upNext.findIndex(x => x.tmdbId === r.tmdbId); setUpNext(u => u.filter(x => x.tmdbId !== r.tmdbId)); notify(`Removed ${r.title} from your watchlist`, () => setUpNext(u => (u.some(x => x.tmdbId === r.tmdbId) ? u : u.toSpliced(Math.max(0, at), 0, r)))); close() }} className="btn btn-2">Remove from watchlist</button>
            </>}
          </div>
        } />}
      </Sheet>

      {/* An open sheet is a modal <dialog>: everything outside it is inert, so the toast renders inside it. */}
      {createPortal(
      <AnimatePresence>
        {toast && (
          <motion.div key={toast.at} role="status" onPointerEnter={() => setHold(true)} onPointerLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }}
            className="fixed inset-x-3 bottom-24 z-50 mx-auto flex max-w-sm items-center gap-4 rounded-full bg-ink-2/95 py-2 pl-5 pr-2 text-sm text-paper shadow-2xl ring-1 ring-line backdrop-blur-xl md:bottom-8">
            <span className="min-w-0 flex-1 truncate">{toast.text}</span>
            <button onClick={() => { toast.undo(); setToast(null) }} className="btn btn-main">Undo</button>
          </motion.div>
        )}
      </AnimatePresence>,
        (open && document.querySelector<HTMLElement>('dialog[open]')) || document.body)}

      <Sheet open={open?.kind === 'import'} onClose={close} label="Import">
        <ImportPanel tmdb={tmdb} region={region} onDone={l => { importLib(l); close(); setTab('library') }} />
      </Sheet>
      <Sheet open={open?.kind === 'add'} onClose={close} label="Add a show">
        <AddShow tmdb={tmdb} region={region} owned={new Set(shows.flatMap(s => [s.id, `tmdb:${s.tmdbId}`]))} onAdd={s => { addShow(s); setFocus(s.id); close(); setTab('library') }} />
      </Sheet>
      <Sheet open={open?.kind === 'addProfile'} onClose={() => { close(); setAdded('') }} label="Manage profiles">
        <div className="px-5 pb-10 pt-5 md:px-8">
          {added ? <div className="space-y-4"><h2 className="display text-4xl">Added {added}</h2><p className="text-sm text-dim">They can pick their profile from Change profile and open it with their PIN.</p></div>
            : <ProfileForm onDone={p => setAdded(p.name)} />}
          <hr className="my-10 border-line" />
          <ResetPin />
        </div>
      </Sheet>
      {me && <Sheet open={open?.kind === 'editProfile'} onClose={close} label="Edit profile">
        {/* Reload (without the sheet in the URL) so the header, picker and menu all pick up the new name and avatar. */}
        <div className="px-5 pb-10 pt-5 md:px-8"><ProfileForm key={me.id + me.avatar} edit={me} onDone={() => { history.replaceState(null, '', location.href.replace('/~editProfile', '')); location.reload() }} /></div>
      </Sheet>}
      <Sheet open={open?.kind === 'settings'} onClose={close} label="Settings">
        <SettingsPanel owner={!me || !!me.owner} providerNames={[...new Set([...shows.flatMap(s => providersIn(s, region, lib?.region) ?? []), ...Object.values(recInfo).filter(i => i.r === region).flatMap(i => i.p)].map(p => p.name))].sort()} s={{ ...settings, region }} set={setSettings} hasProxy={hasProxy} local={!!localLib} onRematch={tmdb ? rematch : undefined}
          onResetDismissed={() => { const n = dismissed.length; setDismissed([]); return n }} onClear={() => { setLocalLib(null); close() }}
          onExport={() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(lib, null, 1)], { type: 'application/json' })); a.download = 'watchnexta-library.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000) }} />
      </Sheet>
    </>
  )
}
