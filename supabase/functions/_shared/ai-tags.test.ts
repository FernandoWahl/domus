// Rodar: deno test supabase/functions/_shared/ai-tags.test.ts

import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { sanitizeTagName } from './ai-tags.ts'

Deno.test('sanitizeTagName mantém letras acentuadas', () => {
  assertEquals(sanitizeTagName('Alimentação'), 'alimentação')
  assertEquals(sanitizeTagName('Saúde'), 'saúde')
  assertEquals(sanitizeTagName('Educação'), 'educação')
  assertEquals(sanitizeTagName('Combustível'), 'combustível')
})

Deno.test('sanitizeTagName troca espaço por hífen e limpa pontuação', () => {
  assertEquals(sanitizeTagName('  São Paulo  '), 'são-paulo')
  assertEquals(sanitizeTagName('Viagem 2026!'), 'viagem-2026')
  assertEquals(sanitizeTagName('casa -- reforma'), 'casa-reforma')
  assertEquals(sanitizeTagName('-pet-'), 'pet')
})

Deno.test('sanitizeTagName unifica acento decomposto (NFD) com composto (NFC)', () => {
  // "ç" digitado como "c" + cedilha combinante tem que virar o mesmo "ç".
  assertEquals(sanitizeTagName('Alimentação'), 'alimentação')
})

Deno.test('sanitizeTagName devolve vazio quando não sobra nada', () => {
  assertEquals(sanitizeTagName('!!!'), '')
  assertEquals(sanitizeTagName('   '), '')
})
