import { useEffect, useState } from 'react'

// shortcut: localStorage caps at ~5 MB (≈1,500 enriched shows); move to IndexedDB if libraries get bigger.
export function useLocal<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => {
    try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : initial } catch { return initial }
  })
  useEffect(() => {
    try { v === null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(v)) }
    catch (e) { console.warn(`Could not save ${key}:`, e) }
  }, [key, v])
  return [v, setV] as const
}

export const KEYS = { library: 'wc:library', upNext: 'wc:upNext', dismissed: 'wc:dismissed', settings: 'wc:settings' }
