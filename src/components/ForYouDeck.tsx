import { AnimatePresence, motion, useMotionValue, useTransform, animate } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { reasonText } from '../lib/score'
import type { Rec } from '../lib/types'

type Act = (r: Rec) => void
const BATCH = 10

function Card({ r, why, match, top, depth, onSave, onDismiss, onOpen }: { r: Rec; why: string; match: number; top: boolean; depth: number; onSave: Act; onDismiss: Act; onOpen: Act }) {
  const x = useMotionValue(0)
  const rot = useTransform(x, [-300, 300], [-14, 14])
  const keep = useTransform(x, [30, 140], [0, 1])
  const skip = useTransform(x, [-140, -30], [1, 0])

  const fling = (dir: 1 | -1) => animate(x, dir * 600, { duration: 0.28 }).then(() => (dir > 0 ? onSave : onDismiss)(r))

  return (
    <motion.div
      className="absolute inset-0 touch-pan-y select-none"
      style={{ x, rotate: rot, zIndex: 10 - depth }}
      initial={{ scale: 0.9, y: 30, opacity: 0 }}
      animate={{ scale: 1 - depth * 0.05, y: depth * 18, opacity: depth > 2 ? 0 : 1 }}
      exit={{ opacity: 0, transition: { duration: 0.15 } }}
      transition={{ type: 'spring', damping: 26, stiffness: 260 }}
      drag={top ? 'x' : false}
      dragSnapToOrigin
      onDragEnd={(_, i) => { if (i.offset.x > 120 || i.velocity.x > 700) fling(1); else if (i.offset.x < -120 || i.velocity.x < -700) fling(-1) }}
    >
      <article className={`relative h-full overflow-hidden rounded-[28px] bg-ink-2 ring-1 ring-line ${top ? 'cue-glow' : ''}`}>
        {(r.backdrop ?? r.poster) && <img src={r.poster ?? r.backdrop} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover" />}
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/70 to-transparent" />
        <motion.span style={{ opacity: keep }} className="eyebrow absolute left-5 top-5 rotate-[-8deg] rounded-md border-2 border-cue px-2 py-1 !text-sm !text-cue">Up next</motion.span>
        <motion.span style={{ opacity: skip }} className="eyebrow absolute right-5 top-5 rotate-[8deg] rounded-md border-2 border-cut px-2 py-1 !text-sm !text-cut">Not for me</motion.span>
        <div className="absolute inset-x-0 bottom-0 space-y-3 p-6">
          <p className="num text-xs text-paper/85">{match}% match</p>
          <p className="flex gap-2 text-sm leading-snug amb-text"><span aria-hidden>●</span>{why}</p>
          <h3 className="display text-[2.75rem]">{r.title}</h3>
          <p className="num text-xs text-paper/70">{[r.year, r.rating && `TMDB ${r.rating.toFixed(1)}`, ...r.genres.slice(0, 3)].filter(Boolean).join('  ·  ')}</p>
          {top && <button onClick={() => onOpen(r)} className="min-h-10 rounded-full bg-paper/10 px-4 text-sm text-paper ring-1 ring-paper/20 backdrop-blur transition hover:bg-paper/20">Details, trailer & where to watch</button>}
        </div>
      </article>
    </motion.div>
  )
}

/** Swipe right to save, left to dismiss. Arrow keys and buttons do the same. */
export function ForYouDeck({ recs, why, onSave, onDismiss, onOpen }: { recs: Rec[]; why: Record<number, string>; onSave: Act; onDismiss: Act; onOpen: Act }) {
  // One batch of up to 10 ids, latched so saves, skips and AI re-ranks don't refill it mid-batch.
  const [batch, setBatch] = useState<number[]>([])
  const [saved, setSaved] = useState(0)
  const deal = () => { setBatch(recs.slice(0, BATCH).map(r => r.tmdbId)); setSaved(0) }
  useEffect(() => { if (!batch.length && recs.length) deal() })
  const left = useMemo(() => { const b = new Set(batch); return recs.filter(r => b.has(r.tmdbId)) }, [recs, batch])
  const topScore = useMemo(() => Math.max(0, ...recs.map(r => r.score)), [recs])
  const match = (r: Rec) => Math.round(Math.min(98, Math.max(55, topScore ? (r.score / topScore) * 98 : 55)))
  const stack = left.slice(0, 3)
  const [busy, setBusy] = useState(false)
  const keep: Act = r => { setSaved(n => n + 1); onSave(r) }
  const act = (fn: Act) => { if (!stack[0] || busy) return; setBusy(true); fn(stack[0]); setTimeout(() => setBusy(false), 200) }

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input,textarea,select,[role=dialog]')) return
      if (e.key === 'ArrowRight') act(keep)
      if (e.key === 'ArrowLeft') act(onDismiss)
    }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  })

  if (!stack.length && recs.length) return (
    <div className="grid h-[calc(100dvh-26rem)] md:h-[min(560px,64dvh)] place-items-center rounded-[28px] border border-dashed border-line p-8 text-center">
      <div>
        <p className="display text-3xl">That's tonight's {batch.length}</p>
        <p className="mt-2 text-sm text-dim">{saved ? `You saved ${saved} to Up next.` : 'Nothing saved this round.'}</p>
        <button onClick={deal} className="mt-6 min-h-11 rounded-full amb-bg px-5 text-sm font-medium text-ink">Deal {Math.min(BATCH, recs.length)} more</button>
      </div>
    </div>
  )

  if (!stack.length) return (
    <div className="grid h-[calc(100dvh-26rem)] md:h-[min(560px,64dvh)] place-items-center rounded-[28px] border border-dashed border-line p-8 text-center">
      <div><p className="display text-3xl">That's the whole deck</p><p className="mt-2 text-sm text-dim">Add more shows to your library, or reset dismissed picks in Settings.</p></div>
    </div>
  )

  return (
    <div className="mx-auto w-full max-w-md">
      <div className="relative h-[calc(100dvh-26rem)] md:h-[min(560px,64dvh)]">
        <AnimatePresence>
          {stack.map((r, i) => <Card key={r.tmdbId} r={r} depth={i} top={i === 0} why={why[r.tmdbId] ?? reasonText(r)} match={match(r)} onSave={keep} onDismiss={onDismiss} onOpen={onOpen} />).reverse()}
        </AnimatePresence>
      </div>
      <div className="mt-6 flex items-center justify-center gap-5 md:mt-10">
        <button onClick={() => act(onDismiss)} aria-label="Not for me" title="Not for me (←)" className="grid size-16 place-items-center rounded-full bg-paper/5 text-cut ring-1 ring-line transition hover:bg-cut/15 active:scale-90">
          <svg width="20" height="20" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M2 2l10 10M12 2L2 12" /></svg>
        </button>
        <span className="num w-16 text-center text-xs text-dim" aria-live="polite">{batch.length - left.length + 1} / {batch.length}</span>
        <button onClick={() => act(keep)} aria-label="Save to Up next" title="Save to Up next (→)" className="grid size-16 place-items-center rounded-full amb-bg text-ink shadow-lg transition hover:brightness-110 active:scale-90">
          <svg width="22" height="22" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M8 3v10M3 8h10" /></svg>
        </button>
      </div>
    </div>
  )
}
