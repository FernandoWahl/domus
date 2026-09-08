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

## Arquitetura

| Peça | Local | Papel |
|---|---|---|
| `pluggy_credentials` | tabela | Client ID/Secret por usuário. RLS sem nenhuma policy pra `anon`/`authenticated` (deny by default) — só `service_role` via edge function lê/grava. |
| `pluggy_items` | tabela | Uma linha por conexão bancária (Item da Pluggy), escopada por `workspace_id`. |
| `pluggy-credentials` | edge function | `status` / `save` (valida contra `POST /auth` da Pluggy antes de gravar) / `delete`. |
| `pluggy-connect-token` | edge function | Gera o Connect Token de curta duração que o frontend usa pra abrir o widget Pluggy Connect. |
| `pluggy-sync` | edge function | Busca contas + cartões + transações do Item e faz upsert em `accounts`/`credit_cards`/`transactions`. Idempotente via índices únicos em `pluggy_account_id`/`pluggy_transaction_id`. |
| `pluggy-disconnect-item` | edge function | Desconecta o Item na Pluggy e limpa o vínculo local — a conta/cartão/transações já importados continuam existindo. |

Colunas `pluggy_*` nullable em `accounts`, `credit_cards`, `transactions` e `invoices` — nada obrigatório, contas/cartões/transações criados manualmente continuam funcionando normalmente.

## Rodando localmente

As edge functions de Pluggy não sobem automaticamente com `supabase start`. Ver [03-ambiente-local.md](./03-ambiente-local.md#5-opcional-edge-functions):

```bash
supabase functions serve
```

## Limitações conhecidas (v1)

- Só importa transações `DEBIT` (despesa) em cartão de crédito. Transações `CREDIT` no cartão (pagamento de fatura, estorno) são puladas — o schema não modela "pagamento de fatura" como tipo de transação.
- Sem UI de mapeamento conta-Pluggy ↔ conta-Domus ainda: toda primeira sincronização cria conta/cartão novo (não há como vincular a uma conta já existente pela tela).
- Webhook (`pluggy-webhook`) é só um esqueleto — sincronização hoje é sempre manual, via botão "Sincronizar agora". A Pluggy exige `webhookUrl` https, então em dev local (`http://127.0.0.1`) o webhook não pode ser configurado mesmo.
- `includeSandbox: true` no widget Pluggy Connect — desligar quando o app for para produção com bancos reais.
