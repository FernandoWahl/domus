---
title: Gastos fixos
sidebar_position: 2
---

# Gastos fixos

Em **Planejar › Gastos fixos** (`/planning/fixed-expenses`) fica quanto da renda já está comprometido todo mês: aluguel, financiamento, parcelas, contas, e o que varia mas sempre aparece. O Domus também mostra **quando** esse valor cai.

![Tela Gastos fixos](/img/planejar-gastos-fixos.png)

## O que a tela mostra

- **Comprometido por mês:** o total, dividido em três tipos:
  - **Fixos:** valor que se repete sem data para acabar (aluguel, academia);
  - **Com prazo:** parcelas e financiamentos, com a data de fim e quantas parcelas faltam;
  - **Varia todo mês:** categorias com gasto quase todo mês (como mercado), pela média.
- **Quando o valor cai:** em quais meses o total diminui e por quê ("sai Loja de Eletrônicos (6x)").
- **Para confirmar:** gastos que o Domus encontrou repetidos no histórico. Responda **É fixo** ou **Não é**.
- **Tabela de itens:** nome, tipo, onde paga, média dos últimos 6 meses, valor atual e até quando. Os filtros separam por tipo.
- **+ Adicionar item:** cria um gasto fixo à mão (nome, valor por mês, tipo e último pagamento).

## Relatório do mês

- O relatório sai **sozinho todo dia 15**. Ele usa os lançamentos do mês e a classificação de gastos fixos de hoje.
- **Gerar de novo** refaz o relatório do mês escolhido, por exemplo depois de confirmar itens. Dá para ver e gerar meses passados.
- O mês seguinte aparece como **Prévia**, montada com os gastos fixos de hoje, e é substituída pelo relatório de verdade no dia 15.
- Os números são calculados pelo banco. A IA só escreve o texto do relatório; sem IA, sai um texto padrão.
- Quando o relatório fica pronto, chega a notificação **Relatório de gastos fixos**.

Uma IA externa conectada pelo [MCP](../../ia/mcp.md) também pode ler os gastos fixos, classificar itens e gravar o texto do relatório.
