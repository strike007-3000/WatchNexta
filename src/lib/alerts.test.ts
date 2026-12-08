import { test } from 'node:test'
import assert from 'node:assert/strict'
import { alertsFor, combine, watched } from './alerts.ts'
import type { Show } from './types.ts'

const D = '2026-12-08'
const show = (x: Partial<Show> = {}): Show => ({ id: 'tt1', tmdbId: 7, title: 'Severance', kind: 'series', genres: [], ...x })
const tv = (x: any = {}) => ({ seasons: [{ season_number: 1, air_date: '2022-02-18' }, { season_number: 2, air_date: '2025-01-17' }, { season_number: 3, air_date: D }], ...x })
const ep = (s: number, e: number, air = D) => ({ season_number: s, episode_number: e, air_date: air, name: 'Hello' })

test('premiere today alerts for any library show', () => {
  const [a] = alertsFor(show(), tv({ next_episode_to_air: ep(3, 1) }), D, new Set())
  assert.equal(a.body, 'Season 3 starts today')
  assert.equal(a.key, '7:s3')
  assert.equal(alertsFor(show(), tv({ next_episode_to_air: ep(3, 1) }), D, new Set()).length, 1, 'episode 1 is folded into the premiere')
})

test('premiere is skipped when dismissed, 👎 or already started', () => {
  assert.deepEqual(alertsFor(show(), tv(), D, new Set(['7:3'])), [])
  assert.deepEqual(alertsFor(show({ vote: -1 }), tv(), D, new Set()), [])
  assert.deepEqual(alertsFor(show({ progress: [3, 2] }), tv(), D, new Set()), [])
})

test('new episode alerts for any show unless progress is past it', () => {
  const d = tv({ seasons: [], last_episode_to_air: ep(2, 5) })
  assert.equal(alertsFor(show(), d, D, new Set()).length, 1, 'no saved progress = caught up')
  assert.equal(alertsFor(show({ progress: [2, 3] }), d, D, new Set())[0].body, 'New episode today: S2 E5 · Hello')
  assert.deepEqual(alertsFor(show({ progress: [2, 5] }), d, D, new Set()), [], 'already watched')
  assert.deepEqual(alertsFor(show({ progress: [2, 3] }), tv({ seasons: [], last_episode_to_air: ep(2, 5, '2026-12-01') }), D, new Set()), [], 'aired another day')
})

test('watched skips ended, 👎, special and unmatched shows; combine folds several', () => {
  const now = new Date('2026-12-08')
  assert.deepEqual(watched([show(), show({ status: 'Ended' }), show({ vote: -1 }), show({ tmdbId: undefined }), show({ kind: 'special' }), show({ endYear: 2020 })], new Set(), now).length, 1)
  assert.equal(watched([show({ endYear: 2025 })], new Set(), now).length, 1, 'ended last year: may still be revived, keep checking')
  assert.equal(watched([show()], new Set([7]), now).length, 0, 'TMDB said ended on an earlier run')
  const a = { key: 'a', title: 'A', body: '', url: '/x' }, b = { ...a, key: 'b', title: 'B' }
  assert.equal(combine([a]), a)
  assert.equal(combine([a, b]).body, 'A, B')
})
