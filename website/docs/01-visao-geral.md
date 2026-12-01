---
slug: /
title: Visão geral
---

# Domus

> O seu lar, organizado.

O Domus é um gestor financeiro e doméstico para famílias. Junta num só lugar o dinheiro da casa (contas, cartões, faturas, orçamentos, contas a pagar) e a rotina dela (agenda, estoque, lista de compras e receitas), com um assistente de IA, o **Cato**, que conversa pelo app e pelo Telegram.

O objetivo é abrir qualquer tela e entender a situação em segundos, lançar um gasto em poucos toques e confiar nos números.

![Painel do Domus](/img/painel-desktop-claro.png#gh-light-mode-only)
![Painel do Domus](/img/painel-desktop.png#gh-dark-mode-only)

## Espaços e pessoas

Tudo no Domus vive dentro de um **espaço** (por exemplo "Casa", "Pessoal" ou "Empresa"). Cada espaço tem seus próprios dados, isolados dos outros, e uma mesma pessoa pode participar de vários. Os membros têm papéis (proprietário, administrador, membro e visualizador) que definem o que cada um pode ver e alterar. Detalhes em [Papéis e permissões](./13-papeis-e-permissoes.md).

## Finanças

| Área | O que faz |
|---|---|
| **Contas** | Saldo do dia, projeção até o fim do mês, dados bancários e chaves Pix. |
| **Cartões e faturas** | Ciclo de fechamento e vencimento de cada cartão, faturas geradas automaticamente, compras parceladas e pagamento de fatura. |
| **Lançamentos** | Receitas, despesas e transferências, com parcelamento, recorrência, anexos (nota fiscal, comprovante) e extrato por conta ou cartão. |
| **Categorias, tags e regras** | Categorias em hierarquia, tags livres e regras que classificam os lançamentos sozinhas. |
| **A pagar e a receber** | Financiamentos, empréstimos, impostos e reembolsos (como os do plano de saúde), dentro ou fora do fluxo de caixa. |
| **Planejamento** | Orçamentos por categoria ou tag, metas com depósitos, assinaturas e o relatório de gastos fixos do mês. |
| **Importação** | Importa extratos e faturas a partir de planilhas e, no Android, lê as notificações do banco para sugerir lançamentos. |
| **Gráficos e linha do tempo** | Para onde foi o dinheiro e como o saldo evolui no mês. |

## Casa

- **Agenda:** eventos da família, com visões de agenda, semana, mês e mapa de calor, e integração com o Google Agenda.
- **Estoque:** o que tem em casa, onde está e quando vence, com leitura de código de barras.
- **Lista de compras:** várias listas, modo mercado e entrada dos itens comprados no estoque.
- **Receitas:** receitas da família, com os ingredientes enviados direto para a lista de compras.

## Cato, o assistente

O Cato é a IA do Domus. Ele responde perguntas sobre os dados do espaço ("quanto gastei com mercado este mês?"), registra lançamentos a partir de texto ou foto e cuida da lista de compras. Toda gravação passa por confirmação: o Cato propõe e a pessoa confirma ou cancela.

O tom muda conforme o modo escolhido no espaço:

| Modo | Tom |
|---|---|
| **Padrão** | Formal, eficiente e objetivo. |
| **Sarcástico** | Sarcasmo elegante, de mordomo britânico, para os gastos supérfluos. |
| **Mentor** | Paciente e didático, para quem está aprendendo a cuidar do dinheiro. |

O Cato está disponível:

- no chat do app;
- no **Telegram**, que também manda um resumo diário com os avisos da casa;
- em outros assistentes, como o Claude e o n8n, pelo [servidor MCP](./ia/mcp.md).

A arquitetura por trás dele está em [Cato](./ia/cato.md).

## Onde roda

- **Web:** app em Vue, instalável como PWA, com notificações push.
- **Android:** app em Flutter, no repositório separado `domus-app`, que carrega as telas da web e acrescenta push nativo e leitura das notificações do banco.
- **Back-end:** Supabase (Postgres, autenticação e Edge Functions). O modelo de dados está em [Banco de dados](./04-database.md).

## Próximos passos

- Rodar o projeto na sua máquina: [Instalação](./instalacao.md).
- Entender a stack e as convenções: [Stack](./02-stack.md).
