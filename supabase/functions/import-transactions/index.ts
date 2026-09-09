import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import * as XLSX from 'npm:xlsx@0.18.5'
import { getWorkspaceOpenRouterKey, logAIUsage, extractUsage } from '../_shared/openrouter.ts'

// Importação em massa de transações (conta ou cartão de crédito) via XLSX.
// Duas ações no mesmo endpoint, sempre via multipart/form-data:
//   - action=validate: recebe o arquivo, parseia e devolve 1 entrada por
//     linha com status ok/error/duplicate — nada é gravado ainda.
//   - action=commit: recebe de volta só as linhas já validadas/selecionadas
//     (sem reenviar o arquivo) e grava de fato.
//
// Segurança: mesmo padrão do pluggy-sync (client com SERVICE_ROLE_KEY +
// auth.getUser(token) + checagem manual de workspace_members) — service role
// ignora RLS, então todo query abaixo filtra workspace_id manualmente.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

type ImportType = 'account' | 'credit_card'

interface Category {
  id: string
  name: string
  type: 'income' | 'expense' | 'both'
}

interface Tag {
  id: string
  name: string
}

interface ParsedRow {
  rowNumber: number
  date: string | null
  amount: number | null
  description: string
  type: 'income' | 'expense'
  typeRaw: string
  categoryName: string
  tagNames: string[]
  paid: boolean
  installments: number
  invoiceRaw: string
  notes: string
}

interface ValidatedRow {
  rowNumber: number
  date: string | null
  amount: number | null
  description: string
  type: 'income' | 'expense'
  categoryId: string | null
  categoryName: string | null
  categorySource: 'manual' | 'ai' | null
  tagIds: string[]
  paid: boolean
  installments: number
  invoiceMonth: number | null
  invoiceYear: number | null
  notes: string
  status: 'ok' | 'error' | 'duplicate'
  errors: string[]
}

const ACCOUNT_HEADERS = {
  date: 'Data*',
  description: 'Descrição*',
  amount: 'Valor*',
  type: 'Tipo*',
  category: 'Categoria',
  tags: 'Tags',
  paid: 'Pago',
  notes: 'Observações',
}

const CARD_HEADERS = {
  date: 'Data da Compra*',
  description: 'Descrição*',
  amount: 'Valor Total*',
  type: 'Tipo',
  invoice: 'Fatura',
  category: 'Categoria',
  tags: 'Tags',
  installments: 'Parcelas',
  notes: 'Observações',
}

const normalize = (s: unknown) => (s ?? '').toString().trim().toLowerCase()

function parseDateBR(raw: unknown): string | null {
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return raw.toISOString().split('T')[0]
  }
  if (typeof raw === 'number') {
    // Excel armazena datas como serial a partir de 1899-12-30.
    const epoch = new Date(Date.UTC(1899, 11, 30))
    const d = new Date(epoch.getTime() + raw * 86400000)
    return isNaN(d.getTime()) ? null : d.toISOString().split('T')[0]
  }
  const str = (raw ?? '').toString().trim()
  const match = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (!match) return null
  const [, dd, mm, yyyy] = match
  const day = parseInt(dd, 10)
  const month = parseInt(mm, 10)
  const year = parseInt(yyyy, 10)
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const iso = `${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`
  const d = new Date(iso + 'T00:00:00Z')
  if (isNaN(d.getTime())) return null
  return iso
}

function parseAmount(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  const str = (raw ?? '').toString().trim()
  if (!str) return null
  const cleaned = str.includes(',') ? str.replace(/\./g, '').replace(',', '.') : str
  const n = Number(cleaned)
  return Number.isFinite(n) ? n : null
}

function parseRows(sheet: XLSX.WorkSheet, type: ImportType): ParsedRow[] {
  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' })
  const headers = type === 'account' ? ACCOUNT_HEADERS : CARD_HEADERS

  return raw.map((line, idx) => {
    const tagsRaw = (line[headers.tags] ?? '').toString()
    const tagNames = tagsRaw
      .split(';')
      .map((t) => t.trim())
      .filter(Boolean)

    const typeRaw = normalize(line[headers.type])
    const rowType: 'income' | 'expense' = typeRaw === 'receita' ? 'income' : 'expense'

    const paidRaw = type === 'account' ? normalize(line[(headers as typeof ACCOUNT_HEADERS).paid]) : 'sim'
    const paid = paidRaw === '' || paidRaw === 'sim'

    const installmentsRaw = type === 'credit_card' ? line[(headers as typeof CARD_HEADERS).installments] : 1
    const installmentsParsed = parseInt((installmentsRaw ?? '1').toString().trim() || '1', 10)

    const invoiceRaw = type === 'credit_card' ? (line[(headers as typeof CARD_HEADERS).invoice] ?? '').toString().trim() : ''

    return {
      rowNumber: idx + 2, // +2: linha 1 é cabeçalho, planilha é 1-indexed
      date: parseDateBR(line[headers.date]),
      amount: parseAmount(line[headers.amount]),
      description: (line[headers.description] ?? '').toString().trim(),
      type: rowType,
      typeRaw,
      categoryName: (line[headers.category] ?? '').toString().trim(),
      tagNames,
      paid,
      installments: Number.isFinite(installmentsParsed) && installmentsParsed > 0 ? installmentsParsed : 1,
      invoiceRaw,
      notes: (line[headers.notes] ?? '').toString().trim(),
    }
  })
}

function resolveCategory(
  name: string,
  rowType: 'income' | 'expense',
  categories: Category[],
): { category: Category | null; error: string | null } {
  if (!name) return { category: null, error: null }
  // Categorias não são únicas por nome — "Ajuste de Saldo" existe como
  // income E expense, por exemplo. Por isso não basta achar o 1º nome
  // batendo: entre as candidatas com esse nome, precisa achar uma
  // compatível com o tipo da linha antes de reportar erro.
  const candidates = categories.filter((c) => normalize(c.name) === normalize(name))
  if (candidates.length === 0) return { category: null, error: `Categoria "${name}" não encontrada.` }
  const compatible = candidates.find((c) => c.type === 'both' || c.type === rowType)
  if (!compatible) return { category: null, error: `Categoria "${name}" não é do tipo ${rowType === 'income' ? 'Receita' : 'Despesa'}.` }
  return { category: compatible, error: null }
}

// Free primeiro, fallback pago só se o free falhar (rate-limit do pool
// compartilhado, provider fora do ar etc) — mesmo modelo de fallback nativo
// da OpenRouter (campo "models", tentado em ordem até um responder).
const OPENROUTER_CATEGORIZE_MODELS = ['nex-agi/nex-n2.5-mini:free', 'deepseek/deepseek-v4-flash-0731']
const AI_CATEGORIZE_BATCH_SIZE = 30
const AI_CATEGORIZE_CONCURRENCY = 4

// Sugere categoria pra linhas que chegaram sem "Categoria" preenchida na
// planilha. Best-effort: qualquer falha (sem API key, rate limit, JSON
// malformado, nome sugerido que não existe) só resulta em "sem sugestão" —
// nunca derruba o validate nem inventa categoria fora da lista real.
async function suggestCategoriesForBatch(
  batch: { rowNumber: number; description: string; amount: number; type: 'income' | 'expense'; notes: string }[],
  categoryNames: string[],
  apiKey: string,
  workspaceId: string,
): Promise<Map<number, string>> {
  const suggestions = new Map<number, string>()
  const prompt = [
    'Você categoriza transações financeiras pessoais. Para cada transação numerada abaixo, escolha a',
    'categoria mais adequada usando o nome EXATAMENTE como aparece na lista de categorias disponíveis.',
    'Se nenhuma categoria da lista fizer sentido pra transação, use uma string vazia "". Nunca invente',
    'um nome de categoria que não esteja na lista.',
    '',
    `Categorias disponíveis: ${categoryNames.join(', ')}`,
    '',
    'Transações:',
    ...batch.map((r) => `${r.rowNumber}. [${r.type === 'income' ? 'receita' : 'despesa'}] ${r.description}${r.notes ? ` (${r.notes})` : ''} — R$ ${r.amount.toFixed(2)}`),
  ].join('\n')

  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://domus.fwahl.me',
        'X-Title': 'Domus Import',
      },
      body: JSON.stringify({
        models: OPENROUTER_CATEGORIZE_MODELS,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0,
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'category_suggestions',
            strict: true,
            schema: {
              type: 'object',
              properties: {
                suggestions: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      rowNumber: { type: 'integer' },
                      category: { type: 'string' },
                    },
                    required: ['rowNumber', 'category'],
                    additionalProperties: false,
                  },
                },
              },
              required: ['suggestions'],
              additionalProperties: false,
            },
          },
        },
        usage: { include: true },
      }),
    })

    if (!response.ok) {
      console.error(`Erro OpenRouter categorização (${response.status}):`, await response.text())
      return suggestions
    }

    const data = await response.json()

    const usage = extractUsage(data)
    if (usage) {
      await logAIUsage(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
        workspaceId,
        source: 'import-transactions',
        ...usage,
      })
    }

    const content = data.choices?.[0]?.message?.content
    if (!content) return suggestions

    const parsed = JSON.parse(content) as { suggestions?: { rowNumber: number; category: string }[] }
    for (const s of parsed.suggestions ?? []) {
      if (s.category) suggestions.set(s.rowNumber, s.category)
    }
  } catch (err) {
    console.error('Erro ao chamar categorização por IA:', err)
  }

  return suggestions
}

async function suggestCategoriesForRows(
  rows: { rowNumber: number; description: string; amount: number; type: 'income' | 'expense'; notes: string }[],
  categoryNames: string[],
  apiKey: string | null,
  workspaceId: string,
): Promise<Map<number, string>> {
  if (!apiKey || rows.length === 0 || categoryNames.length === 0) return new Map()

  const batches: typeof rows[number][][] = []
  for (let i = 0; i < rows.length; i += AI_CATEGORIZE_BATCH_SIZE) {
    batches.push(rows.slice(i, i + AI_CATEGORIZE_BATCH_SIZE))
  }

  const merged = new Map<number, string>()
  for (let i = 0; i < batches.length; i += AI_CATEGORIZE_CONCURRENCY) {
    const group = batches.slice(i, i + AI_CATEGORIZE_CONCURRENCY)
    const results = await Promise.all(group.map((batch) => suggestCategoriesForBatch(batch, categoryNames, apiKey, workspaceId)))
    for (const result of results) {
      for (const [rowNumber, category] of result) merged.set(rowNumber, category)
    }
  }
  return merged
}

function validateRow(
  row: ParsedRow,
  type: ImportType,
  categories: Category[],
  tags: Tag[],
): ValidatedRow {
  const errors: string[] = []

  if (!row.date) errors.push('Data inválida ou ausente (use DD/MM/AAAA).')
  if (!row.description) errors.push('Descrição é obrigatória.')
  if (row.amount === null || row.amount <= 0) errors.push('Valor inválido (deve ser numérico e maior que zero).')
  if (type === 'account' && row.typeRaw !== 'receita' && row.typeRaw !== 'despesa') {
    errors.push('Tipo é obrigatório ("Receita" ou "Despesa").')
  }
  if (type === 'credit_card' && (!Number.isInteger(row.installments) || row.installments < 1 || row.installments > 60)) {
    errors.push('Número de parcelas inválido (1 a 60).')
  }
  if (type === 'credit_card' && row.type === 'income' && row.installments > 1) {
    errors.push('Estorno ("Receita") só pode ser lançado à vista (Parcelas=1).')
  }

  let invoiceMonth: number | null = null
  let invoiceYear: number | null = null
  if (type === 'credit_card' && row.invoiceRaw) {
    const match = row.invoiceRaw.match(/^(\d{1,2})\/(\d{4})$/)
    if (!match) {
      errors.push('Fatura inválida (use o formato MM/AAAA).')
    } else {
      const month = parseInt(match[1], 10)
      const year = parseInt(match[2], 10)
      if (month < 1 || month > 12) {
        errors.push('Fatura inválida (mês deve ser entre 01 e 12).')
      } else if (row.installments > 1) {
        errors.push('Fatura não pode ser definida para compras parceladas (a fatura é distribuída automaticamente a partir da Data da Compra).')
      } else {
        invoiceMonth = month
        invoiceYear = year
      }
    }
  }

  const resolved = resolveCategory(row.categoryName, row.type, categories)
  if (resolved.error) errors.push(resolved.error)
  const categoryId = resolved.category?.id ?? null
  const categoryName = resolved.category?.name ?? null

  const tagIds: string[] = []
  for (const name of row.tagNames) {
    const match = tags.find((t) => normalize(t.name) === normalize(name))
    if (!match) {
      errors.push(`Tag "${name}" não encontrada.`)
    } else {
      tagIds.push(match.id)
    }
  }

  return {
    rowNumber: row.rowNumber,
    date: row.date,
    amount: row.amount,
    description: row.description,
    type: row.type,
    categoryId,
    categoryName,
    categorySource: categoryId ? 'manual' : null,
    tagIds,
    paid: row.paid,
    installments: row.installments,
    invoiceMonth,
    invoiceYear,
    notes: row.notes,
    status: errors.length > 0 ? 'error' : 'ok',
    errors,
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )

    const authHeader = req.headers.get('Authorization')!
    const token = authHeader.replace('Bearer ', '')

    const { data: { user }, error: authError } = await supabaseClient.auth.getUser(token)
    if (authError || !user) {
      return jsonResponse({ error: 'Não autorizado' }, 401)
    }

    const formData = await req.formData()
    const action = formData.get('action')?.toString()
    const type = formData.get('type')?.toString() as ImportType
    const targetId = formData.get('targetId')?.toString()

    if (!type || (type !== 'account' && type !== 'credit_card')) {
      return jsonResponse({ error: 'type deve ser "account" ou "credit_card"' }, 400)
    }
    if (!targetId) {
      return jsonResponse({ error: 'targetId é obrigatório' }, 400)
    }

    const targetTable = type === 'account' ? 'accounts' : 'credit_cards'
    const { data: target } = await supabaseClient
      .from(targetTable)
      .select('id, workspace_id')
      .eq('id', targetId)
      .maybeSingle()

    if (!target) {
      return jsonResponse({ error: `${type === 'account' ? 'Conta' : 'Cartão'} não encontrado` }, 404)
    }

    const workspaceId = target.workspace_id

    const { data: membership } = await supabaseClient
      .from('workspace_members')
      .select('user_id')
      .eq('workspace_id', workspaceId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (!membership) {
      return jsonResponse({ error: 'Acesso negado a esse workspace' }, 403)
    }

    if (action === 'validate') {
      const file = formData.get('file') as File | null
      if (!file) {
        return jsonResponse({ error: 'Arquivo XLSX é obrigatório' }, 400)
      }

      const buffer = await file.arrayBuffer()
      const workbook = XLSX.read(buffer, { type: 'array' })
      const sheet = workbook.Sheets[workbook.SheetNames[0]]
      if (!sheet) {
        return jsonResponse({ error: 'Planilha vazia ou inválida' }, 400)
      }

      const parsedRows = parseRows(sheet, type)
      if (parsedRows.length === 0) {
        return jsonResponse({ error: 'Nenhuma linha encontrada na planilha' }, 400)
      }
      if (parsedRows.length > 1000) {
        return jsonResponse({ error: 'Máximo de 1000 linhas por importação' }, 400)
      }

      const { data: categories } = await supabaseClient
        .from('categories')
        .select('id, name, type')
        .or(`workspace_id.eq.${workspaceId},workspace_id.is.null`)

      const { data: tags } = await supabaseClient
        .from('tags')
        .select('id, name')
        .eq('workspace_id', workspaceId)

      const validRows = parsedRows.filter((r) => r.date)
      const dates = validRows.map((r) => r.date as string).sort()
      const targetColumn = type === 'account' ? 'account_id' : 'credit_card_id'

      let existing: { amount: number; date: string; merchant_name: string | null }[] = []
      if (dates.length > 0) {
        const { data } = await supabaseClient
          .from('transactions')
          .select('amount, date, merchant_name')
          .eq('workspace_id', workspaceId)
          .eq(targetColumn, targetId)
          .gte('date', `${dates[0]}T00:00:00`)
          .lt('date', `${dates[dates.length - 1]}T23:59:59`)
        existing = data ?? []
      }

      const results: ValidatedRow[] = parsedRows.map((row) => {
        const validated = validateRow(row, type, categories ?? [], tags ?? [])
        if (validated.status === 'ok') {
          const isDuplicate = existing.some(
            (tx) =>
              Math.abs(tx.amount - (row.amount as number)) < 0.005 &&
              tx.date.startsWith(row.date as string) &&
              normalize(tx.merchant_name) === normalize(row.description),
          )
          if (isDuplicate) validated.status = 'duplicate'
        }
        return validated
      })

      // Categorização por IA — só pras linhas que chegaram com "Categoria"
      // em branco (categoryId null e nenhum erro, já que categoria inválida
      // preenchida vira erro em validateRow, não fica null em silêncio).
      const categoryNames = Array.from(new Set((categories ?? []).map((c) => c.name)))
      const rowsNeedingCategory = results
        .filter((r) => r.status !== 'error' && r.categoryId === null)
        .map((r) => ({ rowNumber: r.rowNumber, description: r.description, amount: r.amount ?? 0, type: r.type, notes: r.notes }))

      const openRouterKey = await getWorkspaceOpenRouterKey(
        Deno.env.get('SUPABASE_URL') ?? '',
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
        workspaceId,
      )

      if (rowsNeedingCategory.length > 0) {
        const suggestions = await suggestCategoriesForRows(rowsNeedingCategory, categoryNames, openRouterKey, workspaceId)
        const byRowNumber = new Map(results.map((r) => [r.rowNumber, r]))
        for (const [rowNumber, suggestedName] of suggestions) {
          const row = byRowNumber.get(rowNumber)
          if (!row || row.categoryId) continue
          const resolved = resolveCategory(suggestedName, row.type, categories ?? [])
          if (resolved.category) {
            row.categoryId = resolved.category.id
            row.categoryName = resolved.category.name
            row.categorySource = 'ai'
          }
        }
      }

      return jsonResponse({
        rows: results,
        categorizationAvailable: !!openRouterKey,
        summary: {
          total: results.length,
          ok: results.filter((r) => r.status === 'ok').length,
          duplicate: results.filter((r) => r.status === 'duplicate').length,
          error: results.filter((r) => r.status === 'error').length,
        },
      })
    }

    if (action === 'commit') {
      const rowsRaw = formData.get('rows')?.toString()
      if (!rowsRaw) {
        return jsonResponse({ error: 'rows é obrigatório' }, 400)
      }
      const rows: ValidatedRow[] = JSON.parse(rowsRaw)
      if (!Array.isArray(rows) || rows.length === 0) {
        return jsonResponse({ error: 'Nenhuma linha selecionada para importar' }, 400)
      }

      const results: { rowNumber: number; success: boolean; error?: string }[] = []

      for (const row of rows) {
        try {
          if (!row.date || row.amount === null) {
            throw new Error('Linha sem data/valor válidos')
          }

          let transactionIds: string[] = []

          if (type === 'account') {
            const { data: inserted, error: insertError } = await supabaseClient
              .from('transactions')
              .insert({
                workspace_id: workspaceId,
                account_id: targetId,
                category_id: row.categoryId,
                amount: row.amount,
                type: row.type,
                date: row.date,
                merchant_name: row.description,
                done: row.paid,
                notes: row.notes || null,
              })
              .select('id')
              .single()
            if (insertError) throw insertError
            transactionIds = [inserted.id]
          } else if (row.installments > 1) {
            // Parcelado — sempre despesa (garantido na validação: estorno só
            // pode ser à vista). RPC calcula a fatura de cada parcela sozinha
            // a partir da Data da Compra, mês a mês.
            const { data: groupId, error: rpcError } = await supabaseClient.rpc(
              'create_installment_transaction_card',
              {
                p_workspace_id: workspaceId,
                p_credit_card_id: targetId,
                p_category_id: row.categoryId,
                p_merchant_name: row.description,
                p_amount_total: row.amount,
                p_installments_count: row.installments || 1,
                p_first_purchase_date: row.date,
                p_description: row.description,
              },
            )
            if (rpcError) throw rpcError

            const { data: installmentTxs } = await supabaseClient
              .from('transactions')
              .select('id')
              .eq('installment_group_id', groupId)
            transactionIds = (installmentTxs ?? []).map((t) => t.id)
          } else {
            // À vista — despesa (compra) ou receita (estorno/reembolso).
            // Fatura forçada pela planilha (MM/AAAA) ou resolvida pela Data
            // da Compra, mesmo padrão manual do CardTransactionModal: resolve
            // a fatura e ajusta invoices.total_amount na mão (sem trigger).
            const invoiceRpc = row.invoiceMonth && row.invoiceYear
              ? { name: 'get_or_create_invoice_for_card_period', args: { p_card_id: targetId, p_month: row.invoiceMonth, p_year: row.invoiceYear } }
              : { name: 'get_or_create_invoice_for_card', args: { p_card_id: targetId, p_date: row.date } }

            const { data: invoiceId, error: invoiceError } = await supabaseClient.rpc(invoiceRpc.name, invoiceRpc.args)
            if (invoiceError) throw invoiceError

            const { data: inserted, error: insertError } = await supabaseClient
              .from('transactions')
              .insert({
                workspace_id: workspaceId,
                credit_card_id: targetId,
                invoice_id: invoiceId,
                category_id: row.categoryId,
                amount: row.amount,
                type: row.type,
                date: row.date,
                merchant_name: row.description,
                notes: row.notes || null,
                installment_number: 1,
                installment_total: 1,
              })
              .select('id')
              .single()
            if (insertError) throw insertError
            transactionIds = [inserted.id]

            // Estorno reduz o que se deve na fatura — despesa soma.
            const delta = row.type === 'income' ? -(row.amount as number) : (row.amount as number)
            const { data: invoiceRow } = await supabaseClient
              .from('invoices')
              .select('total_amount')
              .eq('id', invoiceId)
              .single()
            if (invoiceRow) {
              await supabaseClient
                .from('invoices')
                .update({ total_amount: Number(invoiceRow.total_amount) + delta })
                .eq('id', invoiceId)
            }
          }

          if (row.tagIds.length > 0 && transactionIds.length > 0) {
            const tagInserts = transactionIds.flatMap((txId) =>
              row.tagIds.map((tagId) => ({ transaction_id: txId, tag_id: tagId })),
            )
            await supabaseClient.from('transaction_tags').insert(tagInserts)
          }

          results.push({ rowNumber: row.rowNumber, success: true })
        } catch (err) {
          results.push({
            rowNumber: row.rowNumber,
            success: false,
            error: err instanceof Error ? err.message : String(err),
          })
        }
      }

      return jsonResponse({
        results,
        summary: {
          total: results.length,
          success: results.filter((r) => r.success).length,
          failed: results.filter((r) => !r.success).length,
        },
      })
    }

    return jsonResponse({ error: 'action deve ser "validate" ou "commit"' }, 400)
  } catch (err) {
    console.error('Erro em import-transactions:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
