<template>
  <BaseModal :show="show" size="lg" title="Nova lista" :footer-close="false" @close="emit('close')">
    <form class="space-y-5" @submit.prevent="submit">
      <div class="grid gap-4 sm:grid-cols-2">
        <label class="space-y-1.5">
          <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Nome</span>
          <input ref="nameInput" v-model="form.name" required maxlength="80" :class="inputClass" placeholder="Ex.: Mercado da semana" />
        </label>
        <div class="space-y-1.5">
          <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Loja <span class="font-normal text-gray-500">(opcional)</span></span>
          <select v-if="!newStore" v-model="form.storeId" :class="inputClass" aria-label="Loja" @change="onStoreChange">
            <option :value="null">Sem loja</option>
            <option v-for="s in stores" :key="s.id" :value="s.id">{{ s.name }}</option>
            <option value="__new">+ Nova loja…</option>
          </select>
          <div v-else class="flex gap-2">
            <label class="flex-1"><span class="sr-only">Nome da loja</span><input v-model="form.storeName" maxlength="60" :class="inputClass" placeholder="Ex.: Atacadão" /></label>
            <button type="button" class="h-11 rounded-lg px-3 text-sm text-gray-600 dark:text-gray-300" @click="newStore = false; form.storeName = ''">Cancelar</button>
          </div>
        </div>
      </div>

      <fieldset class="space-y-2">
        <legend class="mb-2 text-sm font-medium text-gray-700 dark:text-gray-300">Começar com</legend>
        <label :class="optionClass(form.start === 'empty')"><input v-model="form.start" type="radio" value="empty" class="mt-0.5 h-4 w-4 accent-brand-500" /><span class="font-medium">Lista vazia</span></label>
        <label v-if="carry.count" :class="optionClass(form.start === 'carryover')">
          <input v-model="form.start" type="radio" value="carryover" class="mt-0.5 h-4 w-4 accent-brand-500" />
          <span><span class="font-medium">O que ficou da última{{ storeLabel ? ` no ${storeLabel}` : '' }}</span><br><span class="text-xs text-gray-500 dark:text-gray-400">{{ carry.count }} {{ carry.count === 1 ? 'item' : 'itens' }}: {{ carry.names.slice(0, 4).join(', ') }}{{ carry.count > 4 ? '…' : '' }}</span></span>
        </label>
        <label v-if="templates.length" :class="optionClass(form.start === 'template')">
          <input v-model="form.start" type="radio" value="template" class="mt-0.5 h-4 w-4 accent-brand-500" />
          <span class="flex-1 space-y-2"><span class="block font-medium">Um modelo</span>
            <select v-if="form.start === 'template'" v-model="form.templateId" :class="inputClass" aria-label="Modelo">
              <option v-for="t in templates" :key="t.id" :value="t.id">{{ t.name }} ({{ t.total }})</option>
            </select>
          </span>
        </label>
        <label v-if="completed.length" :class="optionClass(form.start === 'repeat')">
          <input v-model="form.start" type="radio" value="repeat" class="mt-0.5 h-4 w-4 accent-brand-500" />
          <span class="flex-1 space-y-2"><span class="block font-medium">Repetir uma lista concluída</span>
            <select v-if="form.start === 'repeat'" v-model="form.repeatId" :class="inputClass" aria-label="Lista concluída">
              <option v-for="c in completed" :key="c.id" :value="c.id">{{ c.name }}{{ c.store ? ` · ${c.store.name}` : '' }} · {{ fmtDate(c.completed_at) }}</option>
            </select>
          </span>
        </label>
      </fieldset>

      <label :class="[optionClass(form.includeSuggestions), 'border-dashed']">
        <input v-model="form.includeSuggestions" type="checkbox" class="mt-0.5 h-4 w-4 accent-brand-500" />
        <span><span class="font-medium">Já incluir as sugestões</span><br><span class="text-xs text-gray-500 dark:text-gray-400">{{ suggestionHint }}</span></span>
      </label>

      <div class="grid gap-4 sm:grid-cols-2">
        <label class="space-y-1.5">
          <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Orçamento que acompanha <span class="font-normal text-gray-500">(opcional)</span></span>
          <select v-model="form.budgetId" :class="inputClass">
            <option :value="null">Nenhum</option>
            <option v-for="b in budgets" :key="b.budget_id" :value="b.budget_id">{{ b.name }} — {{ formatBRL(Math.max(b.amount_limit - b.current_spent, 0)) }} livres</option>
          </select>
        </label>
        <label class="space-y-1.5">
          <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Evento da agenda <span class="font-normal text-gray-500">(opcional)</span></span>
          <select v-model="form.eventId" :class="inputClass">
            <option :value="null">Nenhum</option>
            <option v-for="e in events" :key="e.id" :value="e.id">{{ e.title }} — {{ fmtDate(e.starts_on) }}</option>
          </select>
        </label>
      </div>
      <label class="flex min-h-11 items-center gap-3 text-sm text-gray-600 dark:text-gray-300">
        <input v-model="form.isTemplate" type="checkbox" class="h-5 w-5 accent-brand-500" />
        Criar como modelo (pra repetir depois; não aparece nas listas ativas)
      </label>
    </form>
    <template #footer>
      <div class="flex justify-end gap-3">
        <Button variant="outline" size="sm" icon="cancel" :on-click="() => emit('close')">Cancelar</Button>
        <Button variant="primary" size="sm" icon="save" :disabled="saving || !form.name.trim()" :on-click="submit">{{ saving ? 'Criando...' : form.isTemplate ? 'Criar modelo' : 'Criar lista' }}</Button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
// Nova lista: loja (existente ou nova), por onde começar (vazia, o que ficou
// da última na loja, modelo, repetir concluída), sugestões, orçamento e
// evento da agenda.
import { computed, nextTick, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import { useToast } from '@/composables/useToast';
import { formatBRL } from '@/utils/currency';
import {
  countCarryover, createList, listBudgets, listShoppingLists, listStores, suggestions, upcomingEvents,
  type BudgetOption, type EventOption, type ShoppingListWithCounts, type ShoppingStore,
} from '@/composables/useShopping';

const props = defineProps<{ show: boolean; workspaceId: string | null; presetTemplateId?: string | null; presetRepeatId?: string | null }>();
const emit = defineEmits<{ close: []; created: [id: string] }>();

const router = useRouter();
const toast = useToast();

const inputClass = 'h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-900 focus:border-brand-400 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white';
const optionClass = (on: boolean) => [
  'flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm text-gray-800 dark:text-gray-100',
  on ? 'border-brand-500 bg-brand-500/5' : 'border-gray-200 dark:border-gray-700',
];

const nameInput = ref<HTMLInputElement | null>(null);
const stores = ref<ShoppingStore[]>([]);
const templates = ref<ShoppingListWithCounts[]>([]);
const completed = ref<ShoppingListWithCounts[]>([]);
const budgets = ref<BudgetOption[]>([]);
const events = ref<EventOption[]>([]);
const carry = ref({ count: 0, names: [] as string[] });
const suggestionCount = ref({ low: 0, expiring: 0 });
const newStore = ref(false);
const saving = ref(false);

const blank = () => ({
  name: '', storeId: null as string | null, storeName: '',
  start: 'empty' as 'empty' | 'carryover' | 'template' | 'repeat',
  templateId: null as string | null, repeatId: null as string | null,
  includeSuggestions: true, budgetId: null as string | null, eventId: null as string | null, isTemplate: false,
});
const form = ref(blank());

const storeLabel = computed(() => stores.value.find((s) => s.id === form.value.storeId)?.name ?? '');
const suggestionHint = computed(() => {
  const { low, expiring } = suggestionCount.value;
  if (!low && !expiring) return 'nada acabando ou vencendo agora';
  return `estoque acabando (${low}) e vencendo (${expiring}) — dá pra tirar depois`;
});
const fmtDate = (iso: string | null) => (iso ? new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '');

const refreshCarry = async () => {
  if (!props.workspaceId) return;
  carry.value = await countCarryover(props.workspaceId, form.value.storeId).catch(() => ({ count: 0, names: [] }));
  if (!carry.value.count && form.value.start === 'carryover') form.value.start = 'empty';
  if (carry.value.count && form.value.start === 'empty') form.value.start = 'carryover';
};

const onStoreChange = () => {
  if (form.value.storeId === '__new') {
    form.value.storeId = null;
    newStore.value = true;
    return;
  }
  void refreshCarry();
};

watch(() => props.show, async (show) => {
  if (!show || !props.workspaceId) return;
  const ws = props.workspaceId;
  form.value = blank();
  newStore.value = false;
  if (props.presetTemplateId) { form.value.start = 'template'; form.value.templateId = props.presetTemplateId; }
  if (props.presetRepeatId) { form.value.start = 'repeat'; form.value.repeatId = props.presetRepeatId; }
  await nextTick();
  nameInput.value?.focus();
  const [s, t, c, b, e, sug] = await Promise.all([
    listStores(ws), listShoppingLists(ws, 'templates'), listShoppingLists(ws, 'completed'),
    listBudgets(ws).catch(() => []), upcomingEvents(ws).catch(() => []), suggestions(ws, null).catch(() => []),
  ]);
  stores.value = s;
  templates.value = t;
  completed.value = c;
  budgets.value = b;
  events.value = e;
  suggestionCount.value = { low: sug.filter((x) => x.kind === 'low_stock').length, expiring: sug.filter((x) => x.kind === 'expiring').length };
  if (form.value.start === 'template' && form.value.templateId) {
    const tpl = t.find((x) => x.id === form.value.templateId);
    if (tpl) { form.value.name = tpl.name; form.value.storeId = tpl.store_id; form.value.budgetId = tpl.budget_id; }
  } else if (form.value.start === 'repeat' && form.value.repeatId) {
    const src = c.find((x) => x.id === form.value.repeatId);
    if (src) { form.value.name = src.name; form.value.storeId = src.store_id; form.value.budgetId = src.budget_id; }
  }
  if (!form.value.templateId && t.length) form.value.templateId = t[0].id;
  if (!form.value.repeatId && c.length) form.value.repeatId = c[0].id;
  if (!form.value.budgetId) form.value.budgetId = b.find((x) => /mercado|supermercado|alimenta/i.test(x.name))?.budget_id ?? null;
  if (form.value.start === 'empty') void refreshCarry();
});

const submit = async () => {
  if (!props.workspaceId || !form.value.name.trim() || saving.value) return;
  saving.value = true;
  try {
    const f = form.value;
    const id = await createList({
      workspaceId: props.workspaceId,
      name: f.name.trim(),
      storeId: newStore.value ? null : f.storeId,
      storeName: newStore.value ? f.storeName.trim() || null : null,
      start: f.start === 'template' || f.start === 'repeat' ? 'copy' : f.start,
      sourceListId: f.start === 'template' ? f.templateId : f.start === 'repeat' ? f.repeatId : null,
      includeSuggestions: f.includeSuggestions && !f.isTemplate,
      budgetId: f.budgetId,
      calendarEventId: f.eventId,
      isTemplate: f.isTemplate,
    });
    emit('created', id);
    emit('close');
    if (!f.isTemplate) void router.push(`/shopping/${id}`);
    else toast.success('Modelo criado.');
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Não foi possível criar a lista.');
  } finally {
    saving.value = false;
  }
};
</script>
