# domus-proxy

Proxy do Supabase do Domus (Cloudflare Worker). O app e o web falam com
`https://api-domus.fwahl.me`; o Worker repassa tudo (inclusive o WebSocket do
Realtime) para `fwztnnpytfenrhrgbhcl.supabase.co`. Existe porque o plano Free do
Supabase não tem domínio personalizado. Só deixa passar `/auth/v1`, `/rest/v1`,
`/storage/v1`, `/functions/v1`, `/realtime/v1` e `/graphql/v1`; o resto dá 404.
`/__health` responde 200 sem chamar o Supabase.

Não é camada de segurança: a chave anon continua pública e a proteção dos dados é
a RLS.

## Publicar (manual — este Worker NÃO sobe por push)

```bash
cd cloudflare-proxy
npm install
npm test               # testes locais
npm run dry-run        # tem que listar "Vars: SUPABASE_HOST" (não "No bindings found")
npm run deploy         # cria o worker domus-proxy e o domínio api-domus.fwahl.me
curl https://api-domus.fwahl.me/__health
curl -i https://api-domus.fwahl.me/auth/v1/health   # 401 do Supabase = proxy funcionando
```

**Sempre com `--config wrangler.toml`** (os scripts já fazem): sem isso o wrangler
usa o `wrangler.jsonc` da raiz e publica um worker vazio por cima do `domus`.

## Trocar o Domus para o proxy (uma coisa de cada vez)

1. Testar com `curl` (acima) e com o app Android apontando para o proxy
   (`SUPABASE_URL` no `.env` do repositório `domus-app`).
2. Web: `VITE_SUPABASE_URL` (build do Cloudflare Git integration).
3. Supabase › Authentication › URL Configuration e provedor Google: continuam com
   as URLs do app; só mudar se algum redirect usar o endereço do Supabase.
4. Webhooks que apontam para o Supabase direto (Telegram `setWebhook`, Vault
   `web_push_notify_url`/`telegram_*`, função de e-mail em `cloudflare-email`)
   **não precisam** passar pelo proxy; podem continuar em `*.supabase.co`.

## Reverter

Voltar `VITE_SUPABASE_URL` e o `SUPABASE_URL` do app para
`https://fwztnnpytfenrhrgbhcl.supabase.co`. O Worker pode continuar publicado sem
uso.

## Limites

Plano gratuito do Workers: 100 mil requisições por dia no total. Todo acesso ao
Supabase (login, consultas, funções) passa por aqui; se estourar, o app para.
Vale acompanhar em Workers › domus-proxy › Metrics.
