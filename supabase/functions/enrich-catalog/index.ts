import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { notConfiguredResponse } from '../_shared/openrouter.ts'
import { aiChat, getWorkspaceAi, type AiTask, type WorkspaceAi } from '../_shared/ai-client.ts'
import { CATEGORY_TYPES, loadCatalogRecords, saveCatalogRecord, type CategoryType } from '../_shared/catalog-records.ts'
import {
  buildColorsPrompt,
  buildDescriptionsPrompt,
  buildSingleDescriptionPrompt,
  chunk,
  cleanDescription,
  COLORS_SCHEMA,
  DESCRIPTIONS_SCHEMA,
  isCatalogEntity,
  parseColors,
  parseDescriptions,
  type CatalogEntity,
} from '../_shared/ai-catalog-enrich.ts'

// IA nos cadastros simples (nome + cor + ai_instructions): tags
// (Management > Tags) e localizações/marcas (Inventory > Cadastros).
//   mode 'descriptions' — preenche ai_instructions só dos registros sem
//                         descrição (nunca sobrescreve texto do usuário);
//   mode 'colors'       — escolhe a cor de TODOS os registros pela paleta do
//                         app, pelo nome + descrição (a tela confirma antes,
//                         porque sobrescreve as cores atuais);
//   mode 'describe'     — gera a descrição de UM nome (botão "Gerar com IA"
//                         do form); não salva nada.
// Categorias (entity 'categories', + categoryType da aba): lê a versão
// resolvida do workspace; cor só nas principais (subcategoria herda do pai);
// categoria padrão grava como personalização (category_overrides).
// 'descriptions'/'colors' gravam direto e devolvem as contagens pro aviso.
//
// Segurança: client SERVICE_ROLE_KEY + auth.getUser(token) + checagem manual
// de workspace_members (mesmo padrão de suggest-tags-pending-transactions);
// `entity` passa por whitelist (isCatalogEntity) antes de virar nome de
// tabela, e todo update filtra por workspace_id.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

// Registros por prompt — resposta curta por registro, 40 cabe folgado.
const BATCH_SIZE = 40
// Teto por chamada (mesmo espírito do MAX_TRANSACTIONS_PER_CALL dos lotes de
// transação): cadastro maior roda de novo e pega o resto.
const MAX_RECORDS_PER_CALL = 200

type Mode = 'descriptions' | 'colors' | 'describe'
const MODES: Mode[] = ['descriptions', 'colors', 'describe']

async function askAi(
  ai: WorkspaceAi,
  task: AiTask,
  source: string,
  prompt: string,
  schema?: Record<string, unknown>,
): Promise<string | null> {
  const result = await aiChat(ai, task, {
    messages: [{ role: 'user', content: prompt }],
    temperature: task === 'classification' ? 0 : 0.3,
    ...(schema ? { response_format: { type: 'json_schema', json_schema: schema } } : {}),
  }, { source, title: 'Domus Cadastros' })
  if (!result.ok) {
    console.error(`Erro IA ${source} (${result.status}):`, result.error)
    return null
  }
  return result.data?.choices?.[0]?.message?.content ?? null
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

    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
    const { data: { user }, error: authError } = await supabaseClient.auth.getUser(token)
    if (authError || !user) {
      return jsonResponse({ error: 'Não autorizado' }, 401)
    }

    const body = await req.json().catch(() => ({}))
    const workspaceId = body.workspaceId?.toString()
    const mode = body.mode as Mode
    const entity = body.entity
    if (!workspaceId) {
      return jsonResponse({ error: 'workspaceId é obrigatório' }, 400)
    }
    if (!MODES.includes(mode)) {
      return jsonResponse({ error: `mode deve ser um de: ${MODES.join(', ')}` }, 400)
    }
    if (!isCatalogEntity(entity)) {
      return jsonResponse({ error: 'entity inválida' }, 400)
    }

    const { data: membership } = await supabaseClient
      .from('workspace_members')
      .select('user_id')
      .eq('workspace_id', workspaceId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!membership) {
      return jsonResponse({ error: 'Acesso negado a esse workspace' }, 403)
    }

    const task: AiTask = mode === 'colors' ? 'classification' : 'short_text'
    const ai = await getWorkspaceAi(workspaceId)
    if (!ai.configured(task)) {
      return notConfiguredResponse(corsHeaders)
    }

    const source = `enrich-catalog-${mode}`

    if (mode === 'describe') {
      const name = (body.name ?? '').toString().trim()
      if (!name) return jsonResponse({ error: 'name é obrigatório' }, 400)
      const content = await askAi(ai, task, source, buildSingleDescriptionPrompt(entity, name))
      if (content === null) return jsonResponse({ error: 'Não foi possível gerar a descrição agora.' }, 502)
      return jsonResponse({ description: cleanDescription(content) })
    }

    // Categorias: a tela manda o tipo da aba (despesa/receita/estoque/objetivo).
    const categoryType = body.categoryType as CategoryType | undefined
    if (entity === 'categories' && !CATEGORY_TYPES.includes(categoryType as CategoryType)) {
      return jsonResponse({ error: `categoryType deve ser um de: ${CATEGORY_TYPES.join(', ')}` }, 400)
    }

    const candidates = await loadCatalogRecords(supabaseClient, workspaceId, entity, mode, categoryType)
    const indexed = candidates.slice(0, MAX_RECORDS_PER_CALL)

    let updated = 0
    let failed = 0
    for (const batch of chunk(indexed, BATCH_SIZE)) {
      const validIndexes = new Set(batch.map((r) => r.index))
      const content = mode === 'colors'
        ? await askAi(ai, task, source, buildColorsPrompt(entity, batch), COLORS_SCHEMA)
        : await askAi(ai, task, source, buildDescriptionsPrompt(entity, batch), DESCRIPTIONS_SCHEMA)
      const answers = mode === 'colors' ? parseColors(content, validIndexes) : parseDescriptions(content, validIndexes)

      for (const record of batch) {
        const value = answers.get(record.index)
        if (!value) continue
        if (mode === 'colors' && value === record.color) continue // já estava nessa cor
        try {
          if (await saveCatalogRecord(supabaseClient, workspaceId, entity, record.id, mode, value)) updated++
        } catch (err) {
          failed++
          console.error(`Erro ao gravar ${entity} ${record.id} (${mode}):`, err instanceof Error ? err.message : err)
        }
      }
    }

    return jsonResponse({
      mode,
      entity,
      processed: indexed.length,
      updated,
      failed,
      skipped: indexed.length - updated - failed,
      remaining: candidates.length - indexed.length,
    })
  } catch (err) {
    console.error('Erro em enrich-catalog:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
