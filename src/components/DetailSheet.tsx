import { useEffect, useState, type ReactNode } from 'react'
import { providersByCountry, statusLabel, tmdbDetails, whereOnMine, type Tmdb } from '../lib/enrich'
import type { Candidate, Provider, Show } from '../lib/types'

const countryName = (c: string) => { try { return new Intl.DisplayNames(undefined, { type: 'region' }).of(c) ?? c } catch { return c } }

const Bar = ({ label, value, accent }: { label: string; value?: number; accent?: boolean }) => (
  <div className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-3">
    <span className="eyebrow">{label}</span>
    <div className="h-2 overflow-hidden rounded-full bg-paper/10">
      <div className={`h-full rounded-full transition-[width] duration-700 ease-out-quint ${accent ? 'amb-bg' : 'bg-paper/60'}`} style={{ width: `${(value ?? 0) * 10}%` }} />
    </div>
    <span className={`num text-right text-sm ${value == null ? 'text-dim' : accent ? 'amb-text' : ''}`}>{value == null ? '–' : value.toFixed(1)}</span>
  </div>
)

/** Everything about one show. Fetches trailer + providers on demand for shows not in the library. */
export function Detail({ show, tmdb, region, why, actions, footer, more, onMore, services = [] }: { services?: string[]; show: Show; tmdb: Tmdb | null; region: string; why?: string; actions?: ReactNode; footer?: ReactNode; more?: Candidate[]; onMore?: (c: Candidate) => void }) {
  const [full, setFull] = useState(show)
  const [play, setPlay] = useState(false)
  const [partial, setPartial] = useState(false) // the full-details fetch failed; what's shown is the saved copy
  const [again, setAgain] = useState(0)
  useEffect(() => {
    setFull(show); setPlay(false); setPartial(false)
    if (!tmdb || !show.tmdbId || (show.providers?.length && show.providersRegion === region && show.status)) return
    let live = true
    tmdbDetails(tmdb, show.tmdbId, show, {}, region).then(d => live && setFull(d), () => live && setPartial(true))
    return () => { live = false }
  }, [show, tmdb, region, again])
  // Every country's services, fetched when the sheet opens (one small call) and never saved: it would bloat the library.
  const [world, setWorld] = useState<Record<string, Provider[]> | null>(null)
  const [country, setCountry] = useState(region)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    setWorld(null); setCountry(region); setFailed(false)
    if (!tmdb || !show.tmdbId) return
    let live = true
    tmdb(`/tv/${show.tmdbId}/watch/providers`).then(d => live && setWorld(providersByCountry(d)), () => live && setFailed(true))
    return () => { live = false }
  }, [show.tmdbId, tmdb, region, retry])
  const s = full
  const here = country === region ? (world?.[region] ?? s.providers) : world?.[country]
  const onMine = world ? Object.entries(whereOnMine(world, services)) : []

  return (
    <article>
      <div className="relative aspect-video w-full overflow-hidden bg-ink">
        {play && s.trailer ? (
          <iframe className="absolute inset-0 h-full w-full" src={`https://www.youtube-nocookie.com/embed/${s.trailer}?autoplay=1&rel=0`} title={`${s.title} trailer`} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
        ) : (
          <>
            {(s.backdrop ?? s.poster) && <img src={s.backdrop ?? s.poster} alt="" width={1280} height={720} fetchPriority="high" className="absolute inset-0 h-full w-full object-cover" />}
            <div className="absolute inset-0 bg-gradient-to-t from-ink-2 via-ink-2/20 to-transparent" />
            {s.trailer && (
              <button onClick={() => setPlay(true)} className="group absolute bottom-5 left-5 flex items-center gap-3 rounded-full bg-paper py-2 pl-2 pr-5 font-medium text-ink shadow-xl transition hover:scale-[1.03] active:scale-95">
                <span className="grid size-9 place-items-center rounded-full amb-bg"><svg width="12" height="14" viewBox="0 0 12 14" fill="currentColor"><path d="M0 0l12 7-12 7z" /></svg></span>
                Play trailer
              </button>
            )}
          </>
        )}
      </div>

      <div className="space-y-7 px-5 pb-10 pt-5 md:px-8">
        <header>
          <p className="eyebrow mb-2">{[s.kind === 'mini' ? 'Mini series' : s.kind === 'special' ? 'TV special' : 'Series', s.year && (s.endYear && s.endYear !== s.year ? `${s.year}–${s.endYear}` : s.year), s.network, s.runtime && `${s.runtime} min`, statusLabel(s.status, s.seasons)].filter(Boolean).join(' · ')}</p>
          <h2 className="display text-5xl md:text-6xl">{s.title}</h2>
          {why && <p className="mt-3 flex gap-2 text-sm amb-text"><span aria-hidden>●</span>{why}</p>}
        </header>

        {partial && <p role="status" className="text-sm text-dim">Some details (trailer, status, seasons) couldn't load. <button onClick={() => setAgain(n => n + 1)} className="amb-text underline underline-offset-2">Try again</button></p>}

        {actions}

        {s.overview && <p className="max-w-prose text-[15px] leading-relaxed text-paper/80">{s.overview}</p>}

        <div className="space-y-3">
          <h3 className="eyebrow">Ratings</h3>
          {s.yourRating != null && <Bar label="You" value={s.yourRating} accent />}
          <Bar label="IMDb" value={s.imdbRating} />
          <Bar label="TMDB" value={s.tmdbRating} />
        </div>

        {s.genres.length > 0 && (
          <div className="flex flex-wrap gap-2">{s.genres.map(g => <span key={g} className="rounded-full border border-line px-3 py-1 text-xs text-paper/75">{g}</span>)}</div>
        )}

        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="eyebrow">Stream in</h3>
            {world && Object.keys(world).length > 0 ? (
              <select value={country} onChange={e => setCountry(e.target.value)} aria-label="Country" className="min-h-9 rounded-full bg-paper/5 px-3 text-sm ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-cue">
                {[...new Set([region, ...Object.keys(world)])].map(c => [c, countryName(c)] as const).sort((a, b) => (a[0] === region ? -1 : b[0] === region ? 1 : a[1].localeCompare(b[1])))
                  .map(([c, n]) => <option key={c} value={c}>{n}{c === region ? ' (you)' : ''}</option>)}
              </select>
            ) : <span className="eyebrow">{region}</span>}
          </div>
          {here?.length ? (
            <ul className="flex flex-wrap gap-3">
              {here.map(p => (
                <li key={p.name} className={`flex items-center gap-2 rounded-xl py-1.5 pl-1.5 pr-3 text-sm ring-1 ${services.includes(p.name) ? 'bg-paper/10 ring-cue' : 'bg-paper/5 ring-line'}`}>
                  <img src={p.logo} alt="" className="size-7 rounded-lg" />{p.name}
                </li>
              ))}
            </ul>
          ) : failed && !here ? (
            <p role="alert" className="text-sm text-dim">Couldn't load where it streams. <button onClick={() => setRetry(r => r + 1)} className="amb-text underline underline-offset-2">Try again</button></p>
          ) : <p className="text-sm text-dim">{tmdb ? 'Not on a subscription service here.' : (import.meta.env.PROD ? "Streaming info isn't available right now." : 'Add a TMDB token in Settings to see where it streams.')}</p>}
          {onMine.length > 0 && (
            <div className="space-y-1 text-sm">
              <p className="eyebrow">On your services</p>
              {onMine.map(([name, cs]) => (
                <p key={name}><span className="font-medium">{name}</span> <span className="text-dim">in {cs.includes(region) ? `${countryName(region)} and ` : ''}{cs.filter(c => c !== region).map(countryName).sort().slice(0, 6).join(', ')}{cs.length > 7 ? ` +${cs.length - 7} more` : ''}</span></p>
              ))}
            </div>
          )}
          {world && <p className="text-xs text-dim">Streaming data from <a className="underline underline-offset-2 hover:text-paper" href="https://www.justwatch.com" target="_blank" rel="noreferrer">JustWatch</a>.</p>}
        </div>

        <div className="flex gap-4 text-sm text-dim">
          {s.imdbId && <a className="underline-offset-4 hover:text-paper hover:underline" href={`https://www.imdb.com/title/${s.imdbId}/`} target="_blank" rel="noreferrer">IMDb ↗</a>}
          {s.tmdbId && <a className="underline-offset-4 hover:text-paper hover:underline" href={`https://www.themoviedb.org/tv/${s.tmdbId}`} target="_blank" rel="noreferrer">TMDB ↗</a>}
        </div>
        {more && more.length > 0 && onMore && (
          <div>
            <h3 className="eyebrow mb-3">More like this</h3>
            <ul className="-mx-5 flex snap-x gap-3 overflow-x-auto px-5 pb-2 md:-mx-8 md:px-8">
              {more.map(c => (
                <li key={c.tmdbId} className="w-24 shrink-0 snap-start">
                  <button onClick={() => onMore(c)} className="group block w-full text-left" aria-label={`${c.title}${c.year ? `, ${c.year}` : ''}`}>
                    <div className="relative aspect-[2/3] overflow-hidden rounded-lg bg-paper/5 ring-1 ring-line transition group-hover:ring-cue">
                      <div aria-hidden className="flex h-full items-end p-2 text-xs">{c.title}</div>
                      {c.poster && <img src={c.poster} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />}
                    </div>
                    <p className="mt-1.5 truncate text-xs text-paper/75">{c.title}</p>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {footer && <div className="border-t border-line pt-6">{footer}</div>}
      </div>
    </article>
  )
}
