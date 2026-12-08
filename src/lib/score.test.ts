import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recommend, reasonText } from './score.ts'
import { parseImdbCsv } from './csv.ts'
import { bucket, NO_FILTERS, pass } from './filters.ts'
import { parseRerank, stripThinking } from '../services/aiRecommender.ts'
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
  assert.equal(reasonText(recs[0]), 'Because you rated A 9/10 and watched B')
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

test('parseRerank ignores bracketed prose and drops ids it was not offered', () => {
  const out = parseRerank('Here are your picks [top 2]: [{"id":1,"why":"a"},{"id":99,"why":"made up"}] [end]', [1, 2])
  assert.deepEqual(out, [{ id: 1, why: 'a' }])
  assert.deepEqual(parseRerank('[{"id":2,"why":"b"},{"id":2,"why":"again"},{"id":1,"why":"a"}]', [1, 2]), [{ id: 2, why: 'b' }, { id: 1, why: 'a' }])
  assert.throws(() => parseRerank('no list here [sorry]', [1]), /did not return a list/)
})

test('parseImdbCsv keeps title and genres when a later file leaves them blank', () => {
  const head = 'Const,Title,Title Type,Genres,Your Rating\n'
  const [s] = parseImdbCsv([head + 'tt1,Dark,TV Series,"Drama, Mystery",', head + 'tt1,,TV Series,,9'])
  assert.equal(s.title, 'Dark')
  assert.deepEqual(s.genres, ['Drama', 'Mystery'])
  assert.equal(s.yourRating, 9)
})

test('filters: all vs any genres, and skip leaves a facet out for its own counts', () => {
  const s: Show = { id: 'a', title: 'Dark', kind: 'series', genres: ['Drama', 'Mystery'], year: 2017, imdbRating: 8.7 }
  const f = { ...NO_FILTERS, genres: ['Drama', 'Comedy'] }
  assert.equal(pass(s, f), false)
  assert.equal(pass(s, { ...f, genreMode: 'any' }), true)
  assert.equal(pass(s, f, 'genres'), true)
  assert.equal(bucket(s), 9)
  assert.equal(pass(s, { ...NO_FILTERS, ratings: [9], decades: [2010, 2010] }), true)
  assert.equal(pass(s, { ...NO_FILTERS, decades: [2020, 2020] }), false)
})

test('👍 doubles a show\'s vote; 👎 pushes its picks down and never explains a pick', async () => {
  const { showWeight } = await import('./score.ts')
  const { mergeLibrary } = await import('./library.ts')
  const { statusLabel } = await import('./enrich.ts')
  assert.equal(showWeight({ ...show('A', 1, []), vote: 1 }), 2)
  const lib = [show('A', 1, [c(5), c(6)]), { ...show('B', 2, [c(6), c(7)]), vote: -1 as const }]
  const ids = recommend(lib).map(r => r.tmdbId)
  assert.deepEqual(ids, [5, 6], 'B-only pick 7 dropped; shared pick 6 ranked below 5')
  assert.ok(recommend(lib).every(r => r.because.every(b => b.title !== 'B')))
  const merged = mergeLibrary({ generatedAt: '', region: 'US', source: 'csv', shows: [{ ...show('A', 1, []), vote: 1 }] }, { generatedAt: '', region: 'US', source: 'csv', shows: [show('A', 1, [])] })
  assert.equal(merged.shows[0].vote, 1, 're-import keeps your vote')
  assert.equal(statusLabel('Canceled', 1), 'Canceled · 1 season')
  assert.equal(statusLabel('Returning Series', 4), 'Returning · 4 seasons')
})

test('providersByCountry keeps streaming services per country; whereOnMine inverts it', async () => {
  const { providersByCountry, whereOnMine } = await import('./enrich.ts')
  const p = (n: string) => ({ provider_name: n, logo_path: '/x.png' })
  const w = providersByCountry({ results: { BE: { flatrate: [p('Amazon Prime Video')] }, FR: { flatrate: [p('Netflix')] }, NL: { flatrate: [p('Netflix'), p('Amazon Prime Video')] }, DE: { buy: [p('Apple TV')] } } })
  assert.deepEqual(Object.keys(w).sort(), ['BE', 'FR', 'NL'], 'buy-only country dropped')
  assert.deepEqual(whereOnMine(w, ['Netflix']), { Netflix: ['FR', 'NL'] })
})
