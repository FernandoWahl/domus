<template>
  <span class="inline-flex items-center gap-2 min-w-0">
    <!-- Conta: logo da instituição (mesmo do AccountPicker) -->
    <template v-if="kind === 'account'">
      <span class="w-5 h-5 shrink-0 rounded overflow-hidden flex items-center justify-center bg-gray-100 dark:bg-gray-800">
        <InstitutionLogo v-if="account?.institutions?.logo_base64" :src="account.institutions.logo_base64" class="h-full w-full" />
        <VIcon v-else name="fa-university" class="w-3 h-3 text-gray-400" />
      </span>
      <span class="truncate">{{ account?.name || fallbackName || 'Conta' }}</span>
    </template>

    <!-- Cartão: bandeira sobre a cor do sistema + final -->
    <template v-else>
      <span
        class="w-5 h-5 shrink-0 rounded flex items-center justify-center"
        :class="card?.card_type === 'benefit' ? 'bg-teal-600 dark:bg-teal-700' : 'bg-gray-700 dark:bg-gray-600'"
      >
        <VIcon :name="brandIcon(card?.brand)" class="w-3 h-3 text-white" />
      </span>
      <span class="truncate">{{ card?.name || fallbackName || 'Cartão' }}</span>
      <span v-if="formatCardDigits(card?.last_4_digits)" class="shrink-0 text-xs text-gray-400 font-mono bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded">
        •••• {{ formatCardDigits(card?.last_4_digits) }}
      </span>
    </template>
  </span>
</template>

<script setup lang="ts">
import { formatCardDigits } from '@/utils/cardDigits';
import InstitutionLogo from '@/components/financial/InstitutionLogo.vue';
// Conta ou cartão de uma transação com a identidade visual usada nos seletores
// (logo da instituição / bandeira e cor do cartão). Busca pelo id com cache em
// módulo — cada tela seleciona `accounts`/`credit_cards` de um jeito, e o
// detalhe não pode depender disso.
import { ref, watch } from 'vue';
import { supabase } from '@/lib/supabase';

interface AccountRow { id: string; name: string; institutions: { logo_base64: string | null } | null }
interface CardRow { id: string; name: string; brand: string | null; card_type: 'standard' | 'benefit' | null; last_4_digits: string[] | null }

const accountCache = new Map<string, Promise<AccountRow | null>>();
const cardCache = new Map<string, Promise<CardRow | null>>();

const cached = <T,>(cache: Map<string, Promise<T | null>>, id: string, load: () => Promise<T | null>) => {
  if (!cache.has(id)) {
    cache.set(id, load().catch((err) => {
      cache.delete(id);
      console.error('[SourceLabel] falha ao carregar:', err);
      return null;
    }));
  }
  return cache.get(id)!;
};

const loadAccount = (id: string) =>
  cached(accountCache, id, async () => {
    const { data, error } = await supabase.from('accounts').select('id, name, institutions(logo_base64)').eq('id', id).maybeSingle();
    if (error) throw error;
    return data as unknown as AccountRow | null;
  });

const loadCard = (id: string) =>
  cached(cardCache, id, async () => {
    const { data, error } = await supabase.from('credit_cards').select('id, name, brand, card_type, last_4_digits').eq('id', id).maybeSingle();
    if (error) throw error;
    return data as CardRow | null;
  });

const props = defineProps<{
  kind: 'account' | 'card';
  id: string | null | undefined;
  // Nome já disponível na tela — mostrado enquanto carrega ou se falhar.
  fallbackName?: string | null;
}>();

const account = ref<AccountRow | null>(null);
const card = ref<CardRow | null>(null);

const BRAND_ICONS: Record<string, string> = {
  visa: 'fa-cc-visa',
  mastercard: 'fa-cc-mastercard',
  'american express': 'fa-cc-amex',
};
const brandIcon = (brand?: string | null) => BRAND_ICONS[brand?.toLowerCase() || ''] || 'fa-credit-card';

watch(
  () => [props.kind, props.id] as const,
  async ([kind, id]) => {
    account.value = null;
    card.value = null;
    if (!id) return;
    if (kind === 'account') {
      const loaded = await loadAccount(id);
      if (props.id === id) account.value = loaded;
    } else {
      const loaded = await loadCard(id);
      if (props.id === id) card.value = loaded;
    }
  },
  { immediate: true },
);
</script>
