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

As funções em `supabase/functions/` (`chat`, `embed-data`, `learn-memory`, `manage-members`, `pluggy-connect-token`, `pluggy-credentials`, `pluggy-disconnect-item`, `pluggy-sync`) não sobem automaticamente com `supabase start`. Para servi-las localmente:

```bash
supabase functions serve
```

Algumas dependem de chaves externas (OpenRouter/Gemini) que precisam ser configuradas via `supabase secrets set` ou `.env` das functions — ainda não configurado neste projeto (ver [06-status-e-pendencias.md](./06-status-e-pendencias.md)).

## Comandos úteis

```bash
supabase stop              # para os containers (mantém volumes/dados)
supabase status             # lista URLs e chaves da instância ativa
supabase migration new <nome>   # cria uma nova migration vazia
```
