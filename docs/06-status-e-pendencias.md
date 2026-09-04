# Status e Pendências

## O que é este projeto

`domus-recreate` reaproveita o **código-fonte do frontend** do projeto Domus original sem alterações de funcionalidade, e reconstrói o **backend (schema Supabase) do zero** em uma migration única e limpa — porque as 64 migrations incrementais originais estavam desorganizadas e continham bugs/dívidas técnicas conhecidas.

Como o frontend não mudou, o nível de completude de cada funcionalidade abaixo reflete o estado do projeto original. O que mudou é a base de dados por baixo.

## Validado nesta reconstrução

Testado diretamente contra o Postgres local, simulando requisições autenticadas (JWT real):

- Signup → criação automática de `profiles` (trigger `on_auth_user_created`).
- Criação de workspace → auto-membership do owner (trigger `tr_add_owner_as_member`).
- `create_credit_card_complete` → cartão + fatura inicial + transação de saldo, atômico.
- `upsert_account`, `get_balance_before_date`, `get_budget_status`, `search_transactions`.
- RLS aplicado corretamente (isolamento por workspace confirmado).

**Não validado ainda:** fluxo completo via UI real no browser (só via chamadas diretas simulando o client), Edge Functions (`chat`, `embed-data`, `learn-memory`, `manage-members`) rodando localmente, e as demais RPCs (`create_transfer`, `create_installment_transaction`, `process_subscriptions`, `get_monthly_category_spending`) em cenários de ponta a ponta.

## Funcionalidades (herdado do projeto original)

### ✅ Completo
- Workspaces: CRUD, seleção, limite de 3 por owner.
- Membros: listagem, convite por e-mail, roles, remoção.
- Cartões de crédito: CRUD, cards visuais com dados de fatura.
- Categorias: hierarquia, subcategorias, filtros.
- Tags: CRUD, contador de uso, validação antes de excluir em uso.
- Configurações: perfil, troca de senha, "Meus Espaços".

### 🚧 Parcial / pendente
- Contas bancárias: schema e RPC (`upsert_account`) prontos, **listagem/CRUD na UI ainda não confirmados end-to-end**.
- Transações: listagem básica existe; parcelamento, transferências, upload/OCR de comprovante, extrato de cartão — pendente.
- Orçamentos: schema pronto (`budgets`, `budget_status`), UI de criação/alerta pendente.
- Cato (chat): schema e RPCs de suporte prontos (`search_memories`, `search_transactions`, `get_budget_status`); function `chat` copiada mas pipeline não validado localmente.
- Dashboard/relatórios, testes automatizados (Vitest/Playwright), CI/CD, deploy: não iniciado.

## Dívidas técnicas conhecidas (herdadas do projeto original, não corrigidas)

Estas eram lacunas documentadas no projeto antigo (`DATABASE_TODO.md`) e foram **mantidas fiéis ao original** na reconstrução — ou seja, existem desde antes e continuam existindo:

1. **`accounts.balance` não é sincronizado automaticamente.** Não existe trigger que atualiza o saldo da conta ao inserir/editar/apagar uma transação. O saldo "real" precisa ser calculado via `get_balance_before_date`/`get_balances_for_month`, não lido direto da coluna.
2. **`invoices.total_amount` não é sincronizado automaticamente** por transações normais (só é atualizado manualmente dentro de `create_credit_card_complete` para a transação de saldo inicial). Uma despesa lançada depois no cartão não atualiza o total da fatura via trigger.
3. **`process_subscriptions()` não tem agendamento.** A função existe mas nada a chama automaticamente (precisaria de `pg_cron` ou uma Edge Function com cron trigger).
4. **`monthly_category_spending`** (materialized view) não é atualizada automaticamente após novas transações — precisa de `REFRESH MATERIALIZED VIEW` manual/agendado.
5. **Pipeline de embeddings desligado.** Os triggers que disparavam `embed-data` automaticamente após inserir transação/memória foram removidos na reconstrução (tinham um JWT de produção hardcoded — risco de segurança real, não hipotético). Enquanto isso não é refeito de forma segura, embeddings não são gerados automaticamente.
6. **`updated_at` sem trigger automático** em `memories` e `workspaces` (só `chat_conversations` tem, via `trigger_update_conversation_timestamp`).

Ao trabalhar em qualquer funcionalidade que toque saldo de conta, total de fatura, assinaturas recorrentes ou embeddings, checar se a automação já existe antes de assumir que sim.
