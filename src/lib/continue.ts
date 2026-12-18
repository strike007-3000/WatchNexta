import { progressLabel, type Progress } from './progress'
import { today, type SeasonMap } from './seasons'
import type { Show } from './types'

/** One row of the Continue watching strip: the show, a short status line, and the progress and wording a Watched tap sets. */
export interface ContinueItem { show: Show; label: string; next: Progress; nextLabel: string }

/** The progress after marking the next episode: the next season's premiere when the season is done and TMDB's next episode is a later season (never skipping a season), else one episode on. */
export const watchedNext = ([s, e, n]: Progress, ep?: [number, number, string] | null): Progress =>
  ep && ep[0] > s && (!n || e >= n) ? [s + 1, 1] : n ? [s, e + 1, n] : [s, e + 1]

/** Button wording for `next` after `was`, matching the Progress panel: "Watched E6", or "Watched S3 E1" when that starts a season. */
export const watchedLabel = ([s, e]: Progress, next: Progress) =>
  `Watched ${next[0] > s || (s > 1 && e === 0) ? `S${next[0]} ` : ''}E${next[1]}`

/** Where you left off: saved progress that isn't 👎, ended or caught up. Only shows with something to watch now stay — a backlog, or an episode that has already aired — most overdue first, then by title; at most `limit`. */
export function inProgress(shows: Show[], map: SeasonMap, now = new Date(), limit = 12): ContinueItem[] {
  const t = today(now)
  const day = (d: string) => Math.round((Date.parse(d) - Date.parse(t)) / 864e5)
  const when = (days: number) => (days === 0 ? 'today' : `aired ${-days} day${days === -1 ? '' : 's'} ago`)
  const out: { item: ContinueItem; sort: number }[] = []
  for (const show of shows) {
    const p = show.progress
    // show.status can be stale; nothing fresher covers library shows (wc:recInfo is only fetched for watchlist and deck picks, wc:seasons stores no status).
    if (!p || show.vote === -1 || show.status === 'Ended' || show.status === 'Canceled') continue
    const [s, e, n] = p
    const ep = show.tmdbId ? map[show.tmdbId]?.ep : undefined
    // Caught up with the next episode TMDB lists, or through a season your count says is done with nothing queued after it.
    if (ep && (p[0] > ep[0] || (p[0] === ep[0] && p[1] >= ep[1]))) continue
    // Without a next episode on file, only a saved season count can say episodes are left; with neither, the show is caught up as far as we know and leaves the strip.
    if (!ep && (!n || e >= n)) continue
    // Episodes between your last watched one and the next to air have already aired: a backlog you can watch now.
    // In an earlier season than the next episode, the rest of your season (by your saved count) is the backlog.
    const behind = ep && ep[0] === s ? Math.max(0, ep[1] - 1 - e) : ep && ep[0] > s && n ? Math.max(0, n - e) : 0
    const off = ep ? day(ep[2]) : undefined
    // Only what you can watch now belongs here: a backlog, or a next episode — or a queued season's premiere — that has already aired.
    // A future next episode with nothing behind you is caught up: On air's This week lists it, and the Watched button must never step onto an episode that has not aired.
    if (behind === 0 && off != null && off > 0) continue
    const next = watchedNext(p, ep)
    let label = progressLabel(p)
    if (ep) label += behind > 0 ? ` · ${behind} behind` : ep[0] > s ? ` · S${s + 1} E1${ep[0] === s + 1 ? ` ${when(day(ep[2]))}` : ''}` : ` · E${ep[1]} ${when(day(ep[2]))}`
    else if (n) label += ` · ${n - e} left`
    // Most overdue first: an episode that aired longest ago, or a backlog (whose next air date only orders backlogs against each other); shows with no episode data go last, by title.
    const sort = behind > 0 ? Math.min(off ?? 0, 0) - 1 : off ?? 1e9
    out.push({ item: { show, label, next, nextLabel: watchedLabel(p, next) }, sort })
  }
  return out.sort((a, b) => a.sort - b.sort || a.item.show.title.localeCompare(b.item.show.title)).slice(0, limit).map(x => x.item)
}
