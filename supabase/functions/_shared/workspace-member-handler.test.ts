// Rodar: deno test --allow-read --allow-env --allow-net supabase/functions/_shared/workspace-member-handler.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { corsHeaders, jsonResponse, resolveWorkspaceMember, workspaceMemberHandler } from './workspace-member-handler.ts'

// deno-lint-ignore no-explicit-any
type Any = any

// Client falso: getUser pelo token e workspace_members pelo par (workspace, usuário).
function fakeClient(opts: { users?: Record<string, string>; members?: Array<[string, string]> } = {}) {
  const users = opts.users ?? { 'tok-ok': 'user-1' }
  const members = opts.members ?? [['ws-1', 'user-1']]
  return {
    auth: {
      getUser: (token: string) => Promise.resolve(
        users[token]
          ? { data: { user: { id: users[token] } }, error: null }
          : { data: { user: null }, error: { message: 'invalid token' } },
      ),
    },
    from: (_table: string) => {
      const filters: Record<string, string> = {}
      const q = {
        select: () => q,
        eq: (col: string, val: string) => { filters[col] = val; return q },
        maybeSingle: () => Promise.resolve({
          data: members.some(([ws, u]) => ws === filters.workspace_id && u === filters.user_id) ? { user_id: filters.user_id } : null,
        }),
      }
      return q
    },
  } as Any
}

const post = (body: unknown, token?: string) => new Request('http://x/fn', {
  method: 'POST',
  headers: token ? { Authorization: `Bearer ${token}` } : {},
  body: JSON.stringify(body),
})

Deno.test('jsonResponse: JSON com CORS e status', async () => {
  const res = jsonResponse({ ok: true }, 201)
  assertEquals(res.status, 201)
  assertEquals(res.headers.get('Content-Type'), 'application/json')
  assertEquals(res.headers.get('Access-Control-Allow-Origin'), corsHeaders['Access-Control-Allow-Origin'])
  assertEquals(await res.json(), { ok: true })
})

Deno.test('resolveWorkspaceMember: sem token ou token inválido → 401', async () => {
  for (const token of [undefined, 'tok-ruim']) {
    const res = await resolveWorkspaceMember(post({ workspaceId: 'ws-1' }, token), fakeClient()) as Response
    assertEquals(res.status, 401)
    assertEquals(await res.json(), { error: 'Não autorizado' })
  }
})

Deno.test('resolveWorkspaceMember: sem workspaceId (ou corpo inválido) → 400', async () => {
  const semCampo = await resolveWorkspaceMember(post({}, 'tok-ok'), fakeClient()) as Response
  assertEquals(semCampo.status, 400)
  const corpoRuim = new Request('http://x', { method: 'POST', headers: { Authorization: 'Bearer tok-ok' }, body: 'não é json' })
  const res = await resolveWorkspaceMember(corpoRuim, fakeClient()) as Response
  assertEquals(res.status, 400)
  assertEquals(await res.json(), { error: 'workspaceId é obrigatório' })
})

Deno.test('resolveWorkspaceMember: não membro → 403', async () => {
  const res = await resolveWorkspaceMember(post({ workspaceId: 'ws-2' }, 'tok-ok'), fakeClient()) as Response
  assertEquals(res.status, 403)
  assertEquals(await res.json(), { error: 'Acesso negado a esse workspace' })
})

Deno.test('resolveWorkspaceMember: membro → contexto com corpo, usuário e workspaceId em texto', async () => {
  const ctx = await resolveWorkspaceMember(post({ workspaceId: 'ws-1', name: 'Viagem' }, 'tok-ok'), fakeClient())
  if (ctx instanceof Response) throw new Error('esperava contexto')
  assertEquals(ctx.workspaceId, 'ws-1')
  assertEquals(ctx.user.id, 'user-1')
  assertEquals(ctx.body.name, 'Viagem')
})

Deno.test('workspaceMemberHandler: OPTIONS responde CORS sem chamar o handler', async () => {
  let called = false
  const handle = workspaceMemberHandler('fn', () => { called = true; return Promise.resolve(new Response()) }, () => fakeClient())
  const res = await handle(new Request('http://x', { method: 'OPTIONS' }))
  assertEquals(res.status, 200)
  assertEquals(await res.text(), 'ok')
  assertEquals(called, false)
})

Deno.test('workspaceMemberHandler: repassa o erro de acesso e chama o handler só para membro', async () => {
  const seen: string[] = []
  const handle = workspaceMemberHandler('fn', (ctx) => {
    seen.push(ctx.workspaceId)
    return Promise.resolve(jsonResponse({ ok: ctx.body.name }))
  }, () => fakeClient())
  assertEquals((await handle(post({ workspaceId: 'ws-2' }, 'tok-ok'))).status, 403)
  const ok = await handle(post({ workspaceId: 'ws-1', name: 'x' }, 'tok-ok'))
  assertEquals(await ok.json(), { ok: 'x' })
  assertEquals(seen, ['ws-1'])
})

Deno.test('workspaceMemberHandler: erro inesperado vira 500 com a mensagem', async () => {
  const originalError = console.error
  console.error = () => {}
  try {
    const falha = workspaceMemberHandler('fn', () => { throw new Error('quebrou') }, () => fakeClient())
    const res = await falha(post({ workspaceId: 'ws-1' }, 'tok-ok'))
    assertEquals(res.status, 500)
    assertEquals(await res.json(), { error: 'quebrou' })

    const naoErro = workspaceMemberHandler('fn', () => Promise.reject('texto'), () => fakeClient())
    assertEquals(await (await naoErro(post({ workspaceId: 'ws-1' }, 'tok-ok'))).json(), { error: 'Erro interno' })
  } finally {
    console.error = originalError
  }
})
