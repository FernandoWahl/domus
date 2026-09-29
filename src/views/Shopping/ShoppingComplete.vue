<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Concluir compra" />
    <LoadingSpinner v-if="loading" size="md" />

    <div v-else-if="list" class="space-y-4">
      <div class="flex flex-wrap items-center gap-3">
        <router-link :to="`/shopping/${listId}`" class="text-sm text-brand-600 dark:text-brand-400">‹ {{ list.name }}</router-link>
        <span class="flex-1" />
        <span class="text-sm text-gray-500 dark:text-gray-400">
          Pago no total <strong class="text-lg text-gray-900 dark:text-white">{{ formatBRL(paidTotal) }}</strong>
          <span class="text-xs"> ({{ pricedCount }} de {{ checked.length }} com preço)</span>
        </span>
      </div>

      <p v-if="readOnly" class="rounded-xl bg-gray-100 p-4 text-sm text-gray-600 dark:bg-gray-800 dark:text-gray-300">Esta lista já foi concluída.</p>

      <div v-else class="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <!-- Entrada no estoque -->
        <div class="rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
          <div class="space-y-1 p-4">
            <h2 class="flex items-center gap-2 text-base font-semibold text-gray-800 dark:text-white/90">
              Dar entrada no estoque
              <span class="rounded-full bg-blue-light-500/15 px-2 py-0.5 text-xs font-semibold text-blue-light-600 dark:text-blue-light-300">{{ checked.length }} comprados</span>
            </h2>
            <p class="text-sm text-gray-500 dark:text-gray-400">Confira o que vai pro estoque. Validade é opcional. O preço entra no histórico de preços.</p>
          </div>
          <p v-if="!checked.length" class="px-4 pb-4 text-sm text-gray-500">Nada marcado ainda.</p>
          <div v-else class="hidden grid-cols-[28px_minmax(0,1.4fr)_80px_150px_160px_150px] gap-3 px-4 pb-2 text-[11px] uppercase tracking-wider text-gray-500 lg:grid">
            <span></span><span>Item</span><span>Qtd.</span><span>Preço un.</span><span>Validade</span><span>Local</span>
          </div>
          <ul>
            <li
              v-for="row in rows"
              :key="row.item.id"
              class="grid grid-cols-[28px_minmax(0,1fr)] items-center gap-x-3 gap-y-2 border-t border-gray-100 px-4 py-3 dark:border-gray-800 lg:grid-cols-[28px_minmax(0,1.4fr)_80px_150px_160px_150px]"
              :class="row.item.estoque_item_id ? '' : row.entry.add_to_stock ? 'bg-brand-500/5' : ''"
            >
              <input v-model="row.entry.add_to_stock" type="checkbox" class="h-5 w-5 accent-brand-500" :aria-label="`Dar entrada: ${row.item.name}`" />
              <div class="min-w-0">
                <p class="text-sm" :class="row.entry.add_to_stock ? 'text-gray-800 dark:text-white' : 'text-gray-400'">{{ row.item.name }}</p>
                <p class="text-xs text-gray-500 dark:text-gray-400">
                  <template v-if="row.item.estoque_item_id">estoque</template>
                  <template v-else-if="row.entry.add_to_stock"><span class="font-semibold text-brand-700 dark:text-brand-300">novo no estoque</span> — era item livre</template>
                  <template v-else>item livre, não vai pro estoque</template>
                </p>
              </div>
              <template v-if="row.entry.add_to_stock">
                <label class="col-start-2 lg:col-start-auto"><span class="text-xs text-gray-500 lg:sr-only">Quantidade</span>
                  <input v-model="row.qty" inputmode="decimal" class="h-10 w-full rounded-lg border border-gray-300 bg-transparent px-2 text-sm text-gray-900 dark:border-gray-700 dark:text-white" />
                </label>
                <div class="col-start-2 lg:col-start-auto"><span class="text-xs text-gray-500 lg:sr-only">Preço un.</span><CurrencyInput v-model="row.price" :aria-label="`Preço de ${row.item.name}`" /></div>
                <div class="col-start-2 lg:col-start-auto"><span class="text-xs text-gray-500 lg:sr-only">Validade</span><DateInput v-model="row.expiration" /></div>
                <label class="col-start-2 lg:col-start-auto"><span class="text-xs text-gray-500 lg:sr-only">Local</span>
                  <select v-model="row.entry.location_id" class="h-10 w-full rounded-lg border border-gray-300 bg-transparent px-2 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-white">
                    <option :value="null">{{ row.item.estoque_item_id ? 'O do item' : 'Sem local' }}</option>
                    <option v-for="l in locations" :key="l.id" :value="l.id">{{ l.name }}</option>
                  </select>
                </label>
              </template>
            </li>
          </ul>
        </div>

        <!-- Lateral -->
        <div class="space-y-4">
          <PageCard bare>
            <div class="space-y-3">
              <h2 class="flex items-center gap-2 text-base font-semibold text-gray-800 dark:text-white/90">
                Não comprados <span class="rounded-full bg-gray-100 px-2 py-0.5 text-xs dark:bg-gray-800">{{ pending.length }}</span>
              </h2>
              <p v-if="!pending.length" class="text-sm text-gray-500">Comprou tudo.</p>
              <template v-else>
                <p v-for="i in pending" :key="i.id" class="flex text-sm text-gray-700 dark:text-gray-200">
                  <span class="flex-1">{{ i.name }}</span><span class="text-gray-500">{{ formatShoppingQuantity(i.quantity, i.unit) }}</span>
                </p>
                <label class="block space-y-1.5">
                  <span class="text-sm text-gray-600 dark:text-gray-300">Levar para</span>
                  <select v-model="carry" class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-white">
                    <option value="next">Próxima lista {{ list.store ? `do ${list.store.name}` : 'sem loja' }} (quando criar)</option>
                    <option v-for="o in otherLists" :key="o.id" :value="o.id">{{ o.name }}</option>
                    <option value="discard">Descartar</option>
                  </select>
                </label>
              </template>
            </div>
          </PageCard>

          <PageCard bare>
            <div class="space-y-3">
              <h2 class="text-base font-semibold text-gray-800 dark:text-white/90">Depois de concluir</h2>
              <label class="flex items-start gap-3 text-sm text-gray-700 dark:text-gray-200">
                <input v-model="saveTemplate" type="checkbox" class="mt-0.5 h-5 w-5 accent-brand-500" />
                <span>Salvar como modelo <span class="text-gray-500">— “{{ list.name }}”</span></span>
              </label>
              <p class="text-xs text-gray-500 dark:text-gray-400">A compra fica no histórico{{ list.store ? ` do ${list.store.name}` : '' }}. O lançamento da despesa continua sendo feito por você (ou pela fatura do cartão), como hoje.</p>
            </div>
          </PageCard>

          <div class="flex justify-end gap-3">
            <router-link :to="`/shopping/${listId}`" class="inline-flex h-11 items-center rounded-lg border border-gray-300 px-4 text-sm text-gray-700 dark:border-gray-700 dark:text-gray-200">Voltar</router-link>
            <Button variant="primary" size="sm" class="h-11" :disabled="saving" :on-click="finish">{{ saving ? 'Concluindo...' : stockCount ? `Concluir e dar entrada em ${stockCount}` : 'Concluir' }}</Button>
          </div>
        </div>
      </div>
    </div>
  </AdminLayout>
</template>

<script setup lang="ts">
// Concluir compra: itens marcados entram no estoque (lote com quantidade,
// preço e validade; item livre pode virar item novo), não comprados vão pra
// próxima lista da loja, pra outra lista ou somem; opcionalmente vira modelo.
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageCard from '@/components/ui/PageCard.vue';
import Button from '@/components/ui/Button.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import DateInput from '@/components/ui/DateInput.vue';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { useToast } from '@/composables/useToast';
import { useShoppingListState, lineQuantity } from '@/composables/useShoppingListState';
import { formatBRL } from '@/utils/currency';
import { formatShoppingQuantity } from '@/utils/shoppingParse';
import { completeList, listShoppingLists, type CompleteEntry, type ShoppingItem, type ShoppingListWithCounts } from '@/composables/useShopping';

const route = useRoute();
const router = useRouter();
const toast = useToast();
const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const listId = computed(() => (route.params.id as string) || null);

const state = useShoppingListState(listId);
const { list, loading, readOnly, checked, pending } = state;

interface Row { item: ShoppingItem; entry: CompleteEntry; qty: string; price: number; expiration: string }
const rows = ref<Row[]>([]);
const locations = ref<{ id: string; name: string }[]>([]);
const otherLists = ref<ShoppingListWithCounts[]>([]);
const carry = ref<string>('next');
const saveTemplate = ref(false);
const saving = ref(false);

// Monta as linhas uma vez (depois o usuário edita); item livre começa sem entrada.
watch(checked, (its) => {
  const existing = new Map(rows.value.map((r) => [r.item.id, r]));
  rows.value = its.map((i) => existing.get(i.id) ?? {
    item: i,
    entry: { item_id: i.id, add_to_stock: !!i.estoque_item_id, create_item: !i.estoque_item_id, location_id: null },
    qty: String(lineQuantity(i)).replace('.', ','),
    price: i.unit_price ?? 0,
    expiration: i.expiration_date ?? '',
  });
}, { immediate: true });

const parseQty = (s: string) => {
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
};

const stockCount = computed(() => rows.value.filter((r) => r.entry.add_to_stock).length);
const pricedCount = computed(() => rows.value.filter((r) => r.price > 0).length);
const paidTotal = computed(() => rows.value.reduce((s, r) => s + (r.price > 0 ? r.price * (parseQty(r.qty) ?? 1) : 0), 0));

watch(() => currentWorkspace.value?.id, async (ws) => {
  if (!ws) return;
  const [{ data: locs }, lists] = await Promise.all([
    supabase.from('estoque_locations').select('id, name').eq('workspace_id', ws).order('name'),
    listShoppingLists(ws, 'active').catch(() => []),
  ]);
  locations.value = locs ?? [];
  otherLists.value = lists.filter((l) => l.id !== listId.value);
}, { immediate: true });

const finish = async () => {
  if (!listId.value || saving.value) return;
  saving.value = true;
  try {
    const entries: CompleteEntry[] = rows.value.map((r) => ({
      ...r.entry,
      create_item: r.entry.add_to_stock && !r.item.estoque_item_id,
      quantity: parseQty(r.qty),
      unit_price: r.price > 0 ? r.price : null,
      expiration_date: r.expiration || null,
    }));
    const isList = carry.value !== 'next' && carry.value !== 'discard';
    const result = await completeList(listId.value, {
      entries,
      carry: isList ? 'list' : (carry.value as 'next' | 'discard'),
      carryListId: isList ? carry.value : null,
      saveTemplate: saveTemplate.value,
    });
    const parts = [`${result.stock_entries} ${result.stock_entries === 1 ? 'entrada' : 'entradas'} no estoque`];
    if (result.created_items) parts.push(`${result.created_items} ${result.created_items === 1 ? 'item novo' : 'itens novos'}`);
    if (result.carried) parts.push(`${result.carried} pra próxima`);
    toast.success(`Compra concluída: ${parts.join(', ')}.`);
    void router.push('/shopping');
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Não foi possível concluir.');
  } finally {
    saving.value = false;
  }
};
</script>
