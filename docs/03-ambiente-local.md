# Rodando localmente

Pré-requisitos: Node.js, Docker rodando, Supabase CLI (`supabase --version`).

## 1. Subir o backend (Supabase local)

```bash
supabase start
```

Isso inicializa Postgres, Auth, Storage, Studio e aplica automaticamente a migration em `supabase/migrations/` (schema completo — ver [04-database.md](./04-database.md)).

Serviços expostos (portas padrão do `supabase/config.toml`):

| Serviço | URL |
|---|---|
| API (Kong) | `http://127.0.0.1:54321` |
| Postgres | `127.0.0.1:54322` |
| Studio (admin UI) | `http://127.0.0.1:54323` |
| Mailpit (captura de e-mails de teste) | `http://127.0.0.1:54324` |

Ao final do `supabase start`, o terminal imprime `ANON_KEY`, `SERVICE_ROLE_KEY` e demais chaves — necessárias no passo 3.

Para aplicar a migration do zero (apagando dados locais):

```bash
supabase db reset
```

## 2. Instalar dependências do frontend

```bash
npm install
```

## 3. Configurar variáveis de ambiente

Copie `.env.example` para `.env.local` e preencha com a `API_URL` e `ANON_KEY` que o `supabase start` imprimiu:

```bash
cp .env.example .env.local
```

```env
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_ANON_KEY=<anon key impressa pelo supabase start>
```

## 4. Rodar o frontend

```bash
npm run dev
```

Servidor sobe na porta padrão do Vite (`5173`, a menos que já esteja em uso).

## Popular dados de teste

Depois de um `supabase db reset` a base fica vazia (só categorias/instituições globais). Pra ter um usuário pronto pra logar e dados realistas em todas as telas:

```bash
npm run db:reset-seed
```

Cria o usuário `teste@domus.dev` / `Teste@123` (já confirmado, com workspace próprio) e popula contas, cartão de crédito, tags, orçamentos, assinaturas, ~4 meses de transações (incluindo faturas de cartão, uma compra parcelada e uma transferência entre contas). O seed não é reentrante: rodar `npm run db:seed` sozinho de novo sem resetar a base falha de propósito (evita duplicar dados) — por isso `db:reset` sempre faz `supabase db reset && npm run db:seed` junto.

## 5. (Opcional) Edge Functions

As funções em `supabase/functions/` (`chat`, `dashboard-insights`, `embed-data`, `import-transactions`, `learn-memory`, `manage-members`, `openrouter-credentials`, `pluggy-connect-token`, `pluggy-credentials`, `pluggy-disconnect-item`, `pluggy-sync`) já sobem junto com `supabase start` (edge runtime local hot-reload). Só é preciso rodar `supabase functions serve` à parte se quiser servir fora desse ciclo (ex: debugar com `--inspect`).

**Chave de IA (OpenRouter) — por workspace, não mais env global.** Desde a migration `20260909020000_add_openrouter_credentials.sql`, `chat`, `import-transactions`, `dashboard-insights` e `learn-memory` não leem mais `Deno.env.get('OPENROUTER_API_KEY')` — cada workspace cadastra a própria chave pela tela **Configurações → Chave de IA** (`/settings/openrouter`), guardada no Supabase Vault (`vault.secrets`, nunca em texto puro) via a function `openrouter-credentials`. Sem chave cadastrada, essas 4 functions respondem "não configurado" e o front mostra estado bloqueado (Cato) ou aviso discreto (Import/Insights) — ver `src/stores/workspace.ts` (`hasOpenRouterKey`). `embed-data` é a única exceção: continua lendo a env global, porque é um webhook de banco (trigger `pg_net`) sem contexto de usuário/workspace fácil de resolver — ver item 5 de [06-status-e-pendencias.md](./06-status-e-pendencias.md).

Pra desenvolvimento local, `supabase/functions/.env` ainda precisa de `OPENROUTER_API_KEY` (só pro `embed-data`) e `EMBED_WEBHOOK_SECRET` (autentica o trigger de embedding — ver mesma seção). Um workspace de teste local configura a própria chave normalmente pela tela, igual produção.

## Comandos úteis

```bash
supabase stop              # para os containers (mantém volumes/dados)
supabase status             # lista URLs e chaves da instância ativa
supabase migration new <nome>   # cria uma nova migration vazia
```
