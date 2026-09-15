/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

// Injetados pelo vite.config.ts (build-time, define) — versão do package.json
// + hash curto do commit, pra dar pra confirmar visualmente se um deploy
// realmente atualizou (ver rodapé da sidebar, AppSidebar.vue).
declare const __APP_VERSION__: string
declare const __APP_COMMIT__: string
declare const __APP_BUILD_TIME__: string
