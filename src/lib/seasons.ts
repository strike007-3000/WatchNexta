import type { Show } from './types'

/** What a daily TMDB check learned about one show. `n`/`air`: the nearest season 2+ with an air date. */
export interface SeasonInfo { n?: number; air?: string; last?: string; at: number }
export type SeasonMap = Record<number, SeasonInfo>

export const WINDOW_DAYS = 14
const DAY = 864e5
const YEAR = 365 * DAY

/** Today as YYYY-MM-DD in the user's own time zone. */
export const today = (now = new Date()) => now.toLocaleDateString('en-CA')
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY)

/** Turns a TMDB /tv/{id} response into SeasonInfo. Season 0 (specials), season 1 and undated seasons are ignored. */
export function seasonInfo(d: any, now = Date.now()): SeasonInfo {
  const t = today(new Date(now))
  const best = (d.seasons ?? [])
    .filter((s: any) => s.season_number >= 2 && s.air_date)
    .sort((a: any, b: any) => Math.abs(daysBetween(t, a.air_date)) - Math.abs(daysBetween(t, b.air_date)))[0]
  return { n: best?.season_number, air: best?.air_date, last: d.last_air_date || undefined, at: now }
}

/** Shows worth checking: running, or ended within the past year, and not checked in the last 24 hours. */
export function due(shows: Show[], map: SeasonMap, now = Date.now()): number[] {
  const thisYear = new Date(now).getFullYear()
  return shows.flatMap(s => {
    if (!s.tmdbId) return []
    const m = map[s.tmdbId]
    if (m && now - m.at < DAY) return []
    if (s.endYear && s.endYear < thisYear - 1) return []
    if (s.endYear && m?.last && now - Date.parse(m.last) > YEAR) return []
    return [s.tmdbId]
  })
}

export interface NewSeason { show: Show; n: number; air: string; days: number }

/** Your previous visit day, kept for the whole day you come back. Feed it the stored value and today. */
export const nextVisits = (v: Visits, t: string): Visits => (v.last === t ? v : { prev: v.last, last: t })
export interface Visits { prev?: string; last?: string }

/** Shows whose season 2+ premieres within ±WINDOW_DAYS of today (or back to `since`, your last visit, if earlier) and isn't dismissed, soonest first. */
export function newSeasons(shows: Show[], map: SeasonMap, dismissed: string[], now = new Date(), since?: string): NewSeason[] {
  const t = today(now), hide = new Set(dismissed)
  const back = Math.min(365, Math.max(WINDOW_DAYS, since ? daysBetween(since, t) : 0))
  return shows.flatMap(show => {
    const m = show.tmdbId ? map[show.tmdbId] : undefined
    if (!m?.n || !m.air || hide.has(`${show.tmdbId}:${m.n}`)) return []
    const days = daysBetween(t, m.air)
    return days <= WINDOW_DAYS && -days <= back ? [{ show, n: m.n, air: m.air, days }] : []
  }).sort((a, b) => a.air.localeCompare(b.air))
}

export function seasonLabel(x: NewSeason) {
  const when = x.days > 1 ? `airs ${new Date(x.air + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
    : x.days === 1 ? 'airs tomorrow' : x.days === 0 ? 'airs today' : x.days === -1 ? 'aired yesterday' : `aired ${-x.days} days ago`
  const on = x.show.providers?.[0]?.name
  return `S${x.n} · ${when}${on ? ` · ${on}` : ''}`
}
