// Rodar: npm test (cloudflare-proxy)
import assert from 'node:assert/strict'
import { buildForwardRequest, buildTarget, handle, isAllowedPath, isValidHost } from '../src/index'

const HOST = 'abcdefgh.supabase.co'
const env = { SUPABASE_HOST: HOST }
let failed = 0
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn()
    console.log(`ok   ${name}`)
  } catch (err) {
    failed++
    console.error(`FAIL ${name}\n     ${err instanceof Error ? err.message : err}`)
  }
}

await test('isAllowedPath: APIs do Supabase passam, o resto não', () => {
  for (const p of ['/auth/v1/token', '/rest/v1/transactions', '/storage/v1/object/sign/x', '/functions/v1/chat', '/realtime/v1/websocket', '/rest/v1']) {
    assert.equal(isAllowedPath(p), true, p)
  }
  for (const p of ['/', '/admin', '/rest/v10/x', '/auth', '/pg/tables', '/rest/v1evil']) {
    assert.equal(isAllowedPath(p), false, p)
  }
})

await test('isValidHost: só *.supabase.co', () => {
  assert.equal(isValidHost(HOST), true)
  assert.equal(isValidHost('evil.com'), false)
  assert.equal(isValidHost('abc.supabase.co.evil.com'), false)
  assert.equal(isValidHost(''), false)
  assert.equal(isValidHost(undefined), false)
})

await test('buildTarget mantém caminho e query, troca só o host', () => {
  assert.equal(buildTarget('https://api-domus.fwahl.me/rest/v1/t?select=a,b&x=1', HOST), `https://${HOST}/rest/v1/t?select=a,b&x=1`)
})

await test('buildForwardRequest repassa método, cabeçalhos e corpo e põe o IP real', async () => {
  const req = new Request('https://api-domus.fwahl.me/rest/v1/t', {
    method: 'POST',
    headers: { authorization: 'Bearer jwt', apikey: 'k', 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9' },
    body: JSON.stringify({ a: 1 }),
  })
  const out = buildForwardRequest(req, HOST)
  assert.equal(out.url, `https://${HOST}/rest/v1/t`)
  assert.equal(out.method, 'POST')
  assert.equal(out.headers.get('authorization'), 'Bearer jwt')
  assert.equal(out.headers.get('apikey'), 'k')
  assert.equal(out.headers.get('x-forwarded-for'), '203.0.113.9')
  assert.equal(out.redirect, 'manual')
  assert.deepEqual(await out.json(), { a: 1 })
})

await test('GET não leva corpo; sem cf-connecting-ip não inventa IP', () => {
  const out = buildForwardRequest(new Request('https://api-domus.fwahl.me/auth/v1/health'), HOST)
  assert.equal(out.method, 'GET')
  assert.equal(out.body, null)
  assert.equal(out.headers.get('x-forwarded-for'), null)
})

await test('upgrade de WebSocket preserva o cabeçalho e a resposta volta intacta (sem reembrulhar)', async () => {
  const upstream = new Response(null, { status: 200 })
  let seen: Request | undefined
  const res = await handle(
    new Request('https://api-domus.fwahl.me/realtime/v1/websocket?apikey=k', { headers: { upgrade: 'websocket', connection: 'Upgrade' } }),
    env,
    async (r) => { seen = r as Request; return upstream },
  )
  assert.equal(res, upstream)
  assert.equal(seen?.headers.get('upgrade'), 'websocket')
})

await test('caminho fora da lista dá 404 e nem chama o Supabase', async () => {
  let called = false
  const res = await handle(new Request('https://api-domus.fwahl.me/admin'), env, async () => { called = true; return new Response('x') })
  assert.equal(res.status, 404)
  assert.equal(called, false)
})

await test('/__health responde sem chamar o Supabase', async () => {
  let called = false
  const res = await handle(new Request('https://api-domus.fwahl.me/__health'), env, async () => { called = true; return new Response('x') })
  assert.equal(res.status, 200)
  assert.equal(called, false)
})

await test('host mal configurado dá 500 e não repassa', async () => {
  let called = false
  const res = await handle(new Request('https://api-domus.fwahl.me/rest/v1/t'), { SUPABASE_HOST: 'evil.com' }, async () => { called = true; return new Response('x') })
  assert.equal(res.status, 500)
  assert.equal(called, false)
})

await test('falha no Supabase vira 502 em JSON', async () => {
  const res = await handle(new Request('https://api-domus.fwahl.me/rest/v1/t'), env, async () => { throw new Error('boom') })
  assert.equal(res.status, 502)
  assert.deepEqual(await res.json(), { error: 'bad_gateway' })
})

await test('status e corpo do Supabase passam sem alteração (ex.: 401, 204)', async () => {
  const res = await handle(new Request('https://api-domus.fwahl.me/rest/v1/t'), env, async () => new Response('{"message":"No API key found"}', { status: 401 }))
  assert.equal(res.status, 401)
  assert.equal(await res.text(), '{"message":"No API key found"}')
})

if (failed) {
  console.error(`\n${failed} teste(s) falharam`)
  process.exit(1)
}
console.log('\ntodos os testes passaram')
