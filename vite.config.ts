import { fileURLToPath, URL } from 'node:url'
import { execSync } from 'node:child_process'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import vueDevTools from 'vite-plugin-vue-devtools'
import { VitePWA } from 'vite-plugin-pwa'
import pkg from './package.json'

// Hash curto do commit em build time — junto com a versão do package.json,
// dá pra confirmar visualmente (rodapé da sidebar) se um deploy realmente
// atualizou, sem depender de lembrar de bumpar version manualmente a cada
// deploy. 'dev' como fallback fora de um checkout git (ex: alguns ambientes
// de build empacotado).
const commitHash = (() => {
  try {
    return execSync('git rev-parse --short HEAD').toString().trim()
  } catch {
    return 'dev'
  }
})()

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    vueJsx(),
    vueDevTools(),
    VitePWA({
      // manifest já existe como arquivo estático em public/manifest.webmanifest
      // (linkado manualmente em index.html) — não deixar o plugin gerar outro.
      manifest: false,
      injectRegister: false,
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'favicon.ico', 'icons/*.png'],
      workbox: {
        // SPA: qualquer navegação sem match direto no cache cai no shell
        // precacheado (index.html), não numa página offline estática — assim
        // o Vue Router continua funcionando offline. A UX de "sem conexão"
        // é tratada dentro do app (ver useOnlineStatus / OfflineBanner.vue).
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/supabase\//, /^\/api\//],
        // PNGs de conteúdo (ex. images/cato.png, ~5MB) ficam de fora do
        // precache — pesado demais pra baixar no primeiro load só pra
        // habilitar offline; usam a estratégia CacheFirst em runtimeCaching
        // abaixo, populada sob demanda conforme o usuário navega.
        globPatterns: ['**/*.{js,css,html,ico,svg,woff2}'],
        // O bundle principal do app passa de 2MB (limite default do
        // Workbox) — sem esse teto maior ele fica de fora do precache e o
        // shell não carregaria offline. Code-splitting do bundle é uma
        // melhoria separada, fora do escopo desta auditoria PWA/mobile.
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: ({ request }) =>
              ['style', 'script', 'worker'].includes(request.destination),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'domus-assets' },
          },
          {
            urlPattern: ({ request }) =>
              ['image', 'font'].includes(request.destination),
            handler: 'CacheFirst',
            options: {
              cacheName: 'domus-media',
              expiration: { maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\//,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'domus-google-fonts' },
          },
          {
            urlPattern: ({ url }) => url.hostname.endsWith('.supabase.co'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'domus-supabase',
              networkTimeoutSeconds: 8,
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      devOptions: {
        // permite testar o SW com `npm run dev` sem precisar de build
        enabled: false,
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    },
  },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_COMMIT__: JSON.stringify(commitHash),
    __APP_BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
})
