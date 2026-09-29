// Testes de regressão pra tenant-guard.ts (auditoria de segurança
// 14/09/2026 — F-05, F-06, F-07 em manage-members/index.ts).
//
// Rodar: deno test supabase/functions/_shared/tenant-guard.test.ts

import { assert, assertEquals, assertThrows } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { getWorkspaceMember, assertRoleNotOwner, memberManagementError, sanitizeAuthUser } from './tenant-guard.ts'
import { makeFakeSupabase } from './test-utils/fake-supabase.ts'

const WORKSPACE_A = 'workspace-a'
const WORKSPACE_B = 'workspace-b'

// ---- F-05: ban/unban não confirmavam que o alvo pertence ao workspace ----
// getWorkspaceMember é o helper usado pra checar o ALVO antes de banir.

Deno.test('F-05 getWorkspaceMember retorna null pra usuário de outro workspace (bloqueia ban cross-tenant)', async () => {
  const fake = makeFakeSupabase({
    workspace_members: [{ workspace_id: WORKSPACE_B, user_id: 'user-b', role: 'member' }],
  })
  const result = await getWorkspaceMember(fake, WORKSPACE_A, 'user-b')
  assertEquals(result, null)
})

Deno.test('F-05 getWorkspaceMember retorna a membership quando o alvo pertence ao workspace informado', async () => {
  const fake = makeFakeSupabase({
    workspace_members: [{ workspace_id: WORKSPACE_A, user_id: 'user-a', role: 'member' }],
  })
  const result = await getWorkspaceMember(fake, WORKSPACE_A, 'user-a')
  assertEquals(result?.role, 'member')
})

// ---- F-06: invite aceitava role='owner' sem whitelist ----

Deno.test('F-06 assertRoleNotOwner rejeita role owner', () => {
  assertThrows(() => assertRoleNotOwner('owner'))
})

Deno.test('F-06 assertRoleNotOwner aceita member/admin', () => {
  assertRoleNotOwner('member')
  assertRoleNotOwner('admin')
  assertRoleNotOwner(undefined)
})

// ---- F-07: list espalhava o objeto de auth inteiro ----

Deno.test('F-07 sanitizeAuthUser expõe só os campos que a UI usa', () => {
  const authUser = {
    id: 'user-a',
    email: 'a@example.com',
    banned_until: null,
    identities: [{ provider: 'email', access_token: 'segredo' }],
    app_metadata: { some: 'thing' },
    user_metadata: { other: 'thing' },
    confirmation_sent_at: '2026-01-01',
  }
  const sanitized = sanitizeAuthUser(authUser, 'user-a')
  assertEquals(sanitized, { id: 'user-a', email: 'a@example.com', banned_until: null })
  assertEquals('identities' in sanitized, false)
  assertEquals('app_metadata' in sanitized, false)
  assertEquals('user_metadata' in sanitized, false)
})

Deno.test('F-07 sanitizeAuthUser usa fallbackUserId quando não acha o auth user', () => {
  const sanitized = sanitizeAuthUser(undefined, 'user-x')
  assertEquals(sanitized.id, 'user-x')
})

Deno.test('memberManagementError: quem gerencia quem', () => {
  // dono gerencia todos, menos a si mesmo como dono
  assertEquals(memberManagementError('owner', 'admin', 'member'), null)
  assertEquals(memberManagementError('owner', 'member', 'admin'), null)
  assert(memberManagementError('owner', 'owner')?.includes('transfira'))
  // admin: só membro e visualizador
  assertEquals(memberManagementError('admin', 'member', 'viewer'), null)
  assertEquals(memberManagementError('admin', 'viewer'), null)
  assert(memberManagementError('admin', 'admin')?.includes('proprietário'))
  assert(memberManagementError('admin', 'member', 'admin')?.includes('administrador'))
  assert(memberManagementError('admin', null, 'admin')?.includes('administrador'))
  // membro/visualizador não gerenciam
  assertEquals(memberManagementError('member', 'viewer'), 'Sem permissão para esta ação')
  assertEquals(memberManagementError('viewer', 'viewer'), 'Sem permissão para esta ação')
  assert(memberManagementError('owner', 'member', 'owner')?.includes('proprietário'))
})
