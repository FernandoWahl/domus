---
title: Streaming
sidebar_position: 4
---

# Streaming

Em **Casa › Streaming** (`/streaming-codes`) aparecem os **códigos de login** que Netflix, Disney+, Prime Video e HBO Max mandam por e-mail quando alguém entra na conta compartilhada. Quem usa a conta pega o código aqui, sem precisar pedir ao dono da assinatura.

![Tela Streaming](/img/casa-streaming.png)

## Como funciona

- A tela mostra o código mais recente de cada serviço e **atualiza sozinha** a cada poucos segundos (o contador "Atualiza em Xs"). O botão ao lado força a atualização.
- Sem código recente, a tela pede que alguém solicite um código novo no app ou site do serviço.
- **Compartilhar** manda o link público dos códigos (pelo compartilhamento do celular ou copiando o link) para quem usa a conta e não tem acesso ao Domus.
- Se o compartilhamento ainda não foi configurado, a tela mostra o atalho para configurá-lo.

## Configuração

Para os códigos chegarem ao Domus, o dono da assinatura encaminha os e-mails do serviço para um endereço do Domus. A configuração e o link público para quem não tem conta no Domus ficam em [Configurações › Compartilhar streaming](../configuracoes/streaming.md).

## Por baixo

Os e-mails chegam pelo **Email Routing** da Cloudflare ao Worker `domus-streaming-email` (repositório [`usedomus/domus-email`](https://github.com/usedomus/domus-email)), que extrai o código e o envia à edge function `streaming-code-intake`. A tela lê os códigos recebidos nos últimos 30 minutos. Instalação e funcionamento em [Cloudflare › domus-streaming-email](../../cloudflare.md#domus-streaming-email-códigos-de-streaming).
