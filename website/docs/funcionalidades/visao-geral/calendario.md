---
title: Calendário
sidebar_position: 3
---

# Calendário

Em **Visão geral › Calendário** (`/calendar`) ficam a agenda da família e o dinheiro do dia lado a lado: eventos, contas a pagar, receitas e faturas.

![Tela Calendário](/img/vg-calendario.png)

## Visões

| Visão | Para quê |
|---|---|
| **Agenda** | Lista corrida de 14 dias, com atrasadas no topo e o saldo ao fim de cada dia. |
| **Semana** | Os sete dias com horários. |
| **Mês** | O mês inteiro, com quanto entra ou sai em cada dia (sublinhado tracejado = tem pendente) e etiquetas coloridas dos eventos. |
| **Calor** | Mapa de calor do mês: a cor de cada dia mostra o gasto total (conta + cartão). As camadas do Financeiro não mudam a intensidade do mapa, e a escala do calor pode ser ajustada. |

Clicar num dia na Agenda ou na Semana abre esse dia no Mês.

### Agenda

A Agenda mostra 14 dias por vez, começando pelas contas e faturas **atrasadas**. Cada dia lista eventos e lançamentos com o valor à direita, o botão **Paguei** nos pendentes e, no fim do dia, o saldo esperado.

![Calendário na visão Agenda](/img/vg-calendario-agenda.png)

### Calor

No Calor, a cor de cada dia acompanha o gasto do dia, e o número dentro do quadrado é o valor. Abaixo do mapa ficam a legenda e duas escolhas:

- **Escala:** **Mês** compara os dias com o maior gasto do próprio mês; **Histórico** usa como teto o gasto de 95% dos dias do histórico, para um mês tranquilo não parecer pesado.
- **Gastos / Eventos:** troca o mapa de gasto para quantidade de eventos por dia.

![Calendário na visão Calor](/img/vg-calendario-calor.png)

## Painel do dia

À direita, o dia escolhido mostra o saldo e o gasto do dia, receitas e despesas, os eventos, os itens **atrasados** e os lançamentos previstos. Lançamentos pendentes têm o botão **Paguei**, que efetiva na hora.

O topo resume o período: saldo hoje, menor saldo, gasto no período e quantidade de eventos.

## Agendas e camadas

- **Domus:** as agendas do espaço, cada uma com sua cor. Marque ou desmarque para mostrar ou esconder.
- **Financeiro:** três camadas, **Contas e receitas**, **Compras no cartão** e **Faturas**. As cores das camadas valem para todo o espaço.
- **Gerenciar agendas e Google:** abre a janela de agendas, com três abas:
  - **Domus:** as agendas criadas no Domus, que todo mundo do espaço vê e edita. Cria, renomeia, muda a cor e exclui (os eventos vão junto; as despesas ligadas ficam).
  - **Google:** conecta contas do Google Agenda e escolhe quais agendas aparecem. Para cada conta: **Sincronizar**, **Permitir edição**, **Reconectar** (quando a conexão cai) e **Desconectar**, que tira as agendas e os eventos dessa conta do Domus sem mudar nada no Google. Agendas em que você não é dono nem editor ficam só leitura.
  - **Financeiro:** a cor de cada camada de lançamentos no calendário, que vale para todo o espaço.

A visão escolhida, as camadas e as agendas ocultas ficam guardadas no navegador.

## Novo evento

**Novo evento** cria um compromisso com data, horário, agenda, repetição e lembrete. Com **Tem custo**, o evento cria uma despesa pendente no dia, numa conta ou cartão, que entra na projeção de saldo.

O lembrete de evento é uma das [notificações](../configuracoes/notificacoes.md).
