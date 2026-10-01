import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { makeFakeSupabase } from './test-utils/fake-supabase.ts'
import { intakeCode, currentCodesForToken } from './streaming-share.ts'

const WORKSPACE_A = 'ws-a'
const WORKSPACE_B = 'ws-b'

function seedDb() {
  return {
    streaming_shares: [
      { workspace_id: WORKSPACE_A, inbound_slug: 'ab3f9k', share_token: 'tok-a', active: true },
      { workspace_id: WORKSPACE_B, inbound_slug: 'zz0000', share_token: 'tok-b', active: false },
    ] as any[],
    streaming_codes: [] as any[],
  }
}

Deno.test('intakeCode: grava no workspace certo quando o slug existe e está ativo', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)

  const result = await intakeCode(fake, { inboundSlug: 'ab3f9k', service: 'netflix', code: '123456', codeType: 'code', rawSubject: 'Seu código', fromAddress: 'info@netflix.com' })

  assertEquals(result, { ok: true })
  assertEquals(db.streaming_codes.length, 1)
  assertEquals(db.streaming_codes[0].workspace_id, WORKSPACE_A)
  assertEquals(db.streaming_codes[0].service, 'netflix')
  assertEquals(db.streaming_codes[0].code, '123456')
  assertEquals(db.streaming_codes[0].from_address, 'info@netflix.com')
})

Deno.test('intakeCode: ignora slug inexistente', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)

  const result = await intakeCode(fake, { inboundSlug: 'nao-existe', service: 'netflix', code: '1', codeType: 'code', rawSubject: null, fromAddress: null })

  assertEquals('error' in result, true)
  assertEquals(db.streaming_codes.length, 0)
})

Deno.test('intakeCode: ignora workspace pausado (active=false)', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)

  const result = await intakeCode(fake, { inboundSlug: 'zz0000', service: 'disney', code: '1', codeType: 'code', rawSubject: null, fromAddress: null })

  assertEquals('error' in result, true)
  assertEquals(db.streaming_codes.length, 0)
})

Deno.test('intakeCode: remetente não reconhecido (ex: confirmação do Gmail) grava como "other" com from_address', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)

  const result = await intakeCode(fake, {
    inboundSlug: 'ab3f9k', service: 'other', code: 'https://mail.google.com/mail/vf-xyz', codeType: 'link',
    rawSubject: 'Confirmação de encaminhamento do Gmail', fromAddress: 'forwarding-noreply@google.com',
  })

  assertEquals(result, { ok: true })
  assertEquals(db.streaming_codes[0].service, 'other')
  assertEquals(db.streaming_codes[0].from_address, 'forwarding-noreply@google.com')
})

Deno.test('currentCodesForToken: token errado devolve 404 genérico', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)

  const result = await currentCodesForToken(fake, 'token-que-nao-existe')

  assertEquals(result, { error: 'Link inválido ou expirado', status: 404 })
})

Deno.test('currentCodesForToken: workspace pausado também devolve 404 (mesmo com token certo)', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)

  const result = await currentCodesForToken(fake, 'tok-b')

  assertEquals(result, { error: 'Link inválido ou expirado', status: 404 })
})

Deno.test('currentCodesForToken: só devolve código recebido nos últimos 30min, 1 por serviço (o mais novo)', async () => {
  const db = seedDb()
  const now = Date.now()
  db.streaming_codes = [
    { workspace_id: WORKSPACE_A, service: 'netflix', code: 'OLD', code_type: 'code', received_at: new Date(now - 40 * 60 * 1000).toISOString() },
    { workspace_id: WORKSPACE_A, service: 'netflix', code: 'NEW', code_type: 'code', received_at: new Date(now - 2 * 60 * 1000).toISOString() },
    { workspace_id: WORKSPACE_A, service: 'disney', code: 'D1', code_type: 'code', received_at: new Date(now - 50 * 60 * 1000).toISOString() },
    { workspace_id: WORKSPACE_B, service: 'prime', code: 'OUTRO-WORKSPACE', code_type: 'code', received_at: new Date(now).toISOString() },
  ]
  const fake = makeFakeSupabase(db)

  const result = await currentCodesForToken(fake, 'tok-a')

  assertEquals('codes' in result, true)
  const codes = (result as { codes: any[] }).codes
  assertEquals(codes.length, 1)
  assertEquals(codes[0].code, 'NEW')
})

Deno.test('currentCodesForToken: nunca devolve service="other" (confirmação do Gmail etc.) pro amigo', async () => {
  const db = seedDb()
  const now = Date.now()
  db.streaming_codes = [
    { workspace_id: WORKSPACE_A, service: 'netflix', code: '123456', code_type: 'code', received_at: new Date(now - 1 * 60 * 1000).toISOString() },
    { workspace_id: WORKSPACE_A, service: 'other', code: 'https://mail.google.com/mail/vf-xyz', code_type: 'link', received_at: new Date(now).toISOString() },
  ]
  const fake = makeFakeSupabase(db)

  const result = await currentCodesForToken(fake, 'tok-a')

  assertEquals('codes' in result, true)
  const codes = (result as { codes: any[] }).codes
  assertEquals(codes.length, 1)
  assertEquals(codes[0].service, 'netflix')
})
