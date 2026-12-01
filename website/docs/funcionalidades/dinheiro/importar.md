---
title: Importar transações
sidebar_label: Importar
sidebar_position: 7
---

# Importar transações

Em **Importar transações** (`/transactions/import`) você lança várias transações de uma vez a partir de uma planilha.

:::note
A tela está fora do menu enquanto passa por revisão, mas continua acessível pelo endereço `/transactions/import`.
:::

![Tela Importar transações](/img/din-importar.png)

## Passo a passo

1. Escolha a aba **Conta** (extrato bancário) ou **Cartão de Crédito** (fatura) e qual conta ou cartão recebe os lançamentos. No cartão, cada lançamento cai na fatura certa pela data da compra.
2. **Baixar modelo:** baixa a planilha XLSX no formato esperado (o modelo muda entre conta e cartão).
3. Preencha a planilha e arraste o arquivo para a tela.
4. **Validar arquivo:** o Domus lê as linhas e mostra uma prévia.
5. Revise e importe.

## Prévia

Cada linha mostra descrição, valor, data, fatura (no cartão), categoria e status:

- **Regra:** categorizada por uma [regra](../ajustes/regras.md).
- **Sugerida por IA:** com IA configurada, as linhas sem categoria vão para a IA (**Sugerir categorias por IA**; em arquivos muito grandes, fica para depois).
- **Sem categoria:** aparecem primeiro, para facilitar a revisão. A categoria pode ser escolhida na própria tabela.
- **Possível duplicata:** já existe um lançamento parecido.
- **Estorno**, **Receita** ou **Despesa**, conforme o sinal e o tipo.

Também dá para sugerir tags com IA. O que ficar sem categoria pode ser resolvido depois, em lote, pelo **Categorizar pendentes** das telas de lançamentos.
