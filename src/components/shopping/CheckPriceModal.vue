<template>
  <BaseModal :show="!!item" size="sm" :title="item?.name ?? ''" :footer-close="false" :full-screen-on-mobile="false" @close="emit('skip')">
    <form v-if="item" class="space-y-4" @submit.prevent="save">
      <p class="text-sm text-gray-500 dark:text-gray-400">
        No carrinho<template v-if="item.quantity"> · {{ formatShoppingQuantity(item.quantity, item.unit) }} previstos</template>. Tudo aqui é opcional.
      </p>
      <div class="grid grid-cols-2 gap-3">
        <div class="space-y-1.5">
          <span class="text-sm text-gray-600 dark:text-gray-300">Preço {{ item.unit && item.unit !== 'un' ? `por ${item.unit}` : 'un.' }}</span>
          <CurrencyInput v-model="price" aria-label="Preço pago" />
        </div>
        <label class="space-y-1.5">
          <span class="text-sm text-gray-600 dark:text-gray-300">Quantidade</span>
          <input
            v-model="quantityText"
            inputmode="decimal"
            class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-900 dark:border-gray-700 dark:text-white"
          />
        </label>
      </div>
      <p v-if="comparison" class="rounded-lg px-3 py-2 text-sm" :class="comparison.cheaper ? 'bg-success-500/10 text-success-700 dark:text-success-400' : 'bg-brand-500/10 text-brand-700 dark:text-brand-300'">
        {{ comparison.text }}
      </p>
      <div class="space-y-1.5">
        <span class="text-sm text-gray-600 dark:text-gray-300">Validade <span class="text-gray-400">(vai pro estoque ao concluir)</span></span>
        <DateInput v-model="expiration" />
      </div>
      <label class="flex min-h-11 items-center gap-3 text-sm text-gray-600 dark:text-gray-300">
        <input v-model="dontAsk" type="checkbox" class="h-5 w-5 accent-brand-500" />
        Não perguntar mais ao marcar (volta a ligar no botão “Preço”, no topo)
      </label>
    </form>
    <template #footer>
      <div class="flex gap-3">
        <Button variant="outline" size="sm" class="flex-1" :on-click="() => emit('skip', dontAsk)">Pular</Button>
        <Button variant="primary" size="sm" class="flex-[2]" :on-click="save">{{ saveLabel }}</Button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
// Ao marcar no modo mercado: preço pago, quantidade e validade (opcionais).
// O preço entra no histórico e a validade no estoque quando a compra é
// concluída.
import { computed, ref, watch } from 'vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import DateInput from '@/components/ui/DateInput.vue';
import { formatBRL } from '@/utils/currency';
import { formatShoppingQuantity } from '@/utils/shoppingParse';
import type { ItemPatch, PriceEstimate, ShoppingItem } from '@/composables/useShopping';

const props = defineProps<{ item: ShoppingItem | null; estimate: PriceEstimate | null }>();
const emit = defineEmits<{ save: [patch: ItemPatch, dontAsk: boolean]; skip: [dontAsk?: boolean] }>();

const price = ref(0);
const quantityText = ref('');
const expiration = ref('');
const dontAsk = ref(false);

watch(() => props.item, (it) => {
  if (!it) return;
  price.value = it.unit_price ?? 0;
  quantityText.value = String(it.bought_quantity ?? it.quantity ?? 1).replace('.', ',');
  expiration.value = it.expiration_date ?? '';
  dontAsk.value = false;
});

const quantity = computed(() => {
  const n = Number(quantityText.value.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
});

const comparison = computed(() => {
  const last = props.estimate?.unit_price;
  if (!price.value || !last) return null;
  const diff = Math.round((price.value - last) * 100) / 100;
  if (diff === 0) return { cheaper: true, text: `Mesmo preço da última vez (${formatBRL(last)}).` };
  const when = props.estimate?.price_date ? ` em ${new Date(`${props.estimate.price_date}T12:00:00`).toLocaleDateString('pt-BR')}` : '';
  return diff < 0
    ? { cheaper: true, text: `${formatBRL(-diff)} mais barato que da última vez (${formatBRL(last)}${when}).` }
    : { cheaper: false, text: `${formatBRL(diff)} mais caro que da última vez (${formatBRL(last)}${when}).` };
});

const saveLabel = computed(() => (price.value && quantity.value ? `Salvar ${formatBRL(price.value * quantity.value)}` : 'Salvar'));

const save = () => {
  emit('save', {
    unit_price: price.value > 0 ? price.value : null,
    bought_quantity: quantity.value,
    expiration_date: expiration.value || null,
  }, dontAsk.value);
};
</script>
