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
      const show: Show = {
        id, imdbId: id, kind,
        title: r.Title || r['Original Title'] || id,
        year: num(r.Year),
        genres: (r.Genres || '').split(',').map(g => g.trim()).filter(Boolean),
        imdbRating: num(r['IMDb Rating']),
        votes: num(r['Num Votes']),
        yourRating: num(r['Your Rating']),
        runtime: num(r['Runtime (mins)']),
      }
      const prev = byId.get(id)
      // A row carrying your rating wins over a plain watchlist row.
      byId.set(id, prev ? { ...prev, ...strip(show), yourRating: show.yourRating ?? prev.yourRating } : show)
    }
  }
  return [...byId.values()]
}

const strip = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>
