<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="list?.name ?? 'Lista de compras'">
      <template #actions>
        <div class="flex items-center gap-2">
          <router-link
            v-if="canShop"
            :to="`/shopping/${listId}/market`"
            class="hidden h-10 items-center gap-2 rounded-lg border border-gray-300 px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5 sm:inline-flex"
          >
            <VIcon name="md-shoppingcart" class="h-4 w-4" />Modo mercado
          </router-link>
          <router-link
            v-if="canShop"
            :to="`/shopping/${listId}/complete`"
            class="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-500 px-3 text-sm font-semibold text-gray-900 hover:bg-brand-600"
          >
            <VIcon name="fa-check-circle" class="h-3.5 w-3.5" /><span class="hidden sm:inline">Concluir compra</span><span class="sm:hidden">Concluir</span>
          </router-link>
          <DropdownMenu
            v-if="list"
            :menu-items="menuItems"
            button-class="flex h-10 w-10 items-center justify-center rounded-lg border border-gray-300 text-gray-500 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-white/5"
            menu-class="absolute right-0 top-full z-40 mt-1 w-56 space-y-1 rounded-2xl border border-gray-200 bg-white p-2 shadow-lg dark:border-gray-800 dark:bg-gray-900"
          />
        </div>
      </template>
    </PageBreadcrumb>

    <LoadingSpinner v-if="loading" size="md" />
    <div v-else-if="notFound" class="rounded-2xl border border-dashed border-gray-300 p-6 text-sm text-gray-500 dark:border-gray-700">
      Lista não encontrada. <router-link to="/shopping" class="text-brand-600">Voltar pras listas</router-link>
    </div>

    <div v-else-if="list" class="space-y-4">
      <!-- Faixa de status -->
      <div class="flex flex-wrap items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
        <router-link to="/shopping" class="text-brand-600 dark:text-brand-400">‹ Listas</router-link>
        <span v-if="list.store" class="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700 dark:bg-gray-800 dark:text-gray-300">{{ list.store.name }}</span>
        <span v-if="list.is_template" class="rounded-full bg-blue-light-500/15 px-2.5 py-0.5 text-xs font-semibold text-blue-light-600 dark:text-blue-light-300">Modelo</span>
        <span v-if="readOnly" class="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700 dark:bg-gray-800 dark:text-gray-300">Concluída em {{ fmtDate(list.completed_at) }}</span>
        <span v-if="fromSnapshot" class="rounded-full bg-brand-500/15 px-2.5 py-0.5 text-xs font-semibold text-brand-700 dark:text-brand-300">Sem internet — mostrando a última versão</span>
        <span class="flex-1" />
        <span v-for="p in others" :key="p.user_id" class="inline-flex items-center gap-1.5 text-xs font-medium text-success-700 dark:text-success-400">
          <span class="flex h-6 w-6 items-center justify-center rounded-full bg-success-500/20 text-[11px] font-bold">{{ firstLetter(p.name) }}</span>
          {{ p.name }} {{ p.market ? 'está comprando agora' : 'está vendo a lista' }}
        </span>
      </div>

      <!-- Resumo -->
      <div class="grid gap-4 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03] sm:grid-cols-3 xl:grid-cols-[1fr_1fr_1fr_2fr]">
        <div>
          <p class="text-xs text-gray-500 dark:text-gray-400">Itens</p>
          <p class="text-xl font-bold text-gray-900 dark:text-white">{{ checked.length }} <span class="text-sm font-normal text-gray-500">de {{ items.length }}</span></p>
        </div>
        <div>
          <p class="text-xs text-gray-500 dark:text-gray-400">{{ readOnly ? 'Pago' : 'Previsto' }}</p>
          <p class="text-xl font-bold text-gray-900 dark:text-white">{{ money(readOnly ? list.total_paid : totals.forecast) }}</p>
          <p v-if="!readOnly" class="text-xs text-gray-500 dark:text-gray-400">{{ totals.forecast ? 'pela última compra de cada item' : 'sem preço conhecido ainda' }}</p>
        </div>
        <div v-if="!list.is_template">
          <p class="text-xs text-gray-500 dark:text-gray-400">Já no carrinho</p>
          <p class="text-xl font-bold text-brand-600 dark:text-brand-400">{{ money(totals.cart) }}</p>
          <p class="text-xs text-gray-500 dark:text-gray-400">preço pago em {{ totals.priced }} de {{ checked.length }}</p>
        </div>
        <div v-if="budget && !readOnly" class="space-y-1.5 sm:col-span-3 xl:col-span-1">
          <div class="flex flex-wrap items-baseline gap-x-2 text-sm">
            <span class="text-xs text-gray-500 dark:text-gray-400">Orçamento {{ budget.name }}</span>
            <span class="flex-1" />
            <span class="text-gray-700 dark:text-gray-200">{{ formatBRL(budget.current_spent) }} gastos + {{ formatBRL(openForecast) }} desta lista de <strong>{{ formatBRL(budget.amount_limit) }}</strong></span>
          </div>
          <div class="flex h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
            <span class="bg-gray-400" :style="{ width: `${pct(budget.current_spent)}%` }" />
            <span class="bg-brand-500" :style="{ width: `${pct(openForecast)}%` }" />
          </div>
          <p class="text-xs font-medium" :class="budgetLeft >= 0 ? 'text-brand-700 dark:text-brand-300' : 'text-red-600 dark:text-red-400'">
            {{ budgetLeft >= 0 ? `Sobram ${formatBRL(budgetLeft)} se comprar tudo` : `Passa ${formatBRL(-budgetLeft)} do orçamento` }}
          </p>
        </div>
      </div>

      <div class="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <!-- Itens -->
        <div class="rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
          <div v-if="!readOnly" class="space-y-2 border-b border-gray-100 p-4 dark:border-gray-800">
            <div class="flex gap-2">
              <EstoqueSearchInput v-model="quick" :workspace-id="workspaceId" @pick="addLinked" @submit="addQuick" />
              <button type="button" aria-label="Ler código de barras" class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5" @click="scanner = true">
                <BarcodeIcon />
              </button>
              <button type="button" class="hidden h-11 shrink-0 rounded-lg border border-gray-300 px-3 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5 sm:block" @click="openEditor(null, quick)">Detalhes</button>
            </div>
            <p class="text-xs text-gray-500 dark:text-gray-400">“2 kg arroz”, “leite x4” ou “iogurte (sem açúcar)” já separam quantidade e observação. Item igual é somado.</p>
          </div>

          <!-- Sugestões no celular -->
          <button
            v-if="!readOnly && !list.is_template && suggestionList.length"
            type="button"
            class="flex min-h-11 w-full items-center gap-2 border-b border-gray-100 bg-brand-500/5 px-4 py-2 text-left text-sm text-brand-700 dark:border-gray-800 dark:text-brand-300 xl:hidden"
            @click="showSuggestionsMobile = !showSuggestionsMobile"
          >
            <span class="flex-1">{{ suggestionList.length }} sugestões: {{ suggestionSummary }}</span>
            <span class="font-semibold">{{ showSuggestionsMobile ? 'Fechar' : 'Ver' }}</span>
          </button>
          <div v-if="showSuggestionsMobile" class="border-b border-gray-100 p-4 dark:border-gray-800 xl:hidden">
            <SuggestionsPanel :suggestions="suggestionList" :loading="suggestionsLoading" :read-only="readOnly" @add="addSuggestion" @add-all="addAllSuggestions" @ask-cato="askCato" />
          </div>

          <p v-if="!items.length" class="p-6 text-sm text-gray-500 dark:text-gray-400">Lista vazia. Adicione itens acima, pelas sugestões, pelo Telegram ou pedindo ao Cato.</p>

          <section v-for="g in groups" :key="g.key">
            <h3 class="flex items-center gap-2 px-4 pb-1.5 pt-4 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
              {{ g.title }}
              <span class="font-normal normal-case tracking-normal">· {{ g.items.length }}</span>
              <span v-if="g.checkedGroup && totals.cart" class="ml-auto font-medium normal-case tracking-normal">{{ formatBRL(totals.cart) }}</span>
            </h3>
            <ul>
              <li
                v-for="i in g.items"
                :key="i.id"
                class="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3 border-t border-gray-100 px-4 py-2.5 dark:border-gray-800 sm:grid-cols-[28px_minmax(0,1fr)_90px_110px_32px]"
              >
                <input
                  type="checkbox"
                  class="h-5 w-5 accent-brand-500"
                  :checked="i.checked"
                  :disabled="readOnly || list.is_template"
                  :aria-label="`${i.checked ? 'Desmarcar' : 'Marcar'} ${i.name}`"
                  @change="toggle(i, ($event.target as HTMLInputElement).checked)"
                />
                <button type="button" class="min-w-0 text-left" :disabled="readOnly" @click="openEditor(i)">
                  <span class="flex flex-wrap items-center gap-1.5 text-[15px]" :class="i.checked ? 'text-gray-400 line-through dark:text-gray-500' : 'text-gray-800 dark:text-white/90'">
                    {{ i.name }}
                    <span v-if="i.estoque_item_id" class="rounded-full bg-blue-light-500/15 px-1.5 text-[10.5px] font-semibold not-italic text-blue-light-600 no-underline dark:text-blue-light-300">Estoque</span>
                  </span>
                  <span class="block truncate text-xs text-gray-500 dark:text-gray-400">{{ itemMeta(i) }}</span>
                </button>
                <span class="text-right text-sm text-gray-500 dark:text-gray-400 sm:text-left">{{ formatShoppingQuantity(i.quantity, i.unit) || '—' }}</span>
                <span class="hidden text-right text-sm sm:block" :class="i.unit_price != null ? 'text-gray-800 dark:text-white' : 'text-gray-400'">{{ priceLabel(i) }}</span>
                <span class="hidden justify-self-end sm:block">
                  <span v-if="i.checked_by" class="flex h-6 w-6 items-center justify-center rounded-full bg-gray-200 text-[11px] font-bold text-gray-700 dark:bg-gray-700 dark:text-gray-200" :title="`Marcado por ${nameOf(i.checked_by)}`">{{ firstLetter(nameOf(i.checked_by)) }}</span>
                </span>
              </li>
            </ul>
          </section>
          <div class="h-2" />
        </div>

        <!-- Lateral -->
        <div class="space-y-4">
          <PageCard v-if="!readOnly && !list.is_template" bare class="hidden xl:block">
            <SuggestionsPanel :suggestions="suggestionList" :loading="suggestionsLoading" :read-only="readOnly" @add="addSuggestion" @add-all="addAllSuggestions" @ask-cato="askCato" />
          </PageCard>

          <PageCard v-if="!readOnly" bare>
            <form class="space-y-2" @submit.prevent="askCato(catoText)">
              <div class="flex items-center gap-2">
                <span class="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-500/10 text-sm font-bold text-brand-600 dark:text-brand-400">C</span>
                <h2 class="text-base font-semibold text-gray-800 dark:text-white/90">Pedir ao Cato</h2>
              </div>
              <label class="block">
                <span class="sr-only">Pedido ao Cato</span>
                <input v-model="catoText" placeholder="o que falta pra fazer lasanha?" class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-900 dark:border-gray-700 dark:text-white" />
              </label>
              <p class="text-xs text-gray-500 dark:text-gray-400">Ele responde no chat e pode pôr os itens nesta lista.</p>
            </form>
          </PageCard>

          <PageCard v-if="activity.length" bare>
            <div class="space-y-2 text-sm">
              <p class="text-xs font-semibold text-gray-500 dark:text-gray-400">Atividade</p>
              <p v-for="(a, idx) in activity" :key="idx" class="flex items-center gap-2 text-gray-700 dark:text-gray-200">
                <span class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gray-200 text-[10px] font-bold dark:bg-gray-700">{{ firstLetter(nameOf(a.who) || 'Cato') }}</span>
                <span class="min-w-0 flex-1 truncate"><span class="capitalize">{{ nameOf(a.who) || 'Alguém' }}</span> {{ a.text }}</span>
                <span class="shrink-0 text-xs text-gray-500">{{ ago(a.at) }}</span>
              </p>
            </div>
          </PageCard>
        </div>
      </div>

      <router-link
        v-if="canShop"
        :to="`/shopping/${listId}/market`"
        class="fixed inset-x-4 bottom-20 z-30 flex h-12 items-center justify-center gap-2 rounded-xl bg-brand-500 text-base font-semibold text-gray-900 shadow-lg sm:hidden"
      >
        <VIcon name="md-shoppingcart" class="h-5 w-5" />Estou no mercado
      </router-link>
    </div>

    <ItemEditorModal
      :show="editor.show"
      :workspace-id="workspaceId"
      :sections="sections"
      :items="items"
      :item="editor.item"
      :initial-name="editor.name"
      :saving="editor.saving"
      @close="editor.show = false"
      @add="submitAdd"
      @update="submitUpdate"
      @remove="submitRemove"
      @scan="editor.show = false; scanner = true"
    />
    <ShoppingScannerModal :show="scanner" :workspace-id="workspaceId" :items="items" @close="scanner = false" @check="(i) => toggle(i, true)" @add-and-check="addAndCheck" />
    <ConfirmModal
      :show="confirmDelete"
      title="Excluir lista?"
      :message="list ? `“${list.name}” e os ${items.length} itens somem. Não dá pra desfazer.` : ''"
      confirm-label="Excluir"
      confirming-label="Excluindo..."
      :loading="deleting"
      @cancel="confirmDelete = false"
      @confirm="removeList"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
// Casa › Compras › lista: itens por seção, preço previsto × pago, orçamento,
// sugestões, Cato, tempo real (quem está comprando) e atividade.
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import DropdownMenu from '@/components/common/DropdownMenu.vue';
import PageCard from '@/components/ui/PageCard.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import EstoqueSearchInput from '@/components/shopping/EstoqueSearchInput.vue';
import ItemEditorModal from '@/components/shopping/ItemEditorModal.vue';
import SuggestionsPanel from '@/components/shopping/SuggestionsPanel.vue';
import ShoppingScannerModal from '@/components/shopping/ShoppingScannerModal.vue';
import BarcodeIcon from '@/components/shopping/BarcodeIcon.vue';
import { useWorkspaceStore } from '@/stores/workspace';
import { useToast } from '@/composables/useToast';
import { useCatoConversation } from '@/composables/useCatoConversation';
import { useShoppingListState } from '@/composables/useShoppingListState';
import { formatBRL } from '@/utils/currency';
import { formatShoppingQuantity, parseShoppingItem } from '@/utils/shoppingParse';
import {
  createList, deleteList, firstLetter, suggestions as fetchSuggestions, SUGGESTION_LABEL, SOURCE_LABEL,
  type AddItemInput, type AddItemResult, type EstoqueOption, type ItemPatch, type ShoppingItem, type ShoppingSuggestion,
} from '@/composables/useShopping';

const route = useRoute();
const router = useRouter();
const toast = useToast();
const cato = useCatoConversation();
const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const workspaceId = computed(() => currentWorkspace.value?.id ?? null);
const listId = computed(() => (route.params.id as string) || null);

const state = useShoppingListState(listId);
const {
  list, items, sections, budget, loading, fromSnapshot, notFound, readOnly, others,
  checked, groups, totals, activity, estimates,
} = state;
const { nameOf } = state;

const canShop = computed(() => !!list.value && !readOnly.value && !list.value.is_template);

// ---- Resumo / orçamento ------------------------------------------------------
const openForecast = computed(() => Math.max(totals.value.forecast, 0));
const budgetLeft = computed(() => (budget.value ? budget.value.amount_limit - budget.value.current_spent - openForecast.value : 0));
const pct = (v: number) => (budget.value?.amount_limit ? Math.min(100, Math.max(0, (v / budget.value.amount_limit) * 100)) : 0);

const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '');
const money = (v: number | null | undefined) => (v ? formatBRL(v) : '—');
const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'agora';
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h` : new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
};

const priceLabel = (i: ShoppingItem) => {
  const line = state.lineTotal(i);
  if (line == null) return 'sem preço';
  return i.unit_price != null ? formatBRL(line) : `~${formatBRL(line)}`;
};

const itemMeta = (i: ShoppingItem) => {
  const parts: string[] = [];
  if (i.note) parts.push(i.note);
  if (i.unit_price != null) {
    const est = estimates.value[i.id]?.unit_price;
    parts.push(`pago ${formatBRL(i.unit_price)}${est && est !== i.unit_price ? ` · era ${formatBRL(est)}` : ''}`);
  } else if (estimates.value[i.id]) {
    const e = estimates.value[i.id];
    parts.push(`${formatBRL(e.unit_price)}${e.store_name ? ` no ${e.store_name}` : ''}${e.price_date ? ` em ${new Date(`${e.price_date}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}` : ''}`);
  }
  if (i.expiration_date) parts.push(`validade ${new Date(`${i.expiration_date}T12:00:00`).toLocaleDateString('pt-BR')}`);
  if (i.source !== 'manual') parts.push(SOURCE_LABEL[i.source]);
  return parts.join(' · ');
};

// ---- Adicionar ---------------------------------------------------------------
const quick = ref('');
const scanner = ref(false);

const announce = (r: AddItemResult | null) => {
  if (!r) return;
  if (r.merged && r.summed) toast.info(`${r.name} já estava na lista — somei: ${formatShoppingQuantity(r.quantity, r.unit)}.`, 3000);
  else if (r.merged) toast.info(`${r.name} já está na lista${r.quantity ? ` (${formatShoppingQuantity(r.quantity, r.unit)})` : ''}.`, 3000);
};

const doAdd = async (input: AddItemInput) => {
  try {
    const r = await state.add(input);
    announce(r);
    void loadSuggestions();
    return r;
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Não foi possível adicionar.');
    return null;
  }
};

const addQuick = async () => {
  const text = quick.value.trim();
  if (!text) return;
  quick.value = '';
  await doAdd(parseShoppingItem(text));
};

const addLinked = async (o: EstoqueOption) => {
  const parsed = parseShoppingItem(quick.value);
  quick.value = '';
  await doAdd({
    name: o.name,
    estoque_item_id: o.id,
    category_id: o.category_id,
    quantity: parsed.quantity ?? (o.min_quantity > o.stock ? o.min_quantity - o.stock : null),
    unit: parsed.unit,
    note: parsed.note,
  });
};

const addAndCheck = async (input: { name: string; estoque_item_id: string | null; category_id: string | null }) => {
  const r = await doAdd({ ...input, source: 'scanner' });
  const item = r && items.value.find((i) => i.id === r.id);
  if (item) void state.saveItem(item, { checked: true });
};

// ---- Editar ------------------------------------------------------------------
const editor = ref({ show: false, item: null as ShoppingItem | null, name: '', saving: false });
const openEditor = (item: ShoppingItem | null, name = '') => {
  if (readOnly.value) return;
  editor.value = { show: true, item, name, saving: false };
};

const submitAdd = async (input: AddItemInput) => {
  editor.value.saving = true;
  const r = await doAdd(input);
  editor.value.saving = false;
  if (r) {
    editor.value.show = false;
    quick.value = '';
  }
};

const submitUpdate = async (item: ShoppingItem, patch: ItemPatch) => {
  editor.value.saving = true;
  await state.saveItem(item, patch);
  editor.value.saving = false;
  editor.value.show = false;
  void state.refreshEstimates();
};

const submitRemove = async (item: ShoppingItem) => {
  editor.value.show = false;
  await state.remove(item);
};

const toggle = (item: ShoppingItem, value: boolean) => void state.saveItem(item, { checked: value });

// ---- Sugestões ---------------------------------------------------------------
const suggestionList = ref<ShoppingSuggestion[]>([]);
const suggestionsLoading = ref(false);
const showSuggestionsMobile = ref(false);
const suggestionSummary = computed(() =>
  (['low_stock', 'expiring', 'frequency', 'agenda'] as const)
    .map((k) => ({ k, n: suggestionList.value.filter((s) => s.kind === k).length }))
    .filter((x) => x.n)
    .map((x) => `${x.n} ${SUGGESTION_LABEL[x.k].toLowerCase()}`)
    .join(', '),
);

const loadSuggestions = async () => {
  if (!workspaceId.value || !listId.value || readOnly.value || list.value?.is_template) return;
  suggestionsLoading.value = true;
  try {
    suggestionList.value = await fetchSuggestions(workspaceId.value, listId.value);
  } catch {
    suggestionList.value = [];
  } finally {
    suggestionsLoading.value = false;
  }
};
watch(list, (l, old) => { if (l && l.id !== old?.id) void loadSuggestions(); });

const addSuggestion = (s: ShoppingSuggestion) =>
  doAdd({ name: s.name, estoque_item_id: s.estoque_item_id, quantity: s.quantity, category_id: s.category_id, source: 'suggestion' });

const addAllSuggestions = async (list: ShoppingSuggestion[]) => {
  for (const s of list) await addSuggestion(s);
};

// ---- Cato --------------------------------------------------------------------
const catoText = ref('');
const askCato = (text: string) => {
  const t = text.trim();
  if (!t || !list.value) return;
  catoText.value = '';
  cato.open();
  void cato.send(`Na lista de compras "${list.value.name}": ${t}`);
};

// ---- Menu --------------------------------------------------------------------
const confirmDelete = ref(false);
const deleting = ref(false);

const saveAsTemplate = async () => {
  if (!list.value || !workspaceId.value) return;
  try {
    await createList({ workspaceId: workspaceId.value, name: list.value.name, storeId: list.value.store_id, start: 'copy', sourceListId: list.value.id, isTemplate: true, budgetId: list.value.budget_id });
    toast.success('Modelo salvo. Ele aparece em Modelos, na tela de listas.');
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Não foi possível salvar o modelo.');
  }
};

const repeatList = async () => {
  if (!list.value || !workspaceId.value) return;
  try {
    const id = await createList({ workspaceId: workspaceId.value, name: list.value.name, storeId: list.value.store_id, start: 'copy', sourceListId: list.value.id, budgetId: list.value.budget_id });
    void router.push(`/shopping/${id}`);
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Não foi possível criar a lista.');
  }
};

const removeList = async () => {
  if (!list.value) return;
  deleting.value = true;
  try {
    await deleteList(list.value.id);
    void router.push('/shopping');
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Não foi possível excluir.');
  } finally {
    deleting.value = false;
    confirmDelete.value = false;
  }
};

const menuItems = computed(() => [
  ...(canShop.value ? [{ label: 'Modo mercado', onClick: () => void router.push(`/shopping/${listId.value}/market`) }] : []),
  ...(list.value?.is_template ? [] : [{ label: readOnly.value || list.value?.is_template ? 'Repetir esta lista' : 'Salvar como modelo', onClick: () => (readOnly.value ? repeatList() : saveAsTemplate()) }]),
  ...(list.value?.is_template ? [{ label: 'Usar este modelo', onClick: () => repeatList() }] : []),
  { label: 'Excluir lista', onClick: () => { confirmDelete.value = true; } },
]);
</script>
