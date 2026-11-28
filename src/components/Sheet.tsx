import { AnimatePresence, motion, useDragControls } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export const useDesktop = () => {
  const q = '(min-width: 768px)'
  const [m, setM] = useState(() => matchMedia(q).matches)
  useEffect(() => { const mq = matchMedia(q); const f = () => setM(mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f) }, [])
  return m
}

/** Bottom drawer on phones (drag the handle down to close), slide-over panel on desktop. */
export function Sheet({ open, onClose, label, children, wide }: { open: boolean; onClose: () => void; label: string; children: ReactNode; wide?: boolean }) {
  const desktop = useDesktop()
  const drag = useDragControls()
  const ref = useRef<HTMLDivElement>(null)
  const back = useRef<Element | null>(null)

  useEffect(() => {
    if (!open) return
    back.current = document.activeElement
    ref.current?.focus()
    // The page behind is inert (not focusable, hidden from screen readers); Tab cycles inside the sheet.
    const root = document.getElementById('root')
    if (root) root.inert = true
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key !== 'Tab' || !ref.current) return
      const f = [...ref.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input,select,textarea,iframe,[tabindex]:not([tabindex="-1"])')]
      if (!f.length) return
      const [first, last] = [f[0], f.at(-1)!]
      if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { if (root) root.inert = false; document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; (back.current as HTMLElement | null)?.focus?.() }
  }, [open, onClose])

  const from = desktop ? { x: '100%' } : { y: '100%' }
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50">
          <motion.div className="absolute inset-0 bg-ink/60 backdrop-blur-sm" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
          <motion.div
            ref={ref}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            tabIndex={-1}
            initial={from}
            animate={{ x: 0, y: 0 }}
            exit={from}
            transition={{ type: 'spring', damping: 34, stiffness: 320 }}
            drag={desktop ? false : 'y'}
            dragControls={drag}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.8 }}
            onDragEnd={(_, i) => { if (i.offset.y > 120 || i.velocity.y > 600) onClose() }}
            className={
              desktop
                ? `absolute inset-y-0 right-0 flex w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} flex-col overflow-hidden border-l border-line bg-ink-2/95 shadow-2xl backdrop-blur-xl outline-none`
                : 'absolute inset-x-0 bottom-0 flex max-h-[92dvh] flex-col overflow-hidden rounded-t-[28px] border-t border-line bg-ink-2/95 shadow-2xl backdrop-blur-xl outline-none'
            }
          >
            {!desktop && (
              <div onPointerDown={e => drag.start(e)} className="flex shrink-0 cursor-grab touch-none justify-center py-3" aria-hidden>
                <span className="h-1.5 w-11 rounded-full bg-paper/25" />
              </div>
            )}
            <button onClick={onClose} aria-label="Close" className="absolute right-3 top-3 z-10 grid size-11 place-items-center rounded-full bg-ink/60 text-paper/80 backdrop-blur hover:bg-ink hover:text-paper">
              <svg width="14" height="14" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M1 1l12 12M13 1L1 13" /></svg>
            </button>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
