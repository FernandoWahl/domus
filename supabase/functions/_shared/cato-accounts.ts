// deno-lint-ignore-file no-explicit-any
// Dados bancários e chaves Pix das contas no Cato e no MCP
// (migration 20261113220000_account_bank_details). Só leitura: cadastrar e
// editar é na tela de Contas (src/components/financial/AccountBankDetails.vue).
//
// Roda como service_role: todo acesso filtra por workspace_id.
// Formatação igual à de src/utils/bankDetails.ts (bankDetailsText).

export const ACCOUNTS_PROMPT = `
    DADOS BANCÁRIOS E PIX: "qual a agência/conta do C6?", "me passa a chave
    Pix da conta X", "dados pra transferência" → get_account_bank_details
    (com account_name, ou sem pra listar todas). Responda só com o que a
    ferramenta trouxe; NUNCA invente agência, conta ou chave. Se não tiver
    nada salvo, diga que dá pra cadastrar em Contas › detalhes da conta ›
    Dados bancários e Pix.
`

export const ACCOUNT_TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'get_account_bank_details',
      description: 'Dados bancários salvos das contas do espaço: banco (código e nome), agência, conta, tipo, titular, CPF/CNPJ do titular, chaves Pix e um texto pronto pra copiar. Sem account_name, traz todas as contas que têm algo salvo. Só leitura.',
      parameters: {
        type: 'object',
        properties: {
          account_name: { type: 'string', description: 'Nome (ou parte) da conta, ex.: "C6", "Mercado Pago".' },
        },
        required: [],
      },
    },
  },
]

const PIX_LABELS: Record<string, string> = { cpf: 'CPF', cnpj: 'CNPJ', email: 'E-mail', phone: 'Celular', random: 'Aleatória' }
const KIND_LABELS: Record<string, string> = { checking: 'Conta corrente', savings: 'Poupança', payment: 'Conta de pagamento', salary: 'Conta salário' }

export function formatPixKey(type: string, value: string): string {
  if (type === 'cpf') return value.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')
  if (type === 'cnpj') return value.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
  if (type === 'phone') {
    const d = value.replace(/^\+55/, '')
    return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  }
  return value
}

const formatDocument = (doc: string | null | undefined) =>
  !doc ? null : doc.length === 14 ? formatPixKey('cnpj', doc) : formatPixKey('cpf', doc)

export function bankDetailsText(d: any, keys: { key_type: string; key_value: string; label?: string | null }[]): string {
  const lines: string[] = []
  if (d?.bank_code || d?.bank_name) lines.push(`Banco: ${[d.bank_code, d.bank_name].filter(Boolean).join(' - ')}`)
  if (d?.branch) lines.push(`Agência: ${d.branch}`)
  if (d?.account_number) lines.push(`${KIND_LABELS[d.account_kind] ?? 'Conta'}: ${d.account_number}`)
  if (d?.holder_name) lines.push(`Titular: ${d.holder_name}`)
  if (d?.holder_document) lines.push(`${d.holder_document.length === 14 ? 'CNPJ' : 'CPF'}: ${formatDocument(d.holder_document)}`)
  for (const k of keys) lines.push(`Pix (${PIX_LABELS[k.key_type] ?? k.key_type}${k.label ? ` · ${k.label}` : ''}): ${formatPixKey(k.key_type, k.key_value)}`)
  return lines.join('\n')
}

const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`)

export function buildAccountExecutors(supabase: any, workspaceId: string): Record<string, (args: any) => Promise<any>> {
  return {
    get_account_bank_details: async (args: any = {}) => {
      const name = typeof args?.account_name === 'string' ? args.account_name.trim() : ''
      let q = supabase.from('accounts').select('id, name, archived, institutions(name, bank_code)').eq('workspace_id', workspaceId)
      if (name) q = q.ilike('name', `%${likeEscape(name)}%`)
      const { data: accounts, error } = await q.order('name')
      if (error) return { error: `Não consegui ler as contas: ${error.message}` }
      const list = (accounts ?? []) as { id: string; name: string; archived: boolean; institutions?: { name: string; bank_code: string | null } | null }[]
      if (!list.length) return { error: name ? `Nenhuma conta parecida com "${name}".` : 'Nenhuma conta neste espaço.' }

      const ids = list.map((a) => a.id)
      const [det, keys] = await Promise.all([
        supabase.from('account_bank_details')
          .select('account_id, bank_code, bank_name, branch, account_number, account_kind, holder_name, holder_document, notes')
          .eq('workspace_id', workspaceId).in('account_id', ids),
        supabase.from('account_pix_keys').select('account_id, key_type, key_value, label')
          .eq('workspace_id', workspaceId).in('account_id', ids),
      ])
      if (det.error) return { error: `Não consegui ler os dados bancários: ${det.error.message}` }
      if (keys.error) return { error: `Não consegui ler as chaves Pix: ${keys.error.message}` }

      // Banco sem preencher nos dados da conta: usa o da instituição (institutions.bank_code).
      const withInstitutionBank = (a: (typeof list)[number], d: any) => {
        if (d?.bank_code || d?.bank_name || !a.institutions?.bank_code) return d
        return { ...(d ?? {}), bank_code: a.institutions.bank_code, bank_name: a.institutions.name }
      }

      const items = list.map((a) => {
        const saved = (det.data ?? []).find((x: any) => x.account_id === a.id) ?? null
        const k = (keys.data ?? []).filter((x: any) => x.account_id === a.id)
        if (!saved && !k.length) return null
        const d = withInstitutionBank(a, saved)
        return {
          account: a.name + (a.archived ? ' (arquivada)' : ''),
          bank: d?.bank_code || d?.bank_name ? [d.bank_code, d.bank_name].filter(Boolean).join(' - ') : null,
          branch: d?.branch ?? null,
          account_number: d?.account_number ?? null,
          account_kind: d?.account_kind ? KIND_LABELS[d.account_kind] ?? d.account_kind : null,
          holder_name: d?.holder_name ?? null,
          holder_document: formatDocument(d?.holder_document),
          pix_keys: k.map((x: any) => ({ type: PIX_LABELS[x.key_type] ?? x.key_type, key: formatPixKey(x.key_type, x.key_value), label: x.label ?? null })),
          notes: d?.notes ?? null,
          copy_text: bankDetailsText(d, k),
        }
      }).filter(Boolean)

      if (!items.length) {
        // Pedido por nome: ao menos o código do banco vem da instituição.
        const banks = name
          ? list.filter((a) => a.institutions?.bank_code).map((a) => ({ account: a.name, bank: `${a.institutions!.bank_code} - ${a.institutions!.name}` }))
          : []
        return {
          items: [],
          ...(banks.length ? { institution_banks: banks } : {}),
          message: `${name ? `A conta "${list.map((a) => a.name).join(', ')}"` : 'Nenhuma conta'} ainda não tem dados bancários salvos. Cadastre em Contas › detalhes da conta › Dados bancários e Pix.`,
        }
      }
      return { items }
    },
  }
}
