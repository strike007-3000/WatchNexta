import { AnimatePresence, motion, useDragControls } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

// The last opener outside any sheet: a sheet opened from inside another (More like this) returns focus here,
// because the element it was opened from leaves with the old sheet.
let lastOpener: Element | null = null

const useDesktop = () => {
  const q = '(min-width: 768px)'
  const [m, setM] = useState(() => matchMedia(q).matches)
  useEffect(() => { const mq = matchMedia(q); const f = () => setM(mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f) }, [])
  return m
}

/**
 * Bottom drawer on phones (drag the handle down to close), slide-over panel on desktop.
 * A native modal <dialog>: the browser makes the page inert, keeps focus inside and handles Esc / the back gesture.
 */
export function Sheet({ open, onClose, label, children, wide }: { open: boolean; onClose: () => void; label: string; children: ReactNode; wide?: boolean }) {
  const desktop = useDesktop()
  const drag = useDragControls()
  const back = useRef<Element | null>(null)

  // The dialog is removed rather than close()d (so the exit animation can run), which skips the browser's own focus return.
  const restore = () => { const el = back.current as HTMLElement | null; back.current = null; if (el?.isConnected) el.focus() }

  const from = desktop ? { x: '100%' } : { y: '100%' }
  return createPortal(
    <AnimatePresence onExitComplete={restore}>
      {open && (
        <dialog
          ref={d => {
            if (!d || d.open) return
            const a = document.activeElement
            back.current = lastOpener = a?.closest('dialog') ? lastOpener : a
            d.showModal()
          }}
          aria-label={label}
          // Esc and the back gesture ask to close; the app closes it so the exit animation plays.
          onCancel={e => { e.preventDefault(); onClose() }}
          className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden overscroll-contain border-0 bg-transparent p-0 text-paper outline-none backdrop:bg-transparent"
        >
          <motion.div className="absolute inset-0 bg-ink/60 backdrop-blur-sm" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
          <motion.div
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
                ? `absolute inset-y-0 right-0 flex w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} flex-col overflow-hidden border-l border-line bg-ink-2/95 shadow-2xl backdrop-blur-xl`
                : 'absolute inset-x-0 bottom-0 flex max-h-[92dvh] flex-col overflow-hidden rounded-t-[28px] border-t border-line bg-ink-2/95 shadow-2xl backdrop-blur-xl'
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
        </dialog>
      )}
    </AnimatePresence>,
    document.body,
  )
}
