import { test } from 'node:test'
import assert from 'node:assert/strict'
import { back, caughtUp, epsOf, finish, left, next, orDefault } from './progress.ts'

const x = epsOf({ seasons: [{ season_number: 0, episode_count: 3 }, { season_number: 1, episode_count: 8 }, { season_number: 2, episode_count: 10 }], last_episode_to_air: { season_number: 2, episode_number: 6 }, next_episode_to_air: { air_date: '2026-12-14' } })

test('epsOf skips specials and reads aired/next', () => {
  assert.deepEqual(x, { counts: { 1: 8, 2: 10 }, aired: [2, 6], next: '2026-12-14', ended: false })
})
test('watching the last episode of a season moves to the next one; back undoes it', () => {
  assert.deepEqual(next([1, 6, 8], x), [1, 7, 8])
  assert.deepEqual(next([1, 7, 8], x), [2, 0, 10])
  assert.deepEqual(back([2, 0, 10], x), [1, 7, 8])
  assert.deepEqual(back([1, 1, 8], x), [1, 0, 8])
  assert.equal(back([1, 0, 8], x), undefined)
})
test('finish stops at the last aired episode; left and caughtUp count aired only', () => {
  assert.deepEqual(finish([1, 2, 8], x), [2, 0, 10])
  assert.deepEqual(finish([2, 2, 10], x), [2, 6, 10])
  assert.equal(left([2, 2], x), 4)
  assert.equal(left([1, 3], x), 5)
  assert.equal(caughtUp([2, 6], x), true)
  assert.equal(caughtUp([2, 5], x), false)
})
test('untracked shows default to caught up when TMDB knows the newest episode', () => {
  assert.deepEqual(orDefault(undefined, x), [2, 6, 10])
  assert.deepEqual(orDefault([1, 2], x), [1, 2, 8])
  assert.deepEqual(orDefault([1, 8], x), [2, 0, 10])
  assert.equal(orDefault(undefined, { counts: {} }), undefined)
  assert.deepEqual(orDefault(undefined, x, 1), [2, 0, 10]) // S2 is new: S1 assumed watched, S2 not started
})
test('without TMDB, steps keep going and finish moves to the next season', () => {
  const none = { counts: {} }
  assert.deepEqual(next([3, 4], none), [3, 5])
  assert.deepEqual(orDefault([2, 3, 8], none), [2, 3, 8]) // saved count kept while TMDB is down
  assert.deepEqual(next([2, 3, 8], none), [2, 4, 8])
  assert.deepEqual(finish([3, 4], none), [4, 0])
  assert.equal(left([3, 4], none), undefined)
})
