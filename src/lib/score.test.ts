import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recommend, reasonText } from './score.ts'
import { parseImdbCsv } from './csv.ts'
import { stripThinking } from '../services/aiRecommender.ts'
import type { Show } from './types.ts'

const c = (tmdbId: number, genres = ['Drama']) => ({ tmdbId, title: `T${tmdbId}`, genres })
const show = (id: string, tmdbId: number, recs: ReturnType<typeof c>[], yourRating?: number): Show =>
  ({ id, tmdbId, title: id, kind: 'series', genres: ['Drama'], recs, yourRating })

test('recommend excludes owned + dismissed, ranks shared picks first, explains why', () => {
  const lib = [show('A', 1, [c(2), c(10), c(11)], 9), show('B', 2, [c(1), c(11), c(12)])]
  const recs = recommend(lib, new Set([12]))
  const ids = recs.map(r => r.tmdbId)
  assert.ok(!ids.includes(1) && !ids.includes(2), 'owned shows excluded')
  assert.ok(!ids.includes(12), 'dismissed excluded')
  assert.equal(ids[0], 11, 'recommended by both shows ranks first')
  assert.equal(reasonText(recs[0]), 'Because you rated A 9/10 & watched B')
})

test('low personal rating removes a show\'s vote', () => {
  assert.equal(recommend([show('A', 1, [c(5)], 3)]).length, 0)
})

test('csv keeps series only, dedupes, keeps your rating', () => {
  const h = 'Const,Title,Title Type,Year,Genres,Your Rating\n'
  const shows = parseImdbCsv([h + 'tt1,One,TV Series,2020,"Crime, Drama",\ntt2,Film,Movie,2020,Drama,\n', h + 'tt1,One,TV Series,2020,"Crime, Drama",8\n'])
  assert.equal(shows.length, 1)
  assert.deepEqual(shows[0].genres, ['Crime', 'Drama'])
  assert.equal(shows[0].yourRating, 8)
})

import { stripTags } from './enrich'
test('stripTags removes tags and stray brackets', () => {
  assert.equal(stripTags('<p>Hi <b>there</b></p>'), 'Hi there')
  assert.equal(stripTags('<scr<script>ipt>x'), 'iptx')
})

test('stripThinking removes reasoning blocks', () => {
  assert.equal(stripThinking('<thought>The user wants ready</thought>ready'), 'ready')
  assert.equal(stripThinking('<think>a</think>\n[1,2]'), '[1,2]')
  assert.equal(stripThinking('ok<thought>cut off'), 'ok')
  assert.equal(stripThinking('plain'), 'plain')
})
