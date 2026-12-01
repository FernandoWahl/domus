---
title: Cloudflare
---

# Cloudflare

Em produção, o Domus usa três Workers da Cloudflare, todos na zona `fwahl.me`. Cada um tem a própria configuração e o próprio deploy.

| Worker | Pasta | Endereço | Para quê | Deploy |
|---|---|---|---|---|
| `domus` | raiz (`wrangler.jsonc`) | `domus.fwahl.me` | Serve o app web (o `dist/` do Vite) | Automático, por push na `main` |
| `domus-proxy` | `cloudflare-proxy/` | `api-domus.fwahl.me` | Repassa as chamadas do app para o Supabase | Manual |
| `domus-streaming-email` | `cloudflare-email/` | e-mails `<código>@fwahl.me` | Lê os e-mails de código de streaming e manda para o Supabase | Manual |

```mermaid
flowchart LR
  U[Navegador / app Android] -->|domus.fwahl.me| W[Worker domus<br/>app web estático]
  U -->|api-domus.fwahl.me| P[Worker domus-proxy]
  P --> S[(Supabase<br/>REST, Auth, Storage,<br/>Functions, Realtime)]
  E[Netflix, Disney+,<br/>Prime, HBO Max] -->|e-mail encaminhado<br/>slug@fwahl.me| R[Email Routing<br/>catch-all]
  R --> M[Worker<br/>domus-streaming-email]
  M -->|streaming-code-intake| S
```

:::danger[Sempre `--config wrangler.toml`]
Dentro de `cloudflare-proxy/` e `cloudflare-email/`, o wrangler 3 sem `--config wrangler.toml` usa o `wrangler.jsonc` **da raiz** e publica um worker vazio por cima do app em produção (incidente de 01/10/2026). Os scripts `npm run deploy` dessas pastas já passam o `--config` e o `--name`. Nunca rode `wrangler deploy` direto nelas.
:::

## `domus`: o app web

`wrangler.jsonc` na raiz publica o `dist/` como assets estáticos, com `not_found_handling: single-page-application`: qualquer rota desconhecida devolve o `index.html`, e o Vue Router resolve (sem isso, abrir `/chat` direto daria 404).

O deploy é feito pela integração Git da Cloudflare (Workers › domus › Settings › Build): a cada push na `main`, a Cloudflare roda o build e publica. As variáveis `VITE_*` ficam nas variáveis de build do Worker:

| Variável | Valor em produção |
|---|---|
| `VITE_SUPABASE_URL` | `https://api-domus.fwahl.me` (proxy) ou `https://<ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Chave anon do projeto Supabase |
| `VITE_SUPABASE_STORAGE_KEY` | `sb-<ref>-auth-token`. Obrigatória com o proxy (ver abaixo) |
| `VITE_VAPID_PUBLIC_KEY` | Chave pública do Web Push |

## `domus-proxy`: o Supabase com domínio próprio

O plano Free do Supabase não tem domínio personalizado. O proxy recebe tudo em `https://api-domus.fwahl.me` e repassa, sem alterar, para `<ref>.supabase.co`, inclusive o WebSocket do Realtime usado pela lista de compras.

- Só passam `/auth/v1`, `/rest/v1`, `/storage/v1`, `/functions/v1`, `/realtime/v1` e `/graphql/v1`. O resto responde 404.
- `/__health` responde 200 sem chamar o Supabase.
- O IP real do usuário vai em `x-forwarded-for`, para os limites por IP do Auth não tratarem todo mundo como uma pessoa só.
- **Não é camada de segurança:** a chave anon continua pública, e quem protege os dados é a RLS.
- O domínio `api-domus.fwahl.me` é criado pelo próprio deploy (`custom_domain = true`), com DNS e certificado. É um nível só porque o certificado gratuito cobre `*.fwahl.me`, mas não `api.domus.fwahl.me`.

### Publicar

```bash
cd cloudflare-proxy
npm install
npm test
npm run dry-run   # precisa listar "Vars: SUPABASE_HOST", não "No bindings found"
npm run deploy
curl https://api-domus.fwahl.me/__health
curl -i https://api-domus.fwahl.me/auth/v1/health   # 401 do Supabase = proxy funcionando
```

### Passar o app para o proxy

1. Teste com `curl` (acima) e com o app Android apontando para o proxy (`SUPABASE_URL` no `.env` do repositório `domus-app`).
2. No Worker `domus`, troque `VITE_SUPABASE_URL` para `https://api-domus.fwahl.me` **e** defina `VITE_SUPABASE_STORAGE_KEY=sb-<ref>-auth-token`. A sessão fica no navegador numa chave derivada do host; sem fixar a chave antiga, todo mundo é deslogado na troca.
3. Supabase Auth e Google continuam com as URLs do app; só mude se algum redirect usar o endereço do Supabase.
4. Webhooks que chamam o Supabase direto (Telegram, Web Push, o worker de e-mail) **não precisam** passar pelo proxy.

Para reverter, volte `VITE_SUPABASE_URL` (e o `SUPABASE_URL` do app) para `https://<ref>.supabase.co`.

### Limite

O plano gratuito do Workers permite 100 mil requisições por dia no total. Todo acesso ao Supabase passa pelo proxy; se estourar, o app para. Acompanhe em Workers › domus-proxy › Metrics.

## `domus-streaming-email`: códigos de streaming

Recebe os e-mails de código de login (Netflix, Disney+, Prime Video, HBO Max) e grava o código no espaço certo. É a infraestrutura por trás de [Casa › Streaming](./funcionalidades/casa/streaming.md) e [Configurações › Compartilhar streaming](./funcionalidades/configuracoes/streaming.md).

### Como funciona

1. Cada espaço tem um **endereço de encaminhamento** `<slug>@fwahl.me`, gerado em Configurações › Compartilhar streaming. O `slug` identifica o espaço.
2. O dono da assinatura cria no Gmail um filtro que encaminha os e-mails do serviço para esse endereço.
3. O **Email Routing** da Cloudflare recebe o e-mail (regra catch-all) e entrega ao Worker.
4. O Worker lê o e-mail (`postal-mime`), descobre o serviço pelo remetente (`src/parsers.ts`) e extrai o código ou o link. Se o e-mail veio por encaminhamento manual, ele procura o remetente original no corpo.
5. O Worker chama a edge function `streaming-code-intake` com o cabeçalho `X-Streaming-Intake-Secret`. A função acha o espaço pelo `slug` e grava o código.
6. A tela Casa › Streaming e o link público (`streaming-code-public`, sem login) mostram o código mais recente de cada serviço recebido nos últimos 30 minutos.

E-mails com código, mas de remetente desconhecido (como a confirmação de encaminhamento do próprio Gmail, ou um serviço novo), são gravados como "outro" e aparecem só para o dono, em **Confirmações pendentes** na tela de configuração. Nunca aparecem no link público.

### Configurar

1. **Secret:** gere um valor aleatório e use o mesmo nos dois lados:
   ```bash
   supabase secrets set STREAMING_INTAKE_SECRET=<valor>
   cd cloudflare-email && npx wrangler secret put STREAMING_INTAKE_SECRET --config wrangler.toml --name domus-streaming-email
   ```
2. **URL da função:** `STREAMING_INTAKE_URL` em `cloudflare-email/wrangler.toml` aponta para `https://<ref>.supabase.co/functions/v1/streaming-code-intake`. Não é segredo.
3. **Publicar:**
   ```bash
   cd cloudflare-email
   npm install
   npm run test:parsers
   npm run deploy
   ```
4. **Email Routing** (painel da Cloudflare, não é código): na zona do domínio, Email › Email Routing › Routing rules › **Catch-all** › Ativo › **Send to a Worker** › `domus-streaming-email`. Regras específicas já existentes no domínio continuam valendo, porque sempre vencem o catch-all.

### Adaptar para outro domínio

O domínio do endereço de encaminhamento está fixo como `fwahl.me` em `src/views/Management/Settings/StreamingShare.vue` (`inboundAddress`). Ao instalar em outro domínio, troque ali e configure o Email Routing nessa zona.

### Serviço novo

Os remetentes conhecidos ficam em `SERVICE_DOMAINS`, em `cloudflare-email/src/parsers.ts`. Para um serviço novo, inclua o domínio do remetente, ajuste a extração do código se precisar e rode `npm run test:parsers`.

## Regras de segurança da zona

A zona `fwahl.me` tem uma regra personalizada de WAF que bloqueia acessos de fora da América do Sul. Ela vale para todo host com proxy laranja, inclusive os Workers com domínio próprio. Serviços chamados por servidores de fora do Brasil precisam de exceção na regra. Por exemplo, as edge functions do Supabase saem pela Europa e chamam o 9Router em `router.fwahl.me/v1/`. Sem exceção, eles tomam 403. Ver [Provedores de IA](./ia/provedores.md#bloqueio-no-cloudflare).
