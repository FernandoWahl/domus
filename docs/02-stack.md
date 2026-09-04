# Stack Técnica

## Frontend

| Item | Escolha |
|---|---|
| Framework | Vue 3 (Composition API, `<script setup lang="ts">` exclusivamente — não usar Options API) |
| Build tool | Vite |
| Linguagem | TypeScript (strict) |
| Template base | TailAdmin (Vue) |
| Estilo | Tailwind CSS |
| Estado | Pinia |
| Rotas | Vue Router |
| Ícones | Heroicons / Lucide Vue |

Convenções:
- Reatividade: `ref()` para primitivos, `computed()` para valores derivados.
- Lógica de negócio reutilizável vai em `src/composables/` (equivalente a hooks React).
- Reaproveitar componentes visuais do TailAdmin antes de criar novos.
- Tipagem do banco sempre via `Database` (gerado do schema Supabase) — nunca `any`.

## Backend

| Item | Escolha |
|---|---|
| Plataforma | Supabase (self-hosted local via CLI/Docker) |
| Banco | PostgreSQL 15+ |
| Auth | Supabase Auth (GoTrue) |
| Storage | Supabase Storage (buckets: `receipts`, `inventory`) |
| Lógica server-side | Supabase Edge Functions (Deno/TypeScript) — `supabase/functions/` |

Convenções de banco (ver detalhe em [04-database.md](./04-database.md)):
- `snake_case` em tabelas e colunas.
- **RLS obrigatório em 100% das tabelas.** Toda query do frontend deve respeitar o isolamento por `workspace_id`.
- Funções críticas (`SECURITY DEFINER`) sempre com `search_path` fixado — nunca deixar em aberto.
- Escritas que precisam de atomicidade multi-tabela (ex: criar cartão + fatura inicial) passam por função RPC, não por insert direto do client.

## Camada de IA (Cato)

| Item | Escolha |
|---|---|
| Gateway | OpenRouter.ai (evita vendor lock-in) |
| Modelo principal | Google Gemini (via OpenRouter) — multimodal, usado para OCR de recibos e chat |
| Busca semântica | pgvector (`extensions.vector`), embeddings 1536 dimensões |

Arquitetura completa do Cato: [05-cato-ia.md](./05-cato-ia.md).

## Mobile (futuro, fora do escopo atual)

Planejado em Flutter, reaproveitando o mesmo backend Supabase. Regra de design: toda lógica de negócio relevante deve estar no backend/Edge Functions, não presa ao Vue, para ser reutilizável entre plataformas quando isso avançar.
