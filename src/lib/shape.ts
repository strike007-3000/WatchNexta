// Top-level shape of each saved key, checked on the server before storing and in the browser before using.
// A wrong shape (e.g. an object where a list belongs) would otherwise crash every synced device on render.
const isObj = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v)
export const SHAPES: Record<string, (v: unknown) => boolean> = {
  'wc:library': v => v === null || (isObj(v) && Array.isArray((v as { shows?: unknown }).shows) && (v as { shows: unknown[] }).shows.every(s => isObj(s) && typeof (s as { id?: unknown }).id === 'string')),
  'wc:upNext': v => Array.isArray(v) && v.every(r => isObj(r) && typeof (r as { tmdbId?: unknown }).tmdbId === 'number'),
  'wc:dismissed': v => Array.isArray(v) && v.every(x => typeof x === 'number'),
  'wc:seasonDismissed': v => Array.isArray(v) && v.every(x => typeof x === 'string'),
  'wc:seasons': isObj,
  'wc:visits': isObj,
  'wc:recInfo': isObj,
  'wc:settings': v => isObj(v) && isObj((v as { ai?: unknown }).ai),
}
export const validShape = (key: string, v: unknown) => SHAPES[key]?.(v) ?? false
