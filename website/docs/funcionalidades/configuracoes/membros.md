---
title: Membros
sidebar_position: 4
---

# Membros

Em **Configurações › Membros** (`/settings/members`) aparecem as pessoas que participam do espaço atual, com o papel de cada uma.

![Tela Membros](/img/config-membros.png)

## Papéis

| Papel | Resumo |
|---|---|
| **Proprietário** | Tudo: torna alguém administrador, cadastra a chave de IA, apaga o espaço e transfere a propriedade. |
| **Administrador** | Tudo nas finanças e na casa, edita o espaço e gerencia membros e visualizadores. |
| **Membro** | Tudo nas finanças e na casa. Só vê as configurações do espaço. |
| **Visualizador** | Só vê as finanças. Pode usar a casa (lista de compras, receitas, estoque, agenda sem custo). |

A matriz completa está em [Papéis e permissões](../../13-papeis-e-permissoes.md).

## O que dá para fazer

- **Filtrar** por Todos, Admins ou Membros.
- **Convidar membro:** informe o e-mail e o papel.
  - Se a pessoa já tem conta no Domus, ela entra no espaço na hora.
  - Se não tem, recebe um e-mail de convite e entra no espaço ao criar a conta.
- **Alterar função** (ícone de lápis): troca o papel de um membro.
- **Remover membro** (ícone de lixeira): tira a pessoa do espaço.
- **Transferir a propriedade:** nos detalhes de um administrador, o proprietário passa o espaço para ele e vira administrador.
- **Sair do espaço:** qualquer papel, menos o proprietário, que antes precisa transferir a propriedade.

O proprietário gerencia todos. O administrador gerencia só membros e visualizadores, e só o proprietário torna alguém administrador. Essas ações passam pela edge function `manage-members`.
