# Instalação — Domus

Guia completo pra rodar o Domus do zero: ambiente local com Supabase, variáveis de
ambiente, login com Google, secrets das Edge Functions e deploy em produção.

## Sumário

1. [Requisitos](#1-requisitos)
2. [Clonar e instalar dependências](#2-clonar-e-instalar-dependências)
3. [Subir o Supabase local](#3-subir-o-supabase-local)
4. [Variáveis de ambiente do frontend](#4-variáveis-de-ambiente-do-frontend)
5. [Login com Google (OAuth)](#5-login-com-google-oauth)
6. [Banco de dados: migrations e seed](#6-banco-de-dados-migrations-e-seed)
7. [Secrets das Edge Functions](#7-secrets-das-edge-functions)
8. [Rodar o app](#8-rodar-o-app)
9. [Integrações opcionais (configuradas dentro do app)](#9-integrações-opcionais-configuradas-dentro-do-app)
10. [Deploy em produção](#10-deploy-em-produção)
11. [Troubleshooting](#11-troubleshooting)
12. [App Android (Flutter)](#12-app-android-flutter)

---

## 1. Requisitos

| Ferramenta | Versão mínima | Pra quê |
|---|---|---|
| [Node.js](https://nodejs.org) | 20 LTS+ | Frontend (Vite 6, Vue 3.5) |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | qualquer recente | Stack local do Supabase (Postgres, Auth, Storage, Edge Runtime) |
| [Supabase CLI](https://supabase.com/docs/guides/cli) | 2.x | `supabase start`, migrations, deploy de functions |
| npm | vem com o Node | Gerenciador de pacotes do projeto |

Instala a CLI do Supabase (não precisa de conta pra rodar local):

```bash
npm install -g supabase
# ou: brew install supabase/tap/supabase
```

## 2. Clonar e instalar dependências

```bash
git clone <url-do-repo> domus
cd domus
npm install
```

## 3. Subir o Supabase local

O projeto já vem com `supabase/config.toml`, migrations e seed prontos — não precisa
criar nada do zero, só subir a stack:

```bash
supabase start
```

Isso baixa e sobe (via Docker) Postgres, Auth, Storage, Realtime, Studio e o Edge
Runtime, e no final imprime um bloco assim:

```
API URL: http://127.0.0.1:54321
DB URL: postgresql://postgres:postgres@127.0.0.1:54322/postgres
Studio URL: http://127.0.0.1:54323
Inbucket URL: http://127.0.0.1:54324
anon key: eyJ...
service_role key: eyJ...
```

Guarda esses valores — a `anon key` e a `API URL` vão pro `.env.local` do frontend
(passo 4). O Studio (`http://127.0.0.1:54323`) é a UI web pra inspecionar o banco
local, equivalente ao dashboard do Supabase hospedado.

Se já tiver rodado antes e quiser resetar tudo (apaga dados locais e reaplica
migrations + seed):

```bash
supabase db reset
```

## 4. Variáveis de ambiente do frontend

Copia o exemplo e preenche:

```bash
cp .env.example .env.local
```

```bash
# .env.local
VITE_SUPABASE_URL=http://127.0.0.1:54321        # API URL do passo 3
VITE_SUPABASE_ANON_KEY=eyJ...                    # anon key do passo 3

# Opcional — notificações push no navegador. Gera o par com:
#   npx web-push generate-vapid-keys
# Só a pública vai aqui; a privada é secret de Edge Function (seção 7).
VITE_VAPID_PUBLIC_KEY=

# Login com Google — só necessário rodando local (supabase start lê essas
# variáveis do ambiente/.env na raiz pra montar o provider). Ver seção 5.
SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID=
SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET=
```

Sem `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` o app nem inicializa o client do
Supabase (`src/lib/supabase.ts` lança erro direto).

## 5. Login com Google (OAuth)

O app usa `supabase.auth.signInWithOAuth({ provider: 'google' })`
(`src/composables/useAuth.ts`) nas telas de login/cadastro. O provider já vem
habilitado em `supabase/config.toml` (`[auth.external.google]`), falta só criar as
credenciais no Google e apontar pros lugares certos.

### 5.1 Criar as credenciais no Google Cloud

1. Abre o [Google Cloud Console](https://console.cloud.google.com/apis/credentials)
   e cria um projeto (ou usa um existente).
2. **APIs & Services → OAuth consent screen**: configura o consent screen (tipo
   "External" serve pra maioria dos casos), com nome do app e e-mail de suporte.
3. **APIs & Services → Credentials → Create Credentials → OAuth client ID**, tipo
   **Web application**.
4. Em **Authorized JavaScript origins**, adiciona a(s) URL(s) de onde o app é
   servido:
   - Local: `https://domus.localhost` (domínio que o `portless` registra — ver
     seção 8) e, por garantia, `http://localhost:5173`/`http://127.0.0.1:5173`
     (portas padrão do Vite, caso rode sem o `portless`)
   - Produção: a URL real do app (ex: `https://seuapp.com`)
5. Em **Authorized redirect URIs**, adiciona a URL de callback do **Supabase Auth**
   (não do frontend!):
   - Local: `http://127.0.0.1:54321/auth/v1/callback`
   - Produção: `https://<seu-project-ref>.supabase.co/auth/v1/callback`
6. Salva e copia o **Client ID** e o **Client Secret**.

### 5.2 Local (via `supabase start`)

Cola o Client ID e Secret no `.env.local` (raiz do projeto, mesmo arquivo do passo 4):

```bash
SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID=xxxxx.apps.googleusercontent.com
SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET=GOCSPX-xxxxx
```

O `supabase/config.toml` já referencia essas variáveis (`env(SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID)`), então basta reiniciar a stack pra valer:

```bash
supabase stop && supabase start
```

### 5.3 Produção (projeto Supabase hospedado)

O `config.toml` só é lido pela CLI localmente — em produção o provider é configurado
direto no **dashboard do Supabase**, não por env var:

1. [Dashboard do projeto](https://supabase.com/dashboard) → **Authentication →
   Providers → Google**.
2. Habilita, cola o Client ID e Secret (pode ser o mesmo client OAuth do Google, só
   garanta que a **Authorized redirect URI** de produção
   (`https://<project-ref>.supabase.co/auth/v1/callback`) também esteja cadastrada no
   client do Google — passo 5.1.4).
3. **Authentication → URL Configuration**: define `Site URL` como a URL real do app
   em produção, e adiciona ela (com `/**`) em `Redirect URLs` — equivalente ao
   `site_url`/`additional_redirect_urls` do `config.toml` local.

## 6. Banco de dados: migrations e seed

Local, `supabase start`/`supabase db reset` já aplicam as migrations e o
`seed.sql` (categorias e bancos padrão) automaticamente. Pra popular um espaço de
teste com dados realistas em todas as telas, rodando por cima do seed base:

```bash
npm run db:seed
```

Cria (se ainda não existir) o usuário:

```
E-mail: teste@domus.dev
Senha:  Teste@123
Workspace: "Casa de Teste"

E-mail: membro@domus.dev   (Visualizador do mesmo espaço, mesma senha)
```

O que entra, por área (detalhes em [`docs/03-ambiente-local.md`](docs/03-ambiente-local.md)):

- **Dinheiro:** contas (com dados bancários e Pix), cartão de crédito e cartão
  benefício (VR), ~4 meses de lançamentos, faturas pagas/adiantadas/parceladas,
  compra parcelada, conta fixa mensal, transferência, orçamentos (com o cartão),
  assinaturas, objetivos, regras de categorização e uma categoria personalizada.
- **A pagar / A receber:** IPTU parcelado (2 parcelas pagas), financiamento
  imobiliário SAC, consulta com pedido de reembolso parcialmente pago e um
  empréstimo a receber.
- **Casa:** agenda com eventos (com custo, repetidos, passados), receitas com
  histórico de preparo, listas de compras (em andamento, concluída e modelo),
  estoque com lotes, validades, movimentos e histórico de preço.
- **Cato e avisos:** memórias, uma conversa de exemplo, insights do painel,
  notificações, relatório de gastos fixos (mês atual e prévia), códigos de
  streaming e avisos de banco do app Android esperando conferência.

Fica de fora o que depende de conta ou chave externa: IA, Telegram, Google
Agenda, push, MCP e anexos.

Atalho pra resetar e semear numa tacada só:

```bash
npm run db:reset-seed
```

Em produção (projeto já linkado — `supabase link --project-ref <ref>`):

```bash
npm run db:push   # supabase db push — aplica migrations pendentes
```

`npm run db:seed` não deve rodar em produção (é dado de teste fake).

## 7. Secrets das Edge Functions

Cada Edge Function em `supabase/functions/*` roda em Deno e lê segredos via
`Deno.env.get(...)`. `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` são injetadas
automaticamente pelo runtime (local e produção) — não precisa configurar. Os demais:

| Secret | Obrigatório? | Usado por | Pra quê |
|---|---|---|---|
| `OPENROUTER_API_KEY` | Opcional | `embed-data` | Fallback global de embeddings; a chave usada pelo Cato/IA em si é configurada **por workspace** dentro do app (ver seção 9) |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Opcional | `web-push-notify` | Notificações push no navegador — gerar com `npx web-push generate-vapid-keys` |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_BOT_USERNAME` | Opcional | `telegram-webhook`, `channel-pairing`, `telegram-notify` | Bot do Telegram pra conversar com o Cato por lá |
| `TELEGRAM_WEBHOOK_SECRET` / `TELEGRAM_NOTIFY_WEBHOOK_SECRET` | Opcional (junto com os do Telegram) | idem | Valida que o webhook recebido é mesmo do Telegram |
| `EMBED_WEBHOOK_SECRET` | Opcional | `embed-data` | Protege o endpoint de indexação de embeddings |
| `WEB_PUSH_NOTIFY_WEBHOOK_SECRET` | Opcional | `web-push-notify` | Protege o endpoint de disparo de push |

Nenhum desses é exigido pro app funcionar (login, financeiro, estoque) — só
desbloqueiam integrações específicas. Sem eles as funções correspondentes retornam
erro/no-op de forma controlada.

**Local**: preenche `supabase/functions/.env` (já existe no repo com as chaves em
branco) — a stack local lê esse arquivo sozinha, sem comando extra.

**Produção**: usa `supabase secrets set`, nunca commita em texto plano:

```bash
supabase secrets set OPENROUTER_API_KEY=sk-or-... VAPID_PRIVATE_KEY=...
```

### 7.1 Secrets que também precisam ir no Supabase Vault

Três desses secrets (`EMBED_WEBHOOK_SECRET`, `TELEGRAM_NOTIFY_WEBHOOK_SECRET`,
`WEB_PUSH_NOTIFY_WEBHOOK_SECRET`) são chamados **de dentro do Postgres** — um
trigger de banco usa `pg_net` pra chamar a Edge Function correspondente quando uma
linha é inserida (nova notificação, novo dado pra indexar, etc). Pra isso funcionar,
o mesmo valor do secret **e** a URL completa da function precisam existir também no
[Supabase Vault](https://supabase.com/docs/guides/database/vault) (não só como env
var da function) — passo manual, feito uma vez via SQL Editor/Studio:

```sql
select vault.create_secret('<mesmo-valor-do-WEB_PUSH_NOTIFY_WEBHOOK_SECRET>', 'web_push_notify_webhook_secret');
select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/web-push-notify', 'web_push_notify_url');

select vault.create_secret('<mesmo-valor-do-EMBED_WEBHOOK_SECRET>', 'embed_webhook_secret');
select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/embed-data', 'embed_data_url');

select vault.create_secret('<mesmo-valor-do-TELEGRAM_NOTIFY_WEBHOOK_SECRET>', 'telegram_notify_webhook_secret');
select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/telegram-notify', 'telegram_notify_url');
```

Local, `http://127.0.0.1:54321/functions/v1/<function>` no lugar da URL de
produção. Sem isso os triggers simplesmente não fazem nada (checam `is null` antes
de chamar) — funcionalidade fica "desligada" de forma silenciosa, não quebra o resto
do app.

## 8. Rodar o app

```bash
npm run dev
```

O script usa [`portless`](https://www.npmjs.com/package/portless) pra registrar um
domínio local com HTTPS válido: acessa em **`https://domus.localhost`** (resolve
sozinho pra `127.0.0.1`, sem editar `/etc/hosts`). Se a porta já estiver em uso por
outra instância, o próprio `portless` avisa.

Type-check + lint, quando precisar rodar isolado:

```bash
npm run type-check
npm run lint
```

## 9. Integrações opcionais (configuradas dentro do app)

Diferente dos secrets da seção 7, estas ficam guardadas por **workspace**, direto no
banco, e são configuradas pela própria UI depois que o app já está rodando — não são
passo de instalação:

- **Chave de IA (OpenRouter)** — necessária pro Cato (chat) e sugestões automáticas
  (categorização, tags, localização de estoque). Tela: Configurações → IA
  (`openrouter-credentials` function, tabela `openrouter_credentials`). Sem isso o
  Cato mostra uma tela pedindo pra configurar, o resto do app funciona normal.
- **Open Banking (Pluggy)** — conectar contas/cartões automaticamente. Tela:
  Configurações → Instituições (`pluggy_credentials`).

## 10. Deploy em produção

Alto nível — não há CI/CD nem config de hosting específico versionado no repo:

1. **Supabase**: cria um projeto em [supabase.com](https://supabase.com/dashboard),
   `supabase link --project-ref <ref>`, depois `npm run db:push` e
   `npm run functions:deploy` (ou `npm run deploy:prod` pra fazer os dois). Configura
   os secrets da seção 7 que for usar e o provider Google da seção 5.3.
2. **Frontend**: é uma SPA estática (Vite build) — `npm run build` gera `dist/`.
   Serve em qualquer host estático (Vercel, Netlify, Cloudflare Pages, etc.) com
   **rewrite de todas as rotas pra `index.html`** (o Vue Router usa history mode,
   sem isso rotas diretas tipo `/chat` dão 404 no host). Define lá as env vars
   `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`/`VITE_VAPID_PUBLIC_KEY` apontando
   pro projeto de produção (não pro `127.0.0.1` local).
3. Atualiza `site_url`/redirect URLs no Supabase (seção 5.3) e as Authorized
   origins/redirect URIs no Google Cloud (seção 5.1) pra apontarem pro domínio real.

## 11. Troubleshooting

- **App não sobe / erro "supabaseUrl is required"**: falta `.env.local` (seção 4) ou
  o dev server não foi reiniciado depois de criá-lo — variáveis `VITE_*` só são lidas
  no boot do Vite.
- **Login com Google dá erro de `redirect_uri_mismatch`**: a Authorized redirect URI
  cadastrada no Google (seção 5.1.5) não bate com a URL de callback do Supabase Auth
  que está sendo usado (local `54321` vs produção `*.supabase.co`) — confere qual
  ambiente o app tá apontando (`VITE_SUPABASE_URL`) e garante que o Google tem a URI
  de callback **desse** ambiente cadastrada.
- **`supabase start` trava ou porta ocupada**: outra instância do Supabase local já
  tá rodando (`docker ps | grep supabase`) — usa `supabase stop` nela antes, ou roda
  esse projeto com `--workdir` apontando pra ele se tiver múltiplos projetos Supabase
  locais na máquina.
- **Cato não responde / pede chave de IA**: normal sem `OPENROUTER_API_KEY`
  configurada por workspace — ver seção 9, não é bug nem depende de secret de
  instalação.

## 12. App Android (Flutter)

O app Android (e, no futuro, iOS) fica no repositório separado **`domus-app`**:
Flutter com header e menu próprios, carregando as telas do app web (este projeto
Vue) dentro de um WebView. Documentação completa, incluindo a limitação de login
Google em WebView e os próximos passos, está no `README.md` de lá.
