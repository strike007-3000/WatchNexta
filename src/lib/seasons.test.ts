import { test } from 'node:test'
import assert from 'node:assert/strict'
import { due, episodeLabel, newSeasons, nextVisits, seasonInfo, seasonLabel, thisWeek } from './seasons.ts'
import type { Show } from './types.ts'

const now = new Date('2026-11-28T12:00:00')
const show = (tmdbId: number, endYear?: number): Show => ({ id: `t${tmdbId}`, tmdbId, title: `T${tmdbId}`, kind: 'series', genres: [], endYear })

test('seasonInfo keeps every dated season 2+, ignoring specials and season 1', () => {
  const d = { last_air_date: '2026-11-20', seasons: [
    { season_number: 0, air_date: '2026-11-28' }, { season_number: 1, air_date: '2026-11-27' },
    { season_number: 2, air_date: '2025-01-01' }, { season_number: 3, air_date: '2026-12-05' }, { season_number: 4, air_date: null },
  ] }
  const i = seasonInfo(d, now.getTime())
  assert.deepEqual([i.s, i.last], [[[2, '2025-01-01'], [3, '2026-12-05']], '2026-11-20'])
})

test('newSeasons keeps ±14 days, drops dismissed, sorts by air date', () => {
  const shows = [show(1), show(2), show(3), show(4), show(5)]
  const at = now.getTime()
  const map = { 1: { n: 2, air: '2026-12-12', at }, 2: { n: 3, air: '2026-11-24', at }, 3: { n: 2, air: '2026-12-13', at }, 4: { n: 5, air: '2026-11-14', at }, 5: { n: 2, air: '2026-11-29', at } }
  const out = newSeasons(shows, map, ['5:2'], now)
  assert.deepEqual(out.map(x => x.show.tmdbId), [4, 2, 1])
  assert.deepEqual(out.map(x => seasonLabel(x)), ['S5 · aired 14 days ago', 'S3 · aired 4 days ago', `S2 · airs ${new Date('2026-12-12T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`])
})

test('due skips recent checks, long-ended shows, and shows without a TMDB id', () => {
  const t = now.getTime()
  const shows = [show(1), show(2), show(3, 2020), show(4, 2026), show(5, 2025), { ...show(6), tmdbId: undefined }]
  const map = { 2: { ep: null, at: t - 1000 }, 5: { last: '2025-03-01', at: t - 2 * 864e5 } }
  assert.deepEqual(due(shows, map, t), [1, 4])
  assert.deepEqual(due([show(2)], { 2: { at: t - 1000 } }, t), [2], 'checked today by an older version without next episodes: re-check')
})

test('since: a last visit older than 14 days widens the past window; visits keep the previous day all day', () => {
  const at = now.getTime(), map = { 1: { n: 2, air: '2026-10-20', at }, 2: { n: 2, air: '2026-09-01', at } }
  assert.deepEqual(newSeasons([show(1), show(2)], map, [], now).length, 0)
  assert.deepEqual(newSeasons([show(1), show(2)], map, [], now, '2026-10-01').map(x => x.show.tmdbId), [1])
  assert.deepEqual(nextVisits({ last: '2026-10-01' }, '2026-11-28'), { prev: '2026-10-01', last: '2026-11-28' })
  const v = { prev: '2026-10-01', last: '2026-11-28' }
  assert.equal(nextVisits(v, '2026-11-28'), v)
})

test('mergeLibrary keeps old shows, updates matches, keeps ratings the import lacks', async () => {
  const { mergeLibrary } = await import('./library.ts')
  const lib = (shows: Show[]) => ({ generatedAt: '', region: 'IN', source: 'csv' as const, shows })
  const a = { ...show(1), yourRating: 9 }, b = show(2)
  const out = mergeLibrary(lib([a, b]), lib([{ ...show(1), id: 'tt1', title: 'New title' }, show(3)]))
  assert.deepEqual(out.shows.map(s => [s.title, s.yourRating]), [['New title', 9], ['T3', undefined], ['T2', undefined]])
})

test('an upcoming season does not hide an earlier one in the catch-up window; marking it shows the next', () => {
  const at = now.getTime(), map = { 1: { s: [[3, '2026-10-20'], [4, '2026-12-01']] as [number, string][], at } }
  assert.deepEqual(newSeasons([show(1)], map, [], now, '2026-10-01').map(x => x.n), [3])
  assert.deepEqual(newSeasons([show(1)], map, ['1:3'], now, '2026-10-01').map(x => x.n), [4])
})

test('👎 shows get no season checks or alerts; later lists premieres past the window', () => {
  const s = (id: string, tmdbId: number, vote?: 1 | -1): Show => ({ id, tmdbId, title: id, kind: 'series', genres: [], vote })
  const map = { 1: { s: [[2, '2026-12-01']] as [number, string][], at: 0 }, 2: { s: [[2, '2026-12-01']] as [number, string][], at: 0 }, 3: { s: [[3, '2027-03-01']] as [number, string][], at: 0 } }
  const lib = [s('A', 1), s('B', 2, -1), s('C', 3)]
  assert.deepEqual(newSeasons(lib, map, [], now).map(x => x.show.id), ['A'])
  assert.deepEqual(newSeasons(lib, map, [], now, undefined, true).map(x => x.show.id), ['C'])
  assert.deepEqual(due(lib, {}, now.getTime()), [1, 3])
})

test('newSeasons hides a season you have started or passed', () => {
  const at = now.getTime(), map = { 1: { n: 3, air: '2026-11-24', at }, 2: { n: 3, air: '2026-11-24', at } }
  const out = newSeasons([{ ...show(1), progress: [3, 1] }, { ...show(2), progress: [3, 0] }], map, [], now)
  assert.deepEqual(out.map(x => x.show.tmdbId), [2])
})

test('thisWeek lists next episodes in the coming 7 days that you have not passed', () => {
  const at = now.getTime(), ep = (s: number, e: number, air: string) => ({ ep: [s, e, air] as [number, number, string], at })
  const shows = [show(1), show(2), show(3), show(4), { ...show(5), progress: [1, 8] as [number, number] }, { ...show(6), vote: -1 as const }, show(7), { ...show(8), progress: [1, 7] as [number, number] }]
  const map = { 1: ep(1, 8, '2026-12-01'), 2: ep(2, 3, '2026-11-28'), 3: ep(1, 5, '2026-12-05'), 4: ep(3, 1, '2026-11-30'), 5: ep(1, 8, '2026-11-30'), 6: ep(1, 2, '2026-11-29'), 7: ep(1, 2, '2026-11-27'), 8: ep(1, 8, '2026-11-29') }
  const out = thisWeek(shows, map, now)
  assert.deepEqual(out.map(x => x.show.tmdbId), [2, 8, 1], 'today first; 7 days out, episode 1s, watched, 👎 and past dates are left out')
  assert.equal(episodeLabel(out[0], 'Netflix'), 'S2 E3 · today · Netflix')
  assert.equal(episodeLabel(out[1]), 'S1 E8 · tomorrow')
  assert.deepEqual(seasonInfo({ seasons: [], next_episode_to_air: { season_number: 1, episode_number: 8, air_date: '2026-12-10' } }, at).ep, [1, 8, '2026-12-10'])
})
