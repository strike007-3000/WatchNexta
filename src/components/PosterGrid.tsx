import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef } from 'react'

/** TMDB posters come in fixed widths; let the browser pick a smaller one for small tiles. Other hosts get none. */
export const srcSet = (url: string) => (/\/t\/p\/w\d+\//.test(url) ? ['w185', 'w342', 'w500'].map(w => `${url.replace(/\/w\d+\//, `/${w}/`)} ${w.slice(1)}w`).join(', ') : undefined)

export interface Tile { key: string; title: string; year?: number; poster?: string; rating?: number; mine?: number; badge?: string; sub?: string; done?: number }

/** Poster wall. Hover/focus (or scrolling a card to the middle on touch) sets the ambient show. */
export function PosterGrid({ tiles, onFocus, onOpen, empty }: { tiles: Tile[]; onFocus: (key: string) => void; onOpen: (key: string) => void; empty?: React.ReactNode }) {
  const ref = useRef<HTMLUListElement>(null)

  useEffect(() => {
    if (!matchMedia('(hover: none)').matches || !ref.current) return
    const io = new IntersectionObserver(es => { const e = es.find(x => x.isIntersecting); if (e) onFocus((e.target as HTMLElement).dataset.key!) }, { rootMargin: '-48% 0px -48% 0px' })
    ref.current.querySelectorAll('li').forEach(li => io.observe(li))
    return () => io.disconnect()
  }, [tiles.map(t => t.key).join(), onFocus]) // eslint-disable-line react-hooks/exhaustive-deps -- rebuild only when the set of cards changes

  if (!tiles.length) return <>{empty}</>
  // Layout animation measures every tile on each filter change; past a few rows that costs more than it shows.
  const small = tiles.length <= 72
  return (
    <ul ref={ref} className="grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
      <AnimatePresence mode="popLayout" initial={false}>
        {tiles.map((t, i) => (
          <motion.li key={t.key} data-key={t.key} layout={small ? 'position' : false}
            className="[contain-intrinsic-size:auto_320px] [content-visibility:auto]"
            initial={small ? { opacity: 0, scale: 0.92 } : false} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.92 }}
            transition={{ type: 'spring', damping: 30, stiffness: 300, delay: i < 24 ? i * 0.012 : 0 }}>
            <button onClick={() => onOpen(t.key)} onMouseEnter={() => onFocus(t.key)} onFocus={() => onFocus(t.key)}
              className="group block w-full text-left" aria-label={`${t.title}${t.year ? `, ${t.year}` : ''}`}>
              <div className="relative aspect-[2/3] overflow-hidden rounded-xl bg-paper/5 ring-1 ring-line transition-[translate,scale,box-shadow] duration-300 ease-out-quint group-hover:-translate-y-1.5 motion-reduce:group-hover:translate-y-0 group-hover:cue-glow group-focus-visible:cue-glow group-active:scale-[0.97]">
                {/* title placeholder shows while the poster loads, or when there is none */}
                <div aria-hidden className="display flex h-full items-end bg-paper/5 p-3 text-xl">{t.title}</div>
                {t.poster && <img src={t.poster} srcSet={srcSet(t.poster)} sizes="(min-width: 1280px) 190px, (min-width: 768px) 22vw, 33vw" alt="" loading={i < 12 ? 'eager' : 'lazy'} fetchPriority={i < 6 ? 'high' : undefined} decoding="async" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out-quint group-hover:scale-105 motion-reduce:group-hover:scale-100" />}
                {(t.mine ?? t.rating) != null && (
                  <span className={`num absolute left-2 top-2 rounded-md px-1.5 py-0.5 text-[11px] ${t.mine ? 'bg-mine text-ink' : 'bg-ink/85 text-paper'}`}>
                    {t.mine ?? t.rating!.toFixed(1)}
                  </span>
                )}
                {t.done != null && <span aria-hidden className="absolute inset-x-0 bottom-0 h-[3px] bg-ink/60"><span className="block h-full bg-mine" style={{ width: `${Math.min(1, t.done) * 100}%` }} /></span>}
                {t.badge && <span className="eyebrow absolute bottom-2 left-2 rounded-md bg-ink/85 px-1.5 py-0.5 !text-paper">{t.badge}</span>}
              </div>
              <p className="mt-2 line-clamp-2 text-sm font-medium leading-tight text-paper/90">{t.title}</p>
              {(t.sub ?? t.year) && <p className={`num text-xs ${t.sub ? 'text-paper/80' : 'text-dim'}`}>{t.sub ?? t.year}</p>}
            </button>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  )
}
