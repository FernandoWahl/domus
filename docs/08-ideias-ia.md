# Ideias — IA nas telas do Domus

Backlog de onde plugar modelos de IA no app, levantado analisando todas as telas (router + views). Marcar conforme for planejado/feito. Contexto de infra em [05-cato-ia.md](./05-cato-ia.md) — tudo aqui reusa o mesmo client OpenRouter que o Cato já usa (`chat/index.ts`), salvo indicação contrária.

Convenção dos marcadores de viabilidade:
- 🟢 free (`:free` no OpenRouter) resolve bem, baixo volume ou já em lote
- 🟡 free arrisca (precisa visão / precisão alta) — considerar modelo pago ou tratar como rascunho pra revisão
- ⚪ nem precisa de IA — é regra/SQL, IA entra só (opcional) pra narrar o resultado

## Feito

- [x] 🟢 **Import (Conta/Cartão)** — categoria e tags sugeridas por IA (`nex-agi/nex-n2.5-mini:free`) quando a planilha chega sem `Categoria` preenchida. Batch de 30 linhas, concorrência 4, nunca sobrescreve categoria manual, nunca inventa categoria fora da lista do workspace.
- [x] ⚪ **Import (Cartão)** — coluna `Fatura` (MM/AAAA) força a fatura de destino; coluna `Tipo` aceita estorno (Receita). Sem IA, é regra de negócio.
- [x] — **Import** — tabela de preview redesenhada (badges reais success/warning/error, zebra striping, contraste).
- [x] 🟢 **Dashboard** — card de Insights orgânico (sem cron/mensal — detecta desvio de gasto por categoria e transação fora do padrão via SQL toda vez que o dashboard carrega; IA só narra, com fallback pro texto cru do SQL se falhar). `DashboardInsights.vue` + edge function `dashboard-insights`.
- [x] — **Chave de IA por workspace + relatório de uso** — Configurações → Chave de IA (`/settings/openrouter`): cadastro da chave OpenRouter (guardada no Supabase Vault, nunca texto puro), instruções de como obter, gráficos de custo por dia/feature (`ai_usage_log`, alimentado pelo Usage Accounting da OpenRouter). Cato/Import/Insights ficam bloqueados (ou com aviso) até configurar — mecanismo reusável (`supabase/functions/_shared/openrouter.ts`) pra qualquer feature de IA futura nascer já gateada.

## Backlog

### Extrato / Transações
- [ ] 🟢 Botão "categorizar pendentes" — mesma função de IA em lote do import, aplicada em qualquer transação existente sem categoria (não só import).
- [ ] 🟢 Mesma ideia pra `Tags`, não só Categoria.
- [ ] ⚪ Alerta de duplicata em tempo real ao lançar transação manual — mesma lógica determinística (valor+data+descrição) já usada no import, sem LLM.
- [ ] 🟢 Busca em linguagem natural direto na tela (não só via chat do Cato) — reusa `search_transactions` (embedding/pgvector) já existente; 1 chamada de IA por busca só pra extrair filtros (data/merchant), não por keystroke.

### Lançamento manual (CardTransactionModal / Despesas / Receitas)
- [ ] 🟡 OCR de recibo inline — hoje só guarda o arquivo (`receipt_url`); Cato já processa anexo de imagem via chat, falta trazer pro botão "Anexar recibo" do próprio modal (foto → preenche valor/data/estabelecimento/categoria). Tratar saída como rascunho, nunca auto-commitar.

### Cartões / Faturas
- [ ] 🟡 Import de fatura em foto/PDF (além do XLSX) — parse via modelo com visão. Mesmo cuidado do OCR de recibo.
- [ ] ⚪+🟢 Detecção de anomalia — cobrança muito acima da média histórica da categoria/estabelecimento (cálculo é SQL); IA só narra o alerta.

### Assinaturas
- [ ] ⚪+🟢 Auto-detecção de assinatura — padrão recorrente (mesmo merchant, valor parecido, ciclo ~30 dias) via SQL/heurística; IA só sugere nome/categoria amigável pra confirmar.

### Orçamentos
- [ ] 🟢 Sugestão de orçamento — média dos últimos 3-6 meses por categoria (SQL); IA opcionalmente explica o porquê.

### Categorias / Tags (gestão)
- [ ] 🟢 Sugestão de merge de categorias/tags quase-duplicadas (comum após importar de fontes diferentes, ex: Pluggy em inglês). Lista curta, chamada ocasional.

## Notas de viabilidade (free tier OpenRouter)

- Conta sem nenhum crédito comprado tem limite diário baixo pra modelos `:free` — a própria doc da OpenRouter marca isso como "não indicado pra produção". Comprando um mínimo de créditos, o limite sobe bastante. Vale colocar uns trocados lá antes de rodar isso tudo em produção. Checar limite atual: `GET /api/v1/key` ou `openrouter.ai/settings/credits`.
- Sempre bater em lote (várias linhas num prompt só), nunca 1 chamada por linha/transação — é o que faz o import de 1000+ linhas caber em poucas requests.
- Ideias com 🟡 (visão) são as mais arriscadas em modelo free — considerar pago só nesses dois pontos (recibo/fatura foto) se a qualidade do free não convencer.
