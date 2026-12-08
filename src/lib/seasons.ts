import type { Show } from './types'

/** What a daily TMDB check learned about one show. `s`: every dated season 2+ as [number, air date]. `ep`: next episode as [season, episode, air date], null if none (missing = checked before next episodes were saved). `n`/`air`: older single-season format, still read. */
export interface SeasonInfo { s?: [number, string][]; ep?: [number, number, string] | null; n?: number; air?: string; last?: string; at: number }
const seasonsOf = (m: SeasonInfo): [number, string][] => m.s ?? (m.n && m.air ? [[m.n, m.air]] : [])
export type SeasonMap = Record<number, SeasonInfo>

export const WINDOW_DAYS = 14
const DAY = 864e5
const YEAR = 365 * DAY

/** Today as YYYY-MM-DD in the user's own time zone. */
export const today = (now = new Date()) => now.toLocaleDateString('en-CA')
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY)

/** Turns a TMDB /tv/{id} response into SeasonInfo. Season 0 (specials), season 1 and undated seasons are ignored. */
export function seasonInfo(d: any, now = Date.now()): SeasonInfo {
  const s = (d.seasons ?? []).filter((x: any) => x.season_number >= 2 && x.air_date).map((x: any) => [x.season_number, x.air_date] as [number, string])
  const e = d.next_episode_to_air
  return { s, ep: e?.air_date ? [e.season_number, e.episode_number, e.air_date] : null, last: d.last_air_date || undefined, at: now }
}

/** Shows worth checking: running, or ended within the past year, and not checked in the last 24 hours (or never with next-episode data). */
export function due(shows: Show[], map: SeasonMap, now = Date.now()): number[] {
  const thisYear = new Date(now).getFullYear()
  return shows.flatMap(s => {
    if (!s.tmdbId || s.vote === -1) return []
    const m = map[s.tmdbId]
    if (m && 'ep' in m && now - m.at < DAY) return [] // no `ep`: saved by an older version, re-check now so This week fills in
    if (s.endYear && s.endYear < thisYear - 1) return []
    if (s.endYear && m?.last && now - Date.parse(m.last) > YEAR) return []
    return [s.tmdbId]
  })
}

/** Season n of a show is not news: 👎, marked watched/skipped (`tmdbId:n`), or your progress has started or passed it. Shared by the On air tab and push alerts. */
export const seasonHidden = (show: Show, n: number, hide: Set<string>) =>
  show.vote === -1 || hide.has(`${show.tmdbId}:${n}`) || !!(show.progress && (show.progress[0] > n || (show.progress[0] === n && show.progress[1] > 0)))

export interface NewSeason { show: Show; n: number; air: string; days: number }

/** Your previous visit day, kept for the whole day you come back. Feed it the stored value and today. */
export const nextVisits = (v: Visits, t: string): Visits => (v.last === t ? v : { prev: v.last, last: t })
export interface Visits { prev?: string; last?: string }

/** A show's saved streaming services, or undefined if they were fetched for another country. Old shows fall back to the library's country. */
export const providersIn = (s: Show, region: string, libRegion?: string) => ((s.providersRegion ?? libRegion) === region ? s.providers : undefined)

/** Shows whose season 2+ premieres within ±WINDOW_DAYS of today (or back to `since`, your last visit, if earlier) and isn't dismissed, soonest first. `later` instead returns premieres further out than WINDOW_DAYS. */
export function newSeasons(shows: Show[], map: SeasonMap, dismissed: string[], now = new Date(), since?: string, later = false): NewSeason[] {
  const t = today(now), hide = new Set(dismissed)
  const back = Math.min(365, Math.max(WINDOW_DAYS, since ? daysBetween(since, t) : 0))
  const inRange = (days: number) => (later ? days > WINDOW_DAYS : days <= WINDOW_DAYS && -days <= back)
  return shows.flatMap(show => {
    if (show.vote === -1) return []
    const m = show.tmdbId ? map[show.tmdbId] : undefined
    // Earliest season in the window you haven't marked: watch S3 first, then S4 appears.
    const hit = (m ? seasonsOf(m) : [])
      .map(([n, air]) => ({ n, air, days: daysBetween(t, air) }))
      .filter(x => inRange(x.days) && !seasonHidden(show, x.n, hide))
      .sort((a, b) => a.n - b.n)[0]
    return hit ? [{ show, ...hit }] : []
  }).sort((a, b) => a.air.localeCompare(b.air))
}

export interface NextEp { show: Show; s: number; e: number; air: string; days: number }

/** Episodes airing in the next 7 days (today included), soonest first. Skips 👎, episode 1s (premieres belong to the season lists) and episodes your progress has passed; untracked shows count as caught up. */
export function thisWeek(shows: Show[], map: SeasonMap, now = new Date()): NextEp[] {
  const t = today(now)
  return shows.flatMap(show => {
    const ep = show.vote !== -1 && show.tmdbId ? map[show.tmdbId]?.ep : undefined
    if (!ep || ep[1] === 1) return []
    const [s, e, air] = ep, days = daysBetween(t, air), p = show.progress
    if (days < 0 || days > 6 || (p && (p[0] > s || (p[0] === s && p[1] >= e)))) return []
    return [{ show, s, e, air, days }]
  }).sort((a, b) => a.air.localeCompare(b.air))
}

export const episodeLabel = (x: NextEp, on?: string) =>
  `S${x.s} E${x.e} · ${x.days === 0 ? 'today' : x.days === 1 ? 'tomorrow' : new Date(x.air + 'T00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}${on ? ` · ${on}` : ''}`

export function seasonLabel(x: NewSeason, on = x.show.providers?.[0]?.name) {
  const when = x.days > 1 ? `airs ${new Date(x.air + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: x.days > 300 ? 'numeric' : undefined })}`
    : x.days === 1 ? 'airs tomorrow' : x.days === 0 ? 'airs today' : x.days === -1 ? 'aired yesterday' : `aired ${-x.days} days ago`
  return `S${x.n} · ${when}${on ? ` · ${on}` : ''}`
}
