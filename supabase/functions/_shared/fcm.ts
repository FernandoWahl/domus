import { importPKCS8, SignJWT } from 'npm:jose@5'

// Envio de push nativo (Firebase Cloud Messaging, API HTTP v1). A credencial é a
// service account do projeto Firebase, no secret FCM_SERVICE_ACCOUNT_JSON.

export interface ServiceAccount {
  project_id: string
  client_email: string
  private_key: string
}

export interface FcmMessage {
  title: string
  body: string
  /** Rota do app aberta ao tocar (vai em data.url). */
  url: string
  /** Mesmo assunto substitui o aviso anterior na barra. */
  tag?: string
}

export type FcmResult = 'sent' | 'invalid_token' | 'error'

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const TOKEN_TTL_MS = 50 * 60 * 1000
export const ANDROID_CHANNEL_ID = 'domus_default'

export const parseServiceAccount = (raw: string | undefined | null): ServiceAccount | null => {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    if (!parsed?.project_id || !parsed?.client_email || !parsed?.private_key) return null
    return {
      project_id: parsed.project_id,
      client_email: parsed.client_email,
      // Secrets coladas na CLI às vezes trazem "\n" literal.
      private_key: String(parsed.private_key).replace(/\\n/g, '\n'),
    }
  } catch {
    return null
  }
}

/** Corpo da API v1 para um token. data só aceita string. */
export const buildFcmBody = (token: string, msg: FcmMessage) => ({
  message: {
    token,
    notification: { title: msg.title, body: msg.body },
    data: { url: msg.url, ...(msg.tag ? { tag: msg.tag } : {}) },
    android: {
      priority: 'HIGH',
      notification: { channel_id: ANDROID_CHANNEL_ID, ...(msg.tag ? { tag: msg.tag } : {}) },
    },
  },
})

/** UNREGISTERED / token inexistente: apagar a linha. INVALID_ARGUMENT é erro nosso, não do token. */
export const isInvalidTokenResponse = (status: number, body: any): boolean => {
  if (status === 404) return true
  const details = JSON.stringify(body?.error?.details ?? '')
  return details.includes('UNREGISTERED') || body?.error?.status === 'NOT_FOUND'
}

let cachedToken: { value: string; expiresAt: number; email: string } | null = null

const getAccessToken = async (account: ServiceAccount): Promise<string> => {
  if (cachedToken && cachedToken.email === account.client_email && cachedToken.expiresAt > Date.now()) {
    return cachedToken.value
  }
  const key = await importPKCS8(account.private_key, 'RS256')
  const assertion = await new SignJWT({ scope: SCOPE })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(account.client_email)
    .setSubject(account.client_email)
    .setAudience(TOKEN_URL)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(key)

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok || !json.access_token) throw new Error(`FCM OAuth falhou (${res.status})`)
  cachedToken = { value: json.access_token, expiresAt: Date.now() + TOKEN_TTL_MS, email: account.client_email }
  return json.access_token
}

export const sendFcm = async (account: ServiceAccount, token: string, msg: FcmMessage): Promise<FcmResult> => {
  try {
    const accessToken = await getAccessToken(account)
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(buildFcmBody(token, msg)),
    })
    if (res.ok) return 'sent'
    const body = await res.json().catch(() => ({}))
    if (isInvalidTokenResponse(res.status, body)) return 'invalid_token'
    console.error('FCM recusou o envio:', res.status, JSON.stringify(body?.error ?? body))
    return 'error'
  } catch (err) {
    console.error('Erro ao enviar FCM:', err)
    return 'error'
  }
}
