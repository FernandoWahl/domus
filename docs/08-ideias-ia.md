# Ideias — IA no Domus

Backlog único de uso de IA no app (telas, Cato e automações). Melhorias sem IA ficam em [10-melhorias-sugeridas.md](./10-melhorias-sugeridas.md). Infra em [05-cato-ia.md](./05-cato-ia.md): tudo reusa o client OpenRouter (`supabase/functions/_shared/openrouter.ts`), gateado pela chave de IA do workspace.

Marcadores de viabilidade:
- 🟢 modelo free (`:free` no OpenRouter) resolve, baixo volume ou em lote
- 🟡 free arrisca (visão / precisão alta) — modelo pago ou resultado como rascunho pra revisão
- ⚪ regra/SQL resolve; IA entra só (opcional) pra narrar o resultado

## ⭐ Próxima entrega — Conciliação assistida

> **Principal melhoria a implementar em breve** (definida em 27/09/2026). Vem antes de todo o resto do backlog.

**Problema:** quando o saldo do Domus não bate com o do banco, hoje a única saída é o "Ajuste de Saldo", que esconde a causa. Caso real (27/09/2026): o iFood Benefício mostrava R$ 106,26 no Domus e R$ 46,26 no app. A diferença de R$ 60,00 era uma compra que ficou cortada no print (MarinaTaeHarada, 11:00) e só foi achada na mão.

**Fluxo:**
1. Botão **"Conferir saldo"** no extrato da conta e do cartão. O usuário informa o saldo real do banco.
2. O Domus calcula a diferença e procura as causas prováveis **sem IA** (SQL, custo zero):
   - **duplicatas** (mesmo valor, data próxima, descrição parecida — import + manual, assinatura + import, MCP/voz + manual);
   - **pendentes que já aconteceram** (não efetivados com vencimento passado);
   - **recorrências que faltaram** (assinatura ou fixa mensal esperada no período e não lançada);
   - **combinação que fecha a conta** ("a diferença de R$ 60 bate com o lançamento X", ou a soma de 2–3 lançamentos).
3. **Com IA (opcional, 🟡):** o usuário manda print, PDF ou CSV do extrato do banco. A IA lê as linhas e compara uma a uma com o Domus: "estas estão no banco e não no Domus" / "esta está no Domus e não no banco".
4. **Resultado:** lista de sugestões, cada uma com uma ação:
   - **Lançar** o que falta, já com valor, data, hora e categoria (regras de categorização aplicadas);
   - **Apagar** a duplicata;
   - **Efetivar** a pendente;
   - **Ajustar saldo** só pro que sobrar sem explicação (`BalanceAdjustmentModal`, que já existe).

**Entradas:**
- tela de extrato da conta e do cartão;
- Telegram / Cato: "meu saldo no C6 é 1.750" dispara a mesma conferência;
- MCP: ferramenta de conferência pro Claude;
- opcional: lembrete mensal "confira o saldo da Conta C6".

**Regras:**
- nada é gravado sem o usuário confirmar cada sugestão;
- a leitura de print/extrato é só sugestão (layout muda por banco);
- nada de guardar a imagem do extrato depois de extrair.

**Complementa:** captura de notificações de banco no app Android (ideia registrada em 27/09/2026). A captura evita o lançamento faltar; a conciliação acha o que escapou.

**Antes de implementar:** mockup da tela "Conferir saldo" (mesmo processo do MCP).

## Backlog (por prioridade)

| # | Item | Área | Viab. | Base existente |
|---|---|---|---|---|
| ⭐ | **Conciliação assistida** — ver seção acima | Contas | ⚪+🟡 | `BalanceAdjustmentModal`, `get_balances_for_month` |
| 1 | Resumo semanal do Cato no Telegram | Cato | ⚪+🟢 | Infra de notificações Telegram |
| 2 | Previsão de quando o item acaba | Estoque | ⚪+🟢 | `estoque_movements` |
| 3 | Merge de categorias/tags quase duplicadas | Gestão | 🟢 | — |
| 4 | Receitas com itens perto de vencer | Estoque | 🟢 | Dados Open Food Facts no item |

### Detalhes

1. **Resumo semanal do Cato** — gastos da semana, desvios, contas que vencem e itens vencendo. Números via SQL, IA só narra.
2. **Previsão de quando o item acaba** — consumo médio por item; entra na lista de compras antes de zerar (depende da lista de compras, ver doc 10).
3. **Merge de categorias/tags** — comum após importar de fontes diferentes (ex.: planilhas de bancos distintos). Lista curta, chamada ocasional.
4. **Receitas com itens perto de vencer** — cruza lotes vencendo com nutrição/ingredientes já salvos no item.

## Ideias novas — organização familiar (a priorizar)

Complementam as ideias sem IA do doc 10 (tarefas, mesada, documentos, saúde, cardápio). Entram na tabela acima quando priorizadas.

### Cato como membro da família
- [ ] 🟢 **Cato no grupo da família (Telegram)** — um grupo com todos os membros; Cato identifica quem mandou (`channel_links`) e registra em nome da pessoa: "paguei a escola", "acabou o sabão", "Ana leva o carro na revisão sexta".
- [ ] 🟢 **Distribuição de tarefas pelo Cato** — "divide as tarefas da semana" gera rodízio justo considerando agenda (calendário) e histórico de quem fez o quê.
- [ ] ⚪+🟢 **Bom dia da família** — mensagem diária curta: compromissos do dia por pessoa, contas vencendo, itens acabando, tarefa de cada um. Dados via SQL, IA só redige.
- [ ] 🟢 **Pauta da reunião mensal** — Cato prepara o fechamento do mês (doc 10): destaques, desvios, metas em risco e 3 sugestões de decisão.

### Leitura de documentos (entrada sem digitação)
- [ ] 🟡 **Boleto / conta de consumo por foto ou PDF** — extrai valor, vencimento, código de barras e consumo (kWh/m³); cria despesa agendada e alimenta o histórico de consumo.
- [ ] 🟡 **Comprovante / print compartilhado** — PIX, recibo, cupom: vira lançamento com conta, valor, data e categoria sugeridos pra confirmar.
- [ ] 🟡 **Documento pessoal por foto** — CNH, passaporte, apólice: extrai titular e validade pro cofre de documentos.
- [ ] 🟡 **Receita médica** — extrai remédio, dose e duração; cria lembrete e item no estoque de remédios com previsão de acabar.
- [ ] 🟢 **Itens da NFC-e pro catálogo do estoque** — a nota traz descrição abreviada ("LTE INT ITAMB 1L"); IA casa com item existente do estoque ou sugere item novo.

### Casa e alimentação
- [ ] 🟢 **Cardápio da semana** — gera refeições a partir do estoque (prioriza o que vence), preferências/restrições da família e orçamento do mercado; faltantes vão pra lista de compras.
- [ ] ⚪+🟢 **Lista de compras otimizada** — agrupa por corredor/mercado e aponta onde cada item saiu mais barato (`estoque_price_history`).
- [ ] ⚪+🟢 **Manutenção preditiva** — a partir do histórico de manutenção e consumo, avisa "filtro de água costuma ser trocado a cada 6 meses, última troca em março".

### Dinheiro da família
- [ ] ⚪+🟢 **Simulador de metas** — "se cortar delivery pela metade, a viagem chega 2 meses antes". Cálculo SQL, IA propõe cortes com base nos gastos reais.
- [ ] ⚪+🟢 **Alerta de fluxo de caixa** — projeção do mês (recorrências, faturas, `Planning`) avisa com antecedência "dia 20 a conta X fica negativa" e sugere transferência.
- [ ] ⚪+🟢 **Assinaturas duplicadas na família** — dois membros pagando o mesmo streaming/plano; sugere plano família e mostra economia.
- [ ] 🟢 **Assistente do Imposto de Renda** — classifica despesas dedutíveis por membro/dependente, aponta comprovantes faltando e monta resumo anual.
- [ ] ⚪+🟢 **Provisão de gastos sazonais** — detecta despesas anuais recorrentes (IPVA, material escolar, Natal) no histórico e sugere quanto guardar por mês.
- [ ] 🟢 **Planejamento de evento** — "aniversário da Ana pra 30 pessoas": checklist, orçamento estimado a partir de gastos de eventos anteriores e lançamentos vinculados ao evento.

### Educação financeira
- [ ] 🟢 **Cato mentor para os filhos** — no perfil dependente, Cato (personalidade mentor) explica a mesada, comemora meta batida e ensina com os números da própria criança; sem acesso às finanças dos pais.

## Feito

- 🟢 **Import (Conta/Cartão)** — categoria e tags sugeridas por IA quando a planilha chega sem `Categoria`. Lote de 30 linhas, concorrência 4, nunca sobrescreve categoria manual nem inventa categoria fora do workspace.
- ⚪ **Import (Cartão)** — coluna `Fatura` (MM/AAAA) força a fatura; coluna `Tipo` aceita estorno. Regra de negócio, sem IA.
- **Import** — preview redesenhado (badges success/warning/error, zebra, contraste).
- 🟢 **Dashboard › Insights** — desvio por categoria e transação fora do padrão via SQL a cada carga; IA só narra, com fallback pro texto do SQL (`DashboardInsights.vue` + `dashboard-insights`).
- **Chave de IA por workspace + relatório de uso** — `/settings/openrouter`: chave no Supabase Vault, custo por dia/feature (`ai_usage_log`). Toda feature de IA nasce gateada por `_shared/openrouter.ts`.
- 🟢 **Categorizar pendentes** — categoria e tags em lote pra transações existentes sem categoria (Extrato/Transações); regras rodam antes da IA.
- 🟢 **Busca em linguagem natural no extrato** — `search-transactions-nl`, 1 chamada por busca só pra extrair filtros. _Removida em 29/09/2026 (a tela deixou de usar desde as telas de detalhe; o Cato cobre com `query_transactions`)._
- ⚪ **Gasto atípico** — notificação `transaction_anomaly` quando a despesa foge da média da categoria.
- 🟢 **Regras de categorização com IA** — sugerir regras do histórico, montar por exemplos, criar por descrição (também pelo Cato), refinar regra com conflito (`categorization-rules-ai`).
- 🟢 **Cato cuidando do estoque pelo Telegram** — "acabou o leite" dá baixa; "comprei 6 leites a 5,49" cria lote com preço (`propose_estoque_entry` com `unit_price`, `upsert_estoque_item_with_lote` com `p_unit_price`, migration `20260926030000`). Preço diferente cria lote novo pra preservar `estoque_price_history`.

- ⚪+🟢 **Detecção de assinaturas** — Assinaturas › "Detectar no histórico". SQL `detect_subscription_candidates` (migration `20260927050000`): mesmo estabelecimento (`normalize_merchant_key`) e conta/cartão, intervalo regular mensal/semanal/anual, valor estável nas últimas 3, ainda ativo; ignora assinatura/recorrência/parcela e chaves dispensadas (`subscription_candidate_dismissals`). IA (`detect-subscriptions`) dá nome amigável e categoria quando falta. Aceitar (`accept_subscription_candidate`) cria assinatura com próxima cobrança futura e vincula as passadas. Teste: `tests/sql/subscription_detection_simulation.sql`.
- ⚪+🟢 **Sugestão de orçamento** — Orçamentos › "Sugerir do histórico". SQL `suggest_budgets` (migration `20260927040000`): 6 meses completos, mês sem gasto conta 0, mediana (p75 se subindo) arredondada; só categoria exata, >= 3 meses com gasto e mediana >= R$ 30. O orçamento criado conta qualquer conta/cartão (desde `20261128220000`; `credit_card_ids` da RPC é só informativo). IA (`suggest-budgets`) só reescreve o motivo. Teste: `tests/sql/suggest_budgets_simulation.sql`.
- 🟢 **Categorização few-shot** — `get_category_examples` (migration `20260927030000`) traz como o workspace categorizou cada estabelecimento (`category_source = 'manual'`, 12 meses); `pickExamplesForBatch` (`_shared/ai-categorize.ts`) manda até 25 exemplos parecidos por lote. Vale pra import, "Categorizar pendentes" e sugestão avulsa.

## Notas de viabilidade (free tier OpenRouter)

- Conta sem crédito comprado tem limite diário baixo pra modelos `:free` ("não indicado pra produção" na doc da OpenRouter). Um mínimo de créditos sobe bastante o limite. Checar: `GET /api/v1/key` ou `openrouter.ai/settings/credits`.
- Sempre em lote (várias linhas num prompt), nunca 1 chamada por linha — é o que faz import de 1000+ linhas caber em poucas requests.
