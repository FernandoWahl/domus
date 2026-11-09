import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getWorkspaceAi } from '../_shared/ai-client.ts'
import { applyCatalog, catalogRecipe, generateRecipeIdeas, parseRecipeText } from '../_shared/ai-recipes.ts'
import { looksLikeDomusTemplate, normalizeRecipeInput, parseRecipeTextPlain } from '../_shared/recipes.ts'

// IA das Receitas (tela Casa › Cozinha › Nova receita). Não grava nada: devolve
// rascunho pra tela mostrar a prévia editável; quem salva é o RPC
// upsert_recipe_complete.
//
// Ações (body.action):
//   parse_text { text }                 → receita lida do texto colado. Sem IA
//                                         (ou se a IA falhar) usa a leitura
//                                         simples por seções (aiUsed=false).
//   catalog    { recipe }               → receita com a catalogação que faltava.
//   generate   { request, constraints } → até 3 ideias completas (precisa de IA).
//
// Segurança: mesmo padrão das outras functions de IA — client SERVICE_ROLE_KEY
// + auth.getUser(token) + checagem manual de workspace_members. Qualquer papel
// pode (receita é "casa").

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

const MAX_TEXT = 15_000

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )

    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
    const { data: { user }, error: authError } = await supabase.auth.getUser(token)
    if (authError || !user) return jsonResponse({ error: 'Não autorizado' }, 401)

    const body = await req.json().catch(() => ({}))
    const workspaceId = body.workspaceId?.toString()
    const action = body.action?.toString()
    if (!workspaceId) return jsonResponse({ error: 'workspaceId é obrigatório' }, 400)

    const { data: membership } = await supabase
      .from('workspace_members')
      .select('user_id')
      .eq('workspace_id', workspaceId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!membership) return jsonResponse({ error: 'Acesso negado a esse workspace' }, 403)

    const ai = await getWorkspaceAi(workspaceId)
    const aiConfigured = ai.configured('short_text')

    if (action === 'parse_text') {
      const text = typeof body.text === 'string' ? body.text : ''
      if (!text.trim()) return jsonResponse({ error: 'Cole o texto da receita.' }, 400)
      if (text.length > MAX_TEXT) return jsonResponse({ error: `Texto muito longo (máximo ${MAX_TEXT} caracteres).` }, 400)

      // Modelo do Domus ("Título: …" + "Ingredientes:"): leitura direta, sem
      // IA — mais rápido, sem custo e sem a IA reescrever nada.
      if (looksLikeDomusTemplate(text)) {
        const plain = parseRecipeTextPlain(text)
        if (!plain.errors.length) return jsonResponse({ aiConfigured, aiUsed: false, template: true, ...plain })
      }

      const viaAi = aiConfigured ? await parseRecipeText(text, ai) : null
      if (viaAi?.ok && !viaAi.result.errors.length) {
        return jsonResponse({ aiConfigured, aiUsed: true, ...viaAi.result })
      }
      const plain = parseRecipeTextPlain(text)
      const aiWarning = viaAi && !viaAi.ok ? [`${viaAi.error} Usei a leitura simples — confira os campos.`] : []
      return jsonResponse({ aiConfigured, aiUsed: false, ...plain, warnings: [...aiWarning, ...plain.warnings] })
    }

    if (action === 'catalog') {
      const normalized = normalizeRecipeInput(body.recipe)
      if (normalized.errors.length) return jsonResponse({ error: normalized.errors.join(' ') }, 400)
      const catalog = await catalogRecipe(normalized.recipe, ai)
      return jsonResponse({ aiConfigured: ai.configured('classification'), catalog, recipe: applyCatalog(normalized.recipe, catalog) })
    }

    if (action === 'generate') {
      const request = typeof body.request === 'string' ? body.request : ''
      const c = body.constraints && typeof body.constraints === 'object' ? body.constraints : {}
      const constraints = {
        max_minutes: Number.isFinite(Number(c.max_minutes)) && Number(c.max_minutes) > 0 ? Math.min(Number(c.max_minutes), 2880) : null,
        servings: Number.isFinite(Number(c.servings)) && Number(c.servings) > 0 ? Math.min(Math.round(Number(c.servings)), 100) : null,
        equipment: Array.isArray(c.equipment) ? c.equipment.filter((x: unknown) => typeof x === 'string').slice(0, 5) : [],
        diet: Array.isArray(c.diet) ? c.diet.filter((x: unknown) => typeof x === 'string').slice(0, 5) : [],
      }
      const result = await generateRecipeIdeas(request, constraints, ai)
      if (!result.ok) return jsonResponse({ aiConfigured, error: result.error }, aiConfigured ? 502 : 400)
      return jsonResponse({ aiConfigured, ideas: result.ideas })
    }

    return jsonResponse({ error: 'Ação inválida (use parse_text, catalog ou generate).' }, 400)
  } catch (err) {
    console.error('Erro em recipe-ai:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
