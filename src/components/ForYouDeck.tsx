import { AnimatePresence, motion, useMotionValue, useTransform, useReducedMotion, animate } from 'motion/react'
import { useEffect, useMemo, useState, type MutableRefObject } from 'react'
import { statusLabel } from '../lib/enrich'
import { reasonText } from '../lib/score'
import type { Rec, RecInfo } from '../lib/types'

type Act = (r: Rec) => void
const BATCH = 10

function Card({ r, why, match, top, depth, info, onSvc, onSave, onDismiss, onOpen }: { r: Rec; why: string; match: number; top: boolean; depth: number; info?: RecInfo; onSvc?: string; onSave: Act; onDismiss: Act; onOpen: Act }) {
  const still = useReducedMotion()
  const x = useMotionValue(0)
  const rot = useTransform(x, [-300, 300], [-14, 14])
  const keep = useTransform(x, [30, 140], [0, 1])
  const skip = useTransform(x, [-140, -30], [1, 0])

  const fling = (dir: 1 | -1) => still ? (dir > 0 ? onSave : onDismiss)(r) : animate(x, dir * 600, { duration: 0.28 }).then(() => (dir > 0 ? onSave : onDismiss)(r))

  return (
    <motion.div
      inert={!top} aria-hidden={!top} // only the top card is real content; the ones behind are decoration
      className="absolute inset-0 touch-pan-y select-none"
      style={{ x, rotate: still ? 0 : rot, zIndex: 10 - depth }}
      initial={still ? { opacity: 0 } : { scale: 0.9, y: 30, opacity: 0 }}
      animate={still ? { opacity: depth ? 0 : 1 } : { scale: 1 - depth * 0.05, y: depth * 18, opacity: depth > 2 ? 0 : 1 }}
      exit={{ opacity: 0, transition: { duration: 0.15 } }}
      transition={still ? { duration: 0.15 } : { type: 'spring', damping: 26, stiffness: 260 }}
      drag={top ? 'x' : false}
      dragSnapToOrigin
      onDragEnd={(_, i) => { if (i.offset.x > 120 || i.velocity.x > 700) fling(1); else if (i.offset.x < -120 || i.velocity.x < -700) fling(-1) }}
    >
      <motion.article animate={still ? {} : { rotate: depth * (depth % 2 ? 4 : -3), x: depth * (depth % 2 ? 16 : -12) }} transition={{ type: 'spring', damping: 26, stiffness: 260 }} className={`relative h-full overflow-hidden rounded-card bg-ink-2 ring-1 ring-line ${top ? 'cue-glow' : ''}`}>
        {(r.backdrop ?? r.poster) && <img src={r.poster ?? r.backdrop} alt="" draggable={false} fetchPriority={top ? 'high' : undefined} className="absolute inset-0 h-full w-full object-cover" />}
        <div className="absolute inset-0 bg-gradient-to-t from-ink from-40% via-ink/85 via-60% to-transparent" />
        <motion.span aria-hidden style={{ opacity: keep }} className="eyebrow absolute left-5 top-5 rotate-[-8deg] rounded-md border-2 border-cue px-2 py-1 !text-sm !text-cue">Up next</motion.span>
        <motion.span aria-hidden style={{ opacity: skip }} className="eyebrow absolute right-5 top-5 rotate-[8deg] rounded-md border-2 border-cut px-2 py-1 !text-sm !text-cut">Not for me</motion.span>
        <div className="absolute inset-x-0 bottom-0 space-y-3 p-6">
          <p className="num text-xs text-paper/85">{[`${match}% match`, statusLabel(info?.st, info?.n), onSvc && `On ${onSvc}`].filter(Boolean).join('  ·  ')}</p>
          <p className="flex gap-2 text-sm leading-snug amb-text"><span aria-hidden>●</span>{why}</p>
          <h3 className="display text-[2.75rem]">{r.title}</h3>
          <p className="num text-xs text-paper/70">{[r.year, r.rating && `TMDB ${r.rating.toFixed(1)}`, ...r.genres.slice(0, 3)].filter(Boolean).join('  ·  ')}</p>
          {top && <button onClick={() => onOpen(r)} className="min-h-10 rounded-full bg-paper/10 px-4 text-sm text-paper ring-1 ring-paper/20 backdrop-blur transition hover:bg-paper/20">Details, trailer & where to watch</button>}
        </div>
      </motion.article>
    </motion.div>
  )
}

/** Swipe right to save, left to dismiss. Arrow keys and buttons do the same. */
export function ForYouDeck({ recs, why, info = {}, mine, onSave, onDismiss, onOpen, onUndo, actions }: { actions?: MutableRefObject<{ keep: Act; skip: Act } | undefined>; recs: Rec[]; why: Record<number, string>; info?: Record<number, RecInfo>; mine?: Set<string>; onSave: Act; onDismiss: Act; onOpen: Act; onUndo: (r: Rec, saved: boolean) => void }) {
  // One batch of up to 10 ids, latched so saves, skips and AI re-ranks don't refill it mid-batch.
  const [batch, setBatch] = useState<Rec[]>([])
  const [saved, setSaved] = useState(0)
  const [pick, setPick] = useState<number>()
  const [gen, setGen] = useState(0) // which batch a swipe belonged to, so undoing an older one leaves this batch's count alone
  const deal = () => { setBatch(recs.slice(0, BATCH)); setSaved(0); setPick(undefined); setGen(g => g + 1) }
  useEffect(() => { if (!batch.length && recs.length) deal() })
  useEffect(() => setUndo([]), [why]) // a re-deal makes old swipes meaningless here
  // A fresh AI answer re-deals, or picks ranked outside the current 10 would never show.
  useEffect(() => { if (recs.length) deal() }, [why]) // eslint-disable-line react-hooks/exhaustive-deps
  const left = useMemo(() => {
    const b = new Set(batch.map(r => r.tmdbId)), l = recs.filter(r => b.has(r.tmdbId))
    const i = l.findIndex(r => r.tmdbId === pick)
    return i > 0 ? [l[i], ...l.slice(0, i), ...l.slice(i + 1)] : l
  }, [recs, batch, pick])
  const open = new Set(left.map(r => r.tmdbId))
  const topScore = useMemo(() => Math.max(0, ...recs.map(r => r.score)), [recs])
  const match = (r: Rec) => Math.round(Math.min(98, Math.max(55, topScore ? (r.score / topScore) * 98 : 55)))
  const stack = left.slice(0, 3)
  const [busy, setBusy] = useState(false)
  // Last few swipes, newest last, so a mis-swipe can be taken back.
  const [undo, setUndo] = useState<{ r: Rec; saved: boolean; gen: number }[]>([])
  const keep: Act = r => { setSaved(n => n + 1); setUndo(u => [...u.slice(-4), { r, saved: true, gen }]); onSave(r) }
  const skip: Act = r => { setUndo(u => [...u.slice(-4), { r, saved: false, gen }]); onDismiss(r) }
  if (actions) actions.current = { keep, skip } // the details sheet saves and skips through here, so Undo covers them too
  useEffect(() => () => { if (actions) actions.current = undefined }, [actions])
  const act = (fn: Act) => { if (!stack[0] || busy) return; setBusy(true); fn(stack[0]); setTimeout(() => setBusy(false), 200) }
  const back = () => {
    const last = undo.at(-1)
    if (!last) return
    setUndo(u => u.slice(0, -1)); if (last.saved && last.gen === gen) setSaved(n => n - 1)
    setBatch(b => (b.some(x => x.tmdbId === last.r.tmdbId) ? b : [last.r, ...b])); setPick(last.r.tmdbId) // back on top
    onUndo(last.r, last.saved)
  }
  const svc = (r: Rec) => (mine?.size ? info[r.tmdbId]?.p.find(p => mine.has(p.name))?.name : undefined)

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      // Any open drawer blocks swiping: focus can fall back to <body> when the trailer iframe mounts.
      if (document.querySelector('dialog[open]') || (e.target as HTMLElement).closest?.('input,textarea,select,[role=menu]')) return
      if (e.key === 'ArrowRight') act(keep)
      if (e.key === 'ArrowLeft') act(skip)
      if (e.key.toLowerCase() === 'z' && !e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); back() }
    }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  })

  const undoBtn = undo.length > 0 && (
    <button onClick={back} title="Undo last swipe (Z)" className="mx-auto mt-4 flex min-h-11 items-center gap-2 rounded-full px-4 text-sm text-dim hover:text-paper">
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 3L2 6l3 3M2 6h8a4 4 0 010 8H7" /></svg>
      Undo {undo.at(-1)!.r.title}
    </button>
  )

  if (!stack.length) return (
    <div className="grid h-[clamp(17rem,calc(100dvh-24rem),34rem)] md:h-[min(560px,64dvh)] place-items-center rounded-card border border-dashed border-line p-8 text-center">
      {recs.length ? (
        <div>
          <p className="display text-3xl">That's tonight's {batch.length}</p>
          <p className="mt-2 text-sm text-dim">{saved ? `You saved ${saved} to Up next.` : 'Nothing saved this round.'}</p>
          <button onClick={deal} className="mt-6 min-h-11 rounded-full amb-bg px-5 text-sm font-medium text-ink">Deal {Math.min(BATCH, recs.length)} more</button>
          {undoBtn}
        </div>
      ) : (
        <div><p className="display text-3xl">That's the whole deck</p><p className="mt-2 text-sm text-dim">{mine?.size ? 'Nothing found on your services yet. Turn off the filter, or wait while services load.' : 'Add more shows to your library, or bring back Not for me picks in Settings.'}</p>{undoBtn}</div>
      )}
    </div>
  )

  return (
    <div className="mx-auto w-full max-w-md">
      <div className="relative h-[clamp(17rem,calc(100dvh-24rem),34rem)] md:h-[min(560px,64dvh)]">
        <AnimatePresence>
          {stack.map((r, i) => <Card key={r.tmdbId} r={r} depth={i} top={i === 0} why={why[r.tmdbId] ?? reasonText(r)} match={match(r)} info={info[r.tmdbId]} onSvc={svc(r)} onSave={keep} onDismiss={skip} onOpen={onOpen} />).reverse()}
        </AnimatePresence>
      </div>
      <div className="mt-6 flex items-center justify-center gap-5 md:mt-10">
        <button onClick={() => act(skip)} aria-label="Not for me" title="Not for me (←)" className="grid size-16 place-items-center rounded-full bg-paper/5 text-cut ring-1 ring-line transition hover:bg-cut/15 active:scale-90">
          <svg width="20" height="20" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M2 2l10 10M12 2L2 12" /></svg>
        </button>
        <span className="num w-16 text-center text-xs text-dim" aria-live="polite">{batch.length - left.length + 1} / {batch.length}</span>
        <button onClick={() => act(keep)} aria-label="Save to Up next" title="Save to Up next (→)" className="grid size-16 place-items-center rounded-full amb-bg text-ink shadow-lg transition hover:brightness-110 active:scale-90">
          <svg width="22" height="22" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M8 3v10M3 8h10" /></svg>
        </button>
      </div>
      {undoBtn}
      {/* Desktop: poster strip, click an upcoming one to jump to it. Mobile: dots. */}
      <ol className="mt-6 hidden justify-center gap-1.5 md:flex" aria-label="This batch">
        {batch.map(r => {
          const cur = r.tmdbId === stack[0]?.tmdbId, todo = open.has(r.tmdbId)
          return <li key={r.tmdbId}><button disabled={!todo || cur} onClick={() => setPick(r.tmdbId)} aria-label={r.title} aria-current={cur || undefined} title={r.title}
            className={`block h-14 w-10 overflow-hidden rounded-md bg-ink-2 transition ${cur ? 'ring-2 ring-cue' : todo ? 'opacity-70 ring-1 ring-line hover:opacity-100' : 'opacity-20'}`}>
            {r.poster && <img src={r.poster} alt="" className="h-full w-full object-cover" />}
          </button></li>
        })}
      </ol>
      <div className="mt-5 flex justify-center gap-1.5 md:hidden" aria-hidden>
        {batch.map(r => <span key={r.tmdbId} className={`size-1.5 rounded-full ${r.tmdbId === stack[0]?.tmdbId ? 'bg-cue' : open.has(r.tmdbId) ? 'bg-paper/30' : 'bg-paper/10'}`} />)}
      </div>
    </div>
  )
}
