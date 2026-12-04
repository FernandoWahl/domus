---
title: Desenvolvimento e publicação do app
sidebar_label: Desenvolvimento e publicação
---

# Desenvolvimento e publicação do app

## Pré-requisitos

- Flutter (SDK do Dart 3.11 ou mais novo) e Android Studio, com um emulador ou um aparelho com depuração USB.
- O app web e o Supabase rodando, como em [Ambiente local](../03-ambiente-local.md): `supabase start` e `npm run dev` no repositório principal.

## Rodar

```bash
git clone https://github.com/usedomus/domus-app.git
cd domus-app
cp .env.example .env   # preencha as variáveis abaixo
flutter pub get
flutter run            # com o emulador aberto ou o aparelho conectado
```

## Variáveis (`.env`)

O `.env` não é versionado. As variáveis ficam em `lib/config/app_config.dart`, que só lê o arquivo e cai num padrão para o emulador quando falta alguma.

| Variável | O que é |
|---|---|
| `WEB_APP_BASE_URL` | Endereço do app web que o WebView carrega. No emulador, `http://10.0.2.2:<porta do npm run dev>` (é assim que o emulador enxerga a máquina). Em aparelho físico, o IP da máquina na rede. Em produção, `https://my.usedomus.app` |
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` | Os mesmos `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` do app web (no emulador, `http://10.0.2.2:54321`) |
| `SUPABASE_STORAGE_KEY` | Opcional. Precisa ser igual ao `VITE_SUPABASE_STORAGE_KEY` do web quando o app usa o [proxy](../cloudflare.md#domus-proxy-o-supabase-com-domínio-próprio) |
| `GOOGLE_WEB_CLIENT_ID` | Client ID OAuth do tipo **Web** (o mesmo do Supabase). Vazio desliga o botão do Google; e-mail e senha continuam funcionando |

O `.env` entra no APK como asset (`pubspec.yaml`) e é lido na abertura do app (`lib/main.dart`). Por isso, mudar uma variável só faz efeito depois de compilar de novo.

## Usar com o seu próprio servidor

O app não tem um campo para escolher o servidor. O endereço fica fixo no APK na hora da compilação, e o APK oficial aponta para `my.usedomus.app`. Para usar o app com o Domus instalado no seu servidor, compile a sua versão:

1. Clone o `domus-app` e copie o `.env.example` para `.env`.
2. Preencha o `.env` com os dados da sua instalação:
   - `WEB_APP_BASE_URL`: o endereço do seu app web, por exemplo `https://domus.seudominio.com`.
   - `SUPABASE_URL` e `SUPABASE_ANON_KEY`: os mesmos valores de `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` do seu web.
   - `SUPABASE_STORAGE_KEY`: só se o seu web define `VITE_SUPABASE_STORAGE_KEY`. Nesse caso, use o mesmo valor.
   - `GOOGLE_WEB_CLIENT_ID`: o client **Web** do seu projeto no Google Cloud. Se ficar vazio, o login com Google é desligado e o login com e-mail e senha continua funcionando.
3. Compile e instale: `flutter build apk --release`, ou `flutter run` com o aparelho conectado.

Alguns recursos dependem de contas do projeto original e precisam de configuração própria:

- **Login com Google:** crie o client **Android** com o SHA-1 do seu keystore ([Login com Google no Android](#login-com-google-no-android)).
- **Push:** gere os arquivos do seu Firebase com `flutterfire configure` e configure o `FCM_SERVICE_ACCOUNT_JSON` no seu Supabase ([Firebase](#firebase-push-e-distribuição)). Sem isso, o resto do app funciona, mas as notificações push não chegam.

:::note[Próximos passos]
Está nos planos permitir escolher o servidor na tela inicial do app, sem recompilar. Até lá, cada instalação própria precisa compilar o seu APK.
:::

## Login com Google no Android

1. Reaproveite o client OAuth **Web application** já usado pelo Supabase ([Instalação › Login com Google](../instalacao.md#5-login-com-google-oauth)).
2. No mesmo projeto do Google Cloud, crie um segundo client do tipo **Android**: pacote `app.usedomus.domus` e o SHA-1 do keystore que assina o app. Para o keystore de debug:
   ```bash
   keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android -keypass android
   ```
3. Em `GOOGLE_WEB_CLIENT_ID`, use o Client ID do client **Web**, não o do Android. É ele que dá ao token a audiência que o Supabase aceita.

## Firebase (push e distribuição)

O push usa o Firebase Cloud Messaging, configurado por `android/app/google-services.json` e `lib/firebase_options.dart`. Para usar outro projeto do Firebase, gere os dois arquivos com `flutterfire configure`. A chave de API desses arquivos vai dentro do APK de qualquer forma; restrinja-a no Google Cloud ao pacote e ao SHA-1 do app (Credenciais › chave Android › **Apps Android**).

No servidor, o envio sai da edge function `web-push-notify`, com a conta de serviço do Firebase no secret `FCM_SERVICE_ACCOUNT_JSON` do Supabase.

## Testes

```bash
flutter test
```

Os testes ficam em `test/`: configuração, leitura das notificações do banco, push, moeda e calculadora, rotas das abas, contagem de não lidas e blocos de receita do Cato.

## Distribuição para testadores

Os APKs de teste vão pelo **Firebase App Distribution**: quem está no grupo recebe um e-mail e instala pelo app "App Tester" ou pelo link.

```bash
tools/distribute.sh "o que mudou"   # compila o APK (arm64) e distribui
```

- Suba o `version:` do `pubspec.yaml` antes. O App Distribution mostra `versionName (versionCode)`.
- Precisa do Firebase CLI com `firebase login` feito e do App Distribution ativo no projeto.
- Novo testador: `firebase appdistribution:testers:add --project <projeto> --group-alias testers email@exemplo.com`.

## Build de release

```bash
flutter build apk --release
```

Hoje o build de release ainda é assinado com o keystore de debug (`android/app/build.gradle.kts`). Antes de publicar numa loja:

1. Crie um keystore próprio de release e configure a assinatura no Gradle.
2. Registre o SHA-1 desse keystore como mais um client **Android** no Google Cloud (login com Google) e na restrição da chave do Firebase.
3. Aponte `WEB_APP_BASE_URL` e `SUPABASE_URL` para produção.

## iOS

A pasta `ios/` existe porque o Flutter gera as duas plataformas, mas o app só é usado e testado no Android. No iOS:

- **Push:** o código desliga o push fora do Android. Seria preciso a chave APNs no Firebase e o `GoogleService-Info.plist`.
- **Leitura de notificações do banco:** não existe, porque o iOS não deixa um app ler as notificações de outros.
- **Compilar no GitHub:** o GitHub Actions tem máquinas macOS. `flutter build ios --no-codesign` confere se compila; gerar um app instalável e mandar para o TestFlight exige o Apple Developer Program (US$ 99/ano), certificado e perfil de provisionamento.

## Limitações conhecidas

- Algumas telas do web calculam a altura contando com o cabeçalho web. O Cato já é nativo, mas outras telas com o mesmo padrão podem precisar de ajuste dentro do WebView.
- A troca de senha pelo link do e-mail acontece na página web, não numa tela nativa.
- O app não está na Play Store: a distribuição é só para testadores, por APK de debug.
