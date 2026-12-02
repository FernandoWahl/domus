// Começo comum das edge functions chamadas pelo app por um membro do espaço
// (sugestões e categorização por IA): CORS, usuário pelo Bearer, corpo JSON
// com workspaceId, checagem de workspace_members e erro inesperado em 500.
//
// Segurança: client com SERVICE_ROLE_KEY (ignora RLS), então quem garante o
// acesso é a checagem manual de membro feita aqui, antes do handler.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient, type SupabaseClient, type User } from 'https://esm.sh/@supabase/supabase-js@2'

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

export const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

export type WorkspaceMemberContext = {
  supabase: SupabaseClient
  user: User
  workspaceId: string
  // deno-lint-ignore no-explicit-any
  body: Record<string, any>
}

type Handler = (ctx: WorkspaceMemberContext) => Promise<Response>

// Resolve o membro a partir da requisição. Devolve o contexto ou a resposta
// de erro pronta (401 sem usuário, 400 sem workspaceId, 403 se não é membro).
export async function resolveWorkspaceMember(req: Request, supabase: SupabaseClient): Promise<WorkspaceMemberContext | Response> {
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
  const { data: { user }, error: authError } = await supabase.auth.getUser(token)
  if (authError || !user) return jsonResponse({ error: 'Não autorizado' }, 401)

  const body = await req.json().catch(() => ({}))
  const workspaceId = body.workspaceId?.toString()
  if (!workspaceId) return jsonResponse({ error: 'workspaceId é obrigatório' }, 400)

  const { data: membership } = await supabase
    .from('workspace_members')
    .select('user_id')
    .eq('workspace_id', workspaceId)
    .eq('user_id', user.id)
    .maybeSingle()
  if (!membership) return jsonResponse({ error: 'Acesso negado a esse workspace' }, 403)

  return { supabase, user, workspaceId, body }
}

// Handler HTTP sem o serve(), para testar sem abrir porta. O client é criado
// por requisição (service role); o teste injeta um falso.
export function workspaceMemberHandler(
  name: string,
  handler: Handler,
  makeClient: () => SupabaseClient = () => createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  ),
) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

    try {
      const ctx = await resolveWorkspaceMember(req, makeClient())
      if (ctx instanceof Response) return ctx
      return await handler(ctx)
    } catch (err) {
      console.error(`Erro em ${name}:`, err)
      return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
    }
  }
}

export function serveWorkspaceMember(name: string, handler: Handler) {
  serve(workspaceMemberHandler(name, handler))
}
