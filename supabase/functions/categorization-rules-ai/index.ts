import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { notConfiguredResponse } from '../_shared/openrouter.ts'
import { getWorkspaceAi, type WorkspaceAi } from '../_shared/ai-client.ts'
import { askRuleAi, loadRuleCategories, ruleDraftFromText } from '../_shared/categorization-rules.ts'
import {
  buildExamplesPrompt,
  buildSuggestPrompt,
  dropExistingDrafts,
  EXAMPLES_SCHEMA,
  filtersFromExamples,
  parseExamples,
  parseSuggestions,
  SUGGEST_SCHEMA,
  type Candidate,
  type CategoryOption,
  type ExampleTx,
  type ExistingRule,
  type RuleDraft,
} from '../_shared/categorization-rules-ai.ts'

// IA da tela de Regras. Nunca grava: devolve rascunhos de regra pra tela
// revisar e salvar.
//   mode 'suggest'       — candidatas do histórico (get_categorization_rule_candidates:
//                          repetidas e consistentes / repetidas sem categoria);
//                          a IA limpa o termo e escolhe categoria pras sem categoria.
//   mode 'refine'        — regra com conflito: propõe regras mais específicas
//                          pros lançamentos que ela pegaria com outra categoria
//                          (ex: "UBER EATS → Delivery" acima de "UBER").
//   mode 'from_examples' — lançamentos marcados → termos (com variações do
//                          histórico) + filtros deduzidos sem IA.
//   mode 'from_text'     — "tudo de posto vai pra combustível" → regra.
//
// Segurança: SERVICE_ROLE_KEY + auth.getUser + checagem de workspace_members
// (mesmo padrão das outras functions); toda leitura filtra workspace_id.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

type Mode = 'suggest' | 'refine' | 'from_examples' | 'from_text'
const MODES: Mode[] = ['suggest', 'refine', 'from_examples', 'from_text']
const MAX_CANDIDATES = 25
const MAX_EXAMPLES = 10

// deno-lint-ignore no-explicit-any
type Supabase = any

async function suggestFromCandidates(
  ai: WorkspaceAi, source: string, candidates: Candidate[], categories: CategoryOption[],
): Promise<RuleDraft[]> {
  if (!candidates.length || !categories.length) return []
  const content = await askRuleAi(ai, source, buildSuggestPrompt(candidates, categories), SUGGEST_SCHEMA)
  return parseSuggestions(content, candidates, categories)
}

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
    const mode = body.mode as Mode
    if (!workspaceId) return jsonResponse({ error: 'workspaceId é obrigatório' }, 400)
    if (!MODES.includes(mode)) return jsonResponse({ error: `mode deve ser um de: ${MODES.join(', ')}` }, 400)

    const { data: membership } = await supabase
      .from('workspace_members').select('user_id').eq('workspace_id', workspaceId).eq('user_id', user.id).maybeSingle()
    if (!membership) return jsonResponse({ error: 'Acesso negado a esse workspace' }, 403)

    const ai = await getWorkspaceAi(workspaceId)
    if (!ai.configured('classification')) return notConfiguredResponse(corsHeaders)

    const categories = await loadRuleCategories(supabase, workspaceId)
    // Todas as regras (ativas e pausadas): nenhuma sugestão repete o que já existe.
    const { data: ruleRows, error: rulesError } = await supabase
      .from('categorization_rules').select('match_type, terms, tx_type').eq('workspace_id', workspaceId)
    if (rulesError) throw new Error(rulesError.message)
    const existingRules = (ruleRows ?? []) as ExistingRule[]
    const source = `categorization-rules-${mode.replace('_', '-')}`

    if (mode === 'suggest') {
      const { data, error } = await supabase.rpc('get_categorization_rule_candidates', { p_workspace_id: workspaceId, p_min_count: 3 })
      if (error) throw new Error(error.message)
      const candidates = ((data ?? []) as Candidate[]).slice(0, MAX_CANDIDATES)
      const drafts = dropExistingDrafts(await suggestFromCandidates(ai, source, candidates, categories), existingRules, 'suggest')
      return jsonResponse({ drafts, candidates: candidates.length })
    }

    if (mode === 'refine') {
      const ruleId = body.ruleId?.toString()
      const { data: rule, error } = await supabase
        .from('categorization_rules')
        .select('id, match_type, terms, tx_type, min_amount, max_amount, account_id, credit_card_id, category_id')
        .eq('id', ruleId).eq('workspace_id', workspaceId).maybeSingle()
      if (error) throw new Error(error.message)
      if (!rule) return jsonResponse({ error: 'Regra não encontrada' }, 404)
      const { data: preview, error: previewError } = await supabase.rpc('preview_categorization_rule', {
        p_workspace_id: workspaceId, p_match_type: rule.match_type, p_terms: rule.terms, p_tx_type: rule.tx_type,
        p_min_amount: rule.min_amount, p_max_amount: rule.max_amount, p_account_id: rule.account_id,
        p_credit_card_id: rule.credit_card_id, p_category_id: rule.category_id, p_rule_id: rule.id,
      })
      if (previewError) throw new Error(previewError.message)
      // Cada categoria em conflito vira uma candidata já com categoria
      // definida (a do histórico); a IA só acha o termo mais específico.
      const conflicts = (preview?.conflicts ?? []) as { category_id: string; count: number; samples: string[] }[]
      const candidates: Candidate[] = conflicts
        .filter((c) => c.count >= 1 && c.samples?.length)
        .map((c) => ({
          key: c.samples[0], type: (rule.tx_type ?? 'expense') as 'income' | 'expense', count: c.count,
          uncategorized: 0, category_id: c.category_id, consistency: 1, samples: c.samples,
        }))
      const drafts = dropExistingDrafts(await suggestFromCandidates(ai, source, candidates, categories), existingRules, 'refine')
        .map((d) => ({ ...d, reason: d.reason ?? 'Mais específica — fica acima da regra original' }))
      return jsonResponse({ drafts, placeAboveRuleId: rule.id })
    }

    if (mode === 'from_examples') {
      const ids = (Array.isArray(body.transactionIds) ? body.transactionIds : []).map(String).slice(0, MAX_EXAMPLES)
      if (!ids.length) return jsonResponse({ error: 'Selecione ao menos um lançamento' }, 400)
      const { data: txs, error } = await supabase
        .from('transactions')
        .select('merchant_name, original_description, amount, type, account_id, credit_card_id, category_id')
        .eq('workspace_id', workspaceId).in('id', ids)
      if (error) throw new Error(error.message)
      const examples: ExampleTx[] = ((txs ?? []) as Record<string, unknown>[]).map((t): ExampleTx => ({
        description: String(t.merchant_name ?? t.original_description ?? ''),
        amount: Number(t.amount) || 0,
        type: t.type === 'income' ? 'income' : 'expense',
        account_id: (t.account_id as string | null) ?? null,
        credit_card_id: (t.credit_card_id as string | null) ?? null,
        category_id: (t.category_id as string | null) ?? null,
      })).filter((e) => e.description)
      if (!examples.length) return jsonResponse({ error: 'Lançamentos não encontrados' }, 404)

      // Variações no histórico: descrições que começam com a mesma 1ª palavra.
      const firstWords = [...new Set(examples.map((e) => e.description.trim().split(/\s+/)[0]).filter((w) => w.length >= 3))]
      let history: string[] = []
      if (firstWords.length) {
        const { data: similar } = await supabase
          .from('transactions')
          .select('merchant_name')
          .eq('workspace_id', workspaceId)
          .or(firstWords.map((w) => `merchant_name.ilike.${w.replace(/[,()%*]/g, '')}%`).join(','))
          .limit(200)
        history = [...new Set(((similar ?? []) as { merchant_name: string | null }[]).map((s) => s.merchant_name).filter((m): m is string => !!m))]
      }

      const content = await askRuleAi(ai, source, buildExamplesPrompt(examples.map((e) => e.description), history), EXAMPLES_SCHEMA)
      const parsed = parseExamples(content, [...examples.map((e) => e.description), ...history])
      if (!parsed) return jsonResponse({ error: 'A IA não conseguiu montar a condição. Tente outros exemplos.' }, 422)
      const filters = filtersFromExamples(examples)
      const draft: RuleDraft = {
        ...parsed,
        ...filters,
        tag_ids: [],
        origin: 'ai',
        samples: examples.map((e) => e.description).slice(0, 3),
      }
      return jsonResponse({ draft })
    }

    // from_text
    const text = (body.text ?? '').toString().trim()
    if (text.length < 5) return jsonResponse({ error: 'Descreva a regra com um pouco mais de detalhe' }, 400)
    const draft = await ruleDraftFromText(supabase, ai, workspaceId, text, source)
    if (!draft) return jsonResponse({ error: 'A IA não entendeu a regra. Tente dizer o texto a procurar e a categoria.' }, 422)
    return jsonResponse({ draft })
  } catch (err) {
    console.error('Erro em categorization-rules-ai:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
