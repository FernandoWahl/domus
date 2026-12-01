---
title: A conferir
sidebar_position: 2
---

# A conferir

Em **Dinheiro › A conferir** (`/transactions/bank-feed`) chegam as notificações de banco do celular (Android) com valor em R$: compras no cartão, Pix recebido, débitos. Nada é lançado sozinho; você decide cada uma.

![Tela A conferir](/img/din-a-conferir.png)

## Como as notificações chegam

O app Android (repositório `domus-app`) lê as notificações dos apps de banco, com a sua permissão, e manda para o Domus as que têm valor em R$. O Domus interpreta o texto (regras e, se precisar, IA), descobre o valor, o estabelecimento e o tipo, e sugere a conta ou o cartão.

## Decidir cada uma

| Ação | O que faz |
|---|---|
| **Lançar na conta** | Abre o formulário de lançamento já preenchido com o valor e a data em que a notificação chegou. |
| **No cartão** | Abre o lançamento de cartão já preenchido. |
| **Ignorar** | Descarta essa notificação. |
| **Ignorar app** | Para de trazer notificações desse app. Pede confirmação. |
| **Ignorar todas** | Descarta todas as pendentes. Pede confirmação. |

A sugestão ao lado ("Sugestão: Cartão Principal") indica a conta ou o cartão mais provável. As abas **Lançadas** e **Ignoradas** mostram o histórico. A mesma compra avisada duas vezes (pelo app do banco e pelo da bandeira, por exemplo) é reconhecida e não duplica.

O visualizador só vê a lista.
