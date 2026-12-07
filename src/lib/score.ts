import type { Rec, Show } from './types'

/** How much a watched show "votes" for its recommendations. Unrated = 1; 10/10 = 3; 4/10 or lower = no vote. 👍 doubles it; 👎 votes against. */
export const showWeight = (s: Show) => (s.vote === -1 ? -0.5 : (s.vote === 1 ? 2 : 1) * (s.yourRating == null ? 1 : Math.max(0, 1 + (s.yourRating - 6) / 2)))

/** Genre share across the library, e.g. { Drama: 0.8, Crime: 0.4 }. */
export function genreAffinity(shows: Show[]): Record<string, number> {
  const c: Record<string, number> = {}
  for (const s of shows) for (const g of s.genres) c[g] = (c[g] ?? 0) + 1
  for (const g in c) c[g] /= shows.length || 1
  return c
}

/**
 * Scores every TMDB recommendation attached to the library.
 * score = Σ over source shows of weight × rank decay, + genre fit, + a nudge for well-rated shows.
 */
export function recommend(shows: Show[], exclude: Set<number> = new Set()): Rec[] {
  const owned = new Set(shows.map(s => s.tmdbId).filter(Boolean))
  // TVmaze/IMDb genre names differ slightly from TMDB's ("Sci-Fi" vs "Sci-Fi & Fantasy"); match on first word.
  const aff = genreAffinity(shows.map(s => ({ ...s, genres: s.genres.map(g => g.split(/[ &]/)[0]) })))
  const acc = new Map<number, Rec & { contrib: Map<string, { c: number; yourRating?: number }> }>()

  for (const s of shows) {
    const w = showWeight(s)
    if (!w) continue
    s.recs?.forEach((c, i) => {
      if (owned.has(c.tmdbId) || exclude.has(c.tmdbId)) return
      const add = w * (1 - i / 25)
      const r = acc.get(c.tmdbId) ?? { ...c, score: 0, because: [], contrib: new Map() }
      r.score += add
      if (add > 0) r.contrib.set(s.title, { c: add, yourRating: s.yourRating })
      acc.set(c.tmdbId, r)
    })
  }

  return [...acc.values()]
    .filter(r => r.contrib.size) // only 👎 shows point here
    .map(({ contrib, ...r }) => {
      const fit = r.genres.length ? r.genres.reduce((t, g) => t + (aff[g.split(/[ &]/)[0]] ?? 0), 0) / r.genres.length : 0
      const quality = r.rating && (r.votes ?? 0) >= 50 ? (r.rating - 7) * 0.3 : 0
      const because = [...contrib].sort((a, b) => b[1].c - a[1].c).slice(0, 2).map(([title, v]) => ({ title, yourRating: v.yourRating }))
      return { ...r, score: +(r.score + 2 * fit + quality).toFixed(3), because }
    })
    .sort((a, b) => b.score - a.score)
}

/** "Because you rated Gullak 9/10 and watched The Pitt", "Because you watched X and Y" */
export function reasonText(r: Rec): string {
  const rated = r.because.filter(b => b.yourRating).map(b => `rated ${b.title} ${b.yourRating}/10`)
  const seen = r.because.filter(b => !b.yourRating).map(b => b.title)
  const bits = [...rated, ...(seen.length ? [`watched ${seen.join(' and ')}`] : [])]
  return bits.length ? `Because you ${bits.join(' and ')}` : 'Popular with people who share your taste'
}
