// Rodar: deno test --no-check --allow-read --allow-env --import-map=tests/unit/import_map.json tests/unit/useCategorizationRules.test.ts
import { assertEquals, assertRejects } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { argsOf, has, queries, resetSupabase, respond } from './fakes/supabase.ts'
import { edgeCalls, setEdgeFunction } from './fakes/edgeFunction.ts'
import {
  aiRefineRule, aiRuleFromExamples, aiRuleFromText, aiSuggestRules, applyRules, deleteRule, draftsFromCandidates, draftToInput,
  emptyRuleInput, forceApplyRule, getRuleCandidates, getRuleConflicts, getRulesCoverage, getRulesHealth, listRules, matchRule,
  placeRuleAbove, previewRule, reorderRules, saveRule, setRuleActive,
} from '../../src/composables/useCategorizationRules.ts'

const rpc = (name: string, result: { data?: unknown; error?: unknown }) => respond((q) => (q.table === `rpc:${name}` ? result : undefined))
const rpcArgs = (name: string) => argsOf(queries.find((q) => q.table === `rpc:${name}`)!, 'rpc')[0] as Record<string, unknown>
const eqs = (q: { ops: Array<[string, unknown[]]> }) => q.ops.filter(([op]) => op === 'eq').map(([, a]) => a)

Deno.test('regras: lista ordenada e grava nova ou existente', async () => {
  resetSupabase()
  respond((q) => (q.table === 'categorization_rules' && has(q, 'insert') ? { data: { id: 'nova' } } : undefined))
  respond((q) => (q.table === 'categorization_rules' && has(q, 'select') && !has(q, 'insert') ? { data: [{ id: 'a' }, { id: 'b' }] } : undefined))

  assertEquals((await listRules('ws')).map((r) => r.id), ['a', 'b'])
  const list = queries.find((q) => q.table === 'categorization_rules' && has(q, 'order'))!
  assertEquals(list.ops.filter(([op]) => op === 'order').map(([, a]) => a[0]), ['position', 'created_at'])

  const input = { ...emptyRuleInput(), terms: ['UBER'] }
  assertEquals(await saveRule('ws', input), 'nova')
  assertEquals((argsOf(queries.find((q) => has(q, 'insert'))!, 'insert')[0] as Record<string, unknown>).origin, 'manual')
  assertEquals(await saveRule('ws', input, 'r1'), 'r1')
  const upd = queries.find((q) => has(q, 'update'))!
  assertEquals(eqs(upd), [['id', 'r1'], ['workspace_id', 'ws']])

  resetSupabase()
  assertEquals(await listRules('ws'), [])
})

Deno.test('regras: ativar, apagar, reordenar e aplicar', async () => {
  resetSupabase()
  rpc('apply_categorization_rules', { data: '7' })
  await setRuleActive('ws', 'r1', false)
  assertEquals(argsOf(queries.find((q) => has(q, 'update'))!, 'update'), [{ is_active: false }])
  await deleteRule('ws', 'r1')
  assertEquals(eqs(queries.find((q) => has(q, 'delete'))!), [['id', 'r1'], ['workspace_id', 'ws']])
  await reorderRules('ws', ['b', 'a'])
  assertEquals(rpcArgs('reorder_categorization_rules'), { p_workspace_id: 'ws', p_rule_ids: ['b', 'a'] })
  assertEquals(await applyRules('ws'), 7)
  assertEquals(rpcArgs('apply_categorization_rules').p_rule_id, null)
})

Deno.test('regras: colocar uma acima da outra (ou no fim se a outra sumiu)', async () => {
  resetSupabase()
  respond((q) => (q.table === 'categorization_rules' ? { data: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] } : undefined))
  await placeRuleAbove('ws', 'c', 'a')
  assertEquals(rpcArgs('reorder_categorization_rules').p_rule_ids, ['c', 'a', 'b'])
  queries.length = 0
  await placeRuleAbove('ws', 'a', 'sumiu')
  assertEquals(rpcArgs('reorder_categorization_rules').p_rule_ids, ['b', 'c', 'a'])
})

Deno.test('regras: conflitos, forçar, prévia, saúde, cobertura e candidatos', async () => {
  resetSupabase()
  rpc('get_categorization_rule_conflicts', { data: [{ transaction_id: 't', amount: '12.5' }] })
  rpc('force_apply_categorization_rule', { data: 2 })
  rpc('preview_categorization_rule', { data: { total: 3 } })
  rpc('get_categorization_rules_health', { data: [{ rule_id: 'r' }] })
  rpc('get_categorization_rules_coverage', { data: { total: 10 } })
  rpc('get_categorization_rule_candidates', { data: [{ key: 'uber' }] })
  assertEquals((await getRuleConflicts('ws', 'r'))[0].amount, 12.5)
  assertEquals(await forceApplyRule('ws', 'r', ['t']), 2)
  assertEquals((await previewRule('ws', emptyRuleInput(), 'r')).total, 3)
  assertEquals(rpcArgs('preview_categorization_rule').p_rule_id, 'r')
  assertEquals((await getRulesHealth('ws')).length, 1)
  assertEquals((await getRulesCoverage('ws')).total, 10)
  assertEquals(rpcArgs('get_categorization_rules_coverage').p_days, 90)
  assertEquals((await getRuleCandidates('ws'))[0].key, 'uber')

  resetSupabase()
  assertEquals(await getRuleConflicts('ws', 'r'), [])
  assertEquals(await getRulesHealth('ws'), [])
  assertEquals(await getRuleCandidates('ws'), [])
  assertEquals(await forceApplyRule('ws', 'r', []), 0)
  assertEquals((await previewRule('ws', emptyRuleInput())) === null, true)
})

Deno.test('regras: qualquer erro do banco é repassado', async () => {
  resetSupabase()
  const boom = { message: 'erro' }
  respond(() => ({ error: boom }))
  for (const call of [
    () => listRules('ws'), () => saveRule('ws', emptyRuleInput()), () => saveRule('ws', emptyRuleInput(), 'r'),
    () => setRuleActive('ws', 'r', true), () => deleteRule('ws', 'r'), () => reorderRules('ws', []), () => applyRules('ws', 'r'),
    () => getRuleConflicts('ws', 'r'), () => forceApplyRule('ws', 'r', []), () => previewRule('ws', emptyRuleInput()),
    () => getRulesHealth('ws'), () => getRulesCoverage('ws'), () => getRuleCandidates('ws'),
    () => matchRule('ws', { description: 'x', amount: 1, type: 'expense' }),
  ]) {
    await assertRejects(call)
  }
})

Deno.test('regras: qual regra pega um lançamento', async () => {
  resetSupabase()
  rpc('match_categorization_rule', { data: [{ rule_id: 'r', category_id: 'c', tag_ids: null }] })
  assertEquals(await matchRule('ws', { description: 'UBER', amount: 20, type: 'expense' }), { rule_id: 'r', category_id: 'c', tag_ids: [] })
  assertEquals(rpcArgs('match_categorization_rule').p_account_id, null)
  resetSupabase()
  assertEquals(await matchRule('ws', { description: 'x', amount: 1, type: 'income', account_id: 'a' }), null)
})

Deno.test('regras: IA (sugerir, refinar, por exemplos e por texto)', async () => {
  setEdgeFunction((_name, body) => {
    const mode = (body as { mode: string }).mode
    if (mode === 'suggest') return Promise.resolve({})
    if (mode === 'refine') return Promise.resolve({ drafts: [], placeAboveRuleId: 'x' })
    return Promise.resolve({ draft: { terms: [mode] } })
  })
  assertEquals(await aiSuggestRules('ws'), [])
  assertEquals((await aiRefineRule('ws', 'r')).placeAboveRuleId, 'x')
  assertEquals((await aiRuleFromExamples('ws', ['t'])).terms, ['from_examples'])
  assertEquals((await aiRuleFromText('ws', 'uber é transporte')).terms, ['from_text'])
  assertEquals(edgeCalls.map(([n]) => n).every((n) => n === 'categorization-rules-ai'), true)
})

Deno.test('regras: rascunhos a partir dos candidatos e de volta para o formulário', () => {
  const drafts = draftsFromCandidates([
    { key: 'uber trip', type: 'expense', count: 5, uncategorized: 0, category_id: 'c', consistency: 0.8, samples: ['a', 'b', 'c', 'd'] },
    { key: 'sem cat', type: 'expense', count: 3, uncategorized: 3, category_id: null, consistency: null, samples: [] },
    { key: 'pix', type: 'income', count: 4, uncategorized: 0, category_id: 'd', consistency: null, samples: [] },
  ])
  assertEquals(drafts.length, 2)
  assertEquals(drafts[0].terms, ['UBER TRIP'])
  assertEquals(drafts[0].reason, 'Categorizado igual em 80% das 5 vezes')
  assertEquals(drafts[0].samples, ['a', 'b', 'c'])
  assertEquals(drafts[1].reason, 'Categorizado igual em 100% das 4 vezes')
  const input = draftToInput({ ...drafts[0], tag_ids: undefined as unknown as string[] })
  assertEquals(input.only_if_empty, true)
  assertEquals(input.tag_ids, [])
  assertEquals(input.terms !== drafts[0].terms, true) // cópia
})
