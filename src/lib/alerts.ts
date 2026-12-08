// What to push today, from a TMDB /tv/{id} response. Plain logic, shared by the cron Worker (workers/notify.ts) and tests.
import { seasonHidden } from './seasons'
import type { Show } from './types'

export interface Alert { key: string; title: string; body: string; url: string }

/** Shows the daily job looks up: in TMDB, not 👎, not a special, not ended (by TMDB status, an end year before last year, or `ended`: ids TMDB reported ended on an earlier run). */
export const watched = (shows: Show[], ended = new Set<number>(), now = new Date()) => shows.filter(s =>
  s.tmdbId && s.vote !== -1 && s.kind !== 'special' && !ended.has(s.tmdbId) && !/^(Ended|Canceled)$/.test(s.status ?? '') && !(s.endYear && s.endYear < now.getFullYear() - 1))

/** Alerts for one show on `date` (YYYY-MM-DD): a season 2+ premiere, or a new episode. Shows without saved progress count as caught up (as in the app), so they get episode alerts too. A premiere covers its own episode 1. */
export function alertsFor(show: Show, d: any, date: string, hide: Set<string>): Alert[] {
  const url = `/#/library/${encodeURIComponent(show.id)}`
  const premiere = (d.seasons ?? []).find((x: any) => x.season_number >= 2 && x.air_date === date)
  if (premiere && !seasonHidden(show, premiere.season_number, hide))
    return [{ key: `${show.tmdbId}:s${premiere.season_number}`, title: show.title, body: `Season ${premiere.season_number} starts today`, url }]
  const ep = [d.next_episode_to_air, d.last_episode_to_air].find(e => e?.air_date === date)
  if (!ep || (premiere && ep.season_number === premiere.season_number && ep.episode_number === 1)) return []
  const [s, e] = show.progress ?? [0, 0]
  if (s > ep.season_number || (s === ep.season_number && e >= ep.episode_number)) return [] // already marked watched
  return [{ key: `${show.tmdbId}:${ep.season_number}x${ep.episode_number}`, title: show.title, body: `New episode today: S${ep.season_number} E${ep.episode_number}${ep.name ? ` · ${ep.name}` : ''}`, url }]
}

/** One notification per device: a single alert as is, several folded into one. */
export function combine(alerts: Alert[]): Alert {
  if (alerts.length === 1) return alerts[0]
  return { key: alerts.map(a => a.key).join(','), title: `${alerts.length} shows have something new today`, body: alerts.map(a => a.title).join(', '), url: '/#/seasons' }
}
