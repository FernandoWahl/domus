// Validação do endereço do 9Router informado pelo usuário.
//
// A edge function vai chamar essa URL a partir da nuvem do Supabase, então ela
// precisa ser pública — e, como é digitada pelo usuário, não pode apontar para
// a rede interna da plataforma (SSRF): exige https, bloqueia localhost, IPs
// privados/loopback/link-local e o endpoint de metadados de nuvem.
import { trimEndChars } from './text-utils.ts'

export type RouterUrlCheck =
  | { ok: true; baseUrl: string }
  | { ok: false; code: 'invalid' | 'https' | 'local' | 'private' | 'v1'; message: string }

const isPrivateIPv4 = (ip: string): boolean => {
  const parts = ip.split('.').map(Number)
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) return false
  const [a, b] = parts
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) // CGNAT
  )
}

const isPrivateIPv6 = (ip: string): boolean => {
  const v = ip.toLowerCase().replace(/^\[|\]$/g, '')
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('::ffff:127.') || v.startsWith('::ffff:10.') || v.startsWith('::ffff:192.168.')
}

export const isPrivateAddress = (host: string): boolean =>
  host.includes(':') ? isPrivateIPv6(host) : isPrivateIPv4(host)

// Valida e normaliza (sem barra final, terminando em /v1). Resolve o DNS
// quando o runtime permite, para barrar nome público que aponta para IP interno.
export async function checkRouterUrl(raw: string): Promise<RouterUrlCheck> {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    return { ok: false, code: 'invalid', message: 'Endereço inválido.' }
  }

  const host = url.hostname.toLowerCase()
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return { ok: false, code: 'local', message: `${host} só existe no seu computador/rede. Publique o 9Router e use o endereço público.` }
  }
  if (url.protocol !== 'https:') {
    return { ok: false, code: 'https', message: 'Use https:// — conexões sem criptografia não são aceitas.' }
  }
  if (isPrivateAddress(host)) {
    return { ok: false, code: 'private', message: 'Endereços de rede interna (10.x, 192.168.x, 172.16–31.x, 127.x) não são permitidos.' }
  }

  try {
    const records = await Deno.resolveDns(host, 'A')
    if (records.some(isPrivateAddress)) {
      return { ok: false, code: 'private', message: `${host} aponta para um endereço de rede interna.` }
    }
  } catch {
    // resolveDns indisponível/sem registro A — segue; a chamada em si falha se não resolver.
  }

  const path = trimEndChars(url.pathname, '/')
  if (!path.endsWith('/v1')) {
    return { ok: false, code: 'v1', message: 'O endereço precisa terminar em /v1 (ex.: https://ia.seudominio.com/v1).' }
  }
  return { ok: true, baseUrl: `${url.origin}${path}` }
}
