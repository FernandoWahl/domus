# Open Finance (Pluggy)

Integração de sincronização automática de contas bancárias, cartões de crédito e transações via [Pluggy](https://pluggy.ai). Só leitura — nenhuma escrita de volta no banco do usuário (sem Payments API).

Tela: `/settings/pluggy` (`src/views/Management/Settings/PluggyConfig.vue`).

## Por que cada pessoa configura sua própria chave

A Pluggy tem um plano comercial pago, mas oferece um jeito gratuito e sem prazo de expiração para uso pessoal: você conecta suas próprias contas bancárias no **Meu Pluggy** e usa uma aplicação própria no **Dashboard** para ler esses dados. Não é possível usar uma chave única do Domus para conectar contas de CPFs diferentes fora do plano pago — por isso cada usuário cadastra seu próprio Client ID/Client Secret em `/settings/pluggy` (guardados em `pluggy_credentials`, um registro por `user_id`).

## Como gerar suas chaves

01. **Crie sua conta no Meu Pluggy.** Acesse [meu.pluggy.ai](https://meu.pluggy.ai) e cadastre e-mail e senha.
02. **Conecte suas contas bancárias.** Dentro do Meu Pluggy, clique em "Conectar Minha Conta" e adicione cada banco que você quer acompanhar. Tem conta em mais de um banco? Repita para cada um.
03. **Crie sua conta no Dashboard Pluggy.** Acesse [dashboard.pluggy.ai](https://dashboard.pluggy.ai) e cadastre sua conta.
04. **Crie uma aplicação no Dashboard.** Uma única aplicação basta. Todas as contas que você conectou no Meu Pluggy entram dentro dela.
05. **Copie o Client ID e o Client Secret.** São as credenciais que o app vai usar para acessar os dados de todas as contas conectadas.
06. **Conecte cada conta dentro dessa mesma aplicação.** No Dashboard, abra a aplicação, escolha o conector **Meu Pluggy**, faça login com sua conta do Meu Pluggy e autorize o acesso. Tem mais de uma conta bancária? Repita para cada uma, sempre dentro da mesma aplicação.
07. **Pronto: seus dados estão disponíveis.** Cole o Client ID/Secret em `/settings/pluggy` e conecte seus bancos por lá.

Sempre que conectar um banco novo no Meu Pluggy, repita o passo 6 para vincular a nova conta à aplicação — a Pluggy não faz isso automaticamente.

## Como funciona (v2: registro intermediário)

**Nada do banco vira lançamento sozinho.** O webhook e o "Buscar agora" só gravam num registro intermediário (`bank_feed_entries`). A pessoa decide em **Lançamentos › A conferir** (`/transactions/bank-feed`):

- **Importar** como lançamento novo: conta ou cartão, categoria, tags, data e valor editáveis. Cartão entra na fatura certa.
- **Vincular** a um lançamento que já existe (possível duplicado). Nada é duplicado; o lançamento ganha o id do banco.
- **Ignorar** (dá pra voltar depois).
- Em lote: "Importar com as sugestões" (pula quem está sem categoria, sem conta vinculada ou com possível duplicado) e "Ignorar".

Sugestões calculadas no banco (`refresh_bank_feed_suggestions`):

| Sugestão | De onde vem |
|---|---|
| Conta / cartão | Vínculo da conta do banco (Configurações › Open Finance) |
| Categoria e tags | Regras de categorização existentes (`match_categorization_rule`) |
| Possível duplicado | Lançamento na mesma conta/cartão, mesmo valor e sentido, até ±3 dias, sem id do banco |

Categoria escolhida à mão (diferente da regra) oferece criar regra (mesmo aviso do lançamento manual).

Se o banco **altera** valor/data de algo já decidido, o lançamento não muda sozinho: aparece em "Mudou no banco" com **Atualizar** ou **Manter**. Se o banco **apaga** (ex.: compra pendente que volta como lançada com id novo): a conferir some; já decidido fica marcado e o novo registro sugere vincular ao mesmo lançamento (o vínculo troca sem duplicar).

Transações pendentes do cartão também entram (selo "pendente"). Nada é automático nesta versão.

## Arquitetura

| Peça | Local | Papel |
|---|---|---|
| `pluggy_credentials` | tabela | Client ID/Secret por usuário + `webhook_id`, `webhook_token_hash` (sha256), `webhook_error`. Só `service_role`. |
| `pluggy_items` | tabela | Uma linha por conexão bancária (Item da Pluggy), escopada por `workspace_id`. |
| `pluggy_accounts` | tabela | Contas/cartões do banco: vínculo (`account_id`/`credit_card_id`), `enabled` ("Receber"), `import_from`, snapshot de saldo/limite. Membro edita só as colunas de config; trigger impede vínculo com conta de outro espaço. |
| `bank_feed_entries` | tabela | Registro intermediário. Leitura por membros; escrita só pelas RPCs `bank_feed_import`, `bank_feed_link`, `bank_feed_set_status`, `bank_feed_bulk`. |
| `pluggy_webhook_events` | tabela | Log dos eventos; `event_id` único evita processar o mesmo evento duas vezes. |
| `pluggy-credentials` | edge function | `status` / `save` (valida na Pluggy e registra o webhook `all` com header secreto) / `webhook` (registra de novo) / `delete` (remove webhook e chaves). |
| `pluggy-connect-token` | edge function | Connect Token do widget; com `itemId` reconecta um banco com login expirado. |
| `pluggy-sync` | edge function | "Buscar agora": atualiza item e contas e grava as transações das contas ligadas em `bank_feed_entries` (a partir de `import_from`). Não cria lançamento. |
| `pluggy-webhook` | edge function | Público (`verify_jwt = false`), autenticado pelo header `x-domus-webhook-token`. Responde 200 depois de gravar o evento e processa em segundo plano: `transactions/created|updated` → registro intermediário; `transactions/deleted` → some ou marca; `item/*` → status da conexão e saldos. |
| `_shared/pluggy.ts` | módulo | API da Pluggy (`/v2/transactions` por cursor, `ids`, `createdAtFrom`, `dateFrom`), mapeamento e gravação. Testes: `_shared/pluggy.test.ts`. |

Testes: `tests/sql/open_finance_inbox_simulation.sql` (20 cenários).

Conta nova do banco entra **desligada e sem vínculo**; ao ligar "Receber" sem data, começa no 1º dia do mês e já busca no banco.

## Rodando localmente

As edge functions de Pluggy não sobem automaticamente com `supabase start`. Ver [03-ambiente-local.md](./03-ambiente-local.md#5-opcional-edge-functions):

```bash
supabase functions serve
```

## Limitações conhecidas

- Webhook exige URL https: funciona em produção. Em dev local fica o motivo em `webhook_error` (`PLUGGY_WEBHOOK_URL` sobrescreve a URL, ex.: túnel).
- Conexão criada fora do Domus (direto no Dashboard da Pluggy) não é reconhecida pelo webhook: conecte pelo botão da tela Open Finance.
- Transferência entre contas não é montada a partir do banco: importe cada lado como receita/despesa ou vincule ao lançamento existente.
- Colunas antigas (`accounts.pluggy_*`, `credit_cards.pluggy_*`) ficam só por compatibilidade; a v2 usa `pluggy_accounts`.
- `includeSandbox: true` no widget Pluggy Connect — desligar quando o app for para produção com bancos reais.

## Liberação por espaço (flag `pluggy`)

O Open Finance só funciona nos espaços listados em `app_feature_flags` (`key = 'pluggy'`,
coluna `workspace_ids uuid[]`). **Lista vazia = todos os espaços**; com 1 ou mais ids = só
esses (os demais não veem a tela e o back recusa tudo). Edita-se direto no banco (SQL editor
ou MCP, service_role); não há tela de administração.

```sql
-- só os espaços A e B
update app_feature_flags set workspace_ids = array['<uuid-A>','<uuid-B>']::uuid[], updated_at = now() where key = 'pluggy';
-- todos
update app_feature_flags set workspace_ids = '{}', updated_at = now() where key = 'pluggy';
-- ninguém (uuid que não existe)
update app_feature_flags set workspace_ids = array['00000000-0000-0000-0000-000000000000']::uuid[], updated_at = now() where key = 'pluggy';
```

Cuidado: um id errado na lista desliga **todos os outros** espaços.

**O que a flag corta** (migration `20261005120000_pluggy_workspace_flag.sql`):
- RLS de `pluggy_items`, `pluggy_accounts` e `bank_feed_entries` (leitura e escrita);
- RPCs `bank_feed_import/link/set_status/bulk` e `refresh_bank_feed_suggestions` (`can_write_pluggy`);
- alerta `bank_feed_review` em `generate_review_alerts()`;
- edge functions `pluggy-sync`, `pluggy-credentials` (menos `delete`), `pluggy-connect-token` e
  `pluggy-webhook` (evento ignorado com 200); falha na consulta da flag **bloqueia**;
- web: rota `/settings/pluggy`, item "Open Finance" em Configurações, aba "Banco" de A conferir,
  opção de notificação "Extrato para revisar".

**O que a flag NÃO corta:** a fila de notificações do celular (`bank_notifications`, mesma tela
A conferir), a limpeza (`pluggy-disconnect-item`, `delete` de credenciais e de `pluggy_items`) e os
lançamentos já importados. Os dados do espaço continuam no banco e reaparecem se ele voltar à lista.
