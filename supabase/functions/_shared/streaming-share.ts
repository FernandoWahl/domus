// Lógica pura de compartilhamento de código de streaming (Netflix/Disney/
// Prime/HBO Max) — separada do serve() de cada function pra dar pra testar
// com fake-supabase (mesmo padrão de cato-core.ts). Duas pontas:
//
// intakeCode: chamada pelo Worker de email (streaming_pass_share evoluído)
// quando um código chega — resolve inbound_slug -> workspace_id, grava.
//
// currentCodesForToken: chamada pela página pública do amigo (sem login) —
// resolve share_token -> workspace_id, devolve só os códigos "atuais" (1 por
// serviço, recebido nos últimos 30min) — mesma regra de getCurrentAndHistory
// do streaming_pass_share original, mas só a parte "current" (essa página
// não tem histórico, de propósito).

const CURRENT_WINDOW_MS = 30 * 60 * 1000

export interface IncomingCode {
  inboundSlug: string
  service: string
  code: string
  codeType: 'code' | 'link'
  rawSubject: string | null
  fromAddress: string | null
}

export interface CurrentCode {
  service: string
  code: string
  code_type: 'code' | 'link'
  received_at: string
}

// deno-lint-ignore no-explicit-any
export async function intakeCode(supabase: any, entry: IncomingCode): Promise<{ ok: true } | { error: string }> {
  const { data: share, error: shareError } = await supabase
    .from('streaming_shares')
    .select('workspace_id, active')
    .eq('inbound_slug', entry.inboundSlug)
    .maybeSingle()
  if (shareError) return { error: shareError.message }
  if (!share || !share.active) return { error: 'Endereço desconhecido ou pausado' }

  const { error: insertError } = await supabase.from('streaming_codes').insert({
    workspace_id: share.workspace_id,
    service: entry.service,
    code: entry.code,
    code_type: entry.codeType,
    raw_subject: entry.rawSubject,
    from_address: entry.fromAddress,
  })
  if (insertError) return { error: insertError.message }
  return { ok: true }
}

export async function currentCodesForToken(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  token: string,
): Promise<{ codes: CurrentCode[] } | { error: string; status: number }> {
  if (!token) return { error: 'Token obrigatório', status: 400 }

  const { data: share, error: shareError } = await supabase
    .from('streaming_shares')
    .select('workspace_id, active')
    .eq('share_token', token)
    .maybeSingle()
  if (shareError) return { error: 'Falha temporária', status: 503 }
  if (!share || !share.active) return { error: 'Link inválido ou expirado', status: 404 }

  // service='other' é confirmação/remetente não identificado (ex: "Adicionar
  // endereço de encaminhamento" do Gmail) — serve só pro dono resolver o
  // setup (tela de Configurações), nunca pro amigo que só quer o código.
  const { data: rows, error: rowsError } = await supabase
    .from('streaming_codes')
    .select('service, code, code_type, received_at')
    .eq('workspace_id', share.workspace_id)
    .neq('service', 'other')
    .order('received_at', { ascending: false })
    .limit(100)
  if (rowsError) return { error: 'Falha temporária', status: 503 }

  const now = Date.now()
  const seen = new Set<string>()
  const current: CurrentCode[] = []
  for (const row of (rows ?? []) as CurrentCode[]) {
    if (seen.has(row.service)) continue
    const isFresh = now - new Date(row.received_at).getTime() <= CURRENT_WINDOW_MS
    if (!isFresh) continue
    seen.add(row.service)
    current.push(row)
  }
  return { codes: current }
}
