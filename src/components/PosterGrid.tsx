import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef } from 'react'

export interface Tile { key: string; title: string; year?: number; poster?: string; rating?: number; mine?: number; badge?: string; sub?: string }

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
  return (
    <ul ref={ref} className="grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
      <AnimatePresence mode="popLayout" initial={false}>
        {tiles.map((t, i) => (
          <motion.li key={t.key} data-key={t.key} layout="position"
            initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.92 }}
            transition={{ type: 'spring', damping: 30, stiffness: 300, delay: i < 24 ? i * 0.012 : 0 }}>
            <button onClick={() => onOpen(t.key)} onMouseEnter={() => onFocus(t.key)} onFocus={() => onFocus(t.key)}
              className="group block w-full text-left" aria-label={`${t.title}${t.year ? `, ${t.year}` : ''}`}>
              <div className="relative aspect-[2/3] overflow-hidden rounded-xl bg-paper/5 ring-1 ring-line transition-all duration-300 ease-out-quint group-hover:-translate-y-1.5 group-hover:cue-glow group-focus-visible:cue-glow group-active:scale-[0.97]">
                {/* title placeholder shows while the poster loads, or when there is none */}
                <div aria-hidden className="display flex h-full items-end bg-gradient-to-br from-paper/10 to-transparent p-3 text-xl">{t.title}</div>
                {t.poster && <img src={t.poster} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out-quint group-hover:scale-105" />}
                {(t.mine ?? t.rating) != null && (
                  <span className={`num absolute left-2 top-2 rounded-md px-1.5 py-0.5 text-[11px] backdrop-blur-md ${t.mine ? 'amb-bg text-ink' : 'bg-ink/70 text-paper'}`}>
                    {t.mine ?? t.rating!.toFixed(1)}
                  </span>
                )}
                {t.badge && <span className="eyebrow absolute bottom-2 left-2 rounded bg-ink/75 px-1.5 py-0.5 !text-[9px] !text-paper backdrop-blur">{t.badge}</span>}
              </div>
              <p className="mt-2 line-clamp-2 text-[13px] font-medium leading-tight text-paper/90">{t.title}</p>
              {(t.sub ?? t.year) && <p className={`num text-[11px] ${t.sub ? 'amb-text' : 'text-dim'}`}>{t.sub ?? t.year}</p>}
            </button>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  )
}
