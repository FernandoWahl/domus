import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getWorkspaceAi } from '../_shared/ai-client.ts'
import { buildCommitHandlers, buildStaticContext, buildToolDefinitions, buildToolExecutors } from '../_shared/cato-core.ts'
import { canWriteFinance, commitHandlersForRole, executorsForRole, memberRole, toolsForRole } from '../_shared/cato-roles.ts'
import {
  bearerToken,
  buildMcpTools,
  callTool,
  handleJsonRpc,
  hashToken,
  PARSE_ERROR,
  unauthorizedError,
  type ToolDeps,
} from '../_shared/mcp-server.ts'

// Servidor MCP do Domus — ver _shared/mcp-server.ts (protocolo e mapeamento)
// e docs/11-mcp.md.
//
// Autenticação própria (verify_jwt = false no config.toml): token pessoal
// "domus_mcp_…" gerado em Configurações › Integrações. touch_mcp_token
// (service_role) valida o hash, confere que o usuário ainda é membro do
// espaço e devolve o escopo — a partir daí tudo roda como o Cato: client
// SERVICE_ROLE_KEY + filtro por workspaceId em cada executor/commit handler.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json', ...extra } })

// Duas versões da lista: completa e a do Visualizador (_shared/cato-roles.ts).
const FULL = buildMcpTools(buildToolDefinitions())
const VIEWER = buildMcpTools(toolsForRole(buildToolDefinitions(), 'viewer'))

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  // Stateless: sem stream SSE (GET) nem encerramento de sessão (DELETE).
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { ...corsHeaders, Allow: 'POST, OPTIONS' } })

  const unauthorized = (message: string) =>
    json(unauthorizedError(message), 401, { 'WWW-Authenticate': 'Bearer realm="domus-mcp"' })

  try {
    const token = bearerToken(req.headers.get('Authorization'))
    if (!token) return unauthorized('Envie o token do Domus em Authorization: Bearer domus_mcp_…')

    const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
    const { data: scope, error: scopeError } = await supabase.rpc('touch_mcp_token', { p_token_hash: await hashToken(token) })
    if (scopeError) throw scopeError
    const row = Array.isArray(scope) ? scope[0] : scope
    if (!row?.workspace_id) return unauthorized('Token inválido, revogado ou sem acesso ao espaço.')
    const workspaceId: string = row.workspace_id
    const userId: string = row.user_id
    const role = await memberRole(supabase, workspaceId, userId)
    if (!role) return unauthorized('Token sem acesso ao espaço.')
    const { tools, routes } = canWriteFinance(role) ? FULL : VIEWER

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return json(PARSE_ERROR, 400)
    }

    // Executores/commit handlers só na primeira tools/call (initialize e
    // tools/list não precisam de IA nem do contexto).
    let deps: ToolDeps | null = null
    const getDeps = async (): Promise<ToolDeps> => {
      if (deps) return deps
      const ai = await getWorkspaceAi(workspaceId)
      deps = {
        executors: executorsForRole(buildToolExecutors(supabase, workspaceId, ai, { userId, source: 'mcp' }), role),
        commitHandlers: commitHandlersForRole(buildCommitHandlers(supabase, workspaceId, userId, 'mcp'), role),
        overview: async () => {
          const { data: ws } = await supabase.from('workspaces').select('name, financial_goals').eq('id', workspaceId).single()
          const context = await buildStaticContext(supabase, workspaceId, ws?.financial_goals ?? null)
          const papel = { owner: 'Proprietário', admin: 'Administrador', member: 'Membro', viewer: 'Visualizador (consulta finanças; grava só casa e memória)' }[role]
          return `Espaço: ${ws?.name ?? '—'}\nSeu papel: ${papel}\n${context}`
        },
      }
      return deps
    }

    const response = await handleJsonRpc(body, {
      tools,
      callTool: async (name, args) => {
        const result = await callTool(name, args, routes, await getDeps())
        if (result.isError) console.warn(`[mcp] ${name} → erro: ${result.content[0]?.text}`)
        return result
      },
    })

    if (response === null) return new Response(null, { status: 202, headers: corsHeaders })
    return json(response)
  } catch (err) {
    console.error('Erro em mcp:', err)
    return json({ jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Erro interno do servidor MCP do Domus.' } }, 500)
  }
})
