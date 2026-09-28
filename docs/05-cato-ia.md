# Cato — Arquitetura de IA / RAG

**Papel:** assistente financeiro pessoal, multi-tenant (isolado por workspace).
**Engine:** LLM (`qwen/qwen3.5-9b`, fallback `z-ai/glm-5.3-flash`, via OpenRouter) + RAG híbrido (SQL exato + busca vetorial via pgvector).

> Status de implementação: fluxo completo validado localmente (tool-calling, anexo/OCR, memória, embeddings) — ver [06-status-e-pendencias.md](./06-status-e-pendencias.md) pro que ainda falta.

**Chave de IA:** cada workspace cadastra a própria chave OpenRouter (Configurações → Chave de IA) — sem chave, Cato fica bloqueado na UI. Ver [03-ambiente-local.md](./03-ambiente-local.md).

## Arquitetura cognitiva

O Cato combina dois tipos de dado pra nunca alucinar números:

### Dados exatos (SQL) — "lado esquerdo do cérebro"

- **Saldo atual:** `accounts`, via `get_balance_before_date`/`get_balances_for_month`.
- **Limites e faturas:** `credit_cards`, `invoices`.
- **Status de orçamento:** `get_budget_status` (view `budget_status`).
- **Compromissos futuros:** `subscriptions`.

Regra: se o saldo é R$ 10, o Cato sabe que é R$ 10 — nunca inventa números financeiros.

### Dados semânticos (vetor) — "lado direito do cérebro"

- **Histórico de comportamento:** `search_transactions(query_embedding, ...)` — busca por similaridade em `transactions.embedding`.
- **Memória de longo prazo:** `search_memories(query_embedding, ...)` — fatos pessoais não-financeiros guardados em `memories` (ex: "é vegetariano", "economizando pro casamento").

## Modos de personalidade

Definidos por `workspaces.cato_mode`:

| Modo | Tom | Comportamento |
|---|---|---|
| `standard` | Profissional, conciso | Neutro, foca nos dados |
| `mentor` | Encorajador, didático | Protetor, foco em educação e longo prazo |
| `sarcastic` | Ácido, irônico | Rigoroso, julga gastos supérfluos sem piedade |

## Pipeline de processamento (Edge Function `chat`)

1. **Retrieval SQL:** busca saldos, faturas abertas, status de orçamento (`get_budget_status`).
2. **Retrieval vetorial:** `search_memories` (fatos pessoais) e `search_transactions` (histórico similar).
3. **Synthesis:** monta o system prompt injetando os dados encontrados + modo de personalidade do workspace.
4. **Generation:** chama o modelo (`qwen/qwen3.5-9b`, fallback `z-ai/glm-5.3-flash`, via OpenRouter) pra gerar a resposta.
5. **Post-process (aprendizado):** em background, extrai fatos novos da conversa e grava em `memories` (vetorizados) — feito pela função `learn-memory` (`google/gemini-2.5-flash`).

Cada chamada de IA loga custo real em `ai_usage_log` (Usage Accounting da OpenRouter) — visível em Configurações → Chave de IA.

### Template base do system prompt

```text
Você é Cato, um assistente financeiro pessoal avançado.
Seu modo de personalidade atual é: {{WORKSPACE_MODE}}.

DADOS DO USUÁRIO (Contexto Real — Não Alucine):
- Saldo Total Líquido: {{TOTAL_BALANCE}}
- Dívida de Cartão Aberta: {{TOTAL_INVOICES}}
- Status do Orçamento: {{BUDGET_ALERTS}}

MEMÓRIAS RELEVANTES:
{{RAG_MEMORIES_RESULT}}

HISTÓRICO RECENTE (transações similares à pergunta):
{{RAG_TRANSACTIONS_RESULT}}

DIRETRIZES:
1. Responda de acordo com seu MODO.
2. Use os dados acima para justificar seus conselhos.
3. Se o usuário perguntar algo que não está nos dados, diga que não sabe.
4. Seja proativo: se vir uma dívida perigosa, alerte.
```

## Capacidades (function calling)

- **Categorização automática:** lê `merchant_name`, busca padrão histórico via vetor, preenche `category_id`/tags.
- **Projeção de fluxo de caixa:** cruza saldo atual com faturas/assinaturas futuras pra responder "posso comprar X?" considerando compromissos já assumidos, não só o saldo bruto.
- **Auditoria de hábitos:** agrupa gastos recentes por tag/categoria, compara com médias anteriores.
- **Áudio no Telegram:** mensagem de voz de até 40 s é transcrita (`_shared/audio-transcription.ts`, tarefa `transcription` do `ai-client`) e segue o fluxo como texto digitado — inclusive "sim"/"não" pra confirmar. O bot ecoa a transcrição (🎙️) antes de responder. Segue o provedor do espaço: modelo/combo do 9Router escolhido em Configurações › IA › "Transcrição de áudio" (com Plano B), ou o Padrão do Domus no OpenRouter (`google/gemini-3.5-flash-lite`, reserva `gemini-3.1-flash-lite`, ~US$ 0,0005 por áudio de 40 s). O "Testar" manda um áudio curto de verdade (`_shared/transcription-probe.ts`) — nem todo modelo do 9Router entende áudio. Uso aparece como `telegram-voice`.

## Edge Functions relacionadas (`supabase/functions/`)

| Function | Papel |
|---|---|
| `chat` | Orquestra o pipeline RAG acima e conversa com o LLM |
| `embed-data` | Gera embeddings (vetoriza texto de transações/memórias) |
| `learn-memory` | Pós-processamento: extrai fatos novos da conversa e grava em `memories` |
| `manage-members` | Gestão de membros do workspace (fora do escopo do Cato, mas roda com `service_role`) |

`embed-data` é disparada automaticamente por trigger em `transactions`/`memories` (migration `20260909010000_fix_embed_pipeline.sql`), via `pg_net` + segredo guardado no Supabase Vault — não repete o problema do schema antigo (JWT de produção hardcoded no trigger). Detalhes em [06-status-e-pendencias.md](./06-status-e-pendencias.md) item 5.
