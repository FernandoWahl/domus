---
title: Cato no Telegram
sidebar_label: Telegram
---

# Cato no Telegram

O bot do Telegram conversa com o mesmo Cato do app (`supabase/functions/_shared/cato-core.ts`), com as mesmas ferramentas e a mesma regra de confirmação.

## Pareamento

1. Em **Configurações › Telegram**, o botão **Gerar código** cria um código de 6 dígitos, válido por 10 minutos (edge function `channel-pairing`, tabela `channel_pairing_codes`).
2. A pessoa manda `/start <código>` para o bot.
3. O `telegram-webhook` cria o vínculo `chat_id ↔ espaço` em `channel_links`.

![Tela Configurações › Telegram](/img/config-telegram.png)

A mesma tela lista os chats já vinculados e permite remover um vínculo.

Daí em diante, quem prova a identidade é esse vínculo. O webhook não recebe JWT de usuário; ele só aceita chamadas com o cabeçalho `X-Telegram-Bot-Api-Secret-Token` igual ao secret `TELEGRAM_WEBHOOK_SECRET`.

## Como uma mensagem é processada

1. O Telegram chama o webhook (`telegram-webhook`).
2. O webhook confere o secret e registra o `update_id` em `telegram_processed_updates`. Se o mesmo update chegar de novo (o Telegram reenvia quando não recebe resposta a tempo), ele é ignorado.
3. O webhook responde 200 na hora e processa a mensagem em segundo plano (`EdgeRuntime.waitUntil`), mostrando "digitando..." enquanto o Cato trabalha.
4. O Cato tem até **130 segundos** para responder, configuráveis pelo secret `CATO_TELEGRAM_BUDGET_MS`. No plano pago do Supabase, que permite 400 segundos, dá para subir para algo como 360000. Se o tempo acabar, ele avisa que parou e que nada foi gravado.

## Confirmação com botões

Quando o Cato quer gravar algo, ele chama uma ferramenta `propose_*`, e o bot manda a proposta com os botões **✅ Confirmar** e **❌ Cancelar**. A proposta fica guardada em `channel_links.pending_action` por 30 minutos.

- Responder em texto também funciona: "sim", "pode lançar", "ok", "manda ver" confirmam; "não" e "deixa pra lá" cancelam.
- A confirmação é atômica: um segundo clique, ou um "sim" repetido, não grava de novo. A resposta é que a ação já foi processada.
- Depois do clique, os botões somem da mensagem original.

### Proteção contra resposta falsa

Modelos mais fracos às vezes escrevem "transação registrada" ou "confirma?" sem ter chamado nenhuma ferramenta. O Cato detecta isso (`_shared/cato-claims.ts`), pede ao modelo que refaça usando a ferramenta e, se ele insistir, responde que nada foi gravado em vez de deixar passar a mensagem falsa.

## Voz e foto

- **Mensagem de voz:** é transcrita pela tarefa `transcription` (ver [Provedores](./provedores.md)) e segue como texto.
- **Foto:** vai para o Cato como imagem (por exemplo, um comprovante). Se virar um lançamento confirmado, a foto é anexada a ele.

## Comandos

Comandos respondem direto, sem passar pela IA: `/resumo` (saldo, previsão e agenda do mês, como na home), `/saldo`, `/fatura`, `/extrato`, `/orcamentos`, `/assinaturas`, `/parcelas`, `/dividas`, `/areceber`, `/categorias`, `/estoque`, `/vencendo`, `/faltando`, `/status` (casa vinculada e se a IA está configurada) e `/ajuda`.

## Resumo diário

Uma vez por dia, às 08:15 de Brasília, o `pg_cron` chama a edge function `telegram-digest`. Para cada chat com avisos ligados, ela junta as notificações do espaço desde o último resumo e manda **uma** mensagem organizada pela IA. Sem IA configurada, manda a versão sem IA, com o mesmo conteúdo.
