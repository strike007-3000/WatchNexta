// Service worker: only shows push notifications (no offline caching). Registered from Settings → Notifications.
self.addEventListener('push', e => {
  let m = {}
  try { m = e.data?.json() ?? {} } catch {}
  // Safari drops push permission if a push shows nothing, so always show something.
  e.waitUntil(self.registration.showNotification(m.title || 'WatchNexta', { body: m.body || 'Something new to watch today', icon: '/favicon.svg', tag: m.key, data: { url: m.url || '/' } }))
})
self.addEventListener('notificationclick', e => {
  e.notification.close()
  const url = new URL(e.notification.data?.url || '/', self.location.origin).href
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(ws => {
    const w = ws.find(c => c.url.startsWith(self.location.origin))
    return w ? w.navigate(url).then(c => (c || w).focus()) : self.clients.openWindow(url)
  }))
})
