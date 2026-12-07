import { useEffect, useState } from 'react'
import type { Tmdb } from '../lib/enrich'
import { back, caughtUp, epsOf, finish, jump, left, next, orDefault, type Eps, type Progress } from '../lib/progress'

const date = (d: string) => new Date(d + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

/** "Watched up to" tracker for one library show. Episode counts come from TMDB when there is a token; without it the steps still work, just without season ends. */
export function ProgressPanel({ tmdbId, ended, value: saved, onChange, tmdb, upTo }: { upTo?: number; tmdbId?: number; ended: boolean; value?: Progress; onChange: (p?: Progress, quiet?: boolean) => void; tmdb: Tmdb | null }) {
  const [open, setOpen] = useState(false)
  const [eps, setEps] = useState<Eps>({ counts: {} })
  useEffect(() => {
    setEps({ counts: {} }); setOpen(false)
    if (!tmdb || !tmdbId) return
    let live = true
    tmdb(`/tv/${tmdbId}`).then(d => live && setEps(epsOf(d)), () => {}) // counts are a nicety; stepping works without them
    return () => { live = false }
  }, [tmdb, tmdbId])

  const value = orDefault(saved, eps, upTo)
  if (!value) return (
    <section aria-labelledby="pg" className="space-y-3">
      <h3 id="pg" className="eyebrow">Progress</h3>
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={() => onChange(next([1, 0], eps))} className="btn btn-2">Start watching</button>
        <span className="text-sm text-dim">Track which episode you're on.</span>
      </div>
    </section>
  )

  const [s, e] = value
  const n = eps.counts[s] ?? value[2]
  const done = caughtUp(value, eps)
  const rest = left(value, eps)
  const finished = done && (ended || eps.ended)
  const seasons = Object.keys(eps.counts).map(Number).filter(k => !eps.aired || k <= eps.aired[0] + 1).sort((a, b) => a - b)
  const status = finished ? 'Finished the show' : done ? `All caught up${eps.next ? ` · next episode ${date(eps.next)}` : ''}`
    : rest != null ? (rest === 0 ? 'Season done' : `${rest} left this season`) : ''
  const arrow = (d: string) => <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>

  // Assumed (never confirmed) progress is shown in plain white, not your colour, until you confirm or change it.
  const fill = saved ? 'bg-mine font-medium text-ink' : 'bg-paper/35 text-ink'

  return (
    <section aria-labelledby="pg" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h3 id="pg" className="eyebrow">Progress</h3>
          <p className="text-sm" aria-live="polite"><span className="num font-medium">S{s} · {e ? `E${e}` : 'not started'}{n && e ? <span className="text-dim"> of {n}</span> : null}</span>{status && <span className="text-dim">{' · '}{status}</span>}</p>
          {!saved && <p className="text-sm text-dim">{upTo != null ? `Assumed: seasons 1–${upTo} watched.` : 'Assumed: watched everything aired.'}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {!saved && done && <button onClick={() => onChange(value, true)} className="btn btn-2">That's right</button>}
          {!done && <button onClick={() => onChange(next(value, eps))} className="btn btn-main">Watched {s > 1 && e === 0 ? `S${s} ` : ''}E{e + 1}</button>}
          <button onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls="pg-edit" className="btn btn-ghost">{open ? 'Done' : 'Edit'}</button>
        </div>
      </div>
      {open && <div id="pg-edit" className="space-y-3">
      {seasons.length > 0 && (
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-full ring-1 ring-line" role="group" aria-label="Season">
            <button onClick={() => onChange(jump(s - 1, 0, eps))} disabled={s <= seasons[0]} aria-label="Previous season" className="btn btn-ghost w-11 px-0">{arrow('M10 4l-4 4 4 4')}</button>
            <span className="num min-w-10 text-center text-sm font-medium">S{s}</span>
            <button onClick={() => onChange(jump(s + 1, 0, eps))} disabled={s >= seasons[seasons.length - 1]} aria-label="Next season" className="btn btn-ghost w-11 px-0">{arrow('M6 4l4 4-4 4')}</button>
          </div>
          <span className="text-sm text-dim">Tap the last episode you watched.</span>
        </div>
      )}
      {!seasons.length && !n && (
        // No episode list (no TMDB): step back instead of picking.
        <button onClick={() => onChange(back(value, eps))} className="btn btn-2">Back one episode</button>
      )}
      {n ? (n <= 30 ? (
        // Tap an episode to say you've watched up to it; tap the last watched one again to unwatch it. Same look as the rating scale.
        <div role="group" aria-label={`Episodes in season ${s}`} className="grid max-w-md grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1">
          {Array.from({ length: n }, (_, i) => {
            const k = i + 1, on = k <= e, aired = !eps.aired || s < eps.aired[0] || (s === eps.aired[0] && k <= eps.aired[1])
            return (
              <button key={k} onClick={() => onChange(jump(s, k === e ? k - 1 : k, eps))} disabled={!aired} aria-pressed={on} aria-label={`Episode ${k}${aired ? '' : ', not aired yet'}`}
                className={`num grid min-h-11 place-items-center rounded-md text-xs transition active:scale-95 disabled:opacity-30 ${on ? fill : 'bg-paper/8 text-paper/60 hover:bg-paper/15 hover:text-paper'}`}>{k}</button>
            )
          })}
        </div>
      ) : (
        <input type="range" min={0} max={eps.aired && s === eps.aired[0] ? eps.aired[1] : n} disabled={!!eps.aired && s > eps.aired[0]} value={e} onChange={ev => onChange(jump(s, +ev.target.value, eps))} aria-label={`Last episode watched in season ${s}`} aria-valuetext={e ? `Episode ${e} of ${n}` : 'Not started'} className="w-full max-w-md accent-mine" />
      )) : null}
      {(rest == null || rest > 1) && !done && <button onClick={() => onChange(finish(value, eps))} className="btn btn-2">Finished season</button>}
      </div>}
    </section>
  )
}
