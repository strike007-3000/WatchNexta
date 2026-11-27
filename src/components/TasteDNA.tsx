import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useId, useMemo, useState } from 'react'
import type { Show } from '../lib/types'

export interface Filters { ratings: number[]; genres: string[]; decades: [number, number] | null; q: string; genreMode: 'all' | 'any' }
export const NO_FILTERS: Filters = { ratings: [], genres: [], decades: null, q: '', genreMode: 'all' }

export const bucket = (s: Show) => { const r = s.yourRating ?? s.imdbRating ?? s.tmdbRating; return r ? Math.min(10, Math.max(1, Math.round(r))) : 0 }
const decade = (s: Show) => (s.year ? Math.floor(s.year / 10) * 10 : 0)

/** Does a show pass every filter except `skip`? Lets each control show live counts for its own options. */
export function pass(s: Show, f: Filters, skip?: keyof Filters) {
  if (skip !== 'ratings' && f.ratings.length && !f.ratings.includes(bucket(s))) return false
  if (skip !== 'genres' && f.genres.length && !f.genres[f.genreMode === 'any' ? 'some' : 'every'](g => s.genres.includes(g))) return false
  if (skip !== 'decades' && f.decades && (decade(s) < f.decades[0] || decade(s) > f.decades[1])) return false
  if (skip !== 'q' && f.q && !s.title.toLowerCase().includes(f.q.toLowerCase())) return false
  return true
}

const toggle = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter(y => y !== x) : [...xs, x])

export function TasteDNA({ shows, f, set, shown }: { shows: Show[]; f: Filters; set: (f: Filters) => void; shown: number }) {
  const hist = useMemo(() => {
    const h = Array(11).fill(0)
    for (const s of shows) if (pass(s, f, 'ratings')) h[bucket(s)]++
    return h
  }, [shows, f])
  const max = Math.max(1, ...hist.slice(1))
  const rated = shows.filter(s => s.yourRating).length

  const genres = useMemo(() => {
    const all = new Map<string, number>()
    for (const s of shows) for (const g of s.genres) all.set(g, 0)
    for (const s of shows) if (pass(s, f, 'genres')) for (const g of s.genres) all.set(g, all.get(g)! + 1)
    return [...all].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [shows, f])

  const decades = useMemo(() => [...new Set(shows.map(decade).filter(Boolean))].sort(), [shows])
  const [lo, hi] = f.decades ?? [decades[0], decades.at(-1)!]
  const di = (d: number) => Math.max(0, decades.indexOf(d))
  const setDec = (a: number, b: number) => set({ ...f, decades: a === decades[0] && b === decades.at(-1) ? null : [a, b] })
  const active = f.ratings.length || f.genres.length || f.decades || f.q
  const [open, setOpen] = useState(false)
  const reduce = useReducedMotion()
  const bodyId = useId()
  const rs = [...f.ratings].sort((a, b) => a - b)
  const summary = [f.genres.join(f.genreMode === 'any' ? ' or ' : ', '), rs.length && (rs.length > 1 ? `${rs[0]}–${rs.at(-1)}` : `${rs[0]}`), f.decades && `${lo}s–${hi}s`, f.q && `“${f.q}”`].filter(Boolean)

  return (
    <section aria-label="Taste DNA filters">
      <div className="flex items-center gap-2">
      <button onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls={bodyId} className="flex min-h-10 min-w-0 flex-1 items-center gap-3 text-left">
        <span className="eyebrow shrink-0">Filters</span>
        <span className="min-w-0 flex-1 truncate text-sm text-paper/80">
          {active ? <>{summary.join(' · ')}{summary.length ? ' · ' : ''}<span className="num text-paper">{shown}</span> of <span className="num">{shows.length}</span></> : <>All <span className="num">{shows.length}</span> shows</>}
        </span>
        {summary.length > 0 && <span className="num grid size-6 shrink-0 place-items-center rounded-full amb-bg text-[11px] text-ink" aria-label={`${summary.length} filters active`}>{summary.length}</span>}
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden><path d="M4 6l4 4 4-4" /></svg>
      </button>
      {active ? <button onClick={() => set({ ...NO_FILTERS, genreMode: f.genreMode })} aria-label="Clear all filters" title="Clear all filters" className="grid size-10 shrink-0 place-items-center rounded-full text-paper/70 hover:bg-paper/10 hover:text-paper">
        <svg width="12" height="12" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M2 2l10 10M12 2L2 12" /></svg>
      </button> : null}
      </div>
      <AnimatePresence initial={false}>
      {open && (
      <motion.div id={bodyId} key="body" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={reduce ? { duration: 0 } : { duration: 0.3, ease: [0.22, 1, 0.36, 1] }} className="overflow-hidden">
      <div className="grid gap-6 pt-5 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:gap-10">
      <div>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="eyebrow">{rated ? 'Your ratings + IMDb' : 'IMDb rating'} · tap to filter</h2>
          {f.ratings.length > 0 && <button className="eyebrow amb-text hover:underline" onClick={() => set({ ...f, ratings: [] })}>Clear</button>}
        </div>
        <div className="flex h-28 items-end gap-1.5" role="group" aria-label="Filter by rating">
          {hist.slice(1).map((n, i) => {
            const r = i + 1, on = f.ratings.includes(r), dim = f.ratings.length > 0 && !on
            return (
              <button key={r} onClick={() => set({ ...f, ratings: toggle(f.ratings, r) })} aria-pressed={on} aria-label={`Rating ${r}: ${n} shows`}
                className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                <span className={`num text-[11px] transition-opacity ${n ? 'opacity-70 group-hover:opacity-100' : 'opacity-0'}`}>{n}</span>
                <motion.span layout className={`w-full rounded-t-md transition-colors ${on ? 'amb-bg' : dim ? 'bg-paper/10' : 'bg-paper/25 group-hover:bg-paper/45'}`}
                  style={{ height: `${Math.max(3, (n / max) * 100)}%` }} transition={{ type: 'spring', damping: 26, stiffness: 300 }} />
                <span className={`num text-xs ${on ? 'amb-text' : 'text-dim'}`}>{r}</span>
              </button>
            )
          })}
        </div>

        {decades.length > 1 && (
          <div className="mt-7">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="eyebrow">Decade</h2>
              <span className="num text-xs amb-text">{lo}s – {hi}s</span>
            </div>
            <div className="relative h-6">
              <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-paper/10" />
              <div className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full amb-bg" style={{ left: `${(di(lo) / (decades.length - 1)) * 100}%`, right: `${100 - (di(hi) / (decades.length - 1)) * 100}%` }} />
              <input type="range" className="range" aria-label="From decade" min={0} max={decades.length - 1} value={di(lo)} onChange={e => setDec(decades[Math.min(+e.target.value, di(hi))], hi)} />
              <input type="range" className="range" aria-label="To decade" min={0} max={decades.length - 1} value={di(hi)} onChange={e => setDec(lo, decades[Math.max(+e.target.value, di(lo))])} />
            </div>
            <div className="mt-1 flex justify-between">{decades.map(d => <span key={d} className="num text-[11px] text-dim">{String(d).slice(2)}s</span>)}</div>
          </div>
        )}
      </div>

      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h2 className="eyebrow">Genres · {f.genreMode === 'any' ? 'any selected can match' : 'all selected must match'}</h2>
            <div className="flex rounded-full bg-paper/[0.06] p-0.5 ring-1 ring-line" role="group" aria-label="Genre match">
              {(['all', 'any'] as const).map(m => (
                <button key={m} onClick={() => set({ ...f, genreMode: m })} aria-pressed={f.genreMode === m} className={`rounded-full min-h-7 px-3 text-xs capitalize transition ${f.genreMode === m ? 'bg-paper text-ink' : 'text-paper/70 hover:text-paper'}`}>{m}</button>
              ))}
            </div>
          </div>
          {active ? <button className="eyebrow amb-text hover:underline" onClick={() => set({ ...NO_FILTERS, genreMode: f.genreMode })}>Reset all</button> : null}
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by genre">
          {genres.map(([g, n]) => {
            const on = f.genres.includes(g)
            return (
              <button key={g} onClick={() => set({ ...f, genres: toggle(f.genres, g) })} aria-pressed={on} disabled={!n && !on}
                className={`flex min-h-9 items-center gap-2 rounded-full border px-3.5 text-sm transition-all disabled:opacity-25 ${on ? 'amb-bg border-transparent text-ink' : 'border-line bg-paper/[0.04] hover:border-paper/30 hover:bg-paper/10'}`}>
                {g}<span className={`num text-[11px] ${on ? 'text-ink/70' : 'text-dim'}`}>{n}</span>
              </button>
            )
          })}
        </div>
        <p className="mt-5 text-sm text-dim" aria-live="polite"><span className="num text-paper">{shown}</span> of <span className="num">{shows.length}</span> shows</p>
      </div>
      </div>
      </motion.div>
      )}
      </AnimatePresence>
    </section>
  )
}
