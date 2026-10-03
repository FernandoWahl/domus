// A conversa do chat nasce no pareamento, mas quem apaga conversas no app (a do
// Telegram aparece na mesma lista) zera channel_links.conversation_id (a chave é
// ON DELETE SET NULL). Sem conversa o webhook não gravava nem lia histórico, e o
// Cato perdia o contexto a cada mensagem, sem nenhum aviso. Aqui recria e liga de
// novo, então apagar a conversa no app só zera o histórico, não quebra o canal.

export interface ConversationLink {
  id: string
  workspace_id: string
  conversation_id: string | null
}

// deno-lint-ignore no-explicit-any
export const ensureConversation = async <T extends ConversationLink>(supabase: any, link: T): Promise<T> => {
  if (link.conversation_id) return link
  try {
    const { data: created, error } = await supabase
      .from('chat_conversations')
      .insert({ workspace_id: link.workspace_id, title: 'Telegram' })
      .select('id')
      .single()
    if (error || !created) throw error ?? new Error('conversa não criada')

    // Só liga se o vínculo ainda estiver sem conversa. Duas mensagens ao mesmo
    // tempo criam duas: a que perder a corrida é apagada.
    const { data: linked } = await supabase
      .from('channel_links')
      .update({ conversation_id: created.id })
      .eq('id', link.id)
      .is('conversation_id', null)
      .select('conversation_id')
      .maybeSingle()
    if (linked?.conversation_id === created.id) return { ...link, conversation_id: created.id }

    await supabase.from('chat_conversations').delete().eq('id', created.id)
    const { data: current } = await supabase.from('channel_links').select('conversation_id').eq('id', link.id).maybeSingle()
    return { ...link, conversation_id: current?.conversation_id ?? null }
  } catch (err) {
    console.error('telegram: não consegui recriar a conversa do vínculo:', err)
    return link
  }
}
