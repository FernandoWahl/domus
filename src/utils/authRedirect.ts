// Volta pra página pedida depois do login (ex.: consentimento OAuth do MCP).
// Guardado no sessionStorage porque o login com Google sai do app e volta em
// /signin sem a query. Só caminho interno ("/x"), nunca URL externa nem "//host".

const KEY = 'domus:auth-redirect'

export function safeRedirect(value: unknown): string | null {
  if (typeof value !== 'string') return null
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return null
  if (value.startsWith('/signin') || value.startsWith('/signup')) return null
  return value
}

export function saveAuthRedirect(value: unknown): void {
  const path = safeRedirect(value)
  if (!path) return
  try {
    sessionStorage.setItem(KEY, path)
  } catch {
    // sessionStorage indisponível (modo privado/bloqueado): segue sem lembrar.
  }
}

export function takeAuthRedirect(): string | null {
  try {
    const path = safeRedirect(sessionStorage.getItem(KEY))
    sessionStorage.removeItem(KEY)
    return path
  } catch {
    return null
  }
}
