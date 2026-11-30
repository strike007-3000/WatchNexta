import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'

const cache = new Map<string, string>()

/** Average colour of a poster, lifted so it reads on dark. Falls back to a hue from the title. */
function posterColor(url: string | undefined, seed: string): Promise<string> {
  const fallback = () => { let h = 0; for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) % 360; return hsl(h) }
  if (!url) return Promise.resolve(fallback())
  if (cache.has(url)) return Promise.resolve(cache.get(url)!)
  return new Promise(res => {
    const im = new Image()
    im.crossOrigin = 'anonymous'
    im.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = c.height = 12
        const x = c.getContext('2d', { willReadFrequently: true })!
        x.drawImage(im, 0, 0, 12, 12)
        const d = x.getImageData(0, 0, 12, 12).data
        // Weight saturated pixels so the accent comes from the poster's colour, not its black bars.
        let r = 0, g = 0, b = 0, w = 0
        for (let i = 0; i < d.length; i += 4) {
          const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2])
          const k = (mx - mn) / 255 + 0.05
          r += d[i] * k; g += d[i + 1] * k; b += d[i + 2] * k; w += k
        }
        const out = lift(r / w, g / w, b / w)
        cache.set(url, out); res(out)
      } catch { res(fallback()) }
    }
    im.onerror = () => res(fallback())
    im.src = url
  })
}

function hsl(h: number) { const [r, g, b] = hslToRgb(h / 360, 0.75, 0.62); return `${r} ${g} ${b}` }
function lift(r: number, g: number, b: number) {
  const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255, l = (mx + mn) / 2, d = mx - mn
  let h = 0
  if (d) h = mx === r / 255 ? ((g - b) / 255 / d) % 6 : mx === g / 255 ? (b - r) / 255 / d + 2 : (r - g) / 255 / d + 4
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0
  const [R, G, B] = hslToRgb(((h * 60 + 360) % 360) / 360, Math.min(0.85, Math.max(0.45, s)), Math.min(0.7, Math.max(0.58, l)))
  return `${R} ${G} ${B}`
}
function hslToRgb(h: number, s: number, l: number) {
  const f = (n: number) => { const k = (n + h * 12) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))) }
  return [f(0), f(8), f(4)]
}

/** Full-bleed blurred backdrop of the focused show; its colour becomes --amb for the whole UI. */
export function Ambient({ image: next, title: nextTitle }: { image?: string; title?: string }) {
  // Settle before swapping: sweeping the cursor across the grid changes focus every ~300 ms, and each swap fades a full-screen blur and retints the page.
  const [{ image, title }, setShown] = useState({ image: next, title: nextTitle })
  useEffect(() => { const t = setTimeout(() => setShown({ image: next, title: nextTitle }), 450); return () => clearTimeout(t) }, [next, nextTitle])
  useEffect(() => {
    let live = true
    posterColor(image, title ?? '').then(c => { if (live) document.documentElement.style.setProperty('--amb', c) })
    return () => { live = false }
  }, [image, title])

  return (
    <div aria-hidden className="fixed inset-0 -z-10 overflow-hidden bg-ink">
      <AnimatePresence initial={false}>
        {image && (
          <motion.img
            key={image}
            src={image}
            alt=""
            crossOrigin="anonymous"
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.8 }}
            exit={{ opacity: 0, transition: { duration: 0.25 } }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            className="absolute -left-[7.5%] -top-[7.5%] h-1/4 w-1/4 origin-top-left scale-[4.6] object-cover will-change-[opacity] blur-[10px] saturate-150 md:blur-[18px]"
          />
        )}
      </AnimatePresence>
      <div className="absolute inset-0 transition-[background] duration-1000" style={{ background: 'radial-gradient(120% 80% at 50% -10%, rgb(var(--amb) / 0.1), transparent 60%), linear-gradient(to bottom, color-mix(in srgb, var(--color-ink) 15%, transparent), color-mix(in srgb, var(--color-ink) 55%, transparent) 30%, var(--color-ink) 55%)' }} />
      {/* film grain, so large blurred areas don't band; desktop only, the blend is costly on phones */}
      <svg className="absolute inset-0 hidden h-full w-full opacity-[0.07] mix-blend-overlay md:block"><filter id="g"><feTurbulence baseFrequency="0.9" numOctaves="2" /></filter><rect width="100%" height="100%" filter="url(#g)" /></svg>
    </div>
  )
}
