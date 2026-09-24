# Melhorias sugeridas

> Levantamento de 24/09/2026 (versão web 2.4.0 / app 1.2.0+3), feito a partir do estado atual do código e do backlog em [06-status-e-pendencias.md](./06-status-e-pendencias.md) e [08-ideias-ia.md](./08-ideias-ia.md). Itens que já estavam no backlog de IA não foram repetidos (ver seção final).

## Prioridade sugerida

| # | Item | Grupo | Por quê |
|---|---|---|---|
| 1 | Conciliação automática com Open Finance | Funcionalidade | Hoje a divergência de saldo só é resolvida com "Ajuste de Saldo" manual |
| 2 | Projeção de saldo 30/90 dias | Funcionalidade | Usa pendentes/parcelas/assinaturas que a nova regra de saldo já trata |
| 3 | Nota fiscal → transação + estoque | IA | Aproveita o preço por lote recém-criado |
| 4 | Cato cuidando do estoque pelo Telegram | IA | O código do Cato já cria lotes; falta só o campo de preço |

---

## 1. Funcionalidades

### Estoque ↔ Finanças

- **Lista de compras automática** — itens abaixo do mínimo (`get_low_stock_items` já existe) + itens vencendo. Marcar como comprado cria o lote (com preço por unidade) e, opcionalmente, a despesa.
- **Compra vira entrada de estoque** — ao lançar despesa de mercado, escolher os itens comprados; cada um vira lote com preço por unidade. O histórico de preços (`estoque_price_history`) passa a se alimentar sozinho.
- **Alerta de preço na hora da compra** — no scanner, avisar quando o preço digitado está acima da mediana do item (`get_estoque_price_stats`). Complemento: ranking dos itens que mais subiram (inflação pessoal).

### Saldo e contas

- **Conciliação automática com Open Finance** — comparar o saldo informado pelo banco (`accounts.pluggy_synced_balance`) com o saldo calculado e alertar divergência, em vez de depender de ajuste manual.
- **"Saldo Inicial" com data escolhida** — hoje ele é datado na criação da conta; transações lançadas com data anterior também somam, o que gera dúvida se o saldo inicial já as incluía (caso observado na conta Caixinha Mercado Pago).
- **Projeção de saldo 30/90 dias** — curva de saldo futuro por conta somando pendentes, parcelas, assinaturas e faturas, com alerta de saldo negativo ou de estouro do limite (`accounts.overdraft_limit`).
- **Regras fixas de categorização** — ex.: descrição contém "UBER" → categoria Transporte. Roda antes da IA: sem custo e previsível.

### Uso compartilhado e app

- **Divisão de despesas entre membros do workspace** — quem pagou e quem deve a quem.
- **Notificações nativas no Android** — plano pronto em [09-notificacoes-android-fcm.md](./09-notificacoes-android-fcm.md).
- **Lançamentos offline no app** — fila local de transações e do scanner, enviada quando a conexão volta.
- **Relatório mensal em PDF/CSV e backup completo** dos dados do workspace.

### Melhorias técnicas

- ~~**Datas: lançamento com hora, efetivação só dia**~~ — **feito**. Data de Lançamento (`created_at`) tem dia + hora em todos os tipos, inclusive transferência (`DateTimeInput`). Data de Efetivação (`date`) é só dia: trigger `trg_normalize_effective_date` (migration `20260924200000_normalize_effective_date.sql`) grava o dia de Brasília às 00:00 UTC — lançamento das 21h não cai mais no dia seguinte. Extrato, Dashboard e Gráficos passaram a filtrar o mês em UTC (`src/utils/dateRange.ts`): antes o dia 1º ficava de fora e o 1º do mês seguinte entrava; o Extrato também agrupava as transações um dia antes. A coluna não virou `date` porque views e muitos filtros comparam com timestamp.
- ~~**Arredondar valores em centavos no banco**~~ — **feito** (migration `20260924180000_round_money_columns.sql`): trigger `round_money_columns` arredonda para 2 casas toda escrita nas colunas de dinheiro (`transactions`, `invoices`, `accounts`, `credit_cards`, `subscriptions`, `budgets`, `goals`, `goal_deposits`) e corrige os valores já gravados (ex.: `239.0699999999997` → `239.07`).
- **Testes no CI** — rodar `tests/sql/account_balance_simulation.sql` e as suítes Robot Framework (`tests/`) a cada push.

---

## 2. Uso de IA

- **Nota fiscal → transação + estoque** — foto do cupom ou QR code da NFC-e gera a despesa e os lotes com preço unitário de cada item.
- **Previsão de quando o item acaba** — consumo médio a partir de `estoque_movements`; o item entra na lista de compras antes de zerar.
- **Cato cuidando do estoque pelo Telegram** — "acabou o leite" dá baixa; "comprei 6 leites a 5,49" cria o lote com preço. `supabase/functions/_shared/cato-core.ts` já insere lotes; falta aceitar `unit_price`.
- **Resumo semanal do Cato no Telegram** — gastos da semana, desvios, contas que vencem e itens vencendo, usando a infraestrutura de notificações já existente.
- **Receitas com itens perto de vencer** — cruza lotes vencendo com os dados do Open Food Facts já salvos no item.
- **Conciliação assistida** — quando o saldo não bate com o banco, a IA aponta transações que provavelmente faltam ou estão duplicadas.
- **Categorização que aprende com o usuário** — enviar exemplos das categorizações anteriores do próprio workspace (few-shot), não só a lista de categorias.

---

## Já no backlog de IA (docs/08)

Não repetidos acima: busca em linguagem natural no extrato, detecção de anomalia em cartão, auto-detecção de assinatura, sugestão de orçamento e sugestão de merge de categorias/tags quase duplicadas.
