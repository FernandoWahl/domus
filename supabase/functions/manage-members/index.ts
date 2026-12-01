import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getWorkspaceMember, assertRoleNotOwner, sanitizeAuthUser, memberManagementError } from '../_shared/tenant-guard.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    const authHeader = req.headers.get('Authorization')!
    const token = authHeader.replace('Bearer ', '')
    
    // Verificar usuário logado
    const { data: { user }, error: authError } = await supabaseClient.auth.getUser(token)
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Não autorizado' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const { action, workspace_id, email, role, user_id, hours } = await req.json()

    // Ação especial: remove - permite auto-remoção
    if (action === 'remove') {
      const isRemovingSelf = user_id === user.id;
      const target = await getWorkspaceMember(supabaseClient, workspace_id, user_id)
      if (!target) {
        return new Response(JSON.stringify({ error: 'Usuário não pertence a este workspace' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }
      if (target.role === 'owner') {
        return new Response(JSON.stringify({ error: 'O proprietário não sai do espaço — transfira a propriedade antes' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      if (!isRemovingSelf) {
        // Remover outra pessoa: owner remove qualquer um; admin só membro/visualizador.
        const caller = await getWorkspaceMember(supabaseClient, workspace_id, user.id)
        const denied = memberManagementError(caller?.role, target.role)
        if (denied) {
          return new Response(JSON.stringify({ error: denied }), {
            status: 403,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          })
        }
      }

      // Remover membro do workspace
      const { error } = await supabaseClient
        .from('workspace_members')
        .delete()
        .eq('workspace_id', workspace_id)
        .eq('user_id', user_id)

      if (error) throw error

      return new Response(JSON.stringify({ success: true, message: 'Membro removido do workspace' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Precisa ser membro do workspace pra qualquer ação daqui pra baixo.
    const { data: memberData } = await supabaseClient
      .from('workspace_members')
      .select('role')
      .eq('workspace_id', workspace_id)
      .eq('user_id', user.id)
      .single()

    if (!memberData) {
      return new Response(JSON.stringify({ error: 'Sem permissão para esta ação' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // 'list' é a única fonte de members/joined_at no client (RLS de
    // workspace_members só deixa cada um ver a própria linha) — todo membro
    // do workspace precisa dela pra: ver os colegas, e o frontend descobrir
    // a própria role (currentUserRole em Members.vue, usado até pra decidir
    // se mostra o FAB "Sair do Espaço"). member/viewer também podem chamar.
    // invite/update_role/ban/unban continuam exigindo owner/admin.
    if (action !== 'list' && !['owner', 'admin'].includes(memberData.role)) {
      return new Response(JSON.stringify({ error: 'Sem permissão para esta ação' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const admin = supabaseClient.auth.admin

    if (action === 'list') {
      // Buscar membros do workspace (role/joined_at incluídos — Members.vue
      // usava um SELECT direto na tabela pra pegar isso, mas a RLS de
      // workspace_members só deixa cada usuário ver a PRÓPRIA linha, então
      // a lista de membros nunca mostrava ninguém além de quem tava logado.
      // Agora essa é a ÚNICA fonte da lista de membros no client.)
      const { data: members } = await supabaseClient
        .from('workspace_members')
        .select('id, user_id, role, joined_at')
        .eq('workspace_id', workspace_id)
        .order('role', { ascending: true })

      if (!members?.length) {
        return new Response(JSON.stringify({ users: [] }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      // Buscar dados de auth para cada membro
      const userIds = members.map(m => m.user_id)
      const { data: authUsers } = await admin.listUsers({
        page: 1,
        perPage: 1000
      })
      const authById = new Map((authUsers.users || []).map(u => [u.id, u]))

      // Combina dado de auth (email, banned_until) com role/joined_at da
      // membership — só os campos que a UI usa (ver Members.vue), nunca o
      // objeto de auth inteiro (identities/app_metadata/tokens).
      const users = members.map(m => ({
        ...sanitizeAuthUser(authById.get(m.user_id), m.user_id),
        membership_id: m.id,
        role: m.role,
        joined_at: m.joined_at,
      }))

      return new Response(JSON.stringify({ users }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    if (action === 'invite') {
      const denied = memberManagementError(memberData.role, null, role)
      if (denied) {
        return new Response(JSON.stringify({ error: denied }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }
      try {
        assertRoleNotOwner(role)
      } catch (e: any) {
        return new Response(JSON.stringify({ error: e.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      // Verificar se usuário já existe
      const { data: existingUser } = await supabaseClient
        .from('profiles')
        .select('id')
        .eq('email', email)
        .single()

      if (existingUser) {
        // Verificar se já é membro
        const { data: existingMember } = await supabaseClient
          .from('workspace_members')
          .select('id')
          .eq('workspace_id', workspace_id)
          .eq('user_id', existingUser.id)
          .single()

        if (existingMember) {
          return new Response(JSON.stringify({ error: 'Usuário já é membro do workspace' }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          })
        }

        // Adicionar ao workspace
        await supabaseClient
          .from('workspace_members')
          .insert({
            workspace_id,
            user_id: existingUser.id,
            role
          })

        return new Response(JSON.stringify({ success: true, message: 'Membro adicionado' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      } else {
        // Convidar novo usuário
        // Com o cadastro fechado (app_settings.signups_enabled = false), o hook
        // Before User Created só deixa passar e-mail que está em signup_invites.
        // O hook apaga a linha ao usar; aqui ela é limpa de novo no finally.
        const invitedEmail = String(email).trim().toLowerCase()
        const { error: allowError } = await supabaseClient.from('signup_invites')
          .upsert({ email: invitedEmail, workspace_id, invited_by: user.id }, { onConflict: 'email' })
        if (allowError) console.error('signup_invites upsert error:', allowError)

        try {
          const { data: inviteData, error: inviteError } = await admin.inviteUserByEmail(email, {
            redirectTo: `${req.headers.get('origin')}/invite?workspace=${workspace_id}&role=${role}`
          })

          if (inviteError) {
            console.error('Invite error:', inviteError)
            throw inviteError
          }

          // Adicionar ao workspace imediatamente após criar o usuário
          if (inviteData.user) {
            const { error: memberError } = await supabaseClient
              .from('workspace_members')
              .insert({
                workspace_id,
                user_id: inviteData.user.id,
                role
              })

            if (memberError) {
              console.error('Member insert error:', memberError)
              // Não falhar o convite se houver erro ao adicionar ao workspace
              // O usuário pode ser adicionado manualmente depois
            }
          }

          return new Response(JSON.stringify({ success: true, message: 'Convite enviado' }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          })
        } catch (error) {
          console.error('Full error:', error)
          throw error
        } finally {
          await supabaseClient.from('signup_invites').delete().eq('email', invitedEmail)
        }
      }
    }

    if (action === 'update_role') {
      // BUG CONHECIDO CORRIGIDO: updateMemberRole() em Members.vue fazia
      // UPDATE direto em workspace_members pelo client — mas a RLS dessa
      // tabela exige service_role pra UPDATE, então a troca sempre falhava
      // silenciosamente (PATCH retornava 204 com 0 linhas afetadas). A
      // checagem de permissão owner/admin já acontece acima, antes de
      // chegar aqui — só falta a ação em si, rodando com service_role.
      try {
        assertRoleNotOwner(role)
      } catch (e: any) {
        return new Response(JSON.stringify({ error: e.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      const targetMember = await getWorkspaceMember(supabaseClient, workspace_id, user_id)

      if (!targetMember) {
        return new Response(JSON.stringify({ error: 'Usuário não pertence a este workspace' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }
      if (!['admin', 'member', 'viewer'].includes(role)) {
        return new Response(JSON.stringify({ error: 'Papel inválido' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }
      const roleDenied = memberManagementError(memberData.role, targetMember.role, role)
      if (roleDenied) {
        return new Response(JSON.stringify({ error: roleDenied }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      const { error } = await supabaseClient
        .from('workspace_members')
        .update({ role })
        .eq('workspace_id', workspace_id)
        .eq('user_id', user_id)

      if (error) throw error

      return new Response(JSON.stringify({ success: true, message: 'Função alterada com sucesso' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    if (action === 'ban' || action === 'unban') {
      // admin.updateUserById é ação GLOBAL do Supabase Auth (afeta a conta
      // inteira em toda a plataforma) — o gate acima só prova que o
      // CHAMADOR é owner/admin do workspace_id informado por ele mesmo,
      // nunca que o user_id ALVO pertence a esse mesmo workspace.
      const targetMember = await getWorkspaceMember(supabaseClient, workspace_id, user_id)

      if (!targetMember) {
        return new Response(JSON.stringify({ error: 'Usuário não pertence a este workspace' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      if (targetMember.role === 'owner') {
        return new Response(JSON.stringify({ error: 'Não é possível banir o proprietário' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }
      const banDenied = memberManagementError(memberData.role, targetMember.role)
      if (banDenied) {
        return new Response(JSON.stringify({ error: banDenied }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      const { error } = await admin.updateUserById(user_id, {
        ban_duration: action === 'ban' ? `${hours}h` : 'none'
      })

      if (error) throw error

      return new Response(JSON.stringify({
        success: true,
        message: action === 'ban' ? `Usuário banido por ${hours} horas` : 'Usuário desbanido'
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    return new Response(JSON.stringify({ error: 'Ação inválida' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })

  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  }
})
