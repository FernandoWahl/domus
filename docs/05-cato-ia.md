# Cato — Arquitetura de IA / RAG

**Papel:** assistente financeiro pessoal, multi-tenant (isolado por workspace).
**Engine:** LLM (`qwen/qwen3.5-9b`, fallback `z-ai/glm-5.3-flash`, via OpenRouter) + RAG híbrido (SQL exato + busca vetorial via pgvector).

> Status de implementação: fluxo completo validado localmente (tool-calling, anexo/OCR, memória) — ver [06-status-e-pendencias.md](./06-status-e-pendencias.md) pro que ainda falta.

**Chave de IA:** cada workspace cadastra a própria chave OpenRouter (Configurações → Chave de IA) — sem chave, Cato fica bloqueado na UI. Ver [03-ambiente-local.md](./03-ambiente-local.md).

## Arquitetura cognitiva

O Cato combina dois tipos de dado pra nunca alucinar números:

### Dados exatos (SQL) — "lado esquerdo do cérebro"

- **Saldo atual:** `accounts`, via `get_balance_before_date`/`get_balances_for_month`.
- **Limites e faturas:** `credit_cards`, `invoices`.
- **Status de orçamento:** `get_budget_status` (view `budget_status`).
- **Compromissos futuros:** `subscriptions`.

Regra: se o saldo é R$ 10, o Cato sabe que é R$ 10 — nunca inventa números financeiros.

### Memória de longo prazo

Fatos duradouros sobre a família que o Domus não registra em outro lugar ("é vegetariana", "economizando pro casamento", "a Ana faz aniversário em 12/03"), na tabela `memories` (`_shared/cato-memory.ts`, migration `20260929010000_cato_memory_without_embeddings.sql`):

- **Sem vetor.** A lista (até 60, mais importantes primeiro) vai inteira no contexto do prompt (`buildMemoryContext`), no app, no Telegram e no `get_workspace_overview` do MCP.
- **Quem grava é o próprio Cato**, com as ferramentas `save_memory` / `forget_memory` — sem chamada extra de IA por mensagem. Gravam na hora (não passam pelo Confirmar/Cancelar): memória é nota, reversível pela tela.
- **O usuário vê e edita** em Configurações › Memória do Cato (`/settings/memory`).
- Regras no banco: 1–500 caracteres, sem duplicata no espaço (sem diferenciar maiúsculas), `source` `cato`/`mcp`/`manual`, `created_by`.

Até a v2.26 existia um pipeline com pgvector (`embed-data`, `learn-memory`, `search_memories`, `search_transactions`, colunas `embedding`) — nunca chegou a funcionar em produção (segredos do Vault ausentes, 0 embeddings, 0 memórias) e foi removido.

## Modos de personalidade

Definidos por `workspaces.cato_mode`:

| Modo | Tom | Comportamento |
|---|---|---|
| `standard` | Profissional, conciso | Neutro, foca nos dados |
| `mentor` | Encorajador, didático | Protetor, foco em educação e longo prazo |
| `sarcastic` | Ácido, irônico | Rigoroso, julga gastos supérfluos sem piedade |

## Pipeline de processamento (Edge Function `chat`)

1. **Retrieval SQL:** busca saldos, faturas abertas, status de orçamento (`get_budget_status`).
2. **Memórias:** lista de `memories` no contexto (ver acima).
3. **Synthesis:** monta o system prompt injetando os dados encontrados + modo de personalidade do workspace.
4. **Generation:** chama o modelo (`qwen/qwen3.5-9b`, fallback `z-ai/glm-5.3-flash`, via OpenRouter) pra gerar a resposta.
5. **Memória:** o modelo chama `save_memory`/`forget_memory` quando o usuário conta ou pede pra esquecer um fato.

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

- **Relatório mensal de gastos fixos:** todo dia 15 (07:00 de Brasília) o pg_cron chama `fixed-expenses-report`, que monta o relatório do mês de cada espaço (substituindo a prévia dele) e a prévia do mês seguinte (`is_preview`, feita com os dados do mês atual). Pela tela dá para gerar também meses passados (até 24) e a prévia a partir dos itens confirmados em Planejar › Gastos fixos (`get_fixed_expense_candidates` → `fixed_expense_items`), grava em `fixed_expense_reports` e avisa (`fixed_expenses_report`: sino, Telegram, push). O SQL calcula os números; a IA só redige o texto, com a tarefa própria **Relatórios mensais** (`monthly_report` do `ai-client`, padrão `qwen3.5-9b → glm-5.3-flash`, escolhível no 9Router em Configurações › IA). Sem IA, sai um texto padrão (`fallbackSummary`). O relatório lista numa tabela única os fixos, os com prazo (até quando e quantas parcelas faltam), os a confirmar e os gastos que variam todo mês por categoria (`get_variable_spending`: categorias com gasto em ≥ 5 dos 6 meses fechados e média ≥ R$ 100, sem o que já está nos fixos), com onde paga, média de 6 meses e valor atual. Uma IA externa pode gravar o relatório pelo MCP (`save_fixed_expense_report`), e o cron não o sobrescreve.

## Edge Functions relacionadas (`supabase/functions/`)

| Function | Papel |
|---|---|
| `chat` | Orquestra o pipeline RAG acima e conversa com o LLM |
| `manage-members` | Gestão de membros do workspace (fora do escopo do Cato, mas roda com `service_role`) |

O pipeline de embeddings (`embed-data`, `learn-memory`) foi removido na migration `20260929010000_cato_memory_without_embeddings.sql` — ver "Memória de longo prazo".
