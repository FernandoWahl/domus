---
title: Orçamentos
sidebar_position: 1
---

# Orçamentos

Em **Planejar › Orçamentos** (`/budgets`) você define quanto pode gastar (ou espera receber) por categoria ou tag, e acompanha o quanto já foi usado no período.

![Tela Orçamentos](/img/planejar-orcamentos.png)

## Cartão de cada orçamento

- **Meta**, **despesa** (ou receita) do período e **saldo** que sobra.
- **Usado:** barra e porcentagem. Passou de 100%, a barra fica vermelha e o saldo fica negativo.
- **Período** e data de início. Em períodos diferentes de mensal, aparece o equivalente por mês ("≈ R$ 500,00/mês").
- Clicar no cartão abre o orçamento com duas abas: **Detalhes** (meta, quanto foi usado e o saldo que sobra no período) e **Transações** (os lançamentos que contaram no gasto).

As abas separam **Despesas** e **Receitas**, e o seletor de mês no topo muda o período mostrado.

## Novo orçamento

O botão **Novo orçamento** tem três opções:

| Opção | O que faz |
|---|---|
| **Orçamento de despesa** | Limite de gasto. |
| **Orçamento de receita** | Quanto se espera receber. |
| **Sugerir do histórico** | O Domus analisa os meses anteriores e sugere orçamentos com valores realistas. |

| Campo | Opções |
|---|---|
| **Vincular a** | Uma categoria ou, na despesa, uma tag. |
| **Período** | Semanal, quinzenal, mensal, semestral ou anual. |
| **Meta** | **Valor fixo** ou, na despesa, **% de um orçamento de receita** (por exemplo, 30% do salário). |

## Como o gasto é contado

- Conta o gasto em **qualquer conta ou cartão**, inclusive cartões de benefício e cartões novos.
- Numa categoria principal, soma também as subcategorias que **não** têm orçamento próprio. Uma subcategoria com orçamento próprio conta só nele, e nada entra em dois orçamentos.
  - Exemplo: com orçamento em Saúde e em Medicamentos, o de Saúde soma Saúde, Consultas e Plano de Saúde; Medicamentos fica só no orçamento dele.

## Avisos

Com a notificação **Orçamento se aproximando** ligada, o Domus avisa quando o gasto chega perto do limite e quando passa dele. No [Painel](../painel.md), a categoria que estourou ganha o selo "+X% do orçado". O Cato e o MCP também listam, criam, alteram e apagam orçamentos.
