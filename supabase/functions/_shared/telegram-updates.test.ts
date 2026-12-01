import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { claimTelegramUpdate, isAffirmative, isNegative } from './telegram-updates.ts'

// Banco falso: chave primária em memória, como a tabela real.
function fakeSupabase(failWith?: { code: string; message: string }) {
  const ids = new Set<number>()
  const deletes: string[] = []
  return {
    ids, deletes,
    from: (_table: string) => ({
      insert: async ({ update_id }: { update_id: number }) => {
        if (failWith) return { error: failWith }
        if (ids.has(update_id)) return { error: { code: '23505', message: 'duplicate key' } }
        ids.add(update_id)
        return { error: null }
      },
      delete: () => ({ lt: async (_col: string, cutoff: string) => { deletes.push(cutoff); return { error: null } } }),
    }),
  }
}

Deno.test('reenvio do Telegram (mesmo update_id) é ignorado', async () => {
  const db = fakeSupabase()
  assertEquals(await claimTelegramUpdate(db, 1001), true)
  assertEquals(await claimTelegramUpdate(db, 1001), false)
  assertEquals(await claimTelegramUpdate(db, 1001), false)
  assertEquals(await claimTelegramUpdate(db, 1002), true)
})

Deno.test('update sem id ou erro de banco não bloqueia a mensagem', async () => {
  assertEquals(await claimTelegramUpdate(fakeSupabase(), undefined), true)
  assertEquals(await claimTelegramUpdate(fakeSupabase({ code: '42P01', message: 'relation does not exist' }), 7), true)
})

Deno.test('limpeza ocasional a cada 50 updates', async () => {
  const db = fakeSupabase()
  await claimTelegramUpdate(db, 49)
  assertEquals(db.deletes.length, 0)
  await claimTelegramUpdate(db, 50)
  assertEquals(db.deletes.length, 1)
})

Deno.test('confirmação por texto aceita variações e erro de digitação', () => {
  for (const t of ['sim', 'Sim.', 'Pod lançar.', 'pode lançar', 'Pode', 'ok!', 'confirmo', 'manda ver', 'blz 👍']) {
    assertEquals(isAffirmative(t), true, t)
  }
  for (const t of ['pode lançar no nubank em vez do cartão', 'quanto gastei?', 'sim, mas muda a categoria']) {
    assertEquals(isAffirmative(t), false, t)
  }
  assertEquals(isNegative('Não.'), true)
  assertEquals(isNegative('deixa pra lá'), true)
  assertEquals(isNegative('não sei'), false)
})
