---
title: Login e sessão no app
sidebar_label: Login e sessão
---

# Login e sessão no app

## Por que o login é nativo

O Google bloqueia login dentro de WebView genérico (erro `disallowed_useragent`). Por isso, no app, login e cadastro rodam **fora** do WebView, em telas Flutter (`lib/screens/auth_screen.dart`) com os mesmos campos do `Signin.vue`/`Signup.vue` do app web, usando o client Supabase nativo (`supabase_flutter`):

- **E-mail e senha:** `signInWithPassword` e `signUp` nativos.
- **Google:** o pacote `google_sign_in` pega o `idToken` no próprio Android, e o app entra com `signInWithIdToken` no Supabase.
- **Cadastro sem e-mail confirmado:** cai na tela de confirmação, igual ao web.
- **Esqueci a senha:** tela nativa que dispara o e-mail de redefinição; a troca da senha em si acontece pela página web do link.

Se o [cadastro estiver fechado](../instalacao.md#105-fechar-o-cadastro-de-novos-usuários), a criação de conta nova é recusada pelo Supabase também no app, com a mesma mensagem.

## Como a sessão chega ao WebView

Depois do login, `lib/services/session_bridge.dart` **grava a sessão no `localStorage` do WebView**, na mesma chave que o supabase-js usa (`sb-<host>-auth-token`, ou `SUPABASE_STORAGE_KEY` quando o app web usa o proxy). O app web lê a sessão de lá ao abrir e já entra logado.

São duas cargas: a primeira só para existir a origem certa (o `localStorage` não existe antes), a segunda já com a sessão gravada. Entre as duas, a pessoa vê um carregamento nativo.

## Quem renova o token

A sessão nativa fica salva entre execuções, então o app não pede login toda vez que abre. **Quem renova o token é sempre o lado nativo.** Dentro do WebView, o supabase-js não renova sozinho (o app web desliga o `autoRefreshToken` quando está embutido), para os dois lados não disputarem o mesmo `refresh_token`, que o Supabase troca a cada uso.

## Sair

**Sair**, no menu do avatar, primeiro apaga o token de push e o da leitura de notificações deste aparelho (com a sessão ainda válida), depois limpa o `localStorage` do WebView e encerra a sessão nativa, voltando para a tela de login.

## Ambiente local (emulador)

O emulador Android enxerga a máquina pelo endereço `10.0.2.2`. Com `?embed=1`, o app web troca o `127.0.0.1` do Supabase local pelo host da página (`10.0.2.2` ou o IP da rede), para a chave do `localStorage` e as chamadas de API baterem com o que o lado nativo grava. Sem isso, o login funciona no Flutter, mas o WebView cai na tela de login.
