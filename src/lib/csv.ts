import Papa from 'papaparse'
import type { Kind, Show } from './types'

const KINDS: Record<string, Kind> = {
  'TV Series': 'series', tvSeries: 'series',
  'TV Mini Series': 'mini', 'TV Mini-Series': 'mini', tvMiniSeries: 'mini',
  'TV Special': 'special', tvSpecial: 'special',
}

const num = (v?: string) => (v && v.trim() !== '' && !isNaN(+v) ? +v : undefined)

/** Parses one or more IMDb exports (watchlist, ratings, lists, check-ins), keeps series only, dedupes by IMDb id. */
export function parseImdbCsv(texts: string[]): Show[] {
  const byId = new Map<string, Show>()
  for (const text of texts) {
    const { data } = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ''), { header: true, skipEmptyLines: true })
    for (const r of data) {
      const id = r.Const?.trim()
      const kind = KINDS[r['Title Type']?.trim()]
      if (!id?.startsWith('tt') || !kind) continue
      const prev = byId.get(id)
      const genres = (r.Genres || '').split(',').map(g => g.trim()).filter(Boolean)
      // A blank cell in a later file must not wipe what an earlier file had.
      const show: Show = {
        id, imdbId: id, kind,
        title: r.Title || r['Original Title'] || prev?.title || id,
        year: num(r.Year),
        genres: genres.length ? genres : (prev?.genres ?? []),
        imdbRating: num(r['IMDb Rating']),
        votes: num(r['Num Votes']),
        yourRating: num(r['Your Rating']),
        runtime: num(r['Runtime (mins)']),
      }
      // A row carrying your rating wins over a plain watchlist row.
      byId.set(id, prev ? { ...prev, ...strip(show), yourRating: show.yourRating ?? prev.yourRating } : show)
    }
  }
  return [...byId.values()]
}

const strip = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>
