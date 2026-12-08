// Shape of each saved key, checked on the server before storing, in the browser before using, and on JSON import.
// Every field the UI reads is checked, so one malformed record can't crash every synced device on render.
type V = (v: unknown) => boolean
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const str: V = v => typeof v === 'string'
const num: V = v => typeof v === 'number' && Number.isFinite(v)
const opt = (f: V): V => v => v == null || f(v) // null too: the UI treats missing and null alike
const arr = (f: V): V => v => Array.isArray(v) && v.every(f)
/** Object with these fields (extra fields are allowed and ignored). */
const rec = (fields: Record<string, V>): V => v => isObj(v) && Object.entries(fields).every(([k, f]) => f(v[k]))
const map = (f: V): V => v => isObj(v) && Object.values(v).every(f)

const provider = rec({ name: str, logo: str })
const candidate = { tmdbId: num, title: str, year: opt(num), poster: opt(str), backdrop: opt(str), overview: opt(str), genres: arr(str), rating: opt(num), votes: opt(num) }
const show = rec({
  id: str, imdbId: opt(str), tmdbId: opt(num), title: str, kind: v => v === 'series' || v === 'mini' || v === 'special',
  year: opt(num), endYear: opt(num), genres: arr(str), imdbRating: opt(num), votes: opt(num), yourRating: opt(num), tmdbRating: opt(num),
  runtime: opt(num), overview: opt(str), poster: opt(str), backdrop: opt(str), network: opt(str), providers: opt(arr(provider)),
  providersRegion: opt(str), trailer: opt(str), recs: opt(arr(rec(candidate))), status: opt(str), seasons: opt(num), addedAt: opt(str), vote: opt(v => v === 1 || v === -1),
  progress: opt(v => Array.isArray(v) && (v.length === 2 || v.length === 3) && v.every(num)),
})
export const validLibrary = rec({ region: str, shows: arr(show) })
const upNext = rec({ ...candidate, score: num, because: arr(rec({ title: str, yourRating: opt(num) })) })
const season = rec({ s: opt(arr(v => Array.isArray(v) && v.length === 2 && num(v[0]) && str(v[1]))), ep: opt(v => Array.isArray(v) && v.length === 3 && num(v[0]) && num(v[1]) && str(v[2])), n: opt(num), air: opt(str), last: opt(str), at: num })

export const SHAPES: Record<string, V> = {
  'wc:library': v => v === null || validLibrary(v),
  'wc:upNext': arr(upNext),
  'wc:dismissed': arr(num),
  'wc:seasonDismissed': arr(str),
  'wc:seasons': map(season),
  'wc:visits': rec({ prev: opt(str), last: opt(str) }),
  'wc:recInfo': map(rec({ st: opt(str), n: opt(num), p: arr(provider), r: str, at: num })),
  'wc:settings': v => isObj(v) && isObj(v.ai),
}
export const validShape = (key: string, v: unknown) => SHAPES[key]?.(v) ?? false
