export type Kind = 'series' | 'mini' | 'special'

/** A show TMDB recommends; kept small so the whole library stays small in browser storage. */
export interface Candidate {
  tmdbId: number
  title: string
  year?: number
  poster?: string
  backdrop?: string
  overview?: string
  genres: string[]
  rating?: number
  votes?: number
}

export interface Provider { name: string; logo: string }

export interface Show {
  id: string // IMDb tt-id, or tmdb:<id> for shows added without one
  imdbId?: string
  tmdbId?: number
  title: string
  kind: Kind
  year?: number
  endYear?: number
  genres: string[]
  imdbRating?: number
  votes?: number
  yourRating?: number
  tmdbRating?: number
  runtime?: number
  overview?: string
  poster?: string
  backdrop?: string
  network?: string
  providers?: Provider[]
  providersRegion?: string // country `providers` was fetched for
  trailer?: string // YouTube key
  recs?: Candidate[]
  status?: string // TMDB: Returning Series, Ended, Canceled…
  seasons?: number
  addedAt?: string // ISO date-time, set when added by hand (imports have none)
  progress?: [number, number, number?] // [season, last episode watched, episodes in that season]
  vote?: 1 | -1 // 👍 counts double for recommendations; 👎 = dropped: votes against its picks, no season alerts
}

/** Status, season count and streaming services for a show not in the library, cached a week per country. */
export interface RecInfo { st?: string; n?: number; p: Provider[]; r: string; at: number }

export interface Library {
  generatedAt: string
  region: string
  source: 'tmdb' | 'tvmaze' | 'csv'
  shows: Show[]
}

export interface Rec extends Candidate {
  score: number
  because: { title: string; yourRating?: number }[]
}
