// Rodar: deno test supabase/functions/_shared/categorization-rules-ai.test.ts

import { assertEquals, assertStringIncludes } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import {
  buildSuggestPrompt,
  cleanTerms,
  dropExistingDrafts,
  termKey,
  isGenericTerm,
  literalTermFromSample,
  filtersFromExamples,
  parseExamples,
  parseSuggestions,
  parseTextRule,
  pickCategory,
  type Candidate,
  type CategoryOption,
} from './categorization-rules-ai.ts'

const categories: CategoryOption[] = [
  { id: 'c-transp', name: 'Uber/Taxi', type: 'expense', parent_name: 'Transporte' },
  { id: 'c-outros-alim', name: 'Outros', type: 'expense', parent_name: 'Alimentação' },
  { id: 'c-outros-saude', name: 'Outros', type: 'expense', parent_name: 'Saúde' },
  { id: 'c-salario', name: 'Salário', type: 'income' },
  { id: 'c-transf', name: 'Transferência', type: 'income', system_key: 'transfer_in' },
]

Deno.test('cleanTerms tira vazio, repetido (sem caixa/acento), curto demais e limita a 5', () => {
  assertEquals(cleanTerms([' UBER ', 'uber', 'Úber', 'x', '', 'IFOOD', 'A1', 'B2', 'C3', 'D4']), ['UBER', 'IFOOD', 'A1', 'B2', 'C3'])
  assertEquals(cleanTerms('nada'), [])
})

Deno.test('pickCategory resolve pelo número (Outros ambíguo) e recusa tipo incompatível', () => {
  assertEquals(pickCategory(categories, 3, 'expense'), 'c-outros-saude')
  assertEquals(pickCategory(categories, 4, 'expense'), null) // Salário é receita
  assertEquals(pickCategory(categories, 0, 'expense'), null)
  assertEquals(pickCategory(categories, 99, null), null)
})

Deno.test('prompt de sugestão numera categorias com pai e tipo e marca a categoria já consistente', () => {
  const cands: Candidate[] = [{ key: 'uber trip', type: 'expense', count: 5, uncategorized: 0, category_id: 'c-transp', consistency: 1, samples: ['UBER *TRIP'] }]
  const prompt = buildSuggestPrompt(cands, categories)
  assertStringIncludes(prompt, '3. Saúde › Outros [despesa]')
  assertStringIncludes(prompt, '5. Transferência [transferência]')
  assertStringIncludes(prompt, '0. [despesa] 5x {categoria 1}: UBER *TRIP')
})

Deno.test('parseSuggestions: histórico consistente manda, pula genérico, exige termo e categoria', () => {
  const cands: Candidate[] = [
    { key: 'uber trip', type: 'expense', count: 5, uncategorized: 0, category_id: 'c-transp', consistency: 1, samples: ['UBER *TRIP'] },
    { key: 'pix recebido', type: 'income', count: 9, uncategorized: 9, category_id: null, consistency: null, samples: ['PIX RECEBIDO'] },
    { key: 'padaria sol', type: 'expense', count: 3, uncategorized: 3, category_id: null, consistency: null, samples: ['PADARIA SOL'] },
    { key: 'xyz', type: 'expense', count: 3, uncategorized: 3, category_id: null, consistency: null, samples: ['XYZ'] },
  ]
  const content = JSON.stringify({ items: [
    { index: 0, terms: ['UBER'], match_type: 'contains', category: 2, skip: false, reason: 'corridas' },
    { index: 1, terms: ['PIX'], match_type: 'contains', category: 5, skip: true, reason: 'genérico' },
    { index: 2, terms: ['PADARIA SOL'], match_type: 'contains', category: 2, skip: false, reason: 'padaria' },
    { index: 3, terms: [], match_type: 'contains', category: 2, skip: false, reason: '' },
  ] })
  const drafts = parseSuggestions(content, cands, categories)
  // grupo sem termo da IA usa o trecho literal do exemplo ("XYZ")
  assertEquals(drafts.map((d) => d.terms[0]), ['UBER', 'PADARIA SOL', 'XYZ'])
  assertEquals(drafts[0].category_id, 'c-transp') // ignorou o "2" da IA
  assertEquals(drafts[0].tx_type, 'expense')
  assertEquals(drafts[1].category_id, 'c-outros-alim')
  assertEquals(parseSuggestions('não é json', cands, categories), [])
})

Deno.test('filtersFromExamples deduz tipo, conta e faixa de valor só quando todos batem', () => {
  const base = { type: 'expense' as const, account_id: 'acc', credit_card_id: null, category_id: 'c' }
  const f = filtersFromExamples([{ ...base, description: 'a', amount: 50 }, { ...base, description: 'b', amount: 55 }])
  assertEquals(f.tx_type, 'expense')
  assertEquals(f.account_id, 'acc')
  assertEquals(f.min_amount, 45)
  assertEquals(f.max_amount, 60.5)
  const g = filtersFromExamples([{ ...base, description: 'a', amount: 10 }, { ...base, description: 'b', amount: 90, account_id: 'outra', category_id: 'd' }])
  assertEquals(g.account_id, null)
  assertEquals(g.min_amount, null)
  assertEquals(g.category_id, null)
})

Deno.test('parseExamples e parseTextRule validam termos, tipo, valores e tags existentes', () => {
  assertEquals(parseExamples(JSON.stringify({ terms: ['shell', 'IPIRANGA', 'POSTO X'], match_type: 'contains' }), ['SHELL BOX 123', 'Ipiranga Centro']), { terms: ['shell', 'IPIRANGA'], match_type: 'contains' })
  assertEquals(parseExamples(JSON.stringify({ terms: [], match_type: 'contains' }), ['x']), null)

  const tags = [{ id: 't-trab', name: 'trabalho' }]
  const rule = parseTextRule(JSON.stringify({
    terms: ['UBER'], match_type: 'contains', tx_type: 'expense', min_amount: 80, max_amount: 20, category: 1, tags: ['#Trabalho', 'inventada'],
  }), categories, tags)
  assertEquals(rule?.category_id, 'c-transp')
  assertEquals(rule?.min_amount, 20) // invertidos, corrigidos
  assertEquals(rule?.max_amount, 80)
  assertEquals(rule?.tag_ids, ['t-trab'])
  assertEquals(parseTextRule(JSON.stringify({ terms: ['X1'], match_type: 'contains', tx_type: 'any', min_amount: 0, max_amount: 0, category: 0, tags: [] }), categories, tags), null)
})

Deno.test('parseSuggestions junta sugestões iguais e os prompts explicam que termos são alternativas', () => {
  const cands: Candidate[] = [
    { key: 'pagamento fatura', type: 'expense', count: 4, uncategorized: 0, category_id: 'c-transp', consistency: 1, samples: ['PAGAMENTO FATURA'] },
    { key: 'pagamento fatura cartao', type: 'expense', count: 3, uncategorized: 0, category_id: 'c-transp', consistency: 1, samples: ['PAGAMENTO FATURA CARTAO'] },
  ]
  const content = JSON.stringify({ items: [
    { index: 0, terms: ['PAGAMENTO FATURA'], match_type: 'contains', category: 1, skip: false, reason: 'a' },
    { index: 1, terms: ['pagamento fatura'], match_type: 'contains', category: 1, skip: false, reason: 'b' },
  ] })
  assertEquals(parseSuggestions(content, cands, categories).length, 1)
  assertStringIncludes(buildSuggestPrompt(cands, categories), 'nome com várias palavras é UM termo só')
})

Deno.test('isGenericTerm pega palavra genérica sozinha (com acento/caixa), não nome composto', () => {
  assertEquals(isGenericTerm('Transferência'), true)
  assertEquals(isGenericTerm('LOJA'), true)
  assertEquals(isGenericTerm('LOJA ELETRONICOS'), false)
  assertEquals(isGenericTerm('POSTO'), false)
})

Deno.test('dropExistingDrafts: não sugere o que já existe (ativo ou pausado); refino aceita o mais específico', () => {
  const draft = (terms: string[], samples: string[]) => ({
    match_type: 'contains' as const, terms, tx_type: 'expense' as const, min_amount: null, max_amount: null,
    account_id: null, credit_card_id: null, category_id: 'c', tag_ids: [], origin: 'suggested' as const, samples,
  })
  const rules = [{ match_type: 'contains' as const, terms: ['Uber'] }]
  const drafts = [
    draft(['UBER'], ['UBER *TRIP']),              // mesmo termo
    draft(['UBER TRIP'], ['UBER *TRIP HELP']),     // regra existente já pega o exemplo
    draft(['UBER EATS'], ['UBER EATS PEDIDO']),    // idem no suggest; válido no refine
    draft(['IFOOD'], ['IFOOD *PEDIDO']),           // novo
  ]
  assertEquals(dropExistingDrafts(drafts, rules, 'suggest').map((d) => d.terms[0]), ['IFOOD'])
  assertEquals(dropExistingDrafts(drafts, rules, 'refine').map((d) => d.terms[0]), ['UBER TRIP', 'UBER EATS', 'IFOOD'])
})

Deno.test('parseSuggestions descarta termo que não aparece nos exemplos do grupo', () => {
  const cands: Candidate[] = [{ key: 'loja eletronicos', type: 'expense', count: 3, uncategorized: 0, category_id: 'c-transp', consistency: 1, samples: ['Loja de Eletrônicos'] }]
  const bad = JSON.stringify({ items: [{ index: 0, terms: ['LOJA ELETRONICOS'], match_type: 'contains', category: 1, skip: false, reason: '' }] })
  const good = JSON.stringify({ items: [{ index: 0, terms: ['LOJA ELETRONICOS', 'LOJA DE ELETRONICOS'], match_type: 'contains', category: 1, skip: false, reason: '' }] })
  // termo "limpo demais" cai fora e entra o trecho literal do exemplo
  assertEquals(parseSuggestions(bad, cands, categories)[0].terms, ['LOJA DE ELETRONICOS'])
  assertEquals(parseSuggestions(good, cands, categories)[0].terms, ['LOJA DE ELETRONICOS'])
})

Deno.test('literalTermFromSample pega o trecho literal entre as 2 primeiras palavras-chave', () => {
  assertEquals(literalTermFromSample('Loja de Eletrônicos 123'), 'LOJA DE ELETRONICOS')
  assertEquals(literalTermFromSample('Pagamento de Fatura'), 'PAGAMENTO DE FATURA')
  assertEquals(literalTermFromSample('UBER *TRIP HELP'), '')  // "*" quebra o trecho literal → sem plano B
  assertEquals(literalTermFromSample('Salário'), 'SALARIO')
  assertEquals(literalTermFromSample(''), '')
})

Deno.test('regra com termo equivalente (sem "de") conta como existente, respeitando o tipo', () => {
  assertEquals(termKey('LOJA ELETRONICOS'), termKey('Loja de Eletrônicos'))
  const draft = (terms: string[], tx: 'income' | 'expense') => ({
    match_type: 'contains' as const, terms, tx_type: tx, min_amount: null, max_amount: null,
    account_id: null, credit_card_id: null, category_id: 'c', tag_ids: [], origin: 'suggested' as const, samples: [terms[0]],
  })
  const rules = [
    { match_type: 'contains' as const, terms: ['LOJA ELETRONICOS'], tx_type: 'expense' as const },
    { match_type: 'contains' as const, terms: ['PAGAMENTO FATURA'], tx_type: 'expense' as const },
  ]
  const kept = dropExistingDrafts([
    draft(['LOJA DE ELETRONICOS'], 'expense'),
    draft(['PAGAMENTO DE FATURA'], 'expense'),
    draft(['PAGAMENTO DE FATURA'], 'income'),   // outro tipo: é outra regra
  ], rules, 'suggest')
  assertEquals(kept.map((d) => `${d.terms[0]}/${d.tx_type}`), ['PAGAMENTO DE FATURA/income'])
})
