// Escolhe as faturas de um cartão que entram no contexto do Cato.
//
// Bug corrigido (01/12/2026): a "fatura atual" era a primeira aberta de uma
// lista ordenada da mais futura pra mais antiga. Compra parcelada cria
// faturas abertas lá na frente, então o Cato via "Fatura atual (7/2028)" com
// o valor de uma parcela, em vez da fatura corrente.

export interface CardInvoice {
  month: number
  year: number
  status: string
  total_amount: number | string
  due_date?: string | null
}

const key = (i: CardInvoice) => i.year * 12 + i.month

export function pickCardInvoices<T extends CardInvoice>(invoices: T[]): { current: T | null; next: T | null; closedUnpaid: T | null } {
  if (!invoices.length) return { current: null, next: null, closedUnpaid: null }
  const ascending = [...invoices].sort((a, b) => key(a) - key(b))

  // Corrente = a aberta mais antiga (as futuras abertas são só parcelas já
  // lançadas). Sem nenhuma aberta, a mais recente — como era antes.
  const current = ascending.find((i) => i.status === 'open') ?? ascending[ascending.length - 1]

  // Fechada e ainda não paga (vencendo ou vencida), anterior à corrente.
  const closedUnpaid = [...ascending].reverse().find((i) => i.status === 'closed' && key(i) < key(current)) ?? null

  const next = current.status === 'open' ? ascending.find((i) => key(i) === key(current) + 1) ?? null : null

  return { current, next, closedUnpaid }
}
