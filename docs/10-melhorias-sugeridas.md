# Melhorias sugeridas

Funcionalidades e melhorias técnicas **sem IA**. Tudo que envolve IA (inclusive Cato) fica em [08-ideias-ia.md](./08-ideias-ia.md). Pendências operacionais em [06-status-e-pendencias.md](./06-status-e-pendencias.md).

> Levantamento inicial em 24/09/2026 (web 2.4.0 / app 1.2.0+3), revisado em 27/09/2026.

> ⭐ **Próxima entrega do Domus: Conciliação assistida** ("Conferir saldo" — acha por que o saldo não bate com o banco). Especificação em [08-ideias-ia.md › Próxima entrega](./08-ideias-ia.md#-próxima-entrega--conciliação-assistida). Vem antes dos itens abaixo.

## Backlog (por prioridade)

| # | Item | Grupo | Por quê |
|---|---|---|---|
| 1 | Lista de compras automática | Estoque ↔ Finanças | Base pronta (`get_low_stock_items`) |
| 2 | Testes no CI | Técnico | Protege saldo/regras de regressão |
| 3 | Compra vira entrada de estoque | Estoque ↔ Finanças | Alimenta `estoque_price_history` sozinho |
| 4 | Alerta de preço na hora da compra | Estoque ↔ Finanças | `get_estoque_price_stats` já existe |
| 5 | Notificações nativas no Android | App | Plano pronto em [09](./09-notificacoes-android-fcm.md) |
| 6 | Relatório mensal PDF/CSV + backup completo | Dados | Portabilidade / LGPD |
| 7 | Divisão de despesas entre membros | Workspace | Quem pagou, quem deve a quem |
| 8 | Lançamentos offline no app | App | Fila local de transações e scanner |

### Detalhes

1. **Lista de compras automática** — itens abaixo do mínimo + itens vencendo. Marcar como comprado cria o lote (com preço por unidade) e, opcionalmente, a despesa. Pré-requisito da previsão de consumo (doc 08).
2. **Testes no CI** — rodar `tests/sql/account_balance_simulation.sql` e as suítes Robot Framework (`tests/`) a cada push.
3. **Compra vira entrada de estoque** — ao lançar despesa de mercado, escolher os itens comprados; cada um vira lote com preço por unidade.
4. **Alerta de preço** — no scanner, avisar quando o preço está acima da mediana do item. Complemento: ranking dos itens que mais subiram (inflação pessoal).
5. **Notificações nativas Android** — FCM, ver doc 09.
6. **Relatório/backup** — relatório mensal e export completo dos dados do workspace.
7. **Divisão de despesas** — saldo entre membros do workspace.
8. **Offline** — PWA já tem `OfflineBanner`/`useOnlineStatus`; falta fila de escrita enviada quando a conexão volta.

## Ideias novas — organização familiar (a priorizar)

Foco em tornar o Domus o painel da casa inteira, não só do dinheiro. Entram na tabela acima quando priorizadas. Versões com IA estão no doc 08.

### Membros e papéis
- **Papéis por membro** — além de admin/membro: perfil "dependente" (filho) com visão restrita (só a própria mesada, tarefas e lista de compras) e perfil "convidado" (babá, diarista: só tarefas/lista).
- **Contas e lançamentos privados** — conta pessoal dentro do workspace familiar, visível só pro dono, mas somando no patrimônio da família (opcional).
- **Mesada / semanada** — carteira por filho com crédito recorrente (reusa `recurrences`), regras de bônus/desconto por tarefa cumprida e meta própria ("cofrinho").
- **Divisão proporcional à renda** — complemento da divisão de despesas: casal define % de cada um nas despesas da casa; fechamento mensal mostra quem deve completar quanto.

### Rotina da casa
- **Tarefas domésticas** — tarefa com responsável, recorrência e prazo (reusa `recurrences` + calendário). Rodízio automático entre membros; histórico de quem fez.
- **Calendário familiar por membro** — camada/cor por pessoa, eventos escolares, aniversários, consultas; vencimentos de contas e faturas no mesmo lugar.
- **Cardápio semanal** — planejar refeições da semana; ingredientes faltantes vão pra lista de compras, ingredientes usados dão baixa no estoque.
- **Lista de compras compartilhada em tempo real** — Supabase Realtime: quem está no mercado marca, os outros veem na hora; "estou indo ao mercado" avisa a família pra completar a lista.
- **Mural de recados** — avisos rápidos da família (fixados, com validade), também enviados pelo Telegram.

### Casa, bens e documentos
- **Cofre de documentos com validade** — CNH, passaporte, RG das crianças, IPVA, IPTU, seguros, licenciamento: anexo + data de vencimento + alerta (reusa notificações).
- **Garantias e notas fiscais** — nota anexada à despesa; alerta antes de vencer a garantia do eletrodoméstico.
- **Manutenção da casa e do carro** — revisões periódicas (óleo, filtro de água, ar-condicionado, dedetização, botijão de gás) com custo histórico por bem.
- **Consumo de luz/água/gás** — registrar kWh/m³ junto da conta; gráfico de consumo x valor e comparação com o mesmo mês do ano anterior.
- **Pets** — perfil do pet com vacinas, vermífugo, ração no estoque (previsão de acabar) e gastos por pet (tag automática).
- **Leitura de NFC-e pelo QR code** — consulta a nota na SEFAZ e traz itens, preços e mercado: vira despesa + entradas de estoque sem digitar (base pro item 4 do backlog).

### Saúde e educação
- **Saúde da família** — consultas, exames e remédios em uso por membro; remédios no estoque com validade e dose (previsão de acabar).
- **Reembolso de plano de saúde** — despesa médica marcada "aguardando reembolso"; baixa automática quando o crédito cai; relatório do pendente.
- **Pasta do Imposto de Renda** — despesas dedutíveis (saúde, educação, previdência) por membro/dependente ao longo do ano, com checklist de comprovantes e relatório anual.
- **Escola** — mensalidade, material, uniforme e eventos escolares por filho; planejamento da volta às aulas (janeiro).

### Planejamento financeiro familiar
- **Fechamento do mês em família** — tela de "reunião mensal": resumo, metas, orçamentos estourados, pendências (faturas, conciliação, itens sem categoria) e decisões anotadas.
- **Fundo de emergência** — meta especial calculada em meses de custo fixo da família, com indicador de cobertura.
- **Eventos com orçamento próprio** — viagem, aniversário, Natal: mini-orçamento com checklist, despesas marcadas no evento e comparação planejado x real.
- **Gastos sazonais previstos** — IPVA/IPTU, material escolar, presentes de fim de ano, seguro anual: provisão mensal sugerida pra não pesar no mês do vencimento.
- **Dívidas e empréstimos** — financiamentos com saldo devedor e amortização; empréstimos a/de parentes com lembrete.
- **Patrimônio da família** — contas + investimentos + bens (carro, imóvel) - dívidas, evolução mensal.

### App e acesso rápido
- **Widget Android** — saldo do mês, lançamento rápido e lista de compras na tela inicial.
- **Atalho de voz / compartilhar** — "compartilhar" comprovante ou print pro Domus cria lançamento (entrada pra leitura com IA do doc 08).

## Feito

- **Alerta de duplicata ao lançar manual** (2.32.0) — mesma regra do import (valor + data + descrição normalizada, na mesma conta/cartão) em tempo real no modal de lançamento manual (`TransactionModal.vue`) e no de transação de cartão (`CardTransactionModal.vue`). Debounce de 400ms, consulta `transactions` por workspace+conta/cartão+dia; aviso visual (badge `warning`), não bloqueia o salvar.
- **Regras fixas de categorização** — Gestão › Regras (`20260927010000_categorization_rules.sql`). Descrição contém/começa/é igual (vários termos em "ou") + filtros de tipo, valor e conta/cartão → categoria e/ou tags. Trigger aplica em lançamento novo sem categoria; modal pré-preenche; import e "Categorizar pendentes" rodam regras antes da IA. Prévia com conflitos e sombreamento, saúde (precisão/parada), cobertura, próxima ocorrência e aviso "Criar regra?" ao corrigir categoria. Selo "Conflito" (ou menu › "Revisar divergentes") lista os lançamentos que a regra pega mas estão em outra categoria, agrupados pela atual, pra escolher quais mover (`20260927060000_rule_conflicts.sql`). Parte de IA listada no doc 08.
- **Datas: lançamento com hora, efetivação só dia** — `created_at` com dia + hora em todos os tipos (`DateTimeInput`). `date` só dia: trigger `trg_normalize_effective_date` (`20260924200000`) grava o dia de Brasília às 00:00 UTC. Extrato, Dashboard e Gráficos filtram o mês em UTC (`src/utils/dateRange.ts`). Coluna não virou `date` porque views e filtros comparam com timestamp.
- **Valores em centavos no banco** — trigger `round_money_columns` (`20260924180000`) arredonda pra 2 casas em `transactions`, `invoices`, `accounts`, `credit_cards`, `subscriptions`, `budgets`, `goals`, `goal_deposits`, com correção retroativa.
