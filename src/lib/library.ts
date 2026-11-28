import type { Library, Show } from './types'

/** Adds `incoming` shows to `base`. A show already in `base` (same id or TMDB id) gets the newer data but keeps your rating and 👍/👎 if the import has none. */
export function mergeLibrary(base: Library | null, incoming: Library): Library {
  if (!base) return incoming
  const key = (s: Show) => (s.tmdbId ? `tmdb:${s.tmdbId}` : s.id)
  const byKey = new Map(base.shows.flatMap(s => [[s.id, s], [key(s), s]] as const))
  const replaced = new Set<Show>()
  const fresh = incoming.shows.map(s => {
    const old = byKey.get(s.id) ?? byKey.get(key(s))
    if (!old) return s
    replaced.add(old)
    return { ...old, ...s, yourRating: s.yourRating ?? old.yourRating, vote: s.vote ?? old.vote }
  })
  return { ...incoming, shows: [...fresh, ...base.shows.filter(s => !replaced.has(s))] }
}
