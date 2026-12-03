# Notificações nativas no Android (FCM)

> Status: planejado, não implementado ainda. Retomar quando houver
> disponibilidade — pausado por limite de tokens da sessão que planejou.

## Contexto

O app tem um sistema de notificações completo no web (tabela `notifications`,
gerada 1x/dia por `generate_notifications()` via `pg_cron`, com regras de
opt-in/opt-out por usuário em `notification_settings`, leitura/dismiss em
`notification_reads`) e já faz fan-out por 2 canais independentes via
trigger + edge function: Telegram e Web Push (VAPID). O app nativo Flutter
hoje só mostra o badge de não lidas no sino (`header_service.dart`,
consulta simplificada, sem checar `notification_settings`) e, ao tocar,
abre a WebView em `/notifications` — não existe push nativo Android
nenhum (confirmado: sem Firebase, sem `firebase_messaging`, sem
`POST_NOTIFICATIONS` no manifest).

Pedido: as mesmas notificações que aparecem na tela `/notifications` do
web devem chegar como notificação nativa do Android, respeitando as
**mesmas regras de habilitação por usuário** que a tela usa
(`useUserNotifications.ts`): todo tipo habilitado por padrão exceto
`goal_deadline` (default off), com override individual via
`notification_settings` — e sem duplicar pra quem já dispensou
(`notification_reads.dismissed_at`, mas isso não se aplica a um push
disparado no insert, dismissal só acontece depois).

Vamos adicionar um **3º canal de fan-out** (FCM), seguindo exatamente o
mesmo padrão arquitetural do Web Push (trigger separado, secret próprio no
Vault, edge function própria, fire-and-forget) — mas com a filtragem por
`notification_settings` que o `web-push-notify` atual **não faz** (ele
manda pra todo membro do workspace com subscription, sem checar
preferência individual — não vamos tocar nele, só não repetir essa lacuna
no canal novo).

Escopo: **Android apenas** (decidido com o usuário). iOS continua sem push
nativo por enquanto. Sem projeto Firebase hoje — o usuário vai criar um do
zero.

## Peças que já existem e serão reaproveitadas

- **Schema** (`supabase/migrations/20260910010000_add_notifications.sql`):
  `notifications` (workspace-scoped, `type`/`severity`/`metadata`/
  `milestone_key`), `notification_reads` (por usuário), `notification_settings`
  (por usuário+workspace+tipo, `enabled` + `config`).
- **Padrão de fan-out** (copiar a estrutura, não o conteúdo):
  `supabase/migrations/20260916031000_add_web_push_notifications.sql`
  (`trigger_notify_web_push()`) e
  `supabase/functions/web-push-notify/index.ts`. Mesmo esqueleto: trigger
  `AFTER INSERT ON notifications` → `pg_net.http_post` com secret do Vault
  → edge function autentica por Bearer secret (não por JWT de usuário) →
  busca `workspace_members` → filtra destinatários → envia → autolimpa
  token inválido.
- **Regras de habilitação** (`src/composables/useUserNotifications.ts:53-71`,
  `fetchSettings`): todos os 14 tipos habilitados por padrão, exceto
  `goal_deadline` (off por padrão), com override por linha em
  `notification_settings(user_id, workspace_id, type, enabled)`. Portar
  essa lógica exata (mesma lista de tipos, mesma exceção) pro Deno da edge
  function nova.
- **Deep link por tipo** (`useUserNotifications.ts:190-223`,
  `notificationLink`): switch por `n.type` + `metadata`/`related_entity_id`
  → rota do web. Portar como função pura no Deno da edge function pra
  mandar a rota já resolvida no payload de dados do FCM.
- **`SupabaseService.client`** (`domus-app/lib/services/supabase_service.dart`)
  — já autenticado nativamente, usa pra ler/escrever `fcm_tokens` sem
  passar pela WebView.

## Banco de dados (nova migration)

`supabase/migrations/<timestamp>_add_fcm_notifications.sql`:

- Tabela `fcm_tokens`: `id uuid pk default gen_random_uuid()`, `user_id uuid
  not null references auth.users`, `token text not null unique`,
  `device_info text`, `created_at timestamptz default now()`. RLS: usuário
  só vê/escreve a própria linha (`user_id = auth.uid()`) — mesmo padrão de
  `push_subscriptions`.
- `trigger_notify_fcm()` — cópia estrutural de `trigger_notify_web_push()`,
  lendo secrets `fcm_notify_webhook_secret` / `fcm_notify_url` do Vault.
  Trigger `notify_fcm_on_notification after insert on notifications`,
  independente do trigger de Web Push (canal com secret não configurado
  não afeta os outros).
- Comentário na migration com os 2 `select vault.create_secret(...)` que o
  usuário roda manualmente depois (mesmo padrão dos outros 2 canais).

## Edge function nova: `supabase/functions/fcm-notify/index.ts`

Mesma casca de autenticação/erro do `web-push-notify` (Bearer secret,
nunca propaga erro pro trigger). Diferença central — **filtra por
preferência antes de enviar**:

1. Recebe `record` (linha nova de `notifications`) no payload do webhook.
2. Busca `workspace_members` do `record.workspace_id`.
3. Busca `notification_settings` desses membros pro `record.type`
   (`select user_id, enabled where workspace_id=... and type=... and
   user_id in (...)`).
4. Calcula quem recebe: todo membro, exceto quem tem `enabled=false`
   explícito, **e** exceto quem não tem override e o tipo é
   `goal_deadline` (default off) — replica exatamente `fetchSettings`.
5. Busca `fcm_tokens` só desses usuários filtrados.
6. Resolve a rota de deep link com uma versão Deno de `notificationLink()`
   (mesmo switch/case, mesmos campos de `metadata`).
7. Envia via `npm:firebase-admin` (mesmo padrão de import npm que
   `web-push-notify` já usa com `npm:web-push`) — `messaging().send()` por
   token, payload `{notification: {title, body}, data: {type,
   related_entity_id, related_entity_type, milestone_key, route},
   android: {priority: 'high', notification: {channelId:
   'domus_notifications'}}}`.
8. Erro `messaging/registration-token-not-registered` ou
   `messaging/invalid-registration-token` → apaga a linha de `fcm_tokens`
   (mesma limpeza que o Web Push faz pro 404/410).

Credenciais da service account do Firebase (para `firebase-admin` assinar
o JWT do FCM HTTP v1) vão como secret novo no Vault
(`fcm_service_account_json`), não em variável de ambiente solta.

## App Flutter (Android)

### Dependências (`domus-app/pubspec.yaml`)
`firebase_core`, `firebase_messaging`, `flutter_local_notifications`
(necessário pra exibir a notificação manualmente quando o app está em
foreground — FCM não desenha nada sozinho nesse estado).

### Config Firebase
- `domus-app/android/app/google-services.json` (usuário baixa do console
  depois de criar o app Android com applicationId `app.usedomus.domus`).
- `domus-app/lib/firebase_options.dart` — como é Android-only, monta à mão a
  partir dos valores do `google-services.json` (apiKey/appId/
  messagingSenderId/projectId), sem depender do FlutterFire CLI.
- `domus-app/android/app/build.gradle.kts` (ou `.gradle`): plugin
  `com.google.gms.google-services`.

### Manifest (`AndroidManifest.xml`)
- `<uses-permission android:name="android.permission.POST_NOTIFICATIONS"/>`
  (obrigatória a partir do Android 13, runtime request).
- `meta-data` de canal padrão
  (`com.google.firebase.messaging.default_notification_channel_id` =
  `domus_notifications`) e ícone pequeno padrão.
- Ícone monocromático de notificação novo (`res/drawable/ic_notification.png`)
  — gerado a partir do logo âmbar do app (mesma silhueta do
  `_LogoPainter`/`assets/images/logo-icon.svg`), já que o ícone colorido do
  launcher não serve pra status bar.

### `domus-app/lib/services/push_notification_service.dart` (novo)
- `init()`: pede permissão (`FirebaseMessaging.requestPermission`), cria o
  canal `domus_notifications` via `flutter_local_notifications`, pega o
  token (`getToken()`) e faz upsert em `fcm_tokens` via
  `SupabaseService.client` (`onConflict: token`), escuta
  `onTokenRefresh` pra manter atualizado.
- `FirebaseMessaging.onMessage` (app em foreground): mostra a notificação
  manualmente via `flutter_local_notifications` (FCM não mostra sozinho
  nesse estado).
- `FirebaseMessaging.onMessageOpenedApp` + `getInitialMessage()` (toque
  com app em background/terminado): extrai `data['route']` do payload e
  navega a WebView pra lá — expõe um `ValueNotifier<String?>` que
  `ShellScreen` escuta pra chamar `_navigateToPath(route)` (mesmo método
  já usado pro reload pós-scanner). Sem rota no payload → cai no
  comportamento de hoje (`/notifications`).
- `Firebase.initializeApp()` chamado cedo em `main.dart`; `init()` do
  serviço chamado depois do handoff de sessão (`AppRoot._goToShell` ou
  `ShellScreen.initState`), já que escrever `fcm_tokens` exige usuário
  autenticado.
- No sign-out (`ShellScreenState._signOut` ou onde já limpa sessão):
  apagar a linha do `fcm_tokens` do token atual do device (evita mandar
  notificação de outro usuário pro mesmo aparelho).

## O que fica de fora (consciente)

- iOS (APNs) — não pedido agora, app iOS continua sem push nativo.
- Lista nativa de notificações — toque abre a WebView na rota resolvida
  (mesmo padrão do sino hoje), não cria tela nativa de lista.
- Não mexe em `web-push-notify`/`telegram-notify` existentes — canal novo
  e independente, mesmo que replique a filtragem que eles não fazem.
- Não muda `generate_notifications()`/cron — só consome as linhas que já
  são geradas hoje.

## Verificação

1. `flutter analyze` limpo depois de cada arquivo novo/mudado.
2. Aplicar a migration nova (`supabase db push` ou MCP) e confirmar que
   `fcm_tokens`/triggers foram criados sem quebrar os triggers existentes
   de Telegram/Web Push (inserir uma notificação de teste manualmente e
   conferir nos logs da function que os 3 disparam).
3. Deploy da `fcm-notify` function; configurar os secrets no Vault
   (`fcm_notify_webhook_secret`, `fcm_notify_url`, `fcm_service_account_json`).
4. Testar no device físico (mesmo fluxo usado nesta sessão pro scanner):
   login → permissão de notificação concedida → token gravado em
   `fcm_tokens` → disparar uma notificação de teste (insert manual na
   tabela, ou rodar `generate_notifications()` com um cenário real, ex.
   item de estoque vencendo) → notificação aparece na barra Android →
   tocar → abre a WebView na tela certa (ex. edição do item).
5. Testar a regra de opt-out: desabilitar um tipo em
   `notification_settings` pro usuário de teste → gerar notificação
   desse tipo → confirmar que NÃO chega push (mas continua aparecendo
   pros outros membros do workspace que não desabilitaram).
6. Testar limpeza de token inválido: apagar/alterar manualmente um
   `fcm_tokens.token` pra um valor inválido → disparar notificação →
   confirmar que a function apaga a linha após o erro
   `registration-token-not-registered`.

## Pré-requisito antes de implementar

Usuário precisa criar o projeto Firebase (console.firebase.google.com),
adicionar um app Android com applicationId `app.usedomus.domus`, baixar
`google-services.json`, gerar uma service account (Project Settings →
Service Accounts → Generate new private key) e ter o JSON dela em mãos
pro secret do Vault.
