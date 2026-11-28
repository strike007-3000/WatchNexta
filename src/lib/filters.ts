import type { Show } from './types.ts'

export interface Filters { ratings: number[]; genres: string[]; decades: [number, number] | null; q: string; genreMode: 'all' | 'any' }
export const NO_FILTERS: Filters = { ratings: [], genres: [], decades: null, q: '', genreMode: 'all' }

export const bucket = (s: Show) => { const r = s.yourRating ?? s.imdbRating ?? s.tmdbRating; return r ? Math.min(10, Math.max(1, Math.round(r))) : 0 }
export const decade = (s: Show) => (s.year ? Math.floor(s.year / 10) * 10 : 0)

/** Does a show pass every filter except `skip`? Lets each control show live counts for its own options. */
export function pass(s: Show, f: Filters, skip?: keyof Filters) {
  if (skip !== 'ratings' && f.ratings.length && !f.ratings.includes(bucket(s))) return false
  if (skip !== 'genres' && f.genres.length && !f.genres[f.genreMode === 'any' ? 'some' : 'every'](g => s.genres.includes(g))) return false
  if (skip !== 'decades' && f.decades && (decade(s) < f.decades[0] || decade(s) > f.decades[1])) return false
  if (skip !== 'q' && f.q && !s.title.toLowerCase().includes(f.q.toLowerCase())) return false
  return true
}

