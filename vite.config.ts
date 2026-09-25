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
      // injectManifest (SW próprio em src/sw.ts) em vez do generateSW padrão
      // — necessário pra ter handlers customizados de `push`/
      // `notificationclick` (Web Push), que o SW auto-gerado não suporta.
      // Precache, navigateFallback e runtimeCaching (antes configurados aqui
      // via `workbox:` — chave que só vale pra generateSW) agora são
      // registrados manualmente dentro do src/sw.ts.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectManifest: {
        // Só o app shell (HTML + chunk de entrada, que já inclui router/
        // pinia/ícones) entra no precache — os 140+ chunks de view/rota
        // (code-split por rota, ver src/router/index.ts) ficam de fora.
        // Eles são cacheados sob demanda pelo runtime caching
        // (StaleWhileRevalidate, src/sw.ts) conforme o usuário navega —
        // igual já acontecia pra tudo que não estava no precache.
        // Precache com os 149 chunks levava vários segundos pra instalar
        // (tinha que baixar tudo antes do SW conseguir ativar), o que
        // atrapalhava inclusive ferramentas de auditoria (PWABuilder) que
        // fazem só uma visita rápida e não esperam a instalação terminar.
        globPatterns: ['index.html', 'assets/index-*.{js,css}'],
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
      },
      devOptions: {
        // permite testar o SW com `npm run dev` sem precisar de build
        enabled: false,
      },
    }),
  ],
  // Acesso pela rede de casa via portless em modo LAN (https://domus.local).
  server: {
    allowedHosts: ['.localhost', '.local'],
  },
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
