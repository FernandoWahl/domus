<template>
  <BaseModal :show="show" size="lg" :title="form.id ? 'Editar a pagar' : 'Novo a pagar'" :footer-close="false" @close="emit('close')">
    <form id="payable-form" class="space-y-4" @submit.prevent="save">
      <!-- Tipo: preenche categoria, multa/juros e fluxo (só na criação) -->
      <div>
        <p class="mb-1.5 text-sm font-medium text-gray-700 dark:text-gray-300">Tipo</p>
        <div class="flex flex-wrap gap-2" role="radiogroup" aria-label="Tipo de dívida">
          <button
            v-for="k in PAYABLE_KINDS"
            :key="k.value"
            type="button"
            role="radio"
            :aria-checked="form.kind === k.value"
            :disabled="!!form.id && (form.kind === 'financing') !== (k.value === 'financing')"
            class="inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm disabled:cursor-not-allowed disabled:opacity-40"
            :class="form.kind === k.value
              ? 'border-brand-500 bg-brand-50 text-brand-700 dark:border-brand-400 dark:bg-brand-500/10 dark:text-brand-300'
              : 'border-gray-300 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800'"
            @click="selectKind(k.value)"
          >
            <VIcon :name="k.icon" class="h-4 w-4" aria-hidden="true" />{{ k.label }}
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label for="pb-creditor" :class="LABEL">{{ isFinancing ? 'Banco / credor' : 'Para quem' }}</label>
          <input id="pb-creditor" v-model="form.creditor" list="pb-creditors" required :placeholder="isFinancing ? 'Ex.: CAIXA' : 'Ex.: Prefeitura'" :class="INPUT" />
          <datalist id="pb-creditors"><option v-for="c in knownCreditors" :key="c" :value="c"></option></datalist>
        </div>
        <div>
          <label for="pb-description" :class="LABEL">O que é</label>
          <input id="pb-description" v-model="form.description" :placeholder="isFinancing ? 'Ex.: Apartamento' : 'Ex.: IPTU 2027'" :class="INPUT" />
        </div>
      </div>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label for="pb-reference" :class="LABEL">{{ kind.referenceLabel }}</label>
          <input id="pb-reference" v-model="form.reference" :placeholder="kind.referencePlaceholder" :class="INPUT" />
        </div>
        <div>
          <label for="pb-category" :class="LABEL">Categoria do pagamento</label>
          <select id="pb-category" v-model="form.categoryId" :class="SELECT">
            <option value="">Sem categoria</option>
            <option v-for="c in categoryOptions" :key="c.id" :value="c.id">{{ c.label }}</option>
          </select>
        </div>
      </div>

      <div>
        <label for="pb-notes" :class="LABEL">Observações</label>
        <textarea id="pb-notes" v-model="form.notes" rows="2" placeholder="Ex.: combinado por telefone, débito automático na conta X, protocolo…" class="w-full rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-900 dark:border-gray-700 dark:text-white"></textarea>
      </div>

      <!-- Fluxo de caixa -->
      <div class="space-y-3 rounded-lg border border-gray-200 p-3 dark:border-gray-800">
        <label class="flex cursor-pointer items-start gap-3">
          <input v-model="form.inCashflow" type="checkbox" class="mt-1 h-4 w-4 rounded border-gray-300 text-brand-600" />
          <span>
            <span class="block text-sm font-medium text-gray-700 dark:text-gray-300">Entra no fluxo de caixa</span>
            <span class="block text-xs text-gray-500 dark:text-gray-400">Os itens em aberto aparecem na projeção de saldo no dia do vencimento. Desligado, a dívida fica só registrada aqui.</span>
          </span>
        </label>
        <div v-if="form.inCashflow">
          <label for="pb-account" :class="LABEL">Conta de onde sai</label>
          <select id="pb-account" v-model="form.paymentAccountId" required :class="SELECT">
            <option value="" disabled>Escolha a conta</option>
            <option v-for="a in accounts" :key="a.id" :value="a.id">{{ a.label }}</option>
          </select>
        </div>
      </div>

      <!-- Contrato do financiamento -->
      <fieldset v-if="isFinancing" class="space-y-3 rounded-lg border border-gray-200 p-3 dark:border-gray-800">
        <legend class="px-1 text-sm font-medium text-gray-700 dark:text-gray-300">Contrato</legend>
        <p class="text-xs text-gray-500 dark:text-gray-400">Use os dados do último demonstrativo do banco: saldo devedor na data da última parcela paga e quantas faltam.</p>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div>
            <label for="fin-system" :class="SMALL">Sistema</label>
            <select id="fin-system" v-model="fin.system" :class="SELECT">
              <option value="price">Price (parcela fixa)</option>
              <option value="sac">SAC (parcela cai)</option>
            </select>
          </div>
          <div>
            <label for="fin-rate" :class="SMALL">Juros % ao ano</label>
            <input id="fin-rate" v-model.number="fin.annual_rate" type="number" min="0" max="100" step="0.0001" required :class="INPUT" />
          </div>
          <div>
            <label for="fin-indexer" :class="SMALL">Correção (indexação)</label>
            <select id="fin-indexer" v-model="fin.indexer" :class="SELECT">
              <option value="tr">TR (poupança/FGTS)</option>
              <option value="ipca">IPCA</option>
              <option value="none">Sem correção</option>
            </select>
          </div>
          <div>
            <label for="fin-balance" :class="SMALL">Saldo devedor</label>
            <input id="fin-balance" v-model.number="fin.reference_balance" type="number" min="0" step="0.01" required :class="INPUT" />
          </div>
          <div>
            <label for="fin-date" :class="SMALL">Saldo em</label>
            <input id="fin-date" v-model="fin.reference_date" type="date" required :class="INPUT" />
          </div>
          <div>
            <label for="fin-months" :class="SMALL">Parcelas restantes</label>
            <input id="fin-months" v-model.number="fin.remaining_months" type="number" min="1" max="600" step="1" required :class="INPUT" />
          </div>
          <div>
            <label for="fin-day" :class="SMALL">Dia do vencimento</label>
            <input id="fin-day" v-model.number="fin.due_day" type="number" min="1" max="31" step="1" required :class="INPUT" />
          </div>
          <div>
            <label for="fin-insurance" :class="SMALL">Seguro por mês</label>
            <input id="fin-insurance" v-model.number="fin.insurance_monthly" type="number" min="0" step="0.01" :class="INPUT" />
          </div>
          <div>
            <label for="fin-fee" :class="SMALL">Taxa de administração</label>
            <input id="fin-fee" v-model.number="fin.admin_fee_monthly" type="number" min="0" step="0.01" :class="INPUT" />
          </div>
        </div>
        <p v-if="fin.indexer !== 'none'" class="text-xs text-gray-500 dark:text-gray-400">
          <template v-if="indexInfo">
            {{ fin.indexer.toUpperCase() }} do Banco Central: última {{ formatPct(indexInfo.last.value) }} ({{ formatDateBR(indexInfo.last.ref_date) }}),
            média de 12 meses {{ formatPct(indexInfo.avg) }} ao mês. Atualizado todo dia; as parcelas em aberto são recalculadas quando sai índice novo.
          </template>
          <template v-else>Índice ainda não carregado do Banco Central; a prévia sai sem correção.</template>
        </p>
        <div v-if="preview.length" class="rounded-lg bg-gray-50 p-3 text-sm dark:bg-gray-800/60">
          <p class="font-medium text-gray-700 dark:text-gray-200">
            Parcela estimada {{ formatBRL(preview[0].amount) }}
            <span class="font-normal text-gray-500 dark:text-gray-400">({{ formatBRL(preview[0].amortization) }} amortização + {{ formatBRL(preview[0].interest) }} juros + seguro e taxa)</span>
          </p>
          <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
            1ª em {{ formatDateBR(preview[0].due_date) }} · quitação em {{ formatDateBR(lastPreviewDue) }} · juros até o fim ~{{ formatBRL(previewInterest) }}.
            <template v-if="fin.indexer !== 'none' && indexInfo"> Inclui a correção pela {{ fin.indexer.toUpperCase() }} (meses futuros pela média); ao pagar, confira com o demonstrativo.</template>
          </p>
        </div>
        <p v-if="form.id" class="text-xs text-amber-700 dark:text-amber-400">Salvar recalcula todas as parcelas em aberto a partir desses dados.</p>
      </fieldset>

      <!-- Multa e juros por atraso -->
      <fieldset class="space-y-3 rounded-lg border border-gray-200 p-3 dark:border-gray-800">
        <legend class="px-1 text-sm font-medium text-gray-700 dark:text-gray-300">Multa e juros por atraso</legend>
        <div>
          <label for="pb-template" :class="SMALL">Modelo</label>
          <select id="pb-template" :value="formTemplate" :class="SELECT" @change="applyTemplate(($event.target as HTMLSelectElement).value)">
            <option v-for="t in CHARGE_TEMPLATES" :key="t.value" :value="t.value">{{ t.label }}</option>
            <option value="custom">Personalizado</option>
          </select>
        </div>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <label for="pb-fine-mode" :class="SMALL">Multa</label>
            <select id="pb-fine-mode" v-model="form.rule.fine_mode" :class="SELECT">
              <option value="none">Sem multa</option>
              <option value="fixed">Fixa</option>
              <option value="daily">Por dia</option>
            </select>
          </div>
          <div v-if="form.rule.fine_mode !== 'none'">
            <label for="pb-fine-pct" :class="SMALL">{{ form.rule.fine_mode === 'daily' ? '% ao dia' : '% da multa' }}</label>
            <input id="pb-fine-pct" v-model.number="form.rule.fine_pct" type="number" min="0" max="100" step="0.01" :class="INPUT" />
          </div>
          <div v-if="form.rule.fine_mode === 'daily'">
            <label for="pb-fine-cap" :class="SMALL">Teto (%)</label>
            <input id="pb-fine-cap" v-model.number="form.rule.fine_cap_pct" type="number" min="0" max="100" step="0.01" placeholder="sem teto" :class="INPUT" />
          </div>
          <div>
            <label for="pb-interest" :class="SMALL">Juros % ao mês</label>
            <input id="pb-interest" v-model.number="form.rule.interest_monthly_pct" type="number" min="0" max="100" step="0.01" :class="INPUT" />
          </div>
        </div>
        <p class="text-xs text-gray-500 dark:text-gray-400">Sobre o valor em aberto de cada item, a partir do dia seguinte ao vencimento. É uma estimativa: no pagamento dá para ajustar pelo boleto.</p>
      </fieldset>

      <!-- Itens (todos os tipos menos financiamento) -->
      <template v-if="!isFinancing">
        <!-- Campos do gerador ficam fora da validação do formulário (form="payable-generator"):
             o bloco recolhido com Total vazio travava o Salvar sem mostrar o motivo. -->
        <details class="rounded-lg border border-gray-200 p-3 dark:border-gray-800" :open="!form.items.length">
          <summary class="cursor-pointer text-sm font-medium text-gray-700 dark:text-gray-300">Gerar parcelas iguais</summary>
          <div class="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div class="col-span-2 sm:col-span-1">
              <label for="gen-total" :class="SMALL">Total</label>
              <input id="gen-total" v-model.number="generator.total" type="number" step="0.01" form="payable-generator" :class="INPUT" />
            </div>
            <div>
              <label for="gen-count" :class="SMALL">Parcelas</label>
              <input id="gen-count" v-model.number="generator.count" type="number" step="1" form="payable-generator" :class="INPUT" />
            </div>
            <div>
              <label for="gen-first" :class="SMALL">1º vencimento</label>
              <input id="gen-first" v-model="generator.firstDue" type="date" form="payable-generator" :class="INPUT" />
            </div>
            <div class="flex items-end">
              <Button variant="outline" size="sm" icon="plus" :disabled="!generatorValid" :on-click="applyGenerator">Gerar</Button>
            </div>
          </div>
          <p class="mt-2 text-xs text-gray-500 dark:text-gray-400">Adiciona as parcelas mensais à lista. Depois dá para mudar valor e data de cada uma.</p>
        </details>

        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <p class="text-sm font-medium text-gray-700 dark:text-gray-300">Itens</p>
            <p class="text-sm tabular-nums text-gray-500 dark:text-gray-400">Total {{ formatBRL(formTotal) }}</p>
          </div>
          <p v-if="!form.items.length" class="text-sm text-gray-500 dark:text-gray-400">Nenhum item ainda. Gere parcelas ou adicione um item.</p>
          <div v-for="(it, idx) in form.items" :key="it.key" class="grid grid-cols-[1fr_7rem] gap-2 sm:grid-cols-[1fr_7.5rem_9.5rem_auto]">
            <input v-model="it.description" :aria-label="`Descrição do item ${idx + 1}`" placeholder="Descrição (opcional)" :class="[INPUT, 'col-span-2 sm:col-span-1']" />
            <input v-model.number="it.amount" :aria-label="`Valor do item ${idx + 1}`" type="number" min="0.01" step="0.01" required :class="INPUT" />
            <input v-model="it.due_date" :aria-label="`Vencimento do item ${idx + 1}`" type="date" :class="INPUT" />
            <button
              type="button"
              class="col-span-2 inline-flex h-11 items-center justify-center rounded-lg px-3 text-sm text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 sm:col-span-1 dark:text-red-400 dark:hover:bg-red-500/10"
              :disabled="it.paid > 0.005"
              :title="it.paid > 0.005 ? 'Item com pagamento não pode ser removido' : 'Remover item'"
              @click="removeItem(idx)"
            >Remover</button>
            <p v-if="it.paid > 0.005" class="col-span-2 -mt-1 text-xs text-gray-500 sm:col-span-4 dark:text-gray-400">{{ formatBRL(it.paid) }} já pago neste item</p>
          </div>
          <p class="text-xs text-gray-500 dark:text-gray-400">Sem data (ex.: dívida esperando negociação)? Deixe o vencimento em branco: o item nunca fica vencido nem entra no fluxo de caixa.</p>
          <Button variant="outline" size="sm" icon="plus" :on-click="addItem">Adicionar item</Button>
        </div>
      </template>
    </form>
    <template #footer>
      <div class="flex justify-end gap-3">
        <Button variant="outline" size="sm" icon="cancel" :on-click="() => emit('close')">Cancelar</Button>
        <Button variant="primary" size="sm" icon="save" type="submit" form="payable-form" :disabled="saving || (!isFinancing && !form.items.length)">Salvar</Button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
// Criar/editar a pagar: tipo (preset), fluxo de caixa, multa/juros e itens —
// ou, no financiamento, o contrato (as parcelas vêm do banco, save_payable →
// _regenerate_financing).
import { computed, ref, watch } from 'vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import { formatBRL } from '@/utils/currency';
import { formatDateBR } from '@/utils/recurrence';
import {
  CHARGE_TEMPLATES, NO_CHARGES, PAYABLE_KINDS, financingSchedule, indexRateLookup, kindInfo, matchTemplate, splitInstallments,
  type ChargeRule, type IndexRate, type PayableKind,
} from '@/utils/payables';
import type { FinancingRow, Option, PayableRow } from './types';

const props = defineProps<{
  show: boolean;
  payable: PayableRow | null;
  workspaceId: string;
  accounts: Option[];
  categoryOptions: Option[];
  knownCreditors: string[];
}>();
const emit = defineEmits<{ close: []; saved: [] }>();

const INPUT = 'h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-900 dark:border-gray-700 dark:text-white';
const SELECT = `${INPUT} dark:bg-gray-900`;
const LABEL = 'mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300';
const SMALL = 'mb-1.5 block text-xs text-gray-500 dark:text-gray-400';

const { success, error: showError } = useToast();
const todayIso = () => new Date().toLocaleDateString('sv-SE');

interface FormItem { key: string; id: string | null; description: string; amount: number; due_date: string; paid: number }

let keySeq = 0;
const newKey = () => `n${++keySeq}`;

const emptyFinancing = (): FinancingRow => ({
  bank: null, contract_number: null, system: 'price', annual_rate: 0, indexer: 'tr',
  reference_balance: 0, reference_date: todayIso(), remaining_months: 120, due_day: new Date().getDate(),
  insurance_monthly: 0, admin_fee_monthly: 0,
});

const saving = ref(false);
const form = ref({
  id: null as string | null, kind: 'other' as PayableKind, creditor: '', description: '', reference: '', notes: '', categoryId: '',
  inCashflow: false, paymentAccountId: '', rule: { ...NO_CHARGES } as ChargeRule, items: [] as FormItem[],
});
const fin = ref<FinancingRow>(emptyFinancing());
const generator = ref({ total: 0, count: 1, firstDue: todayIso() });

const kind = computed(() => kindInfo(form.value.kind));
const isFinancing = computed(() => form.value.kind === 'financing');

// Recarrega o formulário a cada abertura.
watch(() => props.show, (open) => {
  if (!open) return;
  const p = props.payable;
  generator.value = { total: 0, count: 1, firstDue: todayIso() };
  if (!p) {
    form.value = { id: null, kind: 'other', creditor: '', description: '', reference: '', notes: '', categoryId: '', inCashflow: false, paymentAccountId: '', rule: { ...NO_CHARGES }, items: [] };
    fin.value = emptyFinancing();
    return;
  }
  form.value = {
    id: p.id,
    kind: p.kind,
    creditor: p.creditor,
    description: p.description ?? '',
    reference: p.reference ?? '',
    notes: p.notes ?? '',
    categoryId: p.category_id ?? '',
    inCashflow: p.in_cashflow,
    paymentAccountId: p.payment_account_id ?? '',
    rule: {
      fine_mode: p.fine_mode, fine_pct: Number(p.fine_pct) || 0,
      fine_cap_pct: p.fine_cap_pct == null ? null : Number(p.fine_cap_pct), interest_monthly_pct: Number(p.interest_monthly_pct) || 0,
    },
    items: [...p.payable_items]
      .sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || a.position - b.position)
      .map((i) => ({
        key: i.id, id: i.id, description: i.description ?? '', amount: Number(i.amount), due_date: i.due_date ?? '',
        paid: i.payable_payments.reduce((s, pp) => s + Number(pp.amount), 0),
      })),
  };
  fin.value = p.payable_financing ? { ...p.payable_financing } : emptyFinancing();
});

// Preset do tipo: só em dívida nova (editar não sobrescreve o que já foi escolhido).
const selectKind = (value: PayableKind) => {
  form.value.kind = value;
  if (form.value.id) return;
  const info = kindInfo(value);
  const category = info.category ? props.categoryOptions.find((c) => c.label === info.category) : null;
  form.value.categoryId = category?.id ?? '';
  const template = CHARGE_TEMPLATES.find((t) => t.value === info.chargeTemplate);
  if (template) form.value.rule = { ...template.rule };
  form.value.inCashflow = info.inCashflow;
  if (info.inCashflow && !form.value.paymentAccountId) form.value.paymentAccountId = props.accounts[0]?.id ?? '';
};

// Campo numérico vazio vira '' no v-model.number; teto vazio = sem teto.
const normalizedRule = (r: ChargeRule): ChargeRule => ({
  fine_mode: r.fine_mode,
  fine_pct: r.fine_mode === 'none' ? 0 : Number(r.fine_pct) || 0,
  fine_cap_pct: r.fine_mode === 'daily' && r.fine_cap_pct !== null && String(r.fine_cap_pct) !== '' ? Number(r.fine_cap_pct) : null,
  interest_monthly_pct: Number(r.interest_monthly_pct) || 0,
});
const formTemplate = computed(() => matchTemplate(normalizedRule(form.value.rule)));
const applyTemplate = (value: string) => {
  const t = CHARGE_TEMPLATES.find((x) => x.value === value);
  if (t) form.value.rule = { ...t.rule };
};

// ─── Itens ──────────────────────────────────────────────────────────────────
const formTotal = computed(() => Math.round(form.value.items.reduce((s, i) => s + (Number(i.amount) || 0), 0) * 100) / 100);
const generatorValid = computed(() => generator.value.total > 0 && generator.value.count >= 1 && generator.value.count <= 120 && !!generator.value.firstDue);

const applyGenerator = () => {
  const label = form.value.description.trim() || 'Parcela';
  const generated = splitInstallments(generator.value.total, generator.value.count, generator.value.firstDue, label);
  form.value.items.push(...generated.map((g) => ({ key: newKey(), id: null, description: g.description, amount: g.amount, due_date: g.due_date, paid: 0 })));
};
const addItem = () => {
  form.value.items.push({ key: newKey(), id: null, description: '', amount: 0, due_date: form.value.kind === 'personal' ? '' : todayIso(), paid: 0 });
};
const removeItem = (idx: number) => {
  if (form.value.items[idx]?.paid > 0.005) return;
  form.value.items.splice(idx, 1);
};

// ─── Financiamento: prévia ──────────────────────────────────────────────────
// Índices do Banco Central (index_rates, atualizado pelo cron) pra prévia.
const indexRates = ref<Record<'tr' | 'ipca', IndexRate[]>>({ tr: [], ipca: [] });
const loadIndexRates = async () => {
  const since = new Date(Date.now() - 800 * 86_400_000).toISOString().slice(0, 10);
  const { data, error } = await supabase.from('index_rates').select('index, ref_date, value').gte('ref_date', since).order('ref_date');
  if (error) {
    console.error('Erro ao carregar índices:', error.message);
    return;
  }
  const next: Record<'tr' | 'ipca', IndexRate[]> = { tr: [], ipca: [] };
  (data ?? []).forEach((r) => next[r.index as 'tr' | 'ipca']?.push({ ref_date: r.ref_date, value: Number(r.value) }));
  indexRates.value = next;
};
watch(() => props.show && isFinancing.value, (need) => { if (need && !indexRates.value.tr.length) loadIndexRates(); }, { immediate: true });

const currentRates = computed(() => (fin.value.indexer === 'none' ? [] : indexRates.value[fin.value.indexer]));
const indexInfo = computed(() => {
  const rates = currentRates.value;
  if (!rates.length) return null;
  const last = rates[rates.length - 1];
  const lookup = indexRateLookup(fin.value.indexer, rates, Number(fin.value.due_day) || 1);
  // Média = o que se usa pros meses sem índice: pega um vencimento bem no futuro.
  return { last, avg: lookup('2999-12-10') };
});
const formatPct = (v: number) => `${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}%`;

const fullPreview = computed(() => (isFinancing.value
  ? financingSchedule({
      balance: Number(fin.value.reference_balance) || 0,
      annualRate: Number(fin.value.annual_rate) || 0,
      months: Number(fin.value.remaining_months) || 0,
      system: fin.value.system,
      referenceDate: fin.value.reference_date,
      dueDay: Number(fin.value.due_day) || 0,
      insurance: Number(fin.value.insurance_monthly) || 0,
      adminFee: Number(fin.value.admin_fee_monthly) || 0,
      rateFor: indexRateLookup(fin.value.indexer, currentRates.value, Number(fin.value.due_day) || 1),
    })
  : []));
const preview = computed(() => fullPreview.value.slice(0, 3));
const lastPreviewDue = computed(() => fullPreview.value[fullPreview.value.length - 1]?.due_date ?? null);
const previewInterest = computed(() => fullPreview.value.reduce((s, p) => s + p.interest, 0));

// ─── Salvar ─────────────────────────────────────────────────────────────────
const save = async () => {
  if (!form.value.creditor.trim()) return;
  if (!isFinancing.value && !form.value.items.length) return;
  saving.value = true;
  try {
    const { error } = await supabase.rpc('save_payable', {
      p: {
        id: form.value.id,
        workspace_id: props.workspaceId,
        kind: form.value.kind,
        creditor: form.value.creditor.trim(),
        description: form.value.description.trim() || null,
        reference: form.value.reference.trim() || null,
        notes: form.value.notes.trim() || null,
        category_id: form.value.categoryId || null,
        in_cashflow: form.value.inCashflow,
        payment_account_id: form.value.paymentAccountId || null,
        ...normalizedRule(form.value.rule),
        items: isFinancing.value ? [] : form.value.items.map((i) => ({
          id: i.id,
          description: i.description.trim() || null,
          amount: Number(i.amount),
          due_date: i.due_date || null,
        })),
        financing: isFinancing.value ? { ...fin.value, contract_number: form.value.reference.trim() || null, bank: form.value.creditor.trim() } : null,
      },
    });
    if (error) throw error;
    success(form.value.id ? 'A pagar atualizado.' : 'A pagar criado.');
    emit('saved');
  } catch (err) {
    console.error('Erro ao salvar a pagar:', err);
    // Mensagens do save_payable já são para o usuário (item pago, valor, vencimento).
    const message = (err as { message?: string })?.message;
    showError(message && message !== 'Access denied' ? message : 'Não foi possível salvar o a pagar.');
  } finally {
    saving.value = false;
  }
};
</script>
