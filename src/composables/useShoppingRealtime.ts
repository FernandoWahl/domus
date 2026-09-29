import { onBeforeUnmount, ref, watch, type Ref } from 'vue';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { ShoppingItem } from '@/composables/useShopping';

// Tempo real de uma lista: mudanças nos itens (postgres_changes) e quem está
// com a lista aberta agora (presence) — "Ana está comprando".

export interface ShoppingPresence { user_id: string; name: string; market: boolean }

export function useShoppingRealtime(
  listId: Ref<string | null>,
  me: Ref<{ id: string; name: string } | null>,
  market: Ref<boolean>,
  onItemChange: (event: 'INSERT' | 'UPDATE' | 'DELETE', item: Partial<ShoppingItem> & { id: string }) => void,
) {
  const others = ref<ShoppingPresence[]>([]);
  const connected = ref(false);
  let channel: RealtimeChannel | null = null;

  const track = () => {
    if (!channel || !me.value) return;
    void channel.track({ user_id: me.value.id, name: me.value.name, market: market.value });
  };

  const stop = () => {
    if (channel) void supabase.removeChannel(channel);
    channel = null;
    connected.value = false;
    others.value = [];
  };

  const start = (id: string) => {
    stop();
    channel = supabase.channel(`shopping-list-${id}`, { config: { presence: { key: me.value?.id ?? 'anon' } } });
    channel
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shopping_list_items', filter: `list_id=eq.${id}` }, (payload) => {
        const row = (payload.eventType === 'DELETE' ? payload.old : payload.new) as Partial<ShoppingItem> & { id: string };
        if (row?.id) onItemChange(payload.eventType as 'INSERT' | 'UPDATE' | 'DELETE', row);
      })
      .on('presence', { event: 'sync' }, () => {
        const state = channel?.presenceState<ShoppingPresence>() ?? {};
        const seen = new Map<string, ShoppingPresence>();
        Object.values(state).flat().forEach((p) => {
          if (p.user_id && p.user_id !== me.value?.id) seen.set(p.user_id, { user_id: p.user_id, name: p.name, market: !!p.market || !!seen.get(p.user_id)?.market });
        });
        others.value = [...seen.values()];
      })
      .subscribe((status) => {
        connected.value = status === 'SUBSCRIBED';
        if (connected.value) track();
      });
  };

  watch(listId, (id) => (id ? start(id) : stop()), { immediate: true });
  watch([market, me], track);
  onBeforeUnmount(stop);

  return { others, connected };
}
