import { createClient } from '@supabase/supabase-js'
import { isEmbeddedNow } from '@/composables/useEmbedded'

const supabaseUrlRaw = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrlRaw || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables')
}

const embedded = isEmbeddedNow()

// No WebView (Flutter), a página chega via 10.0.2.2 / IP LAN — não via
// 127.0.0.1. Se o client usasse o VITE_SUPABASE_URL do host (127.0.0.1),
// (1) a chave do localStorage viraria `sb-127-…` enquanto o nativo injeta
// `sb-10-…` / `sb-192-…`, e o handoff “some”; (2) o fetch do WebView
// batería no loopback do emulador, não no Supabase da máquina. Troca só o
// hostname loopback pelo host de onde a página foi servida.
//
// Outra máquina da rede (portless em modo LAN): a página vem de
// https://domus.local e o Supabase local está no alias
// https://domus-api.local (portless alias domus-api 54321).
function resolveSupabaseUrl(raw: string): string {
  if (!embedded) return lanSupabaseUrl(raw)
  try {
    const u = new URL(raw)
    if (u.hostname === '127.0.0.1' || u.hostname === 'localhost') {
      u.hostname = window.location.hostname
    }
    return u.toString().replace(/\/$/, '')
  } catch {
    return raw
  }
}

function lanSupabaseUrl(raw: string): string {
  try {
    const u = new URL(raw)
    const page = window.location.hostname
    const loopback = u.hostname === '127.0.0.1' || u.hostname === 'localhost'
    if (!loopback || !page.endsWith('.local')) return raw
    return `${window.location.protocol}//${page.replace(/^([^.]+)/, '$1-api')}`
  } catch {
    return raw
  }
}

export const supabaseUrl = resolveSupabaseUrl(supabaseUrlRaw)

// Dentro do WebView do app Flutter (repositório domus-app), o client nativo é o único
// dono do ciclo de refresh do token (evita os dois lados brigarem pelo
// mesmo refresh_token quando enable_refresh_token_rotation está ativo — ver
// README.md do domus-app) — o supabase-js aqui só lê a sessão que o nativo
// reinjeta no localStorage, nunca tenta renovar sozinho. Fora do WebView
// (site normal), comportamento padrão de sempre.
// Papel sem permissão (docs/13): a RLS devolve "new row violates row-level
// security policy…" (42501) e as RPCs, "Access denied". Troca pela mensagem
// que a pessoa entende, sem mexer em cada tela.
export const ROLE_DENIED_MESSAGE = 'Seu papel neste espaço não permite essa alteração. Peça pra um membro ou administrador.'

async function roleAwareFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const res = await fetch(input, init)
  if (res.ok || ![400, 401, 403].includes(res.status)) return res
  let body: Record<string, unknown>
  try {
    body = await res.clone().json()
  } catch {
    return res
  }
  const message = String(body?.message ?? '')
  if (body?.code !== '42501' && !/row-level security/i.test(message) && message !== 'Access denied') return res
  return new Response(JSON.stringify({ ...body, message: ROLE_DENIED_MESSAGE }), { status: res.status, statusText: res.statusText, headers: res.headers })
}

// Chave onde o supabase-js guarda a sessão no localStorage. O padrão deriva do host da URL
// (sb-<primeiro trecho>-auth-token), então trocar a URL (ex.: proxy api-domus.fwahl.me)
// deslogaria todo mundo e quebraria o handoff do app Android. Com
// VITE_SUPABASE_STORAGE_KEY a chave fica fixa, independente do host. Vazia = padrão.
const supabaseStorageKey = (import.meta.env.VITE_SUPABASE_STORAGE_KEY as string | undefined)?.trim()

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  // Só inclui a chave se existir: `storageKey: undefined` apagaria o padrão do supabase-js.
  auth: { autoRefreshToken: !embedded, ...(supabaseStorageKey ? { storageKey: supabaseStorageKey } : {}) },
  global: { fetch: roleAwareFetch },
})
