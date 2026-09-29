<template>
  <div class="space-y-3">
    <div class="flex items-center gap-2">
      <h2 class="text-base font-semibold text-gray-800 dark:text-white/90">Sugestões</h2>
      <span class="flex-1" />
      <button
        v-if="visible.some((s) => s.kind !== 'agenda') && !readOnly"
        type="button"
        class="h-9 rounded-lg border border-gray-300 px-3 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
        @click="emit('add-all', visible.filter((s) => s.kind !== 'agenda'))"
      >Adicionar todas</button>
    </div>

    <p v-if="loading" class="text-sm text-gray-500">Carregando…</p>
    <p v-else-if="!suggestions.length" class="text-sm text-gray-500 dark:text-gray-400">Nada acabando, vencendo ou pra repor agora.</p>

    <template v-else>
      <div class="flex flex-wrap gap-1.5" role="tablist" aria-label="Tipo de sugestão">
        <button
          v-for="k in kinds"
          :key="k.kind"
          type="button"
          role="tab"
          :aria-selected="active === k.kind"
          class="h-8 rounded-full border px-3 text-[13px]"
          :class="active === k.kind ? 'border-brand-500 bg-brand-500/10 font-semibold text-brand-700 dark:text-brand-300' : 'border-gray-300 text-gray-600 dark:border-gray-700 dark:text-gray-300'"
          @click="active = k.kind"
        >{{ SUGGESTION_LABEL[k.kind] }} {{ k.count }}</button>
      </div>
      <ul class="divide-y divide-gray-100 dark:divide-gray-800">
        <li v-for="s in visible" :key="`${s.kind}-${s.estoque_item_id ?? s.event_id ?? s.name}`" class="flex min-h-12 items-center gap-3 py-2">
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm text-gray-800 dark:text-white/90">{{ s.name }}</p>
            <p class="text-xs text-gray-500 dark:text-gray-400">{{ s.detail }}</p>
          </div>
          <button
            v-if="s.kind === 'agenda'"
            type="button"
            class="h-9 shrink-0 rounded-lg border border-brand-500/50 px-3 text-sm font-medium text-brand-600 hover:bg-brand-500/10 dark:text-brand-400"
            @click="askAgenda(s)"
          >Montar com o Cato</button>
          <button
            v-else-if="!readOnly"
            type="button"
            class="h-9 shrink-0 rounded-lg border border-gray-300 px-3 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
            @click="emit('add', s)"
          >+ Adicionar</button>
        </li>
      </ul>
    </template>
  </div>
</template>

<script setup lang="ts">
// Sugestões da lista: acabando, vencendo, costuma comprar (frequência) e
// agenda (evento que pede compra → Cato monta a lista).
import { computed, ref, watch } from 'vue';
import { SUGGESTION_LABEL, type ShoppingSuggestion, type SuggestionKind } from '@/composables/useShopping';

const props = defineProps<{ suggestions: ShoppingSuggestion[]; loading?: boolean; readOnly?: boolean }>();
const emit = defineEmits<{
  add: [s: ShoppingSuggestion];
  'add-all': [list: ShoppingSuggestion[]];
  'ask-cato': [text: string];
}>();

const ORDER: SuggestionKind[] = ['low_stock', 'expiring', 'frequency', 'agenda'];
const active = ref<SuggestionKind>('low_stock');

const kinds = computed(() =>
  ORDER.map((kind) => ({ kind, count: props.suggestions.filter((s) => s.kind === kind).length })).filter((k) => k.count),
);

watch(kinds, (ks) => {
  if (ks.length && !ks.some((k) => k.kind === active.value)) active.value = ks[0].kind;
}, { immediate: true });

const visible = computed(() => props.suggestions.filter((s) => s.kind === active.value));

const askAgenda = (s: ShoppingSuggestion) => emit('ask-cato', `Monta uma lista de compras pro evento "${s.name}" (${s.detail}).`);
</script>
