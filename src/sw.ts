/// <reference lib="webworker" />
import { cleanupOutdatedCaches, precacheAndRoute, createHandlerBoundToURL, type PrecacheEntry } from 'workbox-precaching'
import { registerRoute, NavigationRoute } from 'workbox-routing'
import { StaleWhileRevalidate, CacheFirst, NetworkFirst } from 'workbox-strategies'
import { ExpirationPlugin } from 'workbox-expiration'
import { CacheableResponsePlugin } from 'workbox-cacheable-response'
import { isSupabaseHostname } from './lib/supabaseHost'

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | PrecacheEntry)[] }

// Mantidos em sincronia com src/lib/pwa.ts (o app lê/apaga esses caches).
const SHARE_TARGET_PATH = '/share-target'
const SHARE_CACHE = 'domus-share'
const SHARE_FILE_KEY = '/share-target/file'
const SHARE_TEXT_KEY = '/share-target/text'

// Direto (*.supabase.co) ou pelo proxy (host de VITE_SUPABASE_URL): as regras de Storage
// (privado, sem cache) e de REST (rede primeiro) valem nos dois.
const isSupabaseHost = (url: URL) => isSupabaseHostname(url.hostname, import.meta.env.VITE_SUPABASE_URL)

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

// Imagens do Storage do Supabase (comprovantes, anexos do chat) ficam fora:
// são dados da pessoa e não podem sobrar no aparelho depois de sair da conta.
registerRoute(
  ({ request, url }) => ['image', 'font'].includes(request.destination) && !isSupabaseHost(url),
  new CacheFirst({
    cacheName: 'domus-media',
    plugins: [new ExpirationPlugin({ maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 30 })],
  }),
)

registerRoute(
  /^https:\/\/fonts\.(googleapis|gstatic)\.com\//,
  new StaleWhileRevalidate({ cacheName: 'domus-google-fonts' }),
)

// Consultas (REST) do Supabase: rede primeiro, cache só quando a rede FALHA
// (offline). Sem networkTimeoutSeconds de propósito — com timeout, rede lenta
// mostrava saldo antigo sem aviso. Auth, Storage e edge functions nunca
// entram. Limite de entradas/idade e o cache é apagado ao sair da conta
// (PRIVATE_CACHES, useAuth.signOut).
registerRoute(
  ({ url }) => isSupabaseHost(url) && url.pathname.startsWith('/rest/v1/'),
  new NetworkFirst({
    cacheName: 'domus-supabase',
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 60 * 60 * 24, purgeOnQuotaError: true }),
    ],
  }),
)

// Share Target (manifest.webmanifest): Android "Compartilhar → Domus" manda
// um POST multipart pra /share-target. O arquivo/texto fica num cache
// temporário e o app abre o chat do Cato com o anexo pronto (Chat.vue lê e
// apaga). 303 pra virar GET na navegação.
registerRoute(
  ({ url }) => url.pathname === SHARE_TARGET_PATH,
  async ({ request }) => {
    try {
      const form = await request.formData()
      const cache = await caches.open(SHARE_CACHE)
      await Promise.all((await cache.keys()).map((k) => cache.delete(k)))
      const file = form.get('file')
      if (file instanceof File && file.size > 0) {
        await cache.put(SHARE_FILE_KEY, new Response(file, {
          headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name || 'compartilhado') },
        }))
      }
      const text = ['title', 'text', 'url']
        .map((k) => form.get(k))
        .filter((v): v is string => typeof v === 'string' && v.trim() !== '')
        .join('\n')
      if (text) await cache.put(SHARE_TEXT_KEY, new Response(text))
    } catch (err) {
      console.error('Share target: não consegui ler o compartilhamento', err)
    }
    return Response.redirect('/chat?shared=1', 303)
  },
  'POST',
)

// registerType 'prompt' — UpdatePrompt.vue chama updateServiceWorker() que
// posta essa mensagem no worker em espera; sem esse listener o SW nunca
// assume e o usuário fica preso na versão antiga mesmo confirmando o update.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting()
})

// Web Push — evento disparado pelo push service (FCM/Mozilla/etc) quando a
// edge function web-push-notify envia a notificação. Payload é o JSON
// montado em supabase/functions/web-push-notify/index.ts: { title, body, url, tag }.
// Com `tag`, um aviso novo do mesmo assunto substitui o anterior na barra em
// vez de empilhar.
self.addEventListener('push', (event) => {
  let data: { title?: string; body?: string; url?: string; tag?: string } = {}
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
      tag: data.tag,
      renotify: !!data.tag,
      data: { url: data.url || '/notifications' },
    } as NotificationOptions),
  )
})

// Toque na notificação: reaproveita a janela do app que já estiver aberta
// (foca e navega) em vez de abrir outra.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const path = (event.notification.data as { url?: string })?.url || '/notifications'
  const target = new URL(path, self.location.origin).href
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const existing = windows.find((c) => new URL(c.url).origin === self.location.origin) as WindowClient | undefined
    if (existing) {
      const focused = await existing.focus()
      if (focused.url !== target) await focused.navigate(target).catch(() => self.clients.openWindow(target))
      return
    }
    await self.clients.openWindow(target)
  })())
})

// O navegador pode trocar a inscrição de push (expirou/rotacionou). Aqui não
// há sessão do Supabase pra gravar a nova, então: reinscreve com as mesmas
// opções e avisa as janelas abertas; o app grava no banco ao receber a
// mensagem ou na próxima abertura (syncPushSubscription).
self.addEventListener('pushsubscriptionchange', (event) => {
  const e = event as Event & { oldSubscription?: PushSubscription | null; newSubscription?: PushSubscription | null; waitUntil(p: Promise<unknown>): void }
  e.waitUntil((async () => {
    try {
      let sub = e.newSubscription ?? null
      const key = e.oldSubscription?.options?.applicationServerKey
      if (!sub && key) sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
      const windows = await self.clients.matchAll({ type: 'window' })
      windows.forEach((c) => c.postMessage({ type: 'PUSH_SUBSCRIPTION_CHANGED' }))
    } catch (err) {
      console.error('pushsubscriptionchange: não consegui reinscrever', err)
    }
  })())
})
