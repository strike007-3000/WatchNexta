// Browser side of push notifications: service worker + push subscription, saved per profile by functions/api/push.

/** 'ok': can subscribe · 'install': iPhone/iPad Safari tab, needs Add to Home Screen first · 'no': this browser can't. */
export function pushSupport(): 'ok' | 'install' | 'no' {
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return 'ok'
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)) ? 'install' : 'no'
}

export async function currentSub() {
  const reg = await navigator.serviceWorker.getRegistration('/')
  return (await reg?.pushManager.getSubscription()) ?? null
}

async function send(method: 'POST' | 'DELETE', body: unknown) {
  const r = await fetch('/api/push', { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `HTTP ${r.status}`)
}

/** Asks permission (must run from a tap), subscribes and sends a test notification. Also used for "Send test". */
export async function enablePush() {
  if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications are blocked. Allow them for this app in your phone\'s settings.')
  const r = await fetch('/api/push')
  if (!r.ok) throw new Error('Push isn\'t set up on this site yet.')
  const { key } = await r.json() as { key: string }
  const reg = await navigator.serviceWorker.register('/sw.js')
  await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription() ?? await reg.pushManager.subscribe({
    userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)),
  })
  await send('POST', sub.toJSON())
}

export async function disablePush() {
  const sub = await currentSub()
  if (!sub) return
  await send('DELETE', { endpoint: sub.endpoint }).catch(() => {}) // the Worker also drops dead subscriptions on its own
  await sub.unsubscribe()
}
