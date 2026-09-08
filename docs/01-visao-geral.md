# Visão Geral

> "O seu lar, organizado."

## O que é

**Domus** é um gestor financeiro pessoal/familiar multi-tenant (organizado em *workspaces*), com foco em eliminar entrada manual de dados e oferecer consultoria financeira ativa através de uma IA com personalidade própria — o **Cato**.

Cada usuário pode pertencer a múltiplos workspaces (ex: "Pessoal", "Casa de Praia", "Empresa"), cada um com seus próprios dados financeiros isolados (contas, cartões, transações, orçamentos).

## A persona: Cato

A interface não é passiva — o Cato é um assistente com personalidade distinta, inspirado em Marco Pórcio Catão (o Velho), estadista romano conhecido pela austeridade e rigidez moral.

O tom de voz muda dinamicamente conforme o **`cato_mode`** configurado no workspace:

| Modo | Tom | Quando usar |
|---|---|---|
| **standard** | Formal, eficiente, objetivo | Processamento de rotina, relatórios |
| **sarcastic** | Sarcasmo elegante ("mordomo britânico") | Gastos supérfluos, estouro de orçamento |
| **mentor** | Paciente, didático, acolhedor | Dúvidas do usuário, educação financeira |

Exemplos de resposta por modo:

> **standard:** "Identifiquei uma despesa de R$ 65,00 em 'Restaurante Central'. Categorizado como 'Alimentação Diária'."

> **sarcastic:** "Esplêndido. Um drone de R$ 3.000. Suponho que ele pague dividendos mensais, ou devo classificá-lo em 'Caprichos que atrasam a aposentadoria'?"

> **mentor:** "Liquidez diária é a facilidade de resgatar seu dinheiro rapidamente — ideal pra reserva de emergência."

Detalhes de arquitetura de IA/RAG por trás do Cato: [05-cato-ia.md](./05-cato-ia.md).

## Domínio financeiro

- **Contas** (`accounts`): corrente, investimento, dinheiro físico.
- **Cartões de crédito** (`credit_cards`): ciclo de fechamento/vencimento próprio, gera **faturas** (`invoices`) automaticamente.
- **Transações** (`transactions`): receita, despesa ou transferência; suportam parcelamento e vínculo com fatura.
- **Categorias** (`categories`) hierárquicas e **tags** (`tags`) transversais.
- **Orçamentos** (`budgets`): por categoria ou por tag, com alerta de estouro.
- **Assinaturas** (`subscriptions`): recorrência que gera transações automaticamente.

Schema completo: [04-database.md](./04-database.md).

## Roadmap macro

1. **Fundação** — auth, workspaces, membros, schema financeiro base (contas/cartões/transações). *(estado atual, ver [06-status-e-pendencias.md](./06-status-e-pendencias.md))*
2. **Open Finance** — integração Pluggy.ai para sincronização automática de contas bancárias reais. Ver [07-open-finance-pluggy.md](./07-open-finance-pluggy.md).
3. **Cato** — chat com IA, OCR de recibos, categorização automática, memória de longo prazo.
4. **Orçamentos e assinaturas** — alertas de estouro, projeção de fluxo de caixa.
