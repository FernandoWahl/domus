---
title: Compartilhar streaming
sidebar_position: 11
---

# Compartilhar streaming

Em **Configurações › Compartilhar streaming** (`/settings/streaming-share`) você divide com outras pessoas os **códigos de login** que Netflix, Disney+, Prime Video e HBO Max mandam por e-mail ao dono da assinatura. Quem usa a conta vê o código sem precisar pedir.

![Tela Compartilhar streaming](/img/config-streaming.png)

## Como funciona

1. O Domus gera um **endereço de encaminhamento** só seu.
2. No e-mail do dono da assinatura, você cria um filtro que encaminha os e-mails do serviço para esse endereço.
3. Quando um código chega, o Domus guarda o mais recente de cada serviço.
4. Quem usa a conta abre o **link pra compartilhar** e vê o código.

## Link pra compartilhar

- Não pede senha e mostra **só** o código mais recente de cada serviço. Nada mais do Domus fica visível.
- **Gerar novo link** revoga o atual. Use se o link vazar ou se alguém não deve mais ver os códigos.
- Quem já tem conta no Domus vê os mesmos códigos pelo menu **Casa › Streaming**.

## Configurar no Gmail

1. Abra o Gmail da conta que recebe os e-mails do serviço.
2. Vá em Configurações › Ver todas as configurações › aba **Encaminhamento e POP/IMAP**.
3. Clique em **Adicionar um endereço de encaminhamento** e cole o endereço do Domus.
4. O Gmail manda um link de confirmação para esse endereço. Ele aparece no card **Confirmações pendentes** da tela, com o link para clicar.
5. Em **Filtros e endereços bloqueados › Criar um novo filtro**, preencha "De" com o remetente do serviço (um filtro por serviço) e marque **Encaminhar para** o endereço confirmado.

O botão **Ativo** no topo liga ou desliga o compartilhamento.

## Confirmações pendentes

E-mails que chegam ao endereço com um código, mas não vêm de um serviço conhecido, aparecem nesse card só para o dono. O caso mais comum é o link de confirmação do Gmail do passo 4.

## Requisitos de instalação

O endereço de encaminhamento só funciona com o Worker `domus-streaming-email` publicado, o Email Routing da Cloudflare apontando para ele e o secret `STREAMING_INTAKE_SECRET` igual nos dois lados. Ver [Cloudflare › domus-streaming-email](../../cloudflare.md#domus-streaming-email-códigos-de-streaming) e [Instalação › E-mail de streaming](../../instalacao.md#104-e-mail-de-streaming-worker-domus-streaming-email-opcional).
