#!/usr/bin/env python3
"""
Gerador do Relatório de Auditoria PWA & Responsividade Mobile — Domus.

Uso:
    cd docs/pwa-mobile-audit
    ./venv/bin/python gerar_relatorio.py

Regenera relatorio-auditoria-pwa-mobile.pdf a partir dos dados estruturados
abaixo (achados, checklist, recomendações, issues). Editar as listas FINDINGS /
CHECKLIST / ISSUES para atualizar o conteúdo numa nova rodada de auditoria.
"""
import os
from datetime import date

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import cm
from reportlab.lib.enums import TA_LEFT, TA_CENTER, TA_JUSTIFY
from reportlab.platypus import (
    BaseDocTemplate, PageTemplate, Frame, Paragraph, Spacer, Table,
    TableStyle, Image, NextPageTemplate, PageBreak, KeepTogether, HRFlowable,
)
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.pdfgen import canvas as pdfcanvas

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_PDF = os.path.join(HERE, "relatorio-auditoria-pwa-mobile.pdf")
ASSETS = os.path.join(HERE, "_assets")
os.makedirs(ASSETS, exist_ok=True)

# ---------------------------------------------------------------------------
# Paleta
# ---------------------------------------------------------------------------
COLOR_CRITICA = "#B91C1C"
COLOR_ALTA = "#EA580C"
COLOR_MEDIA = "#D97706"
COLOR_BAIXA = "#2563EB"
COLOR_FORTE = "#059669"
COLOR_INFO = "#6B7280"
COLOR_INK = "#111827"
COLOR_MUTED = "#4B5563"
COLOR_BG_SOFT = "#F3F4F6"

SEVERITY_COLOR = {
    "Crítica": COLOR_CRITICA,
    "Alta": COLOR_ALTA,
    "Média": COLOR_MEDIA,
    "Baixa": COLOR_BAIXA,
    "Informativa": COLOR_INFO,
}

REPORT_TITLE = "Relatório de Auditoria PWA & Responsividade Mobile — Domus"
REPORT_DATE = date(2026, 9, 15).strftime("%d/%m/%Y")

# ---------------------------------------------------------------------------
# Dados da auditoria
# ---------------------------------------------------------------------------

STACK_NOTA = (
    "Stack detectada: Vue 3.5 (Composition API/&lt;script setup&gt;) + Vite 6 como bundler, "
    "Vue Router 4 e Pinia 3 para roteamento/estado, Tailwind CSS 4 (tokens via @theme em "
    "src/assets/main.css, sem tailwind.config.js) como engine de estilização, Supabase "
    "(Postgres + Auth + Edge Functions) como backend e Cloudflare Workers/Wrangler como "
    "plataforma de deploy. Não há plugin de PWA instalado (vite-plugin-pwa/Workbox ausente "
    "do package.json) nem Service Worker manual no projeto. Os critérios do prompt foram "
    "adaptados para este stack da seguinte forma: manifest e tags de &lt;head&gt; foram checados "
    "diretamente em index.html (não há geração programática via framework); o Service Worker "
    "foi buscado tanto como arquivo estático em public/ quanto como registro via JS em src/ "
    "e vite.config.ts; responsividade foi avaliada pelas classes utilitárias Tailwind "
    "(breakpoints customizados em src/assets/main.css) e pela lógica de layout em Vue "
    "(SidebarProvider/useSidebar, AdminLayout); ergonomia de toque foi checada nos "
    "componentes .vue de layout, formulários financeiros e views de inventário/calendário, "
    "que concentram os principais padrões de interação reusados pelo restante da aplicação."
)

# --- 1. Findings ------------------------------------------------------------
# category: Manifest | ServiceWorker | Instalabilidade | Responsividade | Ergonomia

FINDINGS = [
    dict(id="F1", severity="Crítica", category="Manifest & Identidade",
         file="index.html", line="1–14 (arquivo inteiro)",
         desc="Nenhum manifest.json/.webmanifest no projeto e nenhum <link rel=\"manifest\"> "
              "no <head>. Sem manifest válido, o Chromium não considera a app instalável — "
              "beforeinstallprompt nunca dispara.",
         snippet='<head>\n  <meta charset="UTF-8" />\n  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />\n  <link rel="alternate icon" href="/favicon.ico" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n  <title>Domus - O seu lar, organizado</title>\n  <!-- sem <link rel="manifest"> -->\n</head>',
         impact="App não passa nos critérios de instalabilidade do Chromium (PWA installability "
                "checklist). Usuário Android nunca recebe o prompt nativo \"Adicionar à tela "
                "inicial\" com ícone/nome corretos.",
         fix='Criar public/manifest.webmanifest e referenciar em index.html:9:\n'
             '<link rel="manifest" href="/manifest.webmanifest" />\n\n'
             '{\n  "name": "Domus - O seu lar, organizado",\n  "short_name": "Domus",\n'
             '  "id": "/dashboard",\n  "start_url": "/dashboard",\n  "scope": "/",\n'
             '  "display": "standalone",\n  "background_color": "#111827",\n'
             '  "theme_color": "#111827",\n  "icons": [\n'
             '    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },\n'
             '    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },\n'
             '    { "src": "/icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }\n'
             '  ]\n}'),
    dict(id="F2", severity="Crítica", category="Manifest & Identidade",
         file="public/", line="—",
         desc="Nenhum ícone PNG 192×192 ou 512×512 existe no repositório (apenas favicon.svg/"
              ".ico e logos vetoriais em public/images/logo/). Não há variante \"maskable\".",
         snippet="find public -iname '*192*' -o -iname '*512*' -o -iname '*maskable*' → (vazio)",
         impact="Mesmo corrigindo o manifest (F1), a validação de ícones falha: Chromium exige "
                "ao menos um PNG ≥192px e recomenda 512px para a splash screen gerada.",
         fix="Exportar public/images/logo/logo-icon.svg para PNG em 192x192, 512x512 e uma "
             "variante maskable (com margem de segurança ~safe zone 40% conforme "
             "maskable.app) e referenciar no manifest do F1."),
    dict(id="F3", severity="Alta", category="Manifest & Identidade",
         file="index.html", line="8",
         desc="Sem <meta name=\"theme-color\"> no <head>.",
         snippet='<meta name="viewport" content="width=device-width, initial-scale=1.0" />\n<title>Domus - O seu lar, organizado</title>',
         impact="Barra de status/UI do navegador (Android Chrome) não assume a cor de marca; "
                "visual inconsistente entre navegador e app instalada.",
         fix='<meta name="theme-color" content="#111827" media="(prefers-color-scheme: dark)" />\n'
             '<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)" />'),
    dict(id="F4", severity="Alta", category="Manifest & Identidade",
         file="index.html", line="4–10",
         desc="Sem <link rel=\"apple-touch-icon\"> nem <meta name=\"apple-mobile-web-app-capable\">"
              " / apple-mobile-web-app-status-bar-style.",
         snippet='<link rel="icon" type="image/svg+xml" href="/favicon.svg" />\n<link rel="alternate icon" href="/favicon.ico" />',
         impact="iOS Safari (\"Adicionar à Tela de Início\") usa um recorte automático feio do "
                "favicon como ícone e abre em aba de navegador comum, não em modo standalone "
                "dedicado.",
         fix='<link rel="apple-touch-icon" href="/icons/apple-touch-icon-180.png" />\n'
             '<meta name="apple-mobile-web-app-capable" content="yes" />\n'
             '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />\n'
             '<meta name="apple-mobile-web-app-title" content="Domus" />'),
    dict(id="F5", severity="Informativa", category="Manifest & Identidade",
         file="index.html", line="2",
         desc='<html lang=""> com atributo de idioma vazio.',
         snippet='<html lang="">',
         impact="Não bloqueia instalabilidade, mas prejudica leitores de tela e sugestões de "
                "teclado/autofill sensíveis a idioma em mobile.",
         fix='<html lang="pt-BR">'),
    dict(id="F6", severity="Crítica", category="Service Worker & Offline",
         file="src/ (projeto inteiro)", line="—",
         desc="Nenhum Service Worker no projeto: busca por sw.js/service-worker*/workbox* "
              "(arquivos e strings) e por vite-plugin-pwa/registerSW no repo inteiro não retorna "
              "nenhum resultado. vite.config.ts:14-17 só registra plugin(), vueJsx(), "
              "vueDevTools() — nenhum plugin de PWA.",
         snippet="plugins: [\n  vue(),\n  vueJsx(),\n  vueDevTools(),\n]  // vite.config.ts:14-18 — sem plugin PWA",
         impact="Zero resiliência offline: sem rede, a aplicação simplesmente não carrega (tela "
                "branca). Sem estratégia de cache para JS/CSS/imagens/fontes, sem página de "
                "fallback offline, sem fluxo de aviso de nova versão disponível "
                "(skipWaiting/reload prompt).",
         fix="Adicionar vite-plugin-pwa em vite.config.ts:\n\n"
             "import { VitePWA } from 'vite-plugin-pwa'\n\n"
             "plugins: [\n  vue(), vueJsx(), vueDevTools(),\n  VitePWA({\n"
             "    registerType: 'prompt',\n    includeAssets: ['favicon.svg', 'favicon.ico'],\n"
             "    manifest: false, // usa public/manifest.webmanifest do F1\n"
             "    workbox: {\n      navigateFallback: '/offline.html',\n"
             "      runtimeCaching: [\n"
             "        { urlPattern: /\\.(?:png|jpg|jpeg|svg|woff2?)$/, handler: 'CacheFirst' },\n"
             "        { urlPattern: /\\/api\\//, handler: 'NetworkFirst' },\n"
             "      ],\n    },\n  }),\n]\n\n"
             "Criar public/offline.html como fallback e um composable useSWUpdate() que escuta "
             "o evento needRefresh do plugin para exibir um toast \"Nova versão disponível — "
             "atualizar\" (reaproveitando o ToastContainer.vue já existente)."),
    dict(id="F7", severity="Alta", category="Instalabilidade",
         file="src/ (projeto inteiro)", line="—",
         desc="Nenhuma escuta de window.addEventListener('beforeinstallprompt', ...) ou "
              "'appinstalled' no código-fonte.",
         snippet="grep -rn 'beforeinstallprompt|appinstalled' src/ → (vazio)",
         impact="Sem captura do evento, é impossível oferecer um botão \"Instalar app\" "
                "dentro da UI (ex.: no SidebarWidget ou UserMenu) — a app depende 100% do "
                "navegador decidir exibir o prompt nativo, quando decide. Consequência direta "
                "de F1/F2/F6 (sem manifest+ícones+SW válidos, o evento nem chega a disparar).",
         fix="Composable useInstallPrompt(): capturar e guardar o evento, expor "
             "promptInstall() para um botão dedicado (ex. em SidebarWidget.vue) e escutar "
             "'appinstalled' para esconder esse botão depois de instalado."),
    dict(id="F8", severity="Alta", category="Responsividade & Overflow",
         file="src/components/layout/header/NotificationMenu.vue", line="4",
         desc='O botão que abre o painel de notificações usa classe "hidden lg:flex" — só '
              "existe visualmente a partir de 1024px.",
         snippet='<button\n  class="relative hidden lg:flex h-11 w-11 items-center justify-center ..."\n  @click="toggleDropdown"\n>',
         impact="Em qualquer viewport mobile (<1024px) o sino de notificações simplesmente não "
                "é renderizado no header. Não existe atalho para ver notificações — o único "
                "caminho é navegar manualmente até /settings/notifications.",
         fix="Renderizar o botão em todas as larguras (remover 'hidden lg:flex' → usar apenas "
             "'flex') e adaptar o painel dropdown (linha 24-26) para abrir em modo full-screen/"
             "bottom-sheet abaixo de sm, em vez de posicionamento absolute fixo em pixels."),
    dict(id="F9", severity="Média", category="Responsividade & Overflow",
         file="src/composables/useSidebar.ts", line="49–55",
         desc="Detecção de 'mobile' em JS usa breakpoint 768px só para auto-fechar o drawer no "
              "resize (isMobile = window.innerWidth < 768), enquanto o CSS (AppSidebar.vue) só "
              "ancora a sidebar de forma fixa a partir de lg: (1024px).",
         snippet="const handleResize = () => {\n  const mobile = window.innerWidth < 768\n  isMobile.value = mobile\n  if (!mobile) {\n    isMobileOpen.value = false\n  }\n}",
         impact="Entre 768px e 1023px (tablets em portrait, ex. iPad 810px, Surface Go 800px) a "
                "sidebar nunca fica ancorada/persistente — sempre se comporta como drawer "
                "mobile mesmo havendo espaço de tela de sobra para exibi-la fixa, como acontece "
                "≥1024px. Não é uma quebra funcional (o hamburguer ainda abre o drawer via "
                "checagem independente em AppHeader.vue:105), mas é uma inconsistência de "
                "breakpoint entre a camada JS e a CSS que produz uma experiência de tablet "
                "sub-ótima.",
         fix="Unificar o breakpoint: usar 1024 tanto no handleResize (useSidebar.ts:50) quanto "
             "nas classes lg: do AppSidebar.vue, ou introduzir um breakpoint 'md' dedicado a "
             "tablet com layout intermediário."),
    dict(id="F10", severity="Média", category="Responsividade & Overflow",
         file="src/components/layout/AppSidebar.vue e mais 13 arquivos", line="4 (e outros)",
         desc="Uso de h-screen/min-h-screen (100vh) em vez de h-dvh/min-h-dvh em toda a base de "
              "código. Nenhuma ocorrência de dvh/svh/lvh no projeto.",
         snippet="'fixed mt-16 flex flex-col lg:mt-0 top-0 px-5 left-0 ... h-screen transition-all ...' — AppSidebar.vue:4",
         impact="Em Safari iOS e Chrome Android, 100vh é calculado incluindo a área coberta pela "
                "barra de endereço/URL, que recolhe e expande durante o scroll. Isso causa corte "
                "de conteúdo na parte inferior e um 'salto' de layout perceptível ao rolar em "
                "telas de auth, sidebar mobile e modais full-height.",
         fix="Trocar h-screen → h-dvh e min-h-screen → min-h-dvh nos containers de viewport "
             "cheio (AppSidebar.vue:4, AdminLayout.vue:2, FullScreenLayout.vue, telas de Auth)."),
    dict(id="F11", severity="Média", category="Responsividade & Overflow",
         file="src/views/Overview/Calendar.vue", line="296–298",
         desc="Tooltip do mapa de calor (receitas/despesas/cartões por dia) só é acionado via "
              "mouseenter/mousemove/mouseleave, sem handler de touchstart/click equivalente.",
         snippet='frame.addEventListener("mouseenter", (e) => showHeatTooltip(e as MouseEvent, date || ""));\n'
                 'frame.addEventListener("mousemove", (e) => moveHeatTooltip(e as MouseEvent));\n'
                 'frame.addEventListener("mouseleave", hideHeatTooltip);',
         impact="Em dispositivos touch, o usuário nunca vê o conteúdo do tooltip (resumo do dia) "
                "no mapa de calor do calendário — informação fica inacessível no mobile.",
         fix="Adicionar 'click'/'touchstart' no frame do dia que alterna a visibilidade do "
             "heatTooltip (ou reaproveitar o DayDetailPanel já existente, que abre ao "
             "selecionar o dia, como único canal também no desktop)."),
    dict(id="F12", severity="Baixa", category="Responsividade & Overflow",
         file="src/components/layout/header/SearchBar.vue", line="2",
         desc='Busca global ("Pergunte ao Cato") envolvida em <div class="hidden lg:block"> — '
              "sem componente equivalente exposto no header mobile.",
         snippet='<div class="hidden lg:block">\n  <form @submit.prevent="handleSubmit">',
         impact="Ação de busca rápida por atalho de teclado (Cmd/Ctrl+K) e o campo de busca "
                "ficam indisponíveis no mobile — mitigado parcialmente pelo item de menu "
                "\"Falar com Cato\", mas sem o atalho direto do header.",
         fix="Expor um ícone de busca no AppHeader mobile que abre a SearchBar em modo "
             "overlay/full-screen."),
    dict(id="F13", severity="Crítica", category="Ergonomia & Touch Targets",
         file="src/views/Inventory/Items.vue", line="247, 269",
         desc="Botões de ação (Editar/Excluir) do card de item só aparecem via "
              "\"opacity-0 group-hover:opacity-100\" — sem :focus-visible nem fallback para "
              "toque — e o card inteiro tem @click que abre o detalhe.",
         snippet='<div class="group h-full flex flex-col ... cursor-pointer" @click="openDetailItem(item)"> <!-- linha 247 -->\n  ...\n  <div class="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity" @click.stop> <!-- linha 269 -->\n    <button class="w-7 h-7 ..." @click="openEditItem(item)">',
         impact="Em touch, não existe estado :hover persistente: o primeiro toque tende a "
                "acionar a navegação do card (openDetailItem) antes do usuário conseguir mirar "
                "nos botões de Editar/Excluir, que ficam visualmente invisíveis (opacity-0) até "
                "então. Ação de editar/excluir item pela grade fica, na prática, inacessível "
                "no mobile — usuário precisa abrir o detalhe e procurar a ação por outro "
                "caminho.",
         fix="Tornar as ações sempre visíveis abaixo do breakpoint lg (remover opacity-0, "
             "manter só no desktop via 'lg:opacity-0 lg:group-hover:opacity-100'), e adicionar "
             "':focus-within:opacity-100' para acessibilidade via teclado."),
    dict(id="F14", severity="Alta", category="Ergonomia & Touch Targets",
         file="src/views/Inventory/Items.vue", line="270, 273",
         desc="Botões de Editar/Excluir usam w-7 h-7 (28×28px).",
         snippet='<button class="w-7 h-7 flex items-center justify-center rounded-full ..." title="Editar" @click="openEditItem(item)">\n<button class="w-7 h-7 flex items-center justify-center rounded-full ..." title="Excluir" @click="confirmDelete(item)">',
         impact="28×28px está bem abaixo do mínimo ergonômico recomendado (44×44px WCAG 2.5.5 "
                "AAA / 48×48px Material Design), mesmo desconsiderando o problema de "
                "visibilidade do F13. Toques acidentais no botão vizinho (Editar vs. Excluir, "
                "lado a lado com apenas gap-1 = 4px) são prováveis.",
         fix="Aumentar para no mínimo w-11 h-11 (44px) em mobile, ou manter o tamanho visual "
             "menor mas envolver em um alvo de toque maior via padding invisível "
             "(pseudo-elemento ::before com área expandida)."),
    dict(id="F15", severity="Alta", category="Ergonomia & Touch Targets",
         file="Múltiplos — ex. src/views/Auth/Signin.vue:87,104; "
              "src/components/layout/header/SearchBar.vue:13", line="—",
         desc="Inputs de texto/senha usam a classe utilitária text-sm (14px — Tailwind default, "
              "sem override em main.css) para o texto digitado.",
         snippet='<input v-model="email" type="email" ... class="... text-sm ..." /> <!-- Signin.vue:87 -->\n'
                 '<input v-model="password" :type="showPassword ? \'text\' : \'password\'" ... class="... text-sm ..." /> <!-- Signin.vue:104 -->',
         impact="No Safari iOS, font-size < 16px em <input> focado dispara zoom automático de "
                "página ao tocar no campo, forçando o usuário a dar zoom-out manualmente após "
                "cada foco. Como text-sm é o padrão de quase todos os inputs do design system "
                "(inclusive os financeiros), o impacto é sistêmico.",
         fix="Definir font-size: 16px explicitamente para <input>, <select>, <textarea> abaixo "
             "de sm: em main.css (ex.: '@media (max-width: 639px) { input, select, textarea "
             "{ font-size: 16px; } }'), preservando text-sm apenas visualmente via "
             "line-height/padding."),
    dict(id="F16", severity="Média", category="Ergonomia & Touch Targets",
         file="src/views/Auth/Signin.vue", line="81–88, 99–105",
         desc="Inputs de email e senha do formulário de login sem atributo autocomplete "
              '(esperado: autocomplete="email" / autocomplete="current-password").',
         snippet='<input v-model="email" type="email" id="email" name="email" placeholder="info@gmail.com" class="..." /> <!-- sem autocomplete -->',
         impact="Prejudica o autofill de gerenciadores de senha (Google Password Manager, "
                "iCloud Keychain) no teclado mobile — sugestão de credencial salva nem sempre "
                "aparece sobre o teclado, aumentando fricção de login em mobile.",
         fix='autocomplete="email" no campo de email e autocomplete="current-password" no '
             "campo de senha (autocomplete=\"new-password\" na tela de Signup)."),
    dict(id="F17", severity="Média", category="Ergonomia & Touch Targets",
         file="src/views/Auth/Signin.vue", line="106–109",
         desc="Toggle de mostrar/ocultar senha é um <span @click=...> com ícone 20×20px, sem "
              "padding extra, sem role=\"button\"/tabindex.",
         snippet='<span\n  @click="togglePasswordVisibility"\n  class="absolute z-30 text-gray-500 -translate-y-1/2 cursor-pointer right-4 top-1/2 ..."\n>\n  <svg ... width="20" height="20" ...>',
         impact="Área de toque real ≈20×20px (bem abaixo dos 44px mínimos), e por ser <span> em "
                "vez de <button>, não é focável/acionável via teclado ou leitor de tela.",
         fix='Trocar para <button type="button" class="... p-2 -m-2 ..." aria-label="Mostrar '
             'senha">, ampliando a área de toque com padding negativo/positivo balanceado sem '
             "alterar o tamanho visual do ícone."),
    dict(id="F18", severity="Alta", category="Ergonomia & Touch Targets",
         file="src/ (projeto inteiro)", line="—",
         desc="Nenhuma ocorrência de safe-area-inset/env(safe-area-...) em todo o código-fonte. "
              "AppHeader.vue:2-3 (sticky top-0) e Backdrop.vue/drawer mobile não reservam "
              "espaço para a área segura.",
         snippet="grep -rn 'safe-area' src/ → (vazio)",
         impact="Quando a instalabilidade (F1-F6) for corrigida e o app rodar em modo "
                "standalone num iPhone com notch/Dynamic Island, o header sticky "
                "(AppHeader.vue:2) vai renderizar por baixo da área do sensor, sem respiro "
                "visual — comportamento típico de PWA que nunca testou display: standalone.",
         fix="Adicionar padding-top: env(safe-area-inset-top, 0px) no header fixo/sticky e "
             "padding-bottom: env(safe-area-inset-bottom, 0px) em qualquer barra futura fixada "
             "no rodapé (bottom nav), condicionado a @supports(padding: max(0px)) para não "
             "afetar navegadores sem suporte."),
    dict(id="F19", severity="Média", category="Ergonomia & Touch Targets",
         file="src/components/layout/AppHeader.vue", line="9–17, 51–53",
         desc="Botões de hamburguer (abre sidebar) e de menu de aplicação usam w-10 h-10 "
              "(40×40px) por padrão; só sobem para h-11 w-11 (44px) a partir de lg:.",
         snippet='class="flex items-center justify-center w-10 h-10 text-gray-500 border-gray-200 rounded-lg z-99999 ... lg:h-11 lg:w-11 lg:border" <!-- linha 11 -->',
         impact="Exatamente no breakpoint em que esses botões são a única forma de abrir a "
                "navegação (mobile, <1024px), o alvo de toque fica abaixo do mínimo "
                "recomendado — no desktop (onde 44px é aplicado) o botão é secundário, já que "
                "a sidebar fica sempre visível.",
         fix="Inverter a lógica: aplicar h-11 w-11 (44px) como base e usar lg: apenas para "
             "outros ajustes visuais (borda, fundo), garantindo 44px também abaixo de lg:."),
    dict(id="F20", severity="Baixa", category="Ergonomia & Touch Targets",
         file="src/assets/main.css", line="169–171",
         desc="Utility menu-item (itens da navegação lateral) usa py-2 (16px de padding "
              "vertical) + text-theme-sm (14px/20px de line-height) sem min-height explícita.",
         snippet="@utility menu-item {\n  @apply relative flex items-center w-full gap-3 px-3 py-2 font-medium rounded-lg text-theme-sm;\n}",
         impact="Altura renderizada estimada de ~36-40px (padding 16px + line-height 20px), "
                "abaixo dos 44px recomendados — largura total do item mitiga o risco (acerto "
                "horizontal é fácil), mas a margem vertical entre itens de submenu longos fica "
                "justa para toque.",
         fix="Adicionar min-height: 44px (ou min-h-11 via @apply) na utility menu-item."),
]

# --- 2. PWA checklist ---------------------------------------------------

CHECKLIST = [
    ("Web App Manifest", "Ausente", "Nenhum manifest.json/.webmanifest no repo; sem <link rel=\"manifest\"> em index.html."),
    ("Ícones (192/512/maskable)", "Ausente", "Nenhum PNG 192x192/512x512 nem variante maskable em public/."),
    ("Meta theme-color / apple-touch-icon", "Ausente", "index.html sem theme-color, apple-touch-icon ou apple-mobile-web-app-capable."),
    ("Service Worker", "Ausente", "Sem sw.js, sem vite-plugin-pwa/Workbox no package.json ou vite.config.ts."),
    ("Estratégia de cache (assets/navegação)", "Ausente", "Consequência direta da ausência de Service Worker."),
    ("Fallback offline", "Ausente", "Sem página offline.html nem tratamento de erro de rede na navegação."),
    ("Fluxo de atualização (skipWaiting/reload)", "Ausente", "Sem mecanismo de aviso de nova versão via SW (existe apenas indicador visual de versão/commit na sidebar, não relacionado a SW)."),
    ("Captura de beforeinstallprompt", "Ausente", "Nenhuma escuta do evento nativo em src/."),
    ("Manifest shortcuts", "Ausente", "Depende de manifest existir (F1)."),
    ("Responsividade base (breakpoints)", "Aprovado", "Escala de breakpoints customizada e granular em main.css:17-24 (2xsm 375 → 3xl 2000), cobre bem a faixa 360-768px pedida."),
    ("Tabelas com overflow controlado", "Aprovado", "Import.vue:239, Dashboard.vue:162 e Graphs.vue:5 envolvem <table>/gráficos largos em overflow-x-auto."),
    ("Drawer mobile com fechamento por toque fora", "Aprovado", "AppSidebar.vue (translate-x) + Backdrop.vue:2-6 implementam o padrão correto de drawer + overlay clicável."),
]

# --- 3. Pontos fortes / fracos --------------------------------------------

STRENGTHS = [
    "Escala de breakpoints Tailwind customizada e granular (main.css:17-24: 2xsm 375px, xsm 425px, sm 640px, md 768px, lg 1024px, xl 1280px) — cobre com precisão a faixa 360-768px pedida na auditoria, incomum em projetos que só usam os breakpoints default do framework.",
    "Drawer de navegação mobile (AppSidebar.vue) implementado com o padrão correto: translate-x-full/translate-x-0 + Backdrop.vue:2-6 com overlay full-screen clicável para fechar — UX de gaveta mobile sólida.",
    "AdminLayout.vue:6-7 aplica a margem do conteúdo (ml-[290px]/ml-[90px]) apenas a partir de lg: — abaixo disso o conteúdo ocupa 100% da largura da tela, sem espaço morto reservado para uma sidebar que no mobile é um overlay.",
    "Todas as tabelas HTML e o carrossel de gráficos identificados no código (Import.vue:239, Dashboard.vue:162, Graphs.vue:5) estão corretamente envolvidos em overflow-x-auto, prevenindo vazamento de layout horizontal.",
    "Uso correto de inputmode=\"numeric\" em campos de código de barras/valores monetários específicos (RegisterInvoicePaymentModal.vue:16, ItemModal.vue:10).",
    "autocomplete=\"off\" aplicado de forma consistente nos comboboxes customizados de busca (AccountPicker, CategoryPicker, TagMultiSelect, ColorEntityPicker) — evita que o autofill nativo do navegador colida com a UX de dropdown customizado.",
    "Modais financeiros (TransactionModal.vue:27, CardTransactionModal.vue:27) usam max-w-[90vw] como teto de segurança junto da largura fixa w-[960px], evitando overflow horizontal em telas estreitas mesmo sem breakpoint dedicado.",
]

WEAKNESSES = [
    "Zero infraestrutura de PWA: sem manifest, sem ícones instaláveis, sem Service Worker, sem captura de beforeinstallprompt — a aplicação não é instalável em nenhuma plataforma hoje (F1, F2, F6, F7).",
    "Funcionalidades inteiras somem no mobile por classes hidden lg:block/hidden lg:flex sem equivalente mobile: sino de notificações (F8) e busca global (F12).",
    "Padrão hover-only sem fallback de toque se repete em pontos críticos de interação: ações de editar/excluir em cards de inventário (F13) e tooltip do heatmap do calendário (F11) ficam inacessíveis em touch.",
    "Ergonomia de toque abaixo do mínimo recomendado (44px) é sistêmica: botões de hamburguer no header (F19), ações de card no inventário (F14), toggle de senha (F17) e itens de menu lateral (F20).",
    "font-size 14px (text-sm) em praticamente todos os inputs de formulário (F15) — dispara zoom automático indesejado no Safari iOS a cada campo focado.",
    "Nenhum tratamento de safe-area-insets em nenhuma barra fixa/sticky (F18) — bloqueador latente assim que a instalação em modo standalone for viabilizada.",
]

# --- 4. Recomendações priorizadas -----------------------------------------

RECOMMENDATIONS = {
    "P1 — Bloqueadores de PWA e Quebras Críticas de Layout": [
        "F1: Criar manifest.webmanifest + <link rel=\"manifest\"> em index.html.",
        "F2: Gerar conjunto de ícones PNG 192/512 + maskable a partir do logo-icon.svg.",
        "F6: Instalar vite-plugin-pwa, configurar cache de assets/navegação, página offline e fluxo de atualização.",
        "F13: Corrigir ações de Editar/Excluir invisíveis por hover-only nos cards de Items.vue.",
    ],
    "P2 — Ergonomia e Touch Targets": [
        "F14 + F19: Elevar todos os alvos de toque interativos críticos (ações de card, botões de header) para no mínimo 44×44px em mobile.",
        "F15: Forçar font-size 16px em inputs/selects/textareas abaixo de sm: para eliminar zoom automático no iOS.",
        "F18: Aplicar env(safe-area-inset-top/bottom) em header sticky e futuras barras fixas.",
        "F8: Reexibir o sino de notificações no header mobile (adaptado a bottom-sheet/full-screen).",
        "F17 + F16: Corrigir toggle de senha (botão real, área de toque, foco) e adicionar autocomplete nos campos de Auth.",
    ],
    "P3 — Polimento e Atalhos": [
        "F3 + F4: Adicionar theme-color e apple-touch-icon/apple-mobile-web-app-capable.",
        "F7: Implementar useInstallPrompt() com botão de instalação in-app.",
        "F9: Unificar breakpoint de detecção mobile (JS) com o breakpoint lg: (CSS) para melhorar a faixa de tablet 768-1023px.",
        "F10: Migrar h-screen/min-h-screen para h-dvh/min-h-dvh nos containers de viewport cheio.",
        "F11: Adicionar handler de toque ao tooltip do heatmap do calendário.",
        "F12: Expor atalho de busca global no header mobile.",
        "F20: Adicionar min-h-11 na utility menu-item.",
        "F5: Corrigir <html lang=\"\"> para <html lang=\"pt-BR\">.",
    ],
}

# --- 5. Issues para o GitHub ------------------------------------------------

ISSUES = [
    dict(
        titulo="[Mobile/PWA] Adicionar Web App Manifest com ícones e metadados de instalação",
        labels="pwa, mobile, ui/ux, crítica",
        problema="O projeto não possui manifest.json/.webmanifest nem <link rel=\"manifest\"> em "
                 "index.html. Sem manifest válido, o Chromium não considera a aplicação "
                 "instalável e o evento beforeinstallprompt nunca dispara.",
        evidencia="index.html:1-14 (arquivo completo, sem referência a manifest). Nenhum arquivo "
                  "*manifest*.json* encontrado no repositório fora de node_modules/dist.",
        impacto="App reprovada em 100% dos critérios de instalabilidade PWA do Chromium. "
                "Usuários Android nunca veem o prompt nativo \"Adicionar à tela inicial\" com "
                "identidade visual correta.",
        fix='Criar public/manifest.webmanifest:\n\n'
            '{\n  "name": "Domus - O seu lar, organizado",\n  "short_name": "Domus",\n'
            '  "id": "/dashboard",\n  "start_url": "/dashboard",\n  "scope": "/",\n'
            '  "display": "standalone",\n  "background_color": "#111827",\n'
            '  "theme_color": "#111827",\n  "icons": [\n'
            '    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png" },\n'
            '    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png" },\n'
            '    { "src": "/icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }\n'
            '  ]\n}\n\n'
            'E referenciar em index.html:\n<link rel="manifest" href="/manifest.webmanifest" />',
        aceite=[
            "DevTools → Application → Manifest não mostra erros/avisos",
            "Lighthouse PWA audit: \"Web app manifest meets the installability requirements\" passa",
            "Ícones 192x192 e 512x512 (PNG, 1:1) carregam sem 404",
            "Variante maskable validada em maskable.app sem corte de conteúdo importante",
        ],
    ),
    dict(
        titulo="[Mobile/PWA] Implementar Service Worker com cache offline e fluxo de atualização",
        labels="pwa, mobile, offline, crítica",
        problema="Não existe Service Worker no projeto (nem manual, nem via plugin). A aplicação "
                 "não funciona sem conexão e não avisa o usuário quando uma nova versão está "
                 "disponível.",
        evidencia="Busca por 'serviceWorker|workbox|vite-plugin-pwa' em src/, index.html e "
                  "vite.config.ts retorna vazio. package.json não lista vite-plugin-pwa nas "
                  "dependências.",
        impacto="Sem rede → tela branca. Nenhum asset estático (JS/CSS/imagens/fontes) fica "
                "disponível offline. Deploys silenciosos podem deixar o usuário preso numa "
                "versão antiga sem saber.",
        fix="Adicionar vite-plugin-pwa ao vite.config.ts com registerType: 'prompt', "
            "runtimeCaching (CacheFirst para assets estáticos, NetworkFirst para navegação/API) "
            "e navigateFallback apontando para public/offline.html. Escutar o evento "
            "needRefresh do plugin e mostrar um toast de atualização reaproveitando o "
            "ToastContainer.vue existente.",
        aceite=[
            "Com DevTools → Network → Offline marcado, recarregar a app exibe a página offline "
            "(não tela branca)",
            "Lighthouse PWA: \"Registers a service worker\" e \"Responds with a 200 when offline\" passam",
            "Após um novo deploy, um toast \"Nova versão disponível\" aparece e o reload aplica "
            "a versão nova (skipWaiting)",
        ],
    ),
    dict(
        titulo="[Mobile] Ações de Editar/Excluir em cards de Itens ficam inacessíveis em touch",
        labels="mobile, ui/ux, crítica",
        problema="Os botões de Editar/Excluir sobre a foto de cada item (Estoque → Itens) só "
                 "aparecem com opacity-0 group-hover:opacity-100, sem fallback para "
                 ":focus-visible ou toque. O card inteiro tem @click que abre o detalhe do item.",
        evidencia="src/views/Inventory/Items.vue:247 (@click=\"openDetailItem(item)\" no card) e "
                  ":269 (opacity-0 group-hover:opacity-100 no wrapper das ações).",
        impacto="Em dispositivos touch não existe estado :hover persistente — o toque tende a "
                "acionar a navegação do card antes de revelar os botões, que ficam "
                "opacity-0 até então. Usuário mobile não consegue editar/excluir um item pela "
                "grade de cards.",
        fix="Remover opacity-0 group-hover:opacity-100 abaixo do breakpoint lg (manter esse "
            "comportamento só no desktop, ex. 'lg:opacity-0 lg:group-hover:opacity-100'), e "
            "adicionar focus-within:opacity-100 para navegação via teclado.",
        aceite=[
            "Em viewport 390px (iPhone 12) e sem hover, os botões de Editar/Excluir do card "
            "ficam sempre visíveis",
            "Tocar diretamente no botão Editar abre o modal de edição sem antes navegar para o "
            "detalhe do item",
            "Alvo de toque de cada botão ≥44×44px (ver issue de touch targets)",
        ],
    ),
    dict(
        titulo="[Mobile] Alvos de toque abaixo de 44px em botões críticos de navegação e ações",
        labels="mobile, ui/ux, alta",
        problema="Vários controles interativos usam dimensões abaixo do mínimo ergonômico "
                 "recomendado (44×44px): botão de hamburguer do header, ações de "
                 "Editar/Excluir em cards de item e toggle de mostrar senha.",
        evidencia="src/components/layout/AppHeader.vue:11 (w-10 h-10, só sobe a h-11 w-11 em "
                  "lg:); src/views/Inventory/Items.vue:270,273 (w-7 h-7 = 28px); "
                  "src/views/Auth/Signin.vue:106-109 (ícone 20×20px em <span>, sem padding).",
        impacto="Toques acidentais e dificuldade de mirar em botões pequenos, principalmente em "
                "uso com uma mão ou em movimento — viola WCAG 2.5.5 (AAA) e as diretrizes de "
                "Material Design (48px) e Human Interface Guidelines (44pt).",
        fix="AppHeader.vue:11 — trocar base w-10 h-10 por w-11 h-11 (44px) independente de "
            "breakpoint. Items.vue:270,273 — subir para w-11 h-11 em mobile. Signin.vue:106 — "
            'trocar <span> por <button type="button" class="p-2 -m-2" aria-label="Mostrar '
            'senha">.',
        aceite=[
            "Todos os controles interativos citados medem ≥44×44px via DevTools em viewport "
            "390px",
            "Lighthouse/axe DevTools não reporta \"Touch targets do not have sufficient size or "
            "spacing\" para esses elementos",
        ],
    ),
    dict(
        titulo="[Mobile] Inputs com font-size 14px disparam zoom automático no iOS Safari",
        labels="mobile, ui/ux, alta",
        problema="Inputs de texto/senha/email usam a classe utilitária text-sm (14px, default "
                 "Tailwind, sem override em main.css). No Safari iOS, font-size < 16px em input "
                 "focado dispara zoom automático de página.",
        evidencia="src/views/Auth/Signin.vue:87 (email) e :104 (senha); "
                  "src/components/layout/header/SearchBar.vue:13 — mesmo padrão se repete na "
                  "maioria dos formulários financeiros do app.",
        impacto="A cada campo tocado em iPhone, a página dá zoom automaticamente e o usuário "
                "precisa dar zoom-out manual — fricção alta e recorrente em fluxos de "
                "cadastro/transação financeira.",
        fix="Adicionar em main.css: '@media (max-width: 639px) { input, select, textarea { "
            "font-size: 16px; } }', preservando a aparência visual via line-height/padding se "
            "necessário.",
        aceite=[
            "Em Safari iOS (real ou simulador), tocar em qualquer input do app não dispara "
            "zoom de página",
            "Layout dos formulários permanece visualmente idêntico ao atual em desktop",
        ],
    ),
    dict(
        titulo="[Mobile] Header sticky sem tratamento de safe-area-inset para notch/Dynamic Island",
        labels="mobile, pwa, alta",
        problema="Nenhuma ocorrência de safe-area-inset/env(safe-area-...) em todo o "
                 "código-fonte. O header sticky (AppHeader.vue) não reserva espaço para a área "
                 "segura de dispositivos com notch.",
        evidencia="grep -rn 'safe-area' src/ → vazio. src/components/layout/AppHeader.vue:2-3 "
                  "(sticky top-0, sem padding-top condicional).",
        impacto="Assim que a instalação em modo standalone for viabilizada (ver issue de "
                "manifest/SW), o header vai renderizar por baixo da área do notch/Dynamic "
                "Island em iPhones recentes, cortando o conteúdo do topo.",
        fix="Adicionar 'padding-top: env(safe-area-inset-top, 0px)' no header (AppHeader.vue:2-3) "
            "condicionado a '@supports (padding: max(0px))', e o mesmo padrão para "
            "safe-area-inset-bottom em qualquer barra fixa futura no rodapé.",
        aceite=[
            "Testado em simulador iOS com a app rodando em display: standalone (via 'Adicionar "
            "à Tela de Início'): header não fica atrás do notch",
            "Comportamento em navegador comum (sem safe-area) permanece inalterado",
        ],
    ),
    dict(
        titulo="[Mobile] Sino de notificações e busca global somem completamente em telas <1024px",
        labels="mobile, ui/ux, alta",
        problema="O botão que abre o painel de notificações e a busca global (\"Pergunte ao "
                 "Cato\") usam a classe hidden lg:flex / hidden lg:block, sem nenhum equivalente "
                 "visível no header mobile.",
        evidencia="src/components/layout/header/NotificationMenu.vue:4 "
                  "(class=\"relative hidden lg:flex ...\"); "
                  "src/components/layout/header/SearchBar.vue:2 (class=\"hidden lg:block\").",
        impacto="Usuários mobile não têm acesso ao centro de notificações pelo header (único "
                "caminho é navegar manualmente até /settings/notifications) nem ao atalho de "
                "busca global — duas funcionalidades de primeira classe ficam mobile-only "
                "ausentes.",
        fix="Renderizar o botão de notificações em todas as larguras, adaptando o painel "
            "dropdown para modo full-screen/bottom-sheet abaixo de sm:. Adicionar um ícone de "
            "busca no header mobile que abre a SearchBar em overlay.",
        aceite=[
            "Em viewport 390px, o ícone de notificações aparece no header e abre um painel "
            "utilizável (sem overflow) ao tocar",
            "Em viewport 390px, existe algum ponto de entrada visível para a busca global",
        ],
    ),
    dict(
        titulo="[Mobile] Tooltip do heatmap do calendário só funciona com mouse",
        labels="mobile, ui/ux, média",
        problema="O tooltip que mostra o resumo de receitas/despesas/cartões ao passar sobre um "
                 "dia no calendário só tem handlers de mouseenter/mousemove/mouseleave.",
        evidencia="src/views/Overview/Calendar.vue:296-298.",
        impacto="Em dispositivos touch, essa informação nunca é exibida — não existe "
                "click/touchstart equivalente.",
        fix="Adicionar handler de touchstart/click no frame do dia que alterna a visibilidade "
            "do heatTooltip, ou redirecionar para o DayDetailPanel já existente ao tocar.",
        aceite=[
            "Em viewport mobile, tocar num dia do calendário exibe o resumo equivalente ao "
            "tooltip do desktop (via DayDetailPanel ou tooltip touch-aware)",
        ],
    ),
    dict(
        titulo="[Mobile/PWA] Capturar beforeinstallprompt e oferecer botão de instalação in-app",
        labels="pwa, mobile, ui/ux, média",
        problema="Nenhuma escuta do evento nativo beforeinstallprompt/appinstalled no "
                 "código-fonte — a app delega 100% ao navegador decidir se/quando exibir o "
                 "prompt de instalação.",
        evidencia="grep -rn 'beforeinstallprompt|appinstalled' src/ → vazio.",
        impacto="Sem controle sobre o momento/local do prompt de instalação, perde-se a "
                "oportunidade de oferecer instalação num momento de alto engajamento do "
                "usuário (ex. após completar o primeiro cadastro financeiro).",
        fix="Criar composable useInstallPrompt(): capturar e guardar o evento em "
            "beforeinstallprompt, expor promptInstall() para um botão dedicado (ex. em "
            "SidebarWidget.vue ou UserMenu.vue), escutar 'appinstalled' para esconder esse "
            "botão após a instalação. Depende das issues de Manifest e Service Worker "
            "(pré-requisito para o evento disparar).",
        aceite=[
            "Com manifest+ícones+SW corrigidos, um botão \"Instalar Domus\" aparece na UI em "
            "navegadores que suportam a API",
            "Clicar no botão aciona o prompt nativo de instalação",
            "Após instalar, o botão some da UI",
        ],
    ),
]

# ---------------------------------------------------------------------------
# Gráficos
# ---------------------------------------------------------------------------

def make_donut_chart():
    order = ["Crítica", "Alta", "Média", "Baixa", "Informativa"]
    counts = {s: 0 for s in order}
    for f in FINDINGS:
        counts[f["severity"]] += 1
    labels = [f"{s} ({counts[s]})" for s in order if counts[s] > 0]
    sizes = [counts[s] for s in order if counts[s] > 0]
    palette = [SEVERITY_COLOR[s] for s in order if counts[s] > 0]

    fig, ax = plt.subplots(figsize=(4.6, 4.0), dpi=200)
    wedges, _ = ax.pie(
        sizes, colors=palette, startangle=90, counterclock=False,
        wedgeprops=dict(width=0.42, edgecolor="white", linewidth=2),
    )
    ax.legend(
        wedges, labels, loc="center left", bbox_to_anchor=(1.0, 0.5),
        frameon=False, fontsize=9,
    )
    ax.text(0, 0, f"{len(FINDINGS)}\nachados", ha="center", va="center",
             fontsize=13, fontweight="bold", color=COLOR_INK)
    ax.set_aspect("equal")
    fig.tight_layout()
    path = os.path.join(ASSETS, "donut_severidade.png")
    fig.savefig(path, transparent=True, bbox_inches="tight")
    plt.close(fig)
    return path


def make_bar_chart():
    cats = {}
    for f in FINDINGS:
        cats.setdefault(f["category"], 0)
        cats[f["category"]] += 1
    items = sorted(cats.items(), key=lambda kv: kv[1])
    labels = [k for k, _ in items]
    values = [v for _, v in items]

    fig, ax = plt.subplots(figsize=(6.4, 3.6), dpi=200)
    bars = ax.barh(labels, values, color=COLOR_ALTA, height=0.55)
    for b, v in zip(bars, values):
        ax.text(b.get_width() + 0.08, b.get_y() + b.get_height() / 2, str(v),
                 va="center", fontsize=9, color=COLOR_INK)
    ax.spines[["top", "right", "left"]].set_visible(False)
    ax.tick_params(axis="y", length=0, labelsize=9)
    ax.tick_params(axis="x", labelsize=8, colors=COLOR_MUTED)
    ax.set_xlabel("Nº de achados", fontsize=9, color=COLOR_MUTED)
    ax.set_xlim(0, max(values) + 1)
    fig.tight_layout()
    path = os.path.join(ASSETS, "bar_categoria.png")
    fig.savefig(path, transparent=True, bbox_inches="tight")
    plt.close(fig)
    return path


# ---------------------------------------------------------------------------
# PDF
# ---------------------------------------------------------------------------

def esc(text: str) -> str:
    """Escapa texto puro (pode conter <tag>, código, &) para uso seguro em Paragraph."""
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def esc_br(text: str) -> str:
    """Como esc(), mas também converte quebras de linha em <br/>."""
    return esc(text).replace("\n", "<br/>")


styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name="CoverTitle", fontName="Helvetica-Bold", fontSize=24,
                           leading=30, textColor=colors.HexColor(COLOR_INK), spaceAfter=6))
styles.add(ParagraphStyle(name="CoverSub", fontName="Helvetica", fontSize=12,
                           leading=17, textColor=colors.HexColor(COLOR_MUTED)))
styles.add(ParagraphStyle(name="H1", fontName="Helvetica-Bold", fontSize=16,
                           leading=20, textColor=colors.HexColor(COLOR_INK),
                           spaceBefore=14, spaceAfter=8))
styles.add(ParagraphStyle(name="H2", fontName="Helvetica-Bold", fontSize=12.5,
                           leading=16, textColor=colors.HexColor(COLOR_INK),
                           spaceBefore=10, spaceAfter=6))
styles.add(ParagraphStyle(name="Body", fontName="Helvetica", fontSize=9.3,
                           leading=13.5, textColor=colors.HexColor(COLOR_INK),
                           alignment=TA_JUSTIFY, spaceAfter=6))
styles.add(ParagraphStyle(name="BodySmall", fontName="Helvetica", fontSize=8.3,
                           leading=12, textColor=colors.HexColor(COLOR_MUTED)))
styles.add(ParagraphStyle(name="Mono", fontName="Courier", fontSize=7.6,
                           leading=10.5, textColor=colors.HexColor("#1F2937"),
                           backColor=colors.HexColor(COLOR_BG_SOFT)))
styles.add(ParagraphStyle(name="AuditBullet", fontName="Helvetica", fontSize=9.2,
                           leading=13, textColor=colors.HexColor(COLOR_INK),
                           leftIndent=10, spaceAfter=4))
styles.add(ParagraphStyle(name="IssueTitle", fontName="Helvetica-Bold", fontSize=11,
                           leading=14, textColor=colors.HexColor(COLOR_INK), spaceAfter=3))
styles.add(ParagraphStyle(name="IssueLabel", fontName="Helvetica-Bold", fontSize=8.6,
                           leading=12, textColor=colors.HexColor(COLOR_MUTED), spaceBefore=5, spaceAfter=2))
styles.add(ParagraphStyle(name="FindingFile", fontName="Helvetica-Bold", fontSize=9,
                           leading=12, textColor=colors.HexColor(COLOR_INK)))


def severity_chip(sev):
    color = SEVERITY_COLOR.get(sev, COLOR_INFO)
    t = Table([[sev]], colWidths=[2.1 * cm], rowHeights=[0.48 * cm])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(color)),
        ("TEXTCOLOR", (0, 0), (-1, -1), colors.white),
        ("FONTNAME", (0, 0), (-1, -1), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 7.6),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ROUNDEDCORNERS", [4, 4, 4, 4]),
    ]))
    return t


def status_chip(status):
    m = {"Aprovado": COLOR_FORTE, "Pendente": COLOR_MEDIA, "Ausente": COLOR_CRITICA}
    color = m.get(status, COLOR_INFO)
    t = Table([[status]], colWidths=[2.4 * cm], rowHeights=[0.48 * cm])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(color)),
        ("TEXTCOLOR", (0, 0), (-1, -1), colors.white),
        ("FONTNAME", (0, 0), (-1, -1), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 7.8),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ROUNDEDCORNERS", [4, 4, 4, 4]),
    ]))
    return t


PAGE_W, PAGE_H = A4
MARGIN = 2 * cm


def header_footer(canvas_obj: pdfcanvas.Canvas, doc):
    canvas_obj.saveState()
    canvas_obj.setFont("Helvetica", 7.5)
    canvas_obj.setFillColor(colors.HexColor(COLOR_MUTED))
    canvas_obj.drawString(MARGIN, PAGE_H - 1.25 * cm,
                           "Relatório de Auditoria PWA & Responsividade Mobile — Domus")
    canvas_obj.drawRightString(PAGE_W - MARGIN, PAGE_H - 1.25 * cm, REPORT_DATE)
    canvas_obj.setStrokeColor(colors.HexColor("#E5E7EB"))
    canvas_obj.line(MARGIN, PAGE_H - 1.35 * cm, PAGE_W - MARGIN, PAGE_H - 1.35 * cm)

    canvas_obj.line(MARGIN, 1.35 * cm, PAGE_W - MARGIN, 1.35 * cm)
    canvas_obj.drawString(MARGIN, 1.0 * cm, "docs/pwa-mobile-audit")
    canvas_obj.drawRightString(PAGE_W - MARGIN, 1.0 * cm, f"Página {doc.page}")
    canvas_obj.restoreState()


def cover_page(canvas_obj: pdfcanvas.Canvas, doc):
    canvas_obj.saveState()
    canvas_obj.setFillColor(colors.HexColor(COLOR_INK))
    canvas_obj.rect(0, PAGE_H - 7.2 * cm, PAGE_W, 7.2 * cm, fill=1, stroke=0)
    canvas_obj.setFillColor(colors.HexColor("#9CA3AF"))
    canvas_obj.setFont("Helvetica-Bold", 10)
    canvas_obj.drawString(MARGIN, PAGE_H - 2.1 * cm, "AUDITORIA TÉCNICA")
    canvas_obj.setFillColor(colors.white)
    canvas_obj.setFont("Helvetica-Bold", 25)
    canvas_obj.drawString(MARGIN, PAGE_H - 3.6 * cm, "Relatório de Auditoria PWA &")
    canvas_obj.drawString(MARGIN, PAGE_H - 4.35 * cm, "Responsividade Mobile")
    canvas_obj.setFont("Helvetica-Bold", 19)
    canvas_obj.setFillColor(colors.HexColor("#F59E0B"))
    canvas_obj.drawString(MARGIN, PAGE_H - 5.35 * cm, "Domus")
    canvas_obj.setFont("Helvetica", 10.5)
    canvas_obj.setFillColor(colors.HexColor("#D1D5DB"))
    canvas_obj.drawString(MARGIN, PAGE_H - 6.3 * cm, f"Data da auditoria: {REPORT_DATE}")
    canvas_obj.drawString(MARGIN, PAGE_H - 6.85 * cm,
                           "Escopo: src/ (Vue 3 + Vite + Tailwind CSS 4), index.html, vite.config.ts")
    canvas_obj.restoreState()


cover_flow_style = ParagraphStyle(name="CoverFlow", fontName="Helvetica", fontSize=9.6,
                                   leading=14.5, textColor=colors.HexColor(COLOR_MUTED),
                                   alignment=TA_JUSTIFY)


def build_pdf():
    donut_path = make_donut_chart()
    bar_path = make_bar_chart()

    doc = BaseDocTemplate(OUT_PDF, pagesize=A4,
                           leftMargin=MARGIN, rightMargin=MARGIN,
                           topMargin=2.1 * cm, bottomMargin=1.8 * cm,
                           title=REPORT_TITLE, author="Auditoria técnica automatizada")

    frame_cover = Frame(MARGIN, MARGIN, PAGE_W - 2 * MARGIN, PAGE_H - 8.6 * cm, id="cover")
    frame_normal = Frame(MARGIN, 1.8 * cm, PAGE_W - 2 * MARGIN, PAGE_H - 3.9 * cm, id="normal")

    doc.addPageTemplates([
        PageTemplate(id="Cover", frames=[frame_cover], onPage=cover_page),
        PageTemplate(id="Normal", frames=[frame_normal], onPage=header_footer),
    ])

    story = []

    # ---------- CAPA ----------
    story.append(Spacer(1, 0.6 * cm))
    story.append(Paragraph("Nota metodológica", styles["H2"]))
    story.append(Paragraph(STACK_NOTA, cover_flow_style))
    story.append(Spacer(1, 0.3 * cm))
    story.append(Paragraph(
        "Todos os achados abaixo foram verificados diretamente no código-fonte (caminho de "
        "arquivo + linha exata citados em cada item) — nenhum item é especulativo.",
        cover_flow_style))
    story.append(NextPageTemplate("Normal"))
    story.append(PageBreak())

    # ---------- RESUMO EXECUTIVO ----------
    story.append(Paragraph("Resumo Executivo", styles["H1"]))
    sev_counts = {}
    for f in FINDINGS:
        sev_counts[f["severity"]] = sev_counts.get(f["severity"], 0) + 1
    order = ["Crítica", "Alta", "Média", "Baixa", "Informativa"]
    resumo_txt = " · ".join(f"{s}: {sev_counts.get(s, 0)}" for s in order if sev_counts.get(s, 0) > 0)
    story.append(Paragraph(
        f"<b>{len(FINDINGS)} achados</b> catalogados neste ciclo de auditoria ({resumo_txt}), "
        f"além de <b>{len(STRENGTHS)} pontos fortes</b> confirmados no código. A aplicação "
        "hoje <b>não atende nenhum critério de instalabilidade PWA</b> (sem manifest, ícones "
        "ou Service Worker) e concentra achados de ergonomia mobile em padrões reusados "
        "(hover-only, alvos de toque pequenos, font-size &lt;16px em inputs) que afetam "
        "múltiplas telas simultaneamente.",
        styles["Body"]))

    charts_table = Table(
        [[Image(donut_path, width=8.1 * cm, height=7.0 * cm),
          Image(bar_path, width=8.3 * cm, height=4.9 * cm)]],
        colWidths=[8.3 * cm, 8.5 * cm],
    )
    charts_table.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "MIDDLE")]))
    story.append(Spacer(1, 0.2 * cm))
    story.append(charts_table)
    story.append(Spacer(1, 0.3 * cm))

    # ---------- CHECKLIST PWA ----------
    story.append(Paragraph("Diagnóstico do PWA Checklist", styles["H1"]))
    data = [["Item", "Status", "Evidência técnica"]]
    row_styles = []
    for i, (item, status, evid) in enumerate(CHECKLIST, start=1):
        data.append([Paragraph(esc(item), styles["BodySmall"]), status_chip(status),
                     Paragraph(esc(evid), styles["BodySmall"])])
    tbl = Table(data, colWidths=[4.6 * cm, 2.6 * cm, 9.9 * cm], repeatRows=1)
    tstyle = [
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor(COLOR_INK)),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, 0), 8.6),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#E5E7EB")),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
    ]
    for i in range(1, len(data)):
        if i % 2 == 0:
            tstyle.append(("BACKGROUND", (0, i), (-1, i), colors.HexColor("#FAFAFA")))
    tbl.setStyle(TableStyle(tstyle))
    story.append(tbl)
    story.append(PageBreak())

    # ---------- PONTOS FORTES / FRACOS ----------
    story.append(Paragraph("Pontos Fortes", styles["H1"]))
    for s in STRENGTHS:
        story.append(Paragraph(f'<font color="{COLOR_FORTE}">●</font>&nbsp;&nbsp;{esc(s)}', styles["AuditBullet"]))
    story.append(Spacer(1, 0.3 * cm))
    story.append(Paragraph("Pontos Fracos (gargalos centrais)", styles["H1"]))
    for w in WEAKNESSES:
        story.append(Paragraph(f'<font color="{COLOR_CRITICA}">●</font>&nbsp;&nbsp;{esc(w)}', styles["AuditBullet"]))
    story.append(PageBreak())

    # ---------- ACHADOS DETALHADOS ----------
    story.append(Paragraph("Achados Detalhados", styles["H1"]))
    story.append(Paragraph(
        "Ordenados por severidade. Cada item traz arquivo:linha, trecho de código real, "
        "impacto e correção sugerida.", styles["BodySmall"]))
    story.append(Spacer(1, 0.15 * cm))

    sev_order_map = {s: i for i, s in enumerate(order)}
    for f in sorted(FINDINGS, key=lambda x: sev_order_map[x["severity"]]):
        block = []
        head = Table(
            [[severity_chip(f["severity"]),
              Paragraph(f'<b>{esc(f["id"])} · {esc(f["category"])}</b>', styles["Body"])]],
            colWidths=[2.3 * cm, 14.8 * cm],
        )
        head.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "MIDDLE")]))
        block.append(head)
        block.append(Paragraph(f'{esc(f["file"])}  —  linha(s) {esc(f["line"])}', styles["FindingFile"]))
        block.append(Spacer(1, 2))
        block.append(Paragraph(esc(f["desc"]), styles["Body"]))
        block.append(Paragraph(esc_br(f["snippet"]), styles["Mono"]))
        block.append(Paragraph(f'<b>Impacto:</b> {esc(f["impact"])}', styles["Body"]))
        block.append(Paragraph(f'<b>Correção sugerida:</b><br/>{esc_br(f["fix"])}', styles["BodySmall"]))
        block.append(Spacer(1, 10))
        block.append(HRFlowable(width="100%", thickness=0.5, color=colors.HexColor("#E5E7EB")))
        block.append(Spacer(1, 8))
        story.append(KeepTogether(block))

    story.append(PageBreak())

    # ---------- RECOMENDAÇÕES PRIORIZADAS ----------
    story.append(Paragraph("Recomendações Priorizadas de Implementação", styles["H1"]))
    for title, items in RECOMMENDATIONS.items():
        story.append(Paragraph(esc(title), styles["H2"]))
        for it in items:
            story.append(Paragraph(f"→ {esc(it)}", styles["AuditBullet"]))
        story.append(Spacer(1, 0.2 * cm))

    story.append(PageBreak())

    # ---------- ISSUES PARA O GITHUB ----------
    story.append(Paragraph("Issues para o GitHub", styles["H1"]))
    story.append(Paragraph(
        "Texto pronto para copiar e colar diretamente na criação de issue no GitHub. Cada "
        "bloco está delimitado por marcadores --- ISSUE n --- / --- FIM ISSUE n ---.",
        styles["BodySmall"]))
    story.append(Spacer(1, 0.2 * cm))

    for i, iss in enumerate(ISSUES, start=1):
        block = []
        block.append(Paragraph(f"--- ISSUE {i} ---", styles["IssueLabel"]))
        block.append(Paragraph(esc(iss["titulo"]), styles["IssueTitle"]))
        block.append(Paragraph(f'<b>Labels:</b> {esc(iss["labels"])}', styles["BodySmall"]))
        block.append(Paragraph("Descrição do problema / gap técnico", styles["IssueLabel"]))
        block.append(Paragraph(esc(iss["problema"]), styles["Body"]))
        block.append(Paragraph("Evidência / Localização", styles["IssueLabel"]))
        block.append(Paragraph(esc(iss["evidencia"]), styles["BodySmall"]))
        block.append(Paragraph("Impacto no usuário / critério de rejeição", styles["IssueLabel"]))
        block.append(Paragraph(esc(iss["impacto"]), styles["Body"]))
        block.append(Paragraph("Sugestão de correção", styles["IssueLabel"]))
        block.append(Paragraph(esc_br(iss["fix"]), styles["Mono"]))
        block.append(Paragraph("Critérios de aceite", styles["IssueLabel"]))
        for c in iss["aceite"]:
            block.append(Paragraph(f"☐ {esc(c)}", styles["AuditBullet"]))
        block.append(Paragraph(f"--- FIM ISSUE {i} ---", styles["IssueLabel"]))
        block.append(Spacer(1, 6))
        block.append(HRFlowable(width="100%", thickness=0.5, color=colors.HexColor("#E5E7EB")))
        block.append(Spacer(1, 10))
        story.append(KeepTogether(block))

    doc.build(story)
    print(f"PDF gerado em: {OUT_PDF}")


if __name__ == "__main__":
    build_pdf()
