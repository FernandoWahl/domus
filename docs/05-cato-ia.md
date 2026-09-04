# Cato — Arquitetura de IA / RAG

**Papel:** assistente financeiro pessoal, multi-tenant (isolado por workspace).
**Engine:** LLM (Google Gemini via OpenRouter) + RAG híbrido (SQL exato + busca vetorial via pgvector).

> Status de implementação: schema e RPCs de suporte existem (ver [04-database.md](./04-database.md)); a Edge Function `chat` foi copiada do projeto antigo mas o fluxo completo ainda não foi validado neste projeto reconstruído — ver [06-status-e-pendencias.md](./06-status-e-pendencias.md).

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
4. **Generation:** chama o modelo (Gemini via OpenRouter) pra gerar a resposta.
5. **Post-process (aprendizado):** em background, extrai fatos novos da conversa e grava em `memories` (vetorizados) — feito pela função `learn-memory`.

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

## Edge Functions relacionadas (`supabase/functions/`)

| Function | Papel |
|---|---|
| `chat` | Orquestra o pipeline RAG acima e conversa com o LLM |
| `embed-data` | Gera embeddings (vetoriza texto de transações/memórias) |
| `learn-memory` | Pós-processamento: extrai fatos novos da conversa e grava em `memories` |
| `manage-members` | Gestão de membros do workspace (fora do escopo do Cato, mas roda com `service_role`) |

**Atenção:** no schema antigo, `embed-data` era disparada automaticamente por triggers de banco (`embed-memories`/`embed-transactions`) com um JWT de produção hardcoded na definição do trigger. Esses triggers **não foram reproduzidos** na reconstrução (risco de segurança — ver [04-database.md](./04-database.md)). Isso significa que, hoje, nada dispara `embed-data` automaticamente; o vetor precisa ser gerado explicitamente até que essa automação seja refeita com um mecanismo seguro (ex: chamada direta da função após insert, autenticada por secret via `supabase secrets`).
