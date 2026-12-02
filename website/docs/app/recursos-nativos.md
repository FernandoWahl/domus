---
title: Recursos nativos do app
sidebar_label: Recursos nativos
---

# Recursos nativos do app

O que no app Android não é a página web, e sim tela ou serviço do próprio Android.

## Cabeçalho

Espelha o cabeçalho do app web (`AppHeader.vue`):

- **Casa atual:** troca de espaço. A escolha também vai para o WebView, que abre já no espaço certo.
- **Ocultar saldos:** a mesma preferência do web (`profiles.show_balances`), então vale nos dois lugares.
- **Sino:** número de avisos não lidos, contado com a mesma regra do sino web (sem os dispensados e sem os tipos desligados em [Notificações](../funcionalidades/configuracoes/notificacoes.md)). Atualiza na hora quando chega um push com o app aberto.
- **Menu do avatar:** Calendário, Gráficos, Categorias, tags e regras, Localizações e marcas, Configurações, **Ler notificações do celular**, **Bloquear com digital** e **Sair**.

## Cato

A aba Cato é uma tela nativa que conversa com o mesmo [Cato](../ia/cato.md) do web e do Telegram: chama a mesma edge function `chat`, nas mesmas conversas (`chat_conversations`/`chat_messages`). Então uma conversa começada no computador continua no celular.

- **Foto de comprovante:** anexa uma imagem da galeria ou da câmera, que sobe junto com a próxima mensagem.
- **Confirmação:** gravações pedem confirmação, como nos outros canais.
- **Receitas:** quando o Cato mostra receitas, tocar numa abre a página da receita.
- **Histórico:** busca por título, conversas agrupadas por dia, apagar uma ou todas.
- **Sem IA configurada:** a tela avisa e leva para [Inteligência artificial](../funcionalidades/configuracoes/inteligencia-artificial.md).

## Scanner do estoque

Equivalente nativo do leitor de código de barras do [Estoque](../funcionalidades/casa/estoque.md) (`BarcodeScannerModal.vue`). A câmera ocupa a tela inteira; dá também para digitar o código.

1. Lê o código (EAN) e procura no estoque do espaço.
2. **Item que já existe:** mostra o saldo atual, o mínimo, os lotes (toque para editar) e o preço por unidade comparado com a mediana. **Dar entrada em novo lote** registra o que entrou.
3. **Item novo:** abre o formulário nativo em duas etapas, já buscando o produto no Open Food Facts. A etapa **O essencial** (quantidade, unidade, validade, marca, categoria, local) já salva; **Detalhes** (foto, tags, mínimo, observações) é opcional.
4. A sessão de escaneamento lista o que entrou; **Continuar escaneando** segue para o próximo produto e **Concluir** volta para os itens.

## Notificações do celular → A conferir

O app lê as notificações do aparelho (um `NotificationListenerService` do Android) e manda para a edge function `bank-notification-intake` só o texto das que trazem valor em R$: compras, Pix, boletos. O servidor interpreta (regras, com IA de reserva) e grava como pendência em [A conferir](../funcionalidades/dinheiro/a-conferir.md). Nada vira lançamento sozinho.

- **Ligar:** menu do avatar › **Ler notificações do celular**. O app cria um token do aparelho (no banco fica só o hash, em `ingest_devices`) e abre a tela do Android para liberar o acesso.
- **Android 13+ com APK fora da Play Store:** se o Android não deixar liberar, abra Informações do app › menu ⋮ › **Permitir configurações restritas**.
- **Economia de bateria:** em Xiaomi, Samsung e outros, desligue a otimização de bateria para o Domus. Senão o sistema encerra o serviço e as notificações param de chegar.
- **Sem internet:** o que não puder ser enviado fica numa fila no aparelho (até 200) e é reenviado quando o app abre ou o serviço reconecta.
- **Privacidade:** apps podem ser ignorados na própria tela; o texto cru é apagado 90 dias depois da decisão; sair da conta ou desligar revoga o token.

## Push

Notificações nativas pelo **Firebase Cloud Messaging**. O token do aparelho fica em `push_subscriptions` (`kind = 'fcm'`), e a mesma edge function que manda o Web Push (`web-push-notify`) envia para ele. Tocar no aviso abre o app direto na tela do assunto.

Sem o arquivo `google-services.json` do Firebase, o push simplesmente fica desligado e o resto do app funciona normalmente.

## Bloqueio por digital

Menu do avatar › **Bloquear com digital**. Com o bloqueio ligado, o app pede a digital (ou o PIN/padrão do aparelho) ao abrir e toda vez que a tela do celular trava. Trocar de app não pede de novo. Precisa de digital ou bloqueio de tela configurado no aparelho.

É independente do bloqueio por PIN do app web.
