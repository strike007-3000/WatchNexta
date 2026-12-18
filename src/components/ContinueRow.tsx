import { srcSet } from './PosterGrid'
import { type ContinueItem } from '../lib/continue'

/** Horizontal "Continue watching" strip: poster, where you are, and a one-tap Watched button. Renders nothing when there's nothing in progress. */
export function ContinueRow({ items, onOpen, onWatched, onFocus }: { items: ContinueItem[]; onOpen: (id: string) => void; onWatched: (x: ContinueItem) => void; onFocus: (id: string) => void }) {
  if (!items.length) return null
  return (
    <section aria-labelledby="continue" className="mb-8">
      <h2 id="continue" className="eyebrow mb-4">Continue watching</h2>
      <ul className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2 sm:gap-4">
        {items.map((x, i) => (
          <li key={x.show.id} className="w-36 shrink-0 snap-start sm:w-40">
            <button onClick={() => onOpen(x.show.id)} onMouseEnter={() => onFocus(x.show.id)} onFocus={() => onFocus(x.show.id)}
              className="group block w-full text-left" aria-label={`${x.show.title}, ${x.label}`}>
              <div className="relative aspect-[2/3] overflow-hidden rounded-xl bg-paper/5 ring-1 ring-line transition-[translate,box-shadow] duration-300 ease-out-quint group-hover:-translate-y-1.5 motion-reduce:group-hover:translate-y-0 group-hover:cue-glow group-focus-visible:cue-glow">
                {/* title placeholder shows while the poster loads, or when there is none */}
                <div aria-hidden className="display flex h-full items-end bg-paper/5 p-3 text-lg">{x.show.title}</div>
                {x.show.poster && <img src={x.show.poster} srcSet={srcSet(x.show.poster)} sizes="(min-width: 640px) 160px, 144px" alt="" loading={i < 6 ? 'eager' : 'lazy'} fetchPriority={i < 3 ? 'high' : undefined} decoding="async" className="absolute inset-0 h-full w-full object-cover" />}
              </div>
              <p className="mt-2 line-clamp-1 text-sm font-medium text-paper/90">{x.show.title}</p>
              <p className="num line-clamp-1 text-xs text-paper/80">{x.label}</p>
            </button>
            <button onClick={() => onWatched(x)} aria-label={`${x.show.title}: ${x.nextLabel}`} className="btn btn-2 mt-2 w-full">{x.nextLabel}</button>
          </li>
        ))}
      </ul>
    </section>
  )
}