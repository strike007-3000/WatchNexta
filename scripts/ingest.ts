/**
 * One-time build step: ./data/*.csv (your IMDb exports) → public/library.json.
 * Uses TMDB when TMDB_READ_TOKEN is set, otherwise TVmaze. Responses are cached in .cache/ for 7 days (REFRESH=1 ignores the cache).
 */
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import { existsSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { parseImdbCsv } from '../src/lib/csv.ts'
import { enrichShow, pool, probeTmdb, tmdbClient } from '../src/lib/enrich.ts'
import type { Library } from '../src/lib/types.ts'

const region = (process.env.WATCH_REGION || 'US').toUpperCase()
const token = process.env.TMDB_READ_TOKEN

// Cache every GET on disk; TVmaze allows ~20 req/10s so we also pace uncached calls.
await mkdir('.cache', { recursive: true })
const cachedFetch: typeof fetch = async (input, init) => {
  const url = String(input)
  const file = `.cache/${createHash('sha1').update(url).digest('hex')}.json`
  const fresh = existsSync(file) && !process.env.REFRESH && Date.now() - statSync(file).mtimeMs < 7 * 864e5 // streaming services and recs change
  if (fresh) return new Response(await readFile(file, 'utf8'))
  if (url.includes('tvmaze')) await new Promise(r => setTimeout(r, 550))
  const r = await fetch(url, init)
  const body = await r.text()
  if (r.ok) await writeFile(file, body)
  return new Response(body, { status: r.status })
}

const files = existsSync('data') ? (await readdir('data')).filter(f => f.endsWith('.csv')).map(f => `data/${f}`) : []
if (!files.length) { files.push('public/sample.csv'); console.log('No CSVs in ./data, using public/sample.csv') }
const shows = parseImdbCsv(await Promise.all(files.map(f => readFile(f, 'utf8'))))
console.log(`${shows.length} series from ${files.join(', ')}`)

const tmdb = token ? tmdbClient({ token, fetchImpl: cachedFetch }) : undefined
const genreMap = tmdb ? await probeTmdb(tmdb) : null
console.log(genreMap ? `Enriching via TMDB (region ${region})` : 'No TMDB_READ_TOKEN: enriching via TVmaze (no recommendations)')

const enriched = await pool(shows, tmdb ? 8 : 2, s => enrichShow(s, { tmdb, genreMap, region, fetchImpl: cachedFetch }),
  n => process.stdout.write(`\r  ${n}/${shows.length}`))
console.log()

const lib: Library = { generatedAt: new Date().toISOString(), region, source: genreMap ? 'tmdb' : 'tvmaze', shows: enriched }
await writeFile('public/library.json', JSON.stringify(lib))
const missing = enriched.filter(s => !s.poster).map(s => s.title)
console.log(`Wrote public/library.json. ${enriched.length - missing.length}/${enriched.length} with artwork.${missing.length ? ' Missing: ' + missing.join(', ') : ''}`)
