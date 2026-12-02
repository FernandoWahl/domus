import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import * as XLSX from 'npm:xlsx@0.18.5'
import { getWorkspaceAi } from '../_shared/ai-client.ts'
import { buildCategoryHints, loadCategoryExamples, normalize, resolveCategory, suggestCategoriesForRows, type Category } from '../_shared/ai-categorize.ts'
import { sanitizeImportRow } from '../_shared/import-row-guard.ts'
import { canWriteFinance, isOwnerRole, VIEWER_DENIED } from '../_shared/cato-roles.ts'

// Importação em massa de transações (conta ou cartão de crédito) via XLSX.
// Duas ações no mesmo endpoint, sempre via multipart/form-data:
//   - action=validate: recebe o arquivo, parseia e devolve 1 entrada por
//     linha com status ok/error/duplicate — nada é gravado ainda.
//   - action=commit: recebe de volta só as linhas já validadas/selecionadas
//     (sem reenviar o arquivo) e grava de fato.
//
// Segurança: client com SERVICE_ROLE_KEY (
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
  // 'import' = veio da planilha, 'ai' = sugestão da IA, 'manual' = escolhida no preview
  categorySource: 'manual' | 'ai' | 'import' | 'rule' | null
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

function parseDateBR(raw: unknown): string | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().split('T')[0]
  }
  if (typeof raw === 'number') {
    // Excel armazena datas como serial a partir de 1899-12-30.
    const epoch = new Date(Date.UTC(1899, 11, 30))
    const d = new Date(epoch.getTime() + raw * 86400000)
    return Number.isNaN(d.getTime()) ? null : d.toISOString().split('T')[0]
  }
  const str = (raw ?? '').toString().trim()
  const match = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (!match) return null
  const [, dd, mm, yyyy] = match
  const day = Number.parseInt(dd, 10)
  const month = Number.parseInt(mm, 10)
  const year = Number.parseInt(yyyy, 10)
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const iso = `${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`
  const d = new Date(iso + 'T00:00:00Z')
  if (Number.isNaN(d.getTime())) return null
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
    const installmentsParsed = Number.parseInt((installmentsRaw ?? '1').toString().trim() || '1', 10)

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
      const month = Number.parseInt(match[1], 10)
      const year = Number.parseInt(match[2], 10)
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
    categorySource: categoryId ? 'import' : null,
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

  const t0 = Date.now()
  const log = (...args: unknown[]) => console.log(`[import-transactions +${Date.now() - t0}ms]`, ...args)
  try {
    log('request recebido, method=', req.method)
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )

    const authHeader = req.headers.get('Authorization')!
    const token = authHeader.replace('Bearer ', '')

    const { data: { user }, error: authError } = await supabaseClient.auth.getUser(token)
    if (authError || !user) {
      log('auth falhou:', authError?.message)
      return jsonResponse({ error: 'Não autorizado' }, 401)
    }
    log('usuário autenticado:', user.id)

    const formData = await req.formData()
    const action = formData.get('action')?.toString()
    const type = formData.get('type')?.toString() as ImportType
    const targetId = formData.get('targetId')?.toString()
    const jobIdLog = formData.get('jobId')?.toString()
    log('formData parseado — action:', action, 'type:', type, 'targetId:', targetId, 'jobId:', jobIdLog)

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
      log('target não encontrado em', targetTable, 'id=', targetId)
      return jsonResponse({ error: `${type === 'account' ? 'Conta' : 'Cartão'} não encontrado` }, 404)
    }

    const workspaceId = target.workspace_id
    log('target resolvido — workspaceId:', workspaceId)

    const { data: membership } = await supabaseClient
      .from('workspace_members')
      .select('role')
      .eq('workspace_id', workspaceId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (!membership) {
      log('membership não encontrada pro usuário nesse workspace')
      return jsonResponse({ error: 'Acesso negado a esse workspace' }, 403)
    }

    if (!canWriteFinance(membership.role)) {

      return jsonResponse({ error: VIEWER_DENIED }, 403)

    }
    log('membership confirmada, prosseguindo pra action=', action)

    if (action === 'validate') {
      const file = formData.get('file') as File | null
      if (!file) {
        return jsonResponse({ error: 'Arquivo XLSX é obrigatório' }, 400)
      }
      log('arquivo recebido:', file.name, file.size, 'bytes')

      const buffer = await file.arrayBuffer()
      const workbook = XLSX.read(buffer, { type: 'array' })
      const sheet = workbook.Sheets[workbook.SheetNames[0]]
      if (!sheet) {
        return jsonResponse({ error: 'Planilha vazia ou inválida' }, 400)
      }
      log('planilha parseada, sheet:', workbook.SheetNames[0])

      const parsedRows = parseRows(sheet, type)
      if (parsedRows.length === 0) {
        return jsonResponse({ error: 'Nenhuma linha encontrada na planilha' }, 400)
      }
      if (parsedRows.length > 5000) {
        return jsonResponse({ error: 'Máximo de 5000 linhas por importação' }, 400)
      }

      const { data: categories } = await supabaseClient
        .from('categories_resolved')
        .select('id, name, type, ai_instructions, system_key')
        .eq('workspace_id', workspaceId).eq('is_hidden', false)

      const { data: tags } = await supabaseClient
        .from('tags')
        .select('id, name')
        .eq('workspace_id', workspaceId)

      const validRows = parsedRows.filter((r) => r.date)
      const dates = validRows.map((r) => r.date as string).sort((a, b) => a.localeCompare(b))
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
      // Regras de categorização primeiro (sem custo, previsíveis) — a IA só
      // recebe o que nenhuma regra pegou.
      const rowsForRules = results.filter((r) => r.status !== 'error' && r.categoryId === null)
      if (rowsForRules.length > 0) {
        const { data: ruleMatches, error: ruleError } = await supabaseClient.rpc('match_categorization_rules_batch', {
          p_workspace_id: workspaceId,
          p_rows: rowsForRules.map((r) => ({
            idx: r.rowNumber, description: r.description, amount: r.amount ?? 0, type: r.type,
            account_id: type === 'account' ? targetId : null,
            credit_card_id: type === 'account' ? null : targetId,
          })),
        })
        if (ruleError) {
          console.error('Erro ao aplicar regras de categorização na importação:', ruleError.message)
        } else {
          const byRow = new Map(results.map((r) => [r.rowNumber, r]))
          for (const m of (ruleMatches ?? []) as { idx: number; category_id: string | null; tag_ids: string[] }[]) {
            const row = byRow.get(m.idx)
            if (!row || row.categoryId) continue
            if (m.category_id) {
              row.categoryId = m.category_id
              row.categoryName = (categories ?? []).find((c) => c.id === m.category_id)?.name ?? null
              row.categorySource = 'rule'
            }
            if (m.tag_ids?.length) row.tagIds = [...new Set([...row.tagIds, ...m.tag_ids])]
          }
        }
      }

      const categoryHints = buildCategoryHints(categories ?? [])
      const rowsNeedingCategory = results
        .filter((r) => r.status !== 'error' && r.categoryId === null)
        .map((r) => ({ rowNumber: r.rowNumber, description: r.description, amount: r.amount ?? 0, type: r.type, notes: r.notes }))

      const ai = await getWorkspaceAi(workspaceId)

      // Limite contra o teto de execução da própria plataforma (edge
      // function): em ~2000 linhas / batch 40 / concorrência 6 são ~9 rounds
      // sequenciais de chamada à OpenRouter, ainda dentro de uma margem
      // segura. Acima disso, pula a IA aqui (commit segue normal, categoria
      // em branco) — usuário categoriza depois em lotes controlados com
      // "Categorizar pendentes" no Extrato.
      const AI_CATEGORIZE_IMPORT_ROW_LIMIT = 2000
      const categorizationSkipped = rowsNeedingCategory.length > AI_CATEGORIZE_IMPORT_ROW_LIMIT

      const buildDoneEvent = () => ({
        type: 'done',
        rows: results,
        categorizationAvailable: ai.configured('classification'),
        categorizationSkipped,
        categorizationSkippedCount: categorizationSkipped ? rowsNeedingCategory.length : 0,
        summary: {
          total: results.length,
          ok: results.filter((r) => r.status === 'ok').length,
          duplicate: results.filter((r) => r.status === 'duplicate').length,
          error: results.filter((r) => r.status === 'error').length,
        },
      })

      // Usuário pode desmarcar "Sugerir categorias por IA" na tela de import
      // (default ligado, pra manter compatibilidade com chamadas antigas sem
      // esse campo) — evita a etapa mais lenta/instável do fluxo quando ele
      // já sabe que vai categorizar na mão ou em lote depois.
      const useAiCategorization = formData.get('useAiCategorization')?.toString() !== 'false'

      log('linhas totais:', results.length, '— precisam de categoria:', rowsNeedingCategory.length, '— IA configurada:', ai.configured('classification'), '— categorizationSkipped:', categorizationSkipped, '— useAiCategorization:', useAiCategorization)

      // Nada pra rodar de IA (sem chave, sem categoria faltando, pulado por
      // volume, ou o usuário desligou) — devolve reto, sem precisar de stream.
      if (rowsNeedingCategory.length === 0 || categorizationSkipped || !useAiCategorization) {
        log('sem IA a rodar — devolvendo direto')
        return jsonResponse(buildDoneEvent())
      }

      // Categorização por IA é a única etapa realmente lenta/variável daqui
      // (dezenas de chamadas sequenciais em grupo pra OpenRouter). Progresso
      // real pro frontend via Realtime Broadcast (canal import-progress-
      // <jobId>) em vez de resposta em stream HTTP: streaming NDJSON não
      // atravessa de forma confiável o gateway da Supabase hospedada (Kong
      // buferiza a resposta inteira até a function terminar), então o
      // browser só recebia todos os eventos de uma vez no final — a barra
      // ficava presa em "0 / N" o tempo todo. Broadcast é WebSocket, caminho
      // separado do gateway HTTP, e a function só manda a mensagem — não
      // precisa se inscrever/manter conexão aberta.
      const jobId = formData.get('jobId')?.toString()
      const progressChannel = jobId ? supabaseClient.channel(`import-progress-${jobId}`) : null
      log('canal de progresso criado?', !!progressChannel, 'jobId:', jobId)
      const sendProgress = async (current: number, total: number) => {
        log('enviando progresso via httpSend:', current, '/', total)
        try {
          const result = await progressChannel?.httpSend('progress', { current, total })
          log('httpSend retornou:', JSON.stringify(result))
        } catch (sendErr) {
          // Progresso é só UX — nunca pode derrubar a categorização real.
          log('httpSend falhou (ignorando, categorização continua):', sendErr instanceof Error ? sendErr.message : sendErr)
        }
      }

      try {
        await sendProgress(0, rowsNeedingCategory.length)

        log('chamando suggestCategoriesForRows — batches de', rowsNeedingCategory.length, 'linhas')
        const suggestions = await suggestCategoriesForRows(
          rowsNeedingCategory,
          categoryHints,
          ai,
          'import-transactions',
          (processed, total) => sendProgress(processed, total),
          await loadCategoryExamples(supabaseClient, workspaceId),
        )
        log('suggestCategoriesForRows terminou — sugestões recebidas:', suggestions.size)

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
        log('sugestões aplicadas — devolvendo resultado final')

        return jsonResponse(buildDoneEvent())
      } catch (err) {
        // Best-effort: qualquer erro aqui não deveria acontecer (a IA já é
        // tolerante a falha por dentro), mas se acontecer devolve o
        // resultado da validação mesmo assim — categoria em branco é
        // recuperável (usuário categoriza depois), perder a validação
        // inteira por um erro na sugestão não é.
        log('ERRO na categorização:', err instanceof Error ? err.stack ?? err.message : err)
        return jsonResponse(buildDoneEvent())
      } finally {
        if (progressChannel) {
          log('removendo canal de progresso')
          await supabaseClient.removeChannel(progressChannel)
        }
        log('validate finalizado, total:', Date.now() - t0, 'ms')
      }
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

      // F-08 (auditoria de segurança 14/09/2026): categoryId/tagIds vêm do
      // JSON que o cliente reenvia depois do `validate` — o passo `validate`
      // já resolve os dois escopados a `workspaceId` (linhas 317-325), mas o
      // `commit` não reconfirmava que o cliente não trocou esses ids por
      // outros de outro workspace antes de reenviar. Revalida aqui, uma vez,
      // antes do loop de insert.
      const requestedCategoryIds = [...new Set(rows.map((r) => r.categoryId).filter(Boolean))] as string[]
      const requestedTagIds = [...new Set(rows.flatMap((r) => r.tagIds || []))] as string[]

      const validCategoryIds = new Set<string>()
      if (requestedCategoryIds.length > 0) {
        const { data: validCategories } = await supabaseClient
          .from('categories_resolved')
          .select('id')
          .eq('workspace_id', workspaceId)
          .in('id', requestedCategoryIds)
        for (const c of validCategories ?? []) validCategoryIds.add(c.id)
      }

      const validTagIds = new Set<string>()
      if (requestedTagIds.length > 0) {
        const { data: validTags } = await supabaseClient
          .from('tags')
          .select('id')
          .eq('workspace_id', workspaceId)
          .in('id', requestedTagIds)
        for (const t of validTags ?? []) validTagIds.add(t.id)
      }

      const results: { rowNumber: number; success: boolean; error?: string }[] = []

      for (const row of rows) {
        try {
          if (!row.date || row.amount === null) {
            throw new Error('Linha sem data/valor válidos')
          }

          const { categoryId, tagIds } = sanitizeImportRow(row, validCategoryIds, validTagIds)
          // Campos da aba "Sistema" do detalhe (transactions.source/category_source/original_description).
          const systemFields = {
            source: 'import',
            category_source: categoryId ? (row.categorySource ?? 'import') : null,
            original_description: row.description,
          }

          let transactionIds: string[] = []

          if (type === 'account') {
            const { data: inserted, error: insertError } = await supabaseClient
              .from('transactions')
              .insert({
                workspace_id: workspaceId,
                created_by: user.id,
                ...systemFields,
                account_id: targetId,
                category_id: categoryId,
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
                p_category_id: categoryId,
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
            // A RPC não recebe autor/origem — completa nas parcelas criadas.
            if (transactionIds.length) {
              const { error: fieldsError } = await supabaseClient
                .from('transactions')
                .update({ created_by: user.id, ...systemFields })
                .in('id', transactionIds)
              if (fieldsError) throw fieldsError
            }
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
                created_by: user.id,
                ...systemFields,
                credit_card_id: targetId,
                invoice_id: invoiceId,
                category_id: categoryId,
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

          if (tagIds.length > 0 && transactionIds.length > 0) {
            const tagInserts = transactionIds.flatMap((txId) =>
              tagIds.map((tagId) => ({ transaction_id: txId, tag_id: tagId })),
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
