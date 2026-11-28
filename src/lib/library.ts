import type { Library, Show } from './types'

/** Adds `incoming` shows to `base`. A show already present (same id or TMDB id, in `base` or earlier in `incoming`) gets the newer data but keeps your rating and 👍/👎 if the newer copy has none. */
export function mergeLibrary(base: Library | null, incoming: Library): Library {
  const key = (s: Show) => (s.tmdbId ? `tmdb:${s.tmdbId}` : s.id)
  const merge = (old: Show, s: Show): Show => ({ ...old, ...s, yourRating: s.yourRating ?? old.yourRating, vote: s.vote ?? old.vote })
  const out: Show[] = [], at = new Map<string, number>()
  // Incoming first (newest on top), then the base shows it didn't replace. `newer` says which side wins a match.
  const add = (s: Show, newer: boolean) => {
    const i = at.get(s.id) ?? at.get(key(s))
    if (i === undefined) { at.set(s.id, out.length).set(key(s), out.length); out.push(s); return }
    out[i] = newer ? merge(out[i], s) : merge(s, out[i])
    at.set(s.id, i).set(key(s), i)
  }
  incoming.shows.forEach(s => add(s, true))
  base?.shows.forEach(s => add(s, false))
  return { ...incoming, shows: out }
}
