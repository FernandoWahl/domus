// Proxy do Supabase do Domus (Cloudflare Worker).
//
// O app e o web falam com https://api-domus.fwahl.me e este Worker repassa o
// pedido, sem mexer em nada, para <ref>.supabase.co. Inclui WebSocket do
// Realtime (a lista de compras usa). Só deixa passar as APIs do Supabase que o
// Domus usa; o resto responde 404. Não é camada de segurança: a chave anon
// continua pública e quem protege os dados é a RLS.

export interface Env {
  /** Host do projeto Supabase, ex.: fwztnnpytfenrhrgbhcl.supabase.co */
  SUPABASE_HOST: string
}

const ALLOWED_PREFIXES = ['/auth/v1', '/rest/v1', '/storage/v1', '/functions/v1', '/realtime/v1', '/graphql/v1']
const HEALTH_PATH = '/__health'

export const isAllowedPath = (pathname: string): boolean =>
  ALLOWED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))

/** Só repassa para um host *.supabase.co (config errada não vira proxy aberto). */
export const isValidHost = (host: string | undefined): host is string =>
  typeof host === 'string' && /^[a-z0-9-]+\.supabase\.co$/.test(host)

export const buildTarget = (requestUrl: string, host: string): string => {
  const url = new URL(requestUrl)
  return `https://${host}${url.pathname}${url.search}`
}

/**
 * Pedido para o Supabase: mesmo método, cabeçalhos (Authorization, apikey...) e
 * corpo. O Host é o da URL de destino (o fetch do Worker define sozinho).
 * Redirecionamento fica para o cliente. O IP real vai em x-forwarded-for, senão
 * todos os usuários pareceriam um só nos limites por IP do Auth.
 */
export const buildForwardRequest = (request: Request, host: string): Request => {
  const headers = new Headers(request.headers)
  const ip = request.headers.get('cf-connecting-ip')
  if (ip) {
    headers.set('x-forwarded-for', ip)
    headers.set('x-real-ip', ip)
  }
  // Copia pelo próprio Request (método, corpo em stream, upgrade): montar o corpo
  // à mão exigiria `duplex` e quebra fora do Workers.
  return new Request(buildTarget(request.url, host), new Request(request, { headers, redirect: 'manual' }))
}

const json = (status: number, body: Record<string, unknown>): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

export const handle = async (request: Request, env: Env, fetchImpl: typeof fetch = fetch): Promise<Response> => {
  const { pathname } = new URL(request.url)

  if (pathname === HEALTH_PATH) return json(200, { ok: true })
  if (!isValidHost(env.SUPABASE_HOST)) return json(500, { error: 'proxy_misconfigured' })
  if (!isAllowedPath(pathname)) return json(404, { error: 'not_found' })

  try {
    // A resposta volta como veio (inclusive o 101 do WebSocket): nada de
    // reembrulhar, senão o upgrade quebra. Sem cache aqui: as URLs de storage do
    // Domus são assinadas (privadas) e não podem ser cacheadas.
    return await fetchImpl(buildForwardRequest(request, env.SUPABASE_HOST))
  } catch (err) {
    console.error('domus-proxy: falha ao falar com o Supabase:', err instanceof Error ? err.message : 'desconhecida')
    return json(502, { error: 'bad_gateway' })
  }
}

export default {
  fetch: (request: Request, env: Env): Promise<Response> => handle(request, env),
}
