# Servidor MCP do Domus

Expõe as ferramentas do Cato para clientes [MCP](https://modelcontextprotocol.io): Claude Code, Claude Desktop, n8n e qualquer cliente MCP por HTTP. O cliente consulta e grava no Domus direto da conversa, num espaço e em nome de uma pessoa.

- Endpoint: `<SUPABASE_URL>/functions/v1/mcp` (edge function `supabase/functions/mcp`, `verify_jwt = false`).
- Tela: **Configurações › Integrações (MCP)** (`/settings/mcp`, `McpConfig.vue`).
- Protocolo: Streamable HTTP **stateless**. Cada `POST` é um JSON-RPC (ou lote) respondido em `application/json`; não há sessão nem SSE (`GET` → 405). Versões aceitas: `2025-06-18`, `2025-03-26`, `2024-11-05`.

## Autenticação: token pessoal

- Gerado na tela (RPC `create_mcp_token`): `domus_mcp_` + 64 caracteres hex. O texto aparece **uma vez**; o banco guarda só o sha256 (`mcp_tokens.token_hash`) e o prefixo visível.
- Escopo: 1 usuário + 1 espaço. A cada requisição, `touch_mcp_token` (só `service_role`) valida o hash, confere que o token não foi revogado e que o usuário **ainda é membro** do espaço, e soma o uso (`use_count`, `last_used_at`).
- Revogar (`revoke_mcp_token`) é imediato e definitivo. Limite de 20 tokens ativos por pessoa e espaço.
- Sem token, token inválido ou revogado → HTTP 401 com JSON-RPC `-32001`.

## Ferramentas

Montadas em `_shared/mcp-server.ts` a partir de `buildToolDefinitions()` do Cato (agenda inclusa):

| Tipo | Ferramentas | Como roda |
|---|---|---|
| Resumo | `get_workspace_overview` | Contexto que o Cato recebe no prompt (`buildStaticContext`): contas, cartões, categorias, metas, assinaturas (conta ou cartão), fluxo até o fim do mês (pior saldo), A pagar e agenda |
| Consulta | `list_categories`, `list_tags`, `query_transactions`, `get_spending_total`, `get_category_spending_summary`, `get_account_monthly_summary`, `get_credit_card_invoices`, `get_cashflow_projection`, `get_payables`, `query_events`, `get_day_agenda` | Executor do Cato, `readOnlyHint` |
| Escrita | `create/update/delete_transaction`, `create_rule`, `create/rename/delete_category`, `create/rename/delete_tag`, `create/update/delete_subscription`, `consume_estoque_item`, `add_estoque_entry`, `create/update/delete_event` | Executor `propose_*` valida e resolve nomes → ids; o commit handler grava **na hora**. `delete_*` com `destructiveHint` |

Os `render_*` do Cato ficam de fora, porque são blocos visuais do chat.

**Fluxo e A pagar** (`_shared/cato-cashflow.ts`): `get_cashflow_projection` usa o RPC `get_cashflow_projection` (pendentes, faturas pelo vencimento, A pagar com `in_cashflow`) e soma as assinaturas em conta ainda não lançadas; devolve pior saldo, período negativo, o A pagar que vence **fora do fluxo** e as assinaturas no cartão. `get_payables` lista os itens em aberto (vencidos + período), inclusive os fora do fluxo, com parcela N/M e estimativa de multa/juros. Item do A pagar não é transação: não aparece em `query_transactions`.

**Escrita sem confirmação no Domus:** quem confirma é o cliente MCP (o Claude mostra cada chamada antes de executar). O que é gravado por aqui fica com origem `mcp`:
- `transactions.source` e `category_source`;
- `categorization_rules.origin`;
- no app aparece como "Integração (MCP)".

## Conectar

- **Claude Code**
  ```bash
  claude mcp add --transport http domus <SUPABASE_URL>/functions/v1/mcp \
    --header "Authorization: Bearer domus_mcp_…"
  ```
  Com `--scope user`, vale em todos os projetos. Pra conferir: `/mcp` dentro do Claude Code.
- **Claude Desktop** (`claude_desktop_config.json`, precisa do Node): proxy `mcp-remote`.
  ```json
  { "mcpServers": { "domus": { "command": "npx",
      "args": ["-y", "mcp-remote", "<SUPABASE_URL>/functions/v1/mcp", "--header", "Authorization:${DOMUS_TOKEN}"],
      "env": { "DOMUS_TOKEN": "Bearer domus_mcp_…" } } } }
  ```
- **n8n e outros**: nó *MCP Client Tool*, transporte HTTP Streamable, header `Authorization: Bearer domus_mcp_…`.

O conector do claude.ai (web e celular) exige OAuth, que ainda não existe aqui (próximo passo).

## Arquivos

- `supabase/migrations/20260928010000_mcp_tokens.sql`: tabela, RPCs e origem `mcp` nos checks.
- `supabase/functions/_shared/mcp-server.ts` (+ `.test.ts`): protocolo, mapeamento e `callTool`.
- `supabase/functions/mcp/index.ts`: HTTP, autenticação e dependências (IA do espaço, contexto).
- `src/views/Management/Settings/McpConfig.vue`, `src/composables/useMcpTokens.ts`, `src/components/settings/McpClientTabs.vue`.
- Teste SQL: `tests/sql/mcp_tokens_simulation.sql`.

## Próximos passos
- OAuth pro conector do claude.ai.
- Rate limit por token.
- Ferramentas além das do Cato: sugestão de orçamento, detecção de assinaturas, conflitos de regra.
- Item no menu do app Android (Flutter), que hoje só tem a rota web.
