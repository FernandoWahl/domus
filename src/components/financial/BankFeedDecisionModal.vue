<template>
  <BaseModal :show="!!entry" size="xl" :footer-close="false" @close="$emit('close')">
    <template #header>
      <div v-if="entry" class="flex min-w-0 items-center gap-3">
        <InstitutionAvatar :entry="entry" />
        <div class="min-w-0">
          <p class="truncate text-lg font-semibold text-gray-800 dark:text-white/90" :title="entryTitle(entry)">{{ entryTitle(entry) }}</p>
          <p class="text-xs text-gray-500 dark:text-gray-400">{{ positionLabel }}</p>
        </div>
      </div>
    </template>
    <template #headerActions>
      <span v-if="entry" :class="['mr-2 whitespace-nowrap text-lg font-bold', entry.direction === 'in' ? 'text-green-600 dark:text-green-400' : 'text-red-500']">
        {{ entry.direction === 'in' ? '+' : '−' }} {{ formatCurrency(entry.amount) }}
      </span>
    </template>

    <div v-if="entry" class="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
      <!-- Esquerda: como veio do banco + possível duplicado -->
      <section class="flex min-w-0 flex-col gap-4">
        <h3 class="text-xs font-semibold uppercase tracking-wider text-gray-400">Como veio do banco</h3>
        <dl class="flex flex-col gap-2 rounded-xl border border-gray-200 p-4 text-sm dark:border-gray-800">
          <div class="flex justify-between gap-3"><dt class="shrink-0 text-gray-500">Descrição</dt><dd class="min-w-0 truncate text-right text-gray-800 dark:text-gray-200" :title="entry.description || ''">{{ entry.description || '—' }}</dd></div>
          <div class="flex justify-between gap-3"><dt class="text-gray-500">Data</dt><dd class="text-gray-800 dark:text-gray-200">{{ formatDateTime(entry.date) }}</dd></div>
          <div class="flex justify-between gap-3"><dt class="shrink-0 text-gray-500">Conta no banco</dt><dd class="min-w-0 truncate text-right text-gray-800 dark:text-gray-200" :title="bankAccountLabel">{{ bankAccountLabel }}</dd></div>
          <div class="flex justify-between gap-3"><dt class="text-gray-500">Situação</dt><dd class="text-gray-800 dark:text-gray-200">{{ entry.bank_status === 'PENDING' ? 'Pendente no banco' : 'Lançado' }}</dd></div>
          <div v-if="entry.installment_total" class="flex justify-between gap-3"><dt class="text-gray-500">Parcela</dt><dd class="text-gray-800 dark:text-gray-200">{{ entry.installment_number }}/{{ entry.installment_total }}</dd></div>
          <div v-if="entry.installment_total_amount != null" class="flex justify-between gap-3"><dt class="text-gray-500">Valor total da compra</dt><dd class="text-gray-800 dark:text-gray-200">{{ formatCurrency(entry.installment_total_amount) }}</dd></div>
          <div v-if="entry.purchase_date" class="flex justify-between gap-3"><dt class="text-gray-500">Data da compra</dt><dd class="text-gray-800 dark:text-gray-200">{{ formatDate(`${entry.purchase_date}T12:00:00`) }}</dd></div>
          <div v-if="entry.bank_category" class="flex justify-between gap-3"><dt class="shrink-0 text-gray-500">Categoria do banco</dt><dd class="min-w-0 truncate text-right text-gray-800 dark:text-gray-200" :title="entry.bank_category">{{ entry.bank_category }}</dd></div>
        </dl>

        <template v-if="match">
          <h3 class="text-xs font-semibold uppercase tracking-wider text-gray-400">Parece com o que você já lançou</h3>
          <div class="flex flex-col gap-3 rounded-xl border border-blue-400/60 bg-blue-500/5 p-3">
            <div class="flex items-center justify-between gap-3 text-sm">
              <div class="min-w-0">
                <p class="truncate font-semibold text-gray-800 dark:text-white/90" :title="match.merchant_name || ''">{{ match.merchant_name || 'Lançamento' }}</p>
                <p class="text-xs text-gray-500 dark:text-gray-400">{{ formatDate(match.date) }} · {{ matchSourceLabel }}</p>
              </div>
              <span class="whitespace-nowrap font-semibold text-gray-800 dark:text-white/90">{{ formatCurrency(Number(match.amount)) }}</span>
            </div>
            <button v-role="'finance'"
              type="button"
              class="h-10 rounded-lg border border-blue-400 text-sm font-medium text-blue-600 hover:bg-blue-500/10 disabled:opacity-50 dark:text-blue-300"
              :disabled="busy"
              @click="doLink"
            >
              Vincular a este (não cria outro)
            </button>
          </div>
          <p class="text-xs text-gray-500 dark:text-gray-400">Vincular marca o seu lançamento como conferido com o banco. Nada é duplicado.</p>
        </template>
      </section>

      <!-- Direita: como vai entrar no Domus -->
      <section class="flex min-w-0 flex-col gap-4">
        <h3 class="text-xs font-semibold uppercase tracking-wider text-gray-400">Como vai entrar no Domus</h3>
        <div class="flex rounded-xl bg-gray-100 p-1 dark:bg-gray-800" role="radiogroup" aria-label="Tipo">
          <button
            v-for="opt in TYPE_OPTIONS"
            :key="opt.value"
            type="button"
            role="radio"
            :aria-checked="form.type === opt.value"
            :class="['h-9 flex-1 rounded-lg text-sm font-medium', form.type === opt.value ? `bg-white shadow-sm dark:bg-gray-700 ${opt.color}` : 'text-gray-500 dark:text-gray-400']"
            @click="form.type = opt.value"
          >
            {{ opt.label }}
          </button>
        </div>

        <label class="flex flex-col gap-1.5 text-sm">
          <span class="text-gray-500 dark:text-gray-400">Descrição</span>
          <input v-model="form.merchant_name" type="text" class="h-11 rounded-lg border border-gray-300 bg-transparent px-3 text-gray-800 focus:border-brand-500 focus:ring-2 focus:ring-brand-500 dark:border-gray-700 dark:text-white" />
        </label>

        <div class="flex flex-col gap-1.5 text-sm">
          <span class="text-gray-500 dark:text-gray-400">Vai para</span>
          <div class="flex gap-2">
            <button type="button" :class="methodClass('account')" @click="method = 'account'">Conta</button>
            <button type="button" :class="methodClass('credit_card')" @click="method = 'credit_card'">Cartão</button>
          </div>
          <AccountPicker v-if="method === 'account'" v-model="form.account_id" :accounts="accounts" />
          <CreditCardPicker v-else v-model="form.credit_card_id" :cards="cards" />
          <span v-if="linkedFromBank" class="text-xs text-gray-400">do vínculo da conta do banco</span>
        </div>

        <div class="flex flex-col gap-3">
          <div class="flex flex-col gap-1.5 text-sm">
            <span class="text-gray-500 dark:text-gray-400">Data</span>
            <DateTimeInput v-model="form.date" />
          </div>
          <div class="flex flex-col gap-1.5 text-sm">
            <span class="text-gray-500 dark:text-gray-400">Valor</span>
            <CurrencyInput v-model="form.amount" aria-label="Valor" />
          </div>
        </div>

        <div class="flex flex-col gap-1.5 text-sm">
          <span class="text-gray-500 dark:text-gray-400">Categoria</span>
          <CategoryPicker v-model="form.category_id" :categories="categoriesForType" :type="form.type" />
          <span v-if="entry.suggested_category_id && form.category_id === entry.suggested_category_id" class="text-xs text-violet-500 dark:text-violet-300">
            {{ entry.suggested_rule_id ? 'sugerida pela sua regra' : 'sugerida' }}
          </span>
        </div>

        <div class="flex flex-col gap-1.5 text-sm">
          <span class="text-gray-500 dark:text-gray-400">Tags</span>
          <TagMultiSelect v-model="form.tag_ids" :options="tags" />
        </div>

        <p v-if="errorMessage" class="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">{{ errorMessage }}</p>
      </section>
    </div>

    <template #footer>
      <div class="flex w-full flex-wrap items-center gap-2">
        <button v-role="'finance'" type="button" class="h-11 rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-700 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300" :disabled="busy" @click="doIgnore">Ignorar</button>
        <button v-if="hasNext" type="button" class="h-11 rounded-lg px-3 text-sm text-gray-500 dark:text-gray-400" :disabled="busy" @click="$emit('skip')">Pular</button>
        <span class="flex-1"></span>
        <button type="button" class="h-11 rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-700 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300" :disabled="busy" @click="$emit('close')">Fechar</button>
        <button v-role="'finance'"
          type="button"
          class="h-11 rounded-lg bg-brand-500 px-5 text-sm font-semibold text-gray-950 hover:bg-brand-600 disabled:opacity-50"
          :disabled="busy || !canImport"
          @click="doImport"
        >
          {{ busy ? 'Salvando…' : hasNext ? 'Importar e próximo' : 'Importar como novo' }}
        </button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, defineComponent, h, ref, watch } from 'vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import AccountPicker from '@/components/financial/AccountPicker.vue';
import CreditCardPicker from '@/components/financial/CreditCardPicker.vue';
import CategoryPicker from '@/components/financial/CategoryPicker.vue';
import TagMultiSelect from '@/components/common/TagMultiSelect.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import DateTimeInput from '@/components/ui/DateTimeInput.vue';
import { supabase } from '@/lib/supabase';
import { offerRuleFromCorrection } from '@/composables/useRulePrompt';
import { entryTitle, importEntry, linkEntry, setEntryStatus, type BankFeedEntry } from '@/composables/useBankFeed';

/* eslint-disable @typescript-eslint/no-explicit-any */
const props = defineProps<{
  entry: BankFeedEntry | null;
  position?: number;
  total?: number;
  accounts: any[];
  cards: any[];
  categories: any[];
  tags: any[];
}>();

const emit = defineEmits<{ close: []; decided: [entryId: string]; skip: [] }>();

const TYPE_OPTIONS = [
  { value: 'expense' as const, label: 'Despesa', color: 'text-red-500' },
  { value: 'income' as const, label: 'Receita', color: 'text-green-600 dark:text-green-400' },
];

const form = ref({
  type: 'expense' as 'income' | 'expense',
  merchant_name: '',
  date: '',
  amount: 0,
  account_id: null as string | null,
  credit_card_id: null as string | null,
  category_id: null as string | null,
  tag_ids: [] as string[],
});
const method = ref<'account' | 'credit_card'>('account');
const match = ref<any>(null);
const busy = ref(false);
const errorMessage = ref('');

const hasNext = computed(() => (props.total ?? 0) > 1);
const positionLabel = computed(() => (props.total ? `${props.position ?? 1} de ${props.total} a conferir` : 'Lançamento do banco'));
const linkedFromBank = computed(() => {
  const pa = props.entry?.pluggy_accounts;
  return method.value === 'account' ? !!pa?.account_id && pa.account_id === form.value.account_id : !!pa?.credit_card_id && pa.credit_card_id === form.value.credit_card_id;
});
const bankAccountLabel = computed(() => {
  const pa = props.entry?.pluggy_accounts;
  if (!pa) return '—';
  const bank = pa.pluggy_items?.connector_name;
  return [bank, pa.name, pa.number ? `•••• ${String(pa.number).slice(-4)}` : null].filter(Boolean).join(' · ');
});
const categoriesForType = computed(() => props.categories.filter((c) => c.type === form.value.type && !c.system_key));
const canImport = computed(() => form.value.amount > 0 && (method.value === 'account' ? !!form.value.account_id : !!form.value.credit_card_id));
const matchSourceLabel = computed(() => {
  const m = match.value;
  if (!m) return '';
  const where = m.credit_card_id ? props.cards.find((c) => c.id === m.credit_card_id)?.name : props.accounts.find((a) => a.id === m.account_id)?.name;
  return where ?? '';
});

watch(
  () => props.entry?.id,
  async () => {
    const e = props.entry;
    errorMessage.value = '';
    match.value = null;
    if (!e) return;
    const pa = e.pluggy_accounts;
    method.value = pa?.kind === 'credit' ? 'credit_card' : 'account';
    form.value = {
      type: e.direction === 'in' ? 'income' : 'expense',
      merchant_name: entryTitle(e),
      date: e.date,
      amount: Number(e.amount),
      account_id: pa?.account_id ?? null,
      credit_card_id: pa?.credit_card_id ?? null,
      category_id: e.suggested_category_id,
      tag_ids: [...(e.suggested_tag_ids ?? [])],
    };
    if (e.suggested_match_id) {
      const { data } = await supabase
        .from('transactions')
        .select('id, merchant_name, amount, date, account_id, credit_card_id')
        .eq('id', e.suggested_match_id)
        .maybeSingle();
      if (props.entry?.id === e.id) match.value = data;
    }
  },
  { immediate: true },
);

// Categoria some da lista ao trocar receita/despesa: limpa.
watch(() => form.value.type, () => {
  if (form.value.category_id && !categoriesForType.value.some((c) => c.id === form.value.category_id)) form.value.category_id = null;
});

const methodClass = (m: 'account' | 'credit_card') => [
  'h-9 flex-1 rounded-lg border text-sm font-medium',
  method.value === m ? 'border-brand-500 bg-brand-500/10 text-brand-600 dark:text-brand-400' : 'border-gray-300 text-gray-500 dark:border-gray-700 dark:text-gray-400',
];

const run = async (fn: () => Promise<void>) => {
  if (!props.entry) return;
  busy.value = true;
  errorMessage.value = '';
  try {
    await fn();
    emit('decided', props.entry.id);
  } catch (err: unknown) {
    errorMessage.value = err instanceof Error ? err.message : (err as any)?.message ?? 'Não foi possível salvar.';
  } finally {
    busy.value = false;
  }
};

const doImport = () => run(async () => {
  const e = props.entry!;
  const f = form.value;
  await importEntry(e.id, {
    type: f.type,
    merchant_name: f.merchant_name,
    date: f.date,
    amount: f.amount,
    account_id: method.value === 'account' ? f.account_id : null,
    credit_card_id: method.value === 'credit_card' ? f.credit_card_id : null,
    category_id: f.category_id,
    tag_ids: f.tag_ids,
  });
  // Categoria escolhida à mão (diferente da regra): oferece criar regra.
  if (f.category_id && f.category_id !== e.suggested_category_id) {
    const cat = props.categories.find((c) => c.id === f.category_id);
    offerRuleFromCorrection({
      workspaceId: e.workspace_id,
      description: e.description || f.merchant_name,
      amount: f.amount,
      type: f.type,
      categoryId: f.category_id,
      categoryName: cat?.name ?? '',
      accountId: method.value === 'account' ? f.account_id : null,
      creditCardId: method.value === 'credit_card' ? f.credit_card_id : null,
    });
  }
});

const doLink = () => run(async () => {
  if (!match.value) return;
  await linkEntry(props.entry!.id, match.value.id);
});

const doIgnore = () => run(async () => {
  await setEntryStatus(props.entry!.id, 'ignore');
});

const formatCurrency = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v || 0);
const formatDate = (v: string) => new Date(v).toLocaleDateString('pt-BR');
const formatDateTime = (v: string) => new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

// Logo do banco (ou iniciais) — mesmo visual da lista.
const InstitutionAvatar = defineComponent({
  props: { entry: { type: Object as () => BankFeedEntry, required: true } },
  setup(p) {
    return () => {
      const item = p.entry.pluggy_accounts?.pluggy_items;
      if (item?.connector_image_url) {
        return h('img', { src: item.connector_image_url, alt: '', class: 'size-10 shrink-0 rounded-xl bg-white object-contain p-1' });
      }
      const initials = (item?.connector_name ?? 'Banco').slice(0, 2);
      return h('span', { class: 'flex size-10 shrink-0 items-center justify-center rounded-xl bg-gray-200 text-sm font-bold text-gray-700 dark:bg-gray-700 dark:text-gray-200' }, initials);
    };
  },
});
</script>
