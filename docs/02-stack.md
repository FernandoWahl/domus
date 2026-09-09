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
| Modelo principal (Cato) | `qwen/qwen3.5-9b`, fallback `z-ai/glm-5.3-flash` — multimodal (OCR de recibo), tool-calling |
| Extração de memória | `google/gemini-2.5-flash` |
| Categorização (import) / Insights (dashboard) | `nex-agi/nex-n2.5-mini:free`, fallback `deepseek/deepseek-v4-flash-0731` |
| Embeddings | `qwen/qwen3-embedding-8b` (1536 dim via Matryoshka truncation), fallback `openai/text-embedding-3-small` |
| Busca semântica | pgvector (`extensions.vector`), embeddings 1536 dimensões |
| Chave OpenRouter | Por workspace (Vault, não env global) — Configurações → Chave de IA. Ver [03-ambiente-local.md](./03-ambiente-local.md). |

Arquitetura completa do Cato: [05-cato-ia.md](./05-cato-ia.md).

## Mobile (futuro, fora do escopo atual)

Planejado em Flutter, reaproveitando o mesmo backend Supabase. Regra de design: toda lógica de negócio relevante deve estar no backend/Edge Functions, não presa ao Vue, para ser reutilizável entre plataformas quando isso avançar.
