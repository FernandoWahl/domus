---
title: App Android
sidebar_label: Visão geral
---

# App Android

O Domus tem um app Android feito em **Flutter**, no repositório [`domus-app`](https://github.com/usedomus/domus-app). Ele não reescreve as telas: carrega o próprio app web dentro de um **WebView** e põe em volta uma moldura nativa, com cabeçalho, barra de navegação, login e alguns recursos que só funcionam bem no celular.

:::warning[Instalou o Domus no seu próprio servidor? Compile o seu app]
O endereço do servidor vai **dentro do app na hora da compilação**. O APK distribuído pelo projeto só conversa com `my.usedomus.app` e não enxerga outras instalações. Para usar o app com a sua instância, configure o `.env` com os endereços do seu servidor e compile o seu próprio APK. O passo a passo está em [Usar com o seu próprio servidor](./desenvolvimento.md#usar-com-o-seu-próprio-servidor).

Escolher o servidor pela tela do app, sem recompilar, está nos planos.
:::

## O que é nativo e o que é web

| Parte | Onde roda | Por quê |
|---|---|---|
| Cabeçalho (casa, ocultar saldos, sino, menu do avatar) | Nativo | Fica fixo e responde na hora, sem depender da página |
| Barra de navegação com as abas | Nativo | Navegação de app, com sub-abas |
| Login, cadastro e confirmação de e-mail | Nativo | O Google bloqueia login dentro de WebView ([Login e sessão](./login-e-sessao.md)) |
| Cato (conversa, histórico, foto de comprovante) | Nativo | Teclado, câmera e rolagem de chat melhores que no WebView |
| Scanner do estoque e formulário de item | Nativo | A câmera dentro do WebView nunca funcionou bem |
| Leitura das notificações do banco, push, bloqueio por digital | Nativo | Só existem como recurso do Android |
| Todo o resto (Início, Extrato, Contas, Planejar, Casa, Configurações…) | Web, no WebView | É a mesma tela do navegador, então não há duas versões para manter |

Quando a página web abre dentro do app (com `?embed=1` no endereço), ela esconde o próprio cabeçalho e o menu lateral (`useEmbedded.ts` no repositório principal) para não duplicar o que o app já mostra, e nunca mostra tela de login: a sessão chega pronta do lado nativo.

```mermaid
flowchart TB
  subgraph App["App Android (Flutter)"]
    H[Cabeçalho nativo]
    W[WebView<br/>my.usedomus.app/rota?embed=1]
    N[Barra de navegação nativa]
    C[Telas nativas<br/>Cato, scanner, login]
  end
  W -->|mesmo app web| V[(App web Vue)]
  C -->|supabase_flutter| S[(Supabase)]
  V -->|supabase-js| S
```

## Abas

As abas espelham os destinos do menu do app web (`src/navigation/sections.ts`). As sub-abas aparecem como um seletor no cabeçalho.

| Aba | Sub-abas |
|---|---|
| **Início** | — |
| **Lançamentos** | Extrato, Receitas, Despesas, Transferências |
| **Cato** | — (tela nativa) |
| **Contas** | Contas, Cartões, Parcelas |
| **Planejar** | Orçamentos, Assinaturas, Gastos fixos, Objetivos, A conferir, A receber, A pagar |
| **Casa** | Estoque, Cozinha, Compras, Streaming |

As outras telas (Calendário, Gráficos, Categorias, tags e regras, Localizações e marcas, Configurações) abrem pelo menu do avatar. Qualquer rota do app web funciona dentro do WebView, inclusive as que abrem um modal pela URL (`/accounts/:id/edit` etc.).

Um único WebView é reaproveitado entre as abas: trocar de aba carrega a rota nova nele. A cada troca, o app reinjeta a sessão nativa mais recente, para o WebView nunca ficar com um token velho.

## Nesta seção

- [Login e sessão](./login-e-sessao.md): por que o login é nativo e como a sessão passa para o WebView.
- [Recursos nativos](./recursos-nativos.md): Cato, scanner, notificações do banco, push, bloqueio por digital e cabeçalho.
- [Desenvolvimento e publicação](./desenvolvimento.md): rodar localmente, variáveis, Google Sign-In, testes, distribuição e iOS.
