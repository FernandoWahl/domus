---
title: A pagar
sidebar_position: 5
---

# A pagar

Em **Planejar › A pagar** (`/transactions/payables`) ficam as dívidas e compromissos que não são um lançamento só: IPTU em cotas, financiamento, empréstimo, acordo, conta em atraso, serviço parcelado ou o que você deve a alguém.

![Tela A pagar](/img/planejar-a-pagar.png)

## Topo da tela

Acima da lista, as abas filtram por tipo de dívida (**Todas**, Financiamento, Empréstimo, Imposto, Acordo, Pessoa etc.). Só aparecem os tipos que o espaço tem.


- **Falta pagar:** o total em aberto, com o saldo devedor de financiamentos destacado.
- **Vencido** e **Próximos 30 dias**.
- **Evolução das dívidas por tipo:** gráfico do total devido mês a mês, com a previsão para frente (considerando os pagamentos em dia).

## Tipos de dívida

| Tipo | Entra no fluxo de caixa por padrão? |
|---|---|
| Imposto (ex.: IPTU) | Não |
| Financiamento | Sim |
| Empréstimo, Acordo / renegociação, Conta em atraso, Serviço parcelado, Pessoa, Outra | Não |

Cada dívida escolhe se **entra no fluxo de caixa**. Nesse caso, as parcelas em aberto aparecem na projeção de saldo do Painel e do Cato.

## Cartão de cada dívida

Credor, descrição, quanto já foi pago, parcelas restantes, próxima parcela e quitação prevista. No financiamento, aparece o saldo devedor, e o Domus calcula as parcelas (SAC, com correção, seguro e taxas). Ações:

- **Registrar pagamento:** cria a despesa, vincula um lançamento que já existe ou registra como pago com FGTS.
- **Amortização extra** (financiamento) e **Resumo do ano**.
- **Pedir reembolso:** cria um item no [A receber](./a-receber.md) a partir da dívida, como a consulta que o plano de saúde devolve.
- **Anexos:** nota fiscal, contrato, boleto.
- Para item vencido, uma estimativa de multa e juros se pagar hoje.
- **Editar**, **Encerrar** e **Excluir**.

O aviso **A pagar vencendo** avisa antes do vencimento. O Cato e o MCP consultam o A pagar e registram pedidos de reembolso.
