// Rodar: deno test supabase/functions/_shared/cato-memory.test.ts

import { assert, assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { buildMemoryContext, buildMemoryExecutors, clampImportance, likePattern, MEMORY_MAX_LENGTH, normalizeMemoryContent } from './cato-memory.ts'
import { makeFakeSupabase } from './test-utils/fake-supabase.ts'

const WS_A = 'workspace-a'
const WS_B = 'workspace-b'

function seed() {
  return {
    memories: [
      { id: 'm1', workspace_id: WS_A, content: 'A família é vegetariana.', importance: 4 },
      { id: 'm2', workspace_id: WS_A, content: 'A Ana faz aniversário em 12/03.', importance: 3 },
      { id: 'm3', workspace_id: WS_A, content: 'O João faz aniversário em 05/08.', importance: 3 },
      { id: 'm4', workspace_id: WS_B, content: 'Outro espaço: prefere pagar à vista.', importance: 3 },
    ] as Record<string, unknown>[],
  }
}

Deno.test('normaliza texto e importância', () => {
  assertEquals(normalizeMemoryContent('  A   família\n é vegetariana. '), 'A família é vegetariana.')
  assertEquals(normalizeMemoryContent(42), '')
  assertEquals(clampImportance(undefined), 3)
  assertEquals(clampImportance('9'), 5)
  assertEquals(clampImportance(0), 1)
  assertEquals(clampImportance(2.6), 3)
})

Deno.test('likePattern escapa curingas', () => {
  assertEquals(likePattern('50%_off'), '%50\\%\\_off%')
})

Deno.test('save_memory grava no espaço com origem e usuário', async () => {
  const db = seed()
  const exec = buildMemoryExecutors(makeFakeSupabase(db), WS_A, { userId: 'user-1', source: 'mcp' })
  const result = await exec.save_memory({ content: '  Juntando pra trocar de carro em 2027. ', importance: 5 })
  assertEquals(result, { saved: true, content: 'Juntando pra trocar de carro em 2027.' })
  const row = db.memories.at(-1)!
  assertEquals(row.workspace_id, WS_A)
  assertEquals(row.importance, 5)
  assertEquals(row.source, 'mcp')
  assertEquals(row.created_by, 'user-1')
})

Deno.test('save_memory recusa vazio e texto longo', async () => {
  const db = seed()
  const exec = buildMemoryExecutors(makeFakeSupabase(db), WS_A)
  assert('error' in await exec.save_memory({ content: '   ' }))
  assert('error' in await exec.save_memory({ content: 'x'.repeat(MEMORY_MAX_LENGTH + 1) }))
  assertEquals(db.memories.length, 4)
})

Deno.test('save_memory: duplicata (23505) não é erro', async () => {
  const duplicate = { from: () => ({ insert: async () => ({ error: { code: '23505', message: 'duplicate key' } }) }) }
  const result = await buildMemoryExecutors(duplicate, WS_A).save_memory({ content: 'A família é vegetariana.' })
  assertEquals(result, { saved: false, message: 'Essa memória já estava guardada.' })
})

Deno.test('forget_memory apaga uma, pede escolha quando ambíguo e não toca outro espaço', async () => {
  const db = seed()
  const exec = buildMemoryExecutors(makeFakeSupabase(db), WS_A)

  const ambiguous = await exec.forget_memory({ search: 'aniversário' })
  const options = String(ambiguous.error ?? '')
  assert(options.includes('Ana') && options.includes('João'))
  assertEquals(db.memories.length, 4)

  assert('error' in await exec.forget_memory({ search: 'pagar à vista' })) // é do espaço B
  assertEquals(db.memories.length, 4)

  assertEquals(await exec.forget_memory({ search: 'VEGETARIANA' }), { deleted: true, content: 'A família é vegetariana.' })
  assertEquals(db.memories.map((m) => m.id), ['m2', 'm3', 'm4'])
})

Deno.test('contexto lista as memórias do espaço', async () => {
  const text = await buildMemoryContext(makeFakeSupabase(seed()), WS_A)
  assert(text.includes('- A família é vegetariana.'))
  assert(!text.includes('Outro espaço'))
  assert((await buildMemoryContext(makeFakeSupabase({ memories: [] }), WS_A)).includes('nenhuma guardada'))
})
