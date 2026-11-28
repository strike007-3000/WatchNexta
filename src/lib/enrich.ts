import type { Candidate, Provider, RecInfo, Show } from './types'

/** Calls a TMDB v3 path (e.g. "/tv/1399") and returns parsed JSON. */
export type Tmdb = (path: string) => Promise<any>

const IMG = 'https://image.tmdb.org/t/p/'
export const img = (path: string | null | undefined, size = 'w342') => (path ? IMG + size + path : undefined)
const yearOf = (d?: string) => (d ? +d.slice(0, 4) || undefined : undefined)

/** Builds a TMDB client. A token goes straight to TMDB; without one we use our own /api/tmdb proxy. */
export function tmdbClient(opts: { token?: string; fetchImpl?: typeof fetch } = {}): Tmdb {
  const f = opts.fetchImpl ?? fetch
  return async path => {
    const url = opts.token ? `https://api.themoviedb.org/3${path}` : `/api/tmdb${path}`
    const r = await f(url, { headers: opts.token ? { Authorization: `Bearer ${opts.token}` } : {}, signal: AbortSignal.timeout(15_000) })
    if (!r.ok) throw new Error(`TMDB ${r.status} on ${path}`)
    return r.json()
  }
}

/** Resolves to a genre-id → name map, or null if TMDB is unreachable (no token, no proxy). */
export async function probeTmdb(tmdb: Tmdb): Promise<Record<number, string> | null> {
  try {
    const { genres } = await tmdb('/genre/tv/list')
    return Object.fromEntries(genres.map((g: any) => [g.id, g.name]))
  } catch {
    return null
  }
}

export const toCandidate = (r: any, genreMap: Record<number, string>): Candidate => ({
  tmdbId: r.id,
  title: r.name ?? r.title,
  year: yearOf(r.first_air_date),
  poster: img(r.poster_path),
  backdrop: img(r.backdrop_path, 'w1280'),
  overview: r.overview || undefined,
  genres: (r.genre_ids ?? r.genres?.map((g: any) => g.id) ?? []).map((id: number) => genreMap[id]).filter(Boolean),
  rating: r.vote_average || undefined,
  votes: r.vote_count || undefined,
})

/** Subscription (or free) services for one country from a TMDB response with watch/providers appended. */
const servicesIn = (prov: any): Provider[] => (prov?.flatrate ?? prov?.free ?? prov?.ads ?? []).slice(0, 6).map((p: any) => ({ name: p.provider_name, logo: img(p.logo_path, 'w92')! }))
const providersOf = (d: any, region: string): Provider[] => servicesIn(d['watch/providers']?.results?.[region])

/** Every country's subscription/free services from a TMDB /tv/{id}/watch/providers response. Countries with none are left out. */
export const providersByCountry = (d: any): Record<string, Provider[]> =>
  Object.fromEntries(Object.entries(d?.results ?? {}).map(([c, p]) => [c, servicesIn(p)] as const).filter(([, l]) => l.length))

/** For each of your services, the countries it streams the show in: { Netflix: ['BE', 'FR'] }. */
export function whereOnMine(world: Record<string, Provider[]>, mine: string[]): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const [c, l] of Object.entries(world)) for (const p of l) if (mine.includes(p.name)) (out[p.name] ??= []).push(c)
  return out
}

export const recInfoOf = (d: any, region: string, now = Date.now()): RecInfo => ({ st: d.status || undefined, n: d.number_of_seasons || undefined, p: providersOf(d, region), r: region, at: now })

/** "Ended · 2 seasons", "Canceled · 1 season", "Returning · 4 seasons". */
export function statusLabel(st?: string, n?: number) {
  const s = st === 'Returning Series' ? 'Returning' : st === 'In Production' || st === 'Planned' ? 'Upcoming' : st
  return [s, n && `${n} season${n === 1 ? '' : 's'}`].filter(Boolean).join(' · ')
}

/** Full TMDB detail for a TV id, merged onto `base`. */
export async function tmdbDetails(tmdb: Tmdb, id: number, base: Show, genreMap: Record<number, string>, region: string): Promise<Show> {
  const d = await tmdb(`/tv/${id}?append_to_response=videos,watch/providers,recommendations,external_ids`)
  const trailer = d.videos?.results?.find((v: any) => v.site === 'YouTube' && v.type === 'Trailer') ?? d.videos?.results?.find((v: any) => v.site === 'YouTube')
  return {
    ...base,
    tmdbId: id,
    imdbId: base.imdbId ?? d.external_ids?.imdb_id ?? undefined,
    title: base.title || d.name,
    year: base.year ?? yearOf(d.first_air_date),
    endYear: d.in_production ? undefined : yearOf(d.last_air_date),
    genres: base.genres.length ? base.genres : d.genres.map((g: any) => g.name),
    tmdbRating: d.vote_average || undefined,
    runtime: base.runtime ?? d.episode_run_time?.[0],
    overview: d.overview || base.overview,
    poster: img(d.poster_path) ?? base.poster,
    backdrop: img(d.backdrop_path, 'w1280') ?? base.backdrop,
    network: d.networks?.[0]?.name,
    providersRegion: region,
    providers: providersOf(d, region),
    status: d.status || undefined,
    seasons: d.number_of_seasons || undefined,
    trailer: trailer?.key,
    recs: (d.recommendations?.results ?? []).slice(0, 20).map((r: any) => toCandidate(r, genreMap)),
  }
}

async function viaTvmaze(show: Show, f: typeof fetch): Promise<Show> {
  const r = await f(`https://api.tvmaze.com/lookup/shows?imdb=${show.imdbId}`)
  if (!r.ok) return show
  const t = await r.json()
  return {
    ...show,
    genres: show.genres.length ? show.genres : t.genres ?? [],
    overview: stripTags(t.summary) || show.overview,
    poster: t.image?.medium ?? show.poster,
    backdrop: t.image?.original ?? show.backdrop,
    network: t.network?.name ?? t.webChannel?.name,
    endYear: t.ended ? yearOf(t.ended) : undefined,
  }
}

/** Enriches one show: TMDB when available, otherwise TVmaze (no key needed). Never throws. */
export async function enrichShow(show: Show, ctx: { tmdb?: Tmdb; genreMap?: Record<number, string> | null; region: string; fetchImpl?: typeof fetch }): Promise<Show> {
  const f = ctx.fetchImpl ?? fetch
  try {
    if (ctx.tmdb && ctx.genreMap) {
      const hit = show.tmdbId ? null : await ctx.tmdb(`/find/${show.imdbId}?external_source=imdb_id`)
      const found = show.tmdbId ?? hit.tv_results?.[0]?.id
      if (found) return await tmdbDetails(ctx.tmdb, found, show, ctx.genreMap, ctx.region)
      // TV specials are filed as movies on TMDB: take artwork only.
      const m = hit?.movie_results?.[0]
      if (m) return { ...show, overview: m.overview || show.overview, poster: img(m.poster_path), backdrop: img(m.backdrop_path, 'w1280'), tmdbRating: m.vote_average || undefined }
    }
    if (show.imdbId) return await viaTvmaze(show, f)
  } catch (e) {
    console.warn(`Could not enrich ${show.title}:`, (e as Error).message)
  }
  return show
}

/** Runs `fn` over items with limited concurrency, reporting progress. */
export async function pool<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>, onProgress?: (done: number) => void): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0, done = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i])
      onProgress?.(++done)
    }
  }))
  return out
}

/** TVmaze summaries are HTML. Output is rendered as React text, but drop any stray angle brackets so no tag fragment survives. */
export function stripTags(html?: string | null) {
  if (html == null) return undefined
  // Repeat until stable so removing one tag can't splice a new one together (CodeQL js/incomplete-multi-character-sanitization).
  let out = html, prev
  do { prev = out; out = out.replace(/<[^>]*>/g, '') } while (out !== prev)
  return out.replace(/[<>]/g, '')
}
