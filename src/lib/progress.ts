/** Where you are in a show: [season, last episode watched (0 = next season not started yet), episodes in that season if known]. */
export type Progress = [number, number, number?]

/** Episode facts from a TMDB /tv/{id} response. `aired`: newest aired [season, episode]. `next`: next air date. */
export interface Eps { counts: Record<number, number>; aired?: [number, number]; next?: string; ended?: boolean }
export const epsOf = (d: any): Eps => ({
  counts: Object.fromEntries((d.seasons ?? []).filter((x: any) => x.season_number > 0 && x.episode_count > 0).map((x: any) => [x.season_number, x.episode_count])),
  aired: d.last_episode_to_air ? [d.last_episode_to_air.season_number, d.last_episode_to_air.episode_number] : undefined,
  next: d.next_episode_to_air?.air_date || undefined,
  ended: d.status === 'Ended' || d.status === 'Canceled',
})

/** Builds a Progress; a finished season whose next season has aired moves on to "next season, not started", so the next tap is always the next episode. */
function at(s: number, e: number, x: Eps, known?: number): Progress {
  const n = x.counts[s] ?? known // the saved count stands in when TMDB is unavailable
  if (n && e >= n && x.aired && x.aired[0] > s) return x.counts[s + 1] ? [s + 1, 0, x.counts[s + 1]] : [s + 1, 0]
  return n ? [s, e, n] : [s, e]
}
/** Episodes aired in season s (all of them for past seasons). */
const airedIn = (s: number, x: Eps) => (x.aired && x.aired[0] === s ? x.aired[1] : x.aired && s > x.aired[0] ? 0 : x.counts[s])

/** Saved progress tidied for the current episode list; untracked shows count as watched up to the newest aired episode, or up to the end of season `upTo` (shows in the On air tab); undefined without TMDB. */
export function orDefault(p: Progress | undefined, x: Eps, upTo?: number): Progress | undefined {
  if (p) return at(p[0], p[1], x, p[2])
  if (upTo != null) return upTo < 1 ? at(1, 0, x) : at(upTo, x.counts[upTo] ?? 0, x) // a new season: assume everything before it
  return x.aired ? at(x.aired[0], x.aired[1], x) : undefined
}

/** True when every aired episode is watched. Unknown without TMDB. */
export const caughtUp = ([s, e]: Progress, x: Eps) => !!x.aired && (s > x.aired[0] || (s === x.aired[0] && e >= x.aired[1]))

/** The episode after p. */
export const next = ([s, e, k]: Progress, x: Eps): Progress => at(s, e + 1, x, k)
/** One episode back; undefined clears progress. */
export function back([s, e, k]: Progress, x: Eps): Progress | undefined {
  if (e > 0) return at(s, e - 1, x, k)
  if (s > 1) return x.counts[s - 1] ? [s - 1, x.counts[s - 1] - 1, x.counts[s - 1]] : [s - 1, 0]
  return undefined
}
/** Marks season s done up to its last aired episode, or moves to the next season if the count is unknown. */
export function finish([s, , k]: Progress, x: Eps): Progress {
  const n = airedIn(s, x) ?? k
  return n ? at(s, n, x, k) : at(s + 1, 0, x)
}
/** Jumps to season s, episode e (from the pickers). */
export const jump = (s: number, e: number, x: Eps): Progress => at(s, e, x)
/** Aired episodes left in the current season. */
export const left = ([s, e]: Progress, x: Eps) => { const n = airedIn(s, x); return n == null ? undefined : Math.max(0, n - e) }

/** Short tile label: "S2 E5", "S2 next". */
export const progressLabel = ([s, e]: Progress) => (e ? `S${s} E${e}` : `S${s} next`)
