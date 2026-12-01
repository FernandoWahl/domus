---
title: Despesas, receitas e transferências
sidebar_label: Lançamentos
sidebar_position: 3
---

# Despesas, receitas e transferências

As telas **Despesas** (`/transactions/expense`), **Receitas** (`/transactions/income`) e **Transferências** (`/transactions/transfer`) listam os lançamentos de cada tipo no mês, com um resumo no topo.

![Tela Despesas](/img/din-despesas.png)

## Resumo do topo

| Tela | Resumo |
|---|---|
| **Despesas** | Gasto no mês com comparação com o mês anterior; quanto já foi pago e quanto falta (com a próxima pendente); **Onde foi**, com as categorias que mais pesaram. Clique numa categoria para filtrar. |
| **Receitas** | Recebido no mês e comparação; recebido e a receber; **De onde veio**, por categoria. |
| **Transferências** | Movimentado no mês; feitas e agendadas; **Para onde foi**, por conta de destino. |

![Tela Receitas](/img/din-receitas.png)

![Tela Transferências](/img/din-transferencias.png)

## Buscar e filtrar

Busca por nome ou conta, **Só pendentes** e **Filtros** (conta, categoria, tag). Com IA configurada no espaço, o menu de IA categoriza os pendentes e sugere tags em lote.

## Novo lançamento

O formulário é o mesmo para os três tipos, com abas **Receita**, **Despesa** e **Transferência** no topo.

![Formulário de nova despesa](/img/din-nova-despesa.png)

| Campo | Para quê |
|---|---|
| **Valor** | Aceita conta direto no campo (calculadora). |
| **Descrição** | Sugere descrições já usadas. |
| **Conta** | Onde o dinheiro entra ou sai, com o saldo atual ao lado. |
| **Categoria** | Busca, com **+** para criar uma nova na hora. |
| **Vencimento** e **Efetivada** | A data e se já aconteceu. Desligado, o lançamento fica **pendente**: entra só no saldo previsto. |
| **Recorrência** | **Não recorrente**, **Fixa mensal** (todo mês, no mesmo dia, sem fim) ou **Parcelar ou repetir** (número definido de vezes). |
| **Tags** | Uma ou mais, com **+** para criar. |
| **Juros / Multa** | Acréscimo pago além do valor. |
| **Mais detalhes** | Datas extras, comprovante (anexo) e observações. |

**Salvar e criar nova** mantém o formulário aberto para lançar várias em sequência.

### Transferência

Na transferência, escolha a **conta de origem** e a **conta de destino**. O Domus cria as duas pontas ligadas: editar ou excluir uma afeta a outra. Dinheiro entre contas do mesmo espaço deve ser sempre transferência, nunca uma despesa e uma receita separadas.

![Formulário de nova transferência](/img/din-nova-transferencia.png)

## Editar lançamentos recorrentes

Ao editar um lançamento de uma série (fixa ou parcelada), o Domus pergunta o alcance: **Só esta** (as outras continuam como estão) ou **Esta e as próximas**.

## Mover para o cartão

Um lançamento feito na conta, mas que era do cartão, pode ser movido pelo menu `⋯`: ele é revisado no formulário de cartão, inclusive para parcelar.
