import type { Library, Show } from './types'

/** Adds `incoming` shows to `base`. A show already present (same id or TMDB id, in `base` or earlier in `incoming`) gets the newer data but keeps your rating and 👍/👎 if the newer copy has none. */
export function mergeLibrary(base: Library | null, incoming: Library): Library {
  const key = (s: Show) => (s.tmdbId ? `tmdb:${s.tmdbId}` : s.id)
  const merge = (old: Show, s: Show): Show => ({ ...old, ...s, yourRating: s.yourRating ?? old.yourRating, vote: s.vote ?? old.vote, progress: s.progress ?? old.progress })
  const out: (Show | null)[] = [], fromIncoming: boolean[] = [], at = new Map<string, number>()
  // Incoming first (newest on top), then the base shows it didn't replace. `newer` says which side wins a match.
  const add = (s: Show, newer: boolean) => {
    const i = at.get(s.id), j = at.get(key(s))
    if (i === undefined && j === undefined) { at.set(s.id, out.length).set(key(s), out.length); out.push(s); fromIncoming.push(newer); return }
    let k = (i ?? j)!
    if (i !== undefined && j !== undefined && i !== j) {
      // This record bridges two earlier copies (one known by IMDb id, one by TMDB id): fold them into one. Incoming beats base, later beats earlier.
      const [lo, hi] = fromIncoming[i] === fromIncoming[j] ? [Math.min(i, j), Math.max(i, j)] : fromIncoming[i] ? [j, i] : [i, j]
      out[k = Math.min(i, j)] = merge(out[lo]!, out[hi]!)
      const gone = Math.max(i, j)
      out[gone] = null
      for (const [id, n] of at) if (n === gone) at.set(id, k)
    }
    out[k] = newer ? merge(out[k]!, s) : merge(s, out[k]!)
    at.set(s.id, k).set(key(s), k)
  }
  incoming.shows.forEach(s => add(s, true))
  base?.shows.forEach(s => add(s, false))
  return { ...incoming, shows: out.filter((s): s is Show => s !== null) }
}
