import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inProgress, watchedLabel, watchedNext } from './continue.ts'
import type { SeasonInfo, SeasonMap } from './seasons.ts'
import type { Show } from './types.ts'

const now = new Date('2026-12-17T12:00:00')
const show = (id: number, over: Partial<Show> = {}): Show => ({ id: `tt${id}`, tmdbId: id, title: `Show ${id}`, kind: 'series', genres: [], ...over })
const info = (ep: [number, number, string] | null): SeasonInfo => ({ ep, at: now.getTime() })

test('watchedNext steps within the season and jumps to a queued premiere only when the season is done', () => {
  assert.deepEqual(watchedNext([2, 5, 8]), [2, 6, 8])
  assert.deepEqual(watchedNext([2, 5]), [2, 6])
  assert.deepEqual(watchedNext([2, 10, 10], [3, 1, '2026-12-20']), [3, 1])
  assert.deepEqual(watchedNext([2, 5, 8], [3, 1, '2026-12-20']), [2, 6, 8]) // mid-season: stay in S2
  assert.deepEqual(watchedNext([2, 5], [3, 1, '2026-12-20']), [3, 1]) // no count: TMDB says S3E1 is next
  assert.deepEqual(watchedNext([1, 10, 10], [3, 1, '2026-12-15']), [2, 1]) // never skips S2
})

test('watchedLabel matches the Progress panel wording', () => {
  assert.equal(watchedLabel([2, 5, 8], [2, 6, 8]), 'Watched E6')
  assert.equal(watchedLabel([2, 0, 8], [2, 1, 8]), 'Watched S2 E1')
  assert.equal(watchedLabel([1, 0], [1, 1]), 'Watched E1')
  assert.equal(watchedLabel([2, 10, 10], [3, 1]), 'Watched S3 E1')
})

test('inProgress skips untracked, dropped, ended, caught-up and shows with nothing to count down', () => {
  const m: SeasonMap = {
    1: info([1, 8, '2026-12-10']),
    2: info([2, 4, '2026-12-20']), // next E4 in 3 days
    3: info(null), // TMDB lists no next episode
    4: info([3, 1, '2027-01-10']), // S3 premiere far out
  }
  const shows = [
    show(1, { progress: [1, 8, 10] }), // at the last episode TMDB lists: caught up
    show(2, { progress: [2, 3] }), // nothing behind and E4 hasn't aired: caught up, This week covers it
    show(3, { progress: [1, 2] }), // no next episode and no season count: caught up as far as we know
    show(9, { progress: [1, 4, 4], tmdbId: 3 }), // season done by count, nothing queued after it
    show(99, { progress: [1, 2] }), // never checked and no count: same as no next episode
    show(4, { progress: [2, 10, 10] }), // a future premiere with the season done: caught up
    show(5, { progress: [1, 2], vote: -1 }), // dropped
    show(6, { progress: [1, 2], status: 'Ended' }),
    show(7, { progress: [1, 2], status: 'Canceled' }),
    show(8), // untracked: assumed caught up
  ]
  assert.deepEqual(inProgress(shows, m, now).map(x => x.show.id), [])
})

test('labels: behind, an episode that aired today or earlier, a queued premiere that aired, and N left', () => {
  const m: SeasonMap = {
    1: info([2, 7, '2026-12-20']), // 1 behind (E6 aired), next E7 in 3 days
    2: info([1, 4, '2026-12-17']), // E4 airs today
    3: info([3, 1, '2026-12-15']), // queued S3 premiere aired 2 days ago
    4: info([1, 5, '2026-12-14']), // E5 aired 3 days ago
    5: info(null), // nothing on file: the count says what's left
    6: info([1, 5, '2026-12-16']), // E5 aired yesterday: "1 day", not "1 days"
  }
  const shows = [
    show(1, { progress: [2, 5, 8] }),
    show(2, { progress: [1, 3] }),
    show(3, { progress: [2, 10, 10] }),
    show(4, { progress: [1, 4] }),
    show(5, { progress: [3, 2, 10] }),
    show(6, { progress: [1, 4] }),
  ]
  const out = inProgress(shows, m, now)
  assert.deepEqual(out.map(x => x.label), [
    'S1 E4 · E5 aired 3 days ago',
    'S2 E10 · S3 E1 aired 2 days ago',
    'S2 E5 · 1 behind',
    'S1 E4 · E5 aired 1 day ago',
    'S1 E3 · E4 today',
    'S3 E2 · 8 left',
  ])
  assert.deepEqual(out.map(x => x.nextLabel), ['Watched E5', 'Watched S3 E1', 'Watched E6', 'Watched E5', 'Watched E4', 'Watched E3'])
})

test('sorts most overdue first, then by title; future episodes with nothing behind are left out; caps at the limit', () => {
  const m: SeasonMap = {
    5: info([1, 3, '2026-12-07']), // E3 aired 10 days ago, nothing behind
    2: info([1, 4, '2026-12-20']), // 2 behind, next E4 in 3 days
    7: info([1, 4, '2026-12-21']), // 2 behind, next E4 in 4 days: ties with tt2, then title decides
    3: info([1, 4, '2026-12-17']), // E4 today
    4: info([1, 4, '2026-12-18']), // tomorrow, nothing behind: caught up
    6: info([1, 4, '2027-01-06']), // 20 days out, nothing behind: caught up
  }
  const shows = [
    show(1, { progress: [1, 1, 5] }), // backlog of 4 with no episodes on file for the next: last, by title
    show(2, { progress: [1, 2] }),
    show(7, { progress: [1, 2] }),
    show(3, { progress: [1, 3] }),
    show(4, { progress: [1, 3] }),
    show(5, { progress: [1, 2] }),
    show(6, { progress: [1, 3] }),
  ]
  assert.deepEqual(inProgress(shows, m, now).map(x => x.show.id), ['tt5', 'tt2', 'tt7', 'tt3', 'tt1'])
  assert.deepEqual(inProgress(shows, m, now, 2).map(x => x.show.id), ['tt5', 'tt2'])
})


test('an unfinished earlier season is a backlog even when the next episode is a future premiere', () => {
  const m: SeasonMap = { 1: info([3, 1, '2027-01-10']), 2: info([3, 1, '2026-12-15']) }
  const out = inProgress([show(1, { progress: [2, 5, 10] }), show(2, { progress: [1, 10, 10] })], m, now)
  assert.deepEqual(out.map(x => [x.show.id, x.label, x.next]), [
    ['tt2', 'S1 E10 · S2 E1', [2, 1]], // S3 aired, S2 not watched: next is S2, no skipping
    ['tt1', 'S2 E5 · 5 behind', [2, 6, 10]],
  ])
})
