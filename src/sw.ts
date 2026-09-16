/// <reference lib="webworker" />
import { cleanupOutdatedCaches, precacheAndRoute, createHandlerBoundToURL, type PrecacheEntry } from 'workbox-precaching'
import { registerRoute, NavigationRoute } from 'workbox-routing'
import { StaleWhileRevalidate, CacheFirst, NetworkFirst } from 'workbox-strategies'
import { ExpirationPlugin } from 'workbox-expiration'
import { CacheableResponsePlugin } from 'workbox-cacheable-response'

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | PrecacheEntry)[] }

cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)

// SPA: qualquer navegação sem match direto no cache cai no shell precacheado
// (index.html), não numa página offline estática — assim o Vue Router
// continua funcionando offline. A UX de "sem conexão" é tratada dentro do
// app (ver useOnlineStatus / OfflineBanner.vue). Migrado do
// `workbox.navigateFallback` do generateSW (vite.config.ts).
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), {
  denylist: [/^\/supabase\//, /^\/api\//],
}))

registerRoute(
  ({ request }) => ['style', 'script', 'worker'].includes(request.destination),
  new StaleWhileRevalidate({ cacheName: 'domus-assets' }),
)

registerRoute(
  ({ request }) => ['image', 'font'].includes(request.destination),
  new CacheFirst({
    cacheName: 'domus-media',
    plugins: [new ExpirationPlugin({ maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 30 })],
  }),
)

registerRoute(
  /^https:\/\/fonts\.(googleapis|gstatic)\.com\//,
  new StaleWhileRevalidate({ cacheName: 'domus-google-fonts' }),
)

registerRoute(
  ({ url }) => url.hostname.endsWith('.supabase.co'),
  new NetworkFirst({
    cacheName: 'domus-supabase',
    networkTimeoutSeconds: 8,
    plugins: [new CacheableResponsePlugin({ statuses: [0, 200] })],
  }),
)

// registerType 'prompt' — UpdatePrompt.vue chama updateServiceWorker() que
// posta essa mensagem no worker em espera; sem esse listener o SW nunca
// assume e o usuário fica preso na versão antiga mesmo confirmando o update.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting()
})

// Web Push — evento disparado pelo push service (FCM/Mozilla/etc) quando a
// edge function web-push-notify envia a notificação. Payload é o JSON
// montado em supabase/functions/web-push-notify/index.ts: { title, body, url }.
self.addEventListener('push', (event) => {
  let data: { title?: string; body?: string; url?: string } = {}
  try {
    data = event.data?.json() ?? {}
  } catch {
    data = { title: 'Domus', body: event.data?.text() }
  }

  event.waitUntil(
    self.registration.showNotification(data.title || 'Domus', {
      body: data.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: data.url || '/notifications' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data as { url?: string })?.url || '/notifications'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsArr) => {
      const existing = clientsArr.find((c) => c.url.includes(url))
      if (existing) return existing.focus()
      return self.clients.openWindow(url)
    }),
  )
})
