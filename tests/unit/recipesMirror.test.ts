// Rodar: deno test --allow-read tests/unit/recipesMirror.test.ts
// recipes.ts existe em dois lugares (edge functions e app web, sem bundle
// compartilhado). Este teste falha se alguém mudar um e esquecer o outro.
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'

Deno.test('src/utils/recipes.ts é idêntico a supabase/functions/_shared/recipes.ts', async () => {
  const root = new URL('../../', import.meta.url)
  const front = await Deno.readTextFile(new URL('src/utils/recipes.ts', root))
  const back = await Deno.readTextFile(new URL('supabase/functions/_shared/recipes.ts', root))
  assertEquals(front === back, true, 'Copie supabase/functions/_shared/recipes.ts para src/utils/recipes.ts (ou o contrário).')
})
