<template>
  <section
    :aria-label="mode === 'card' ? 'Resumo da fatura' : 'Resumo da conta'"
    class="border-y border-gray-200 dark:border-white/[0.07]"
  >
    <!-- ─── Conta ─── -->
    <div v-if="mode === 'account' && account" class="grid grid-cols-1 sm:grid-cols-[1fr_1fr_1.6fr]">
      <div class="flex flex-col gap-1 py-3 sm:gap-1.5 sm:py-4 sm:pr-6">
        <span class="text-xs text-gray-500 dark:text-gray-400 sm:text-sm">{{ account.balanceLabel }}</span>
        <span class="text-[22px] font-semibold tabular-nums tracking-tight sm:text-2xl" :class="account.balance < 0 ? 'text-red-500 dark:text-red-400' : 'text-gray-900 dark:text-white'">
          {{ formatBRL(account.balance) }}
        </span>
        <span v-if="account.projected !== account.balance" class="text-xs text-gray-500 dark:text-gray-400">
          Fim do mês, com pendentes: <strong class="tabular-nums text-amber-600 dark:text-amber-400">{{ formatBRL(account.projected) }}</strong>
        </span>
      </div>

      <dl class="grid grid-cols-3 gap-2 border-t border-gray-200 py-3 text-sm tabular-nums dark:border-white/[0.07] sm:flex sm:flex-col sm:justify-center sm:gap-1.5 sm:border-l sm:border-t-0 sm:px-6 sm:py-4">
        <div class="sm:flex sm:justify-between">
          <dt class="text-xs text-gray-500 dark:text-gray-400 sm:text-sm">Saldo em {{ account.previousLabel }}</dt>
          <dd class="text-gray-900 dark:text-white">{{ formatBRL(account.previous) }}</dd>
        </div>
        <div class="sm:flex sm:justify-between">
          <dt class="text-xs text-gray-500 dark:text-gray-400 sm:text-sm">Entrou</dt>
          <dd class="text-green-600 dark:text-green-400">+ {{ formatBRL(account.inflow) }}</dd>
        </div>
        <div class="sm:flex sm:justify-between">
          <dt class="text-xs text-gray-500 dark:text-gray-400 sm:text-sm">Saiu</dt>
          <dd class="text-red-500 dark:text-red-400">− {{ formatBRL(account.outflow) }}</dd>
        </div>
      </dl>

      <div class="hidden flex-col justify-center gap-2 border-l border-gray-200 py-4 pl-6 dark:border-white/[0.07] sm:flex">
        <span class="text-sm text-gray-500 dark:text-gray-400">Saldo ao longo do mês</span>
        <svg
          v-if="sparkline"
          class="h-14 w-full"
          viewBox="0 0 300 56"
          preserveAspectRatio="none"
          role="img"
          :aria-label="`Saldo diário: de ${formatBRL(account.previous)} para ${formatBRL(account.balance)}`"
        >
          <line x1="0" :y1="sparkline.zeroY" x2="300" :y2="sparkline.zeroY" class="stroke-gray-200 dark:stroke-white/10" stroke-width="1" vector-effect="non-scaling-stroke" />
          <polyline :points="sparkline.points" fill="none" class="stroke-gray-700 dark:stroke-gray-300" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
        </svg>
        <span v-else class="text-xs text-gray-400">Poucos dias com movimento para desenhar</span>
      </div>
    </div>

    <!-- ─── Benefício: mesmo resumo da lista de cartões ─── -->
    <div v-else-if="mode === 'card' && card && isBenefit" class="grid grid-cols-1 sm:grid-cols-[1.4fr_1fr_auto]">
      <div class="flex flex-col justify-center gap-1.5 py-3 sm:py-4 sm:pr-6">
        <span class="text-xs text-gray-500 dark:text-gray-400 sm:text-sm">Uso do crédito de {{ card.invoiceLabel?.toLowerCase() || 'este mês' }}</span>
        <span class="flex items-center gap-2.5">
          <span class="flex h-2 flex-1 overflow-hidden rounded-full bg-gray-200 dark:bg-white/[0.08]" role="img" :aria-label="`${benefitPct}% do crédito do mês gasto`">
            <span class="rounded-full" :class="benefitPct >= 90 ? 'bg-red-500' : 'bg-teal-500'" :style="{ width: `${benefitPct}%` }"></span>
          </span>
          <span class="w-9 shrink-0 text-right text-xs tabular-nums text-gray-500 dark:text-gray-400">{{ benefitPct }}%</span>
        </span>
        <span class="text-xs text-gray-500 dark:text-gray-400">
          gastou <strong class="text-red-500 dark:text-red-400">{{ formatBRL(card.benefitSpent ?? 0) }}</strong>
          <template v-if="(card.benefitCredited ?? 0) > 0"> de <strong class="text-green-600 dark:text-green-400">{{ formatBRL(card.benefitCredited ?? 0) }}</strong> creditados</template>
          <template v-else> · nenhum crédito no mês</template>
        </span>
      </div>
      <div class="flex flex-col justify-center gap-1 border-t border-gray-200 py-3 dark:border-white/[0.07] sm:border-l sm:border-t-0 sm:px-6 sm:py-4">
        <span class="text-xs text-gray-500 dark:text-gray-400 sm:text-sm">Saldo disponível</span>
        <span class="text-[22px] font-semibold tabular-nums tracking-tight text-gray-900 dark:text-white sm:text-2xl">{{ formatBRL(card.benefitBalance ?? 0) }}</span>
        <span class="text-xs text-gray-400">inclui sobra de meses anteriores</span>
      </div>
      <div class="flex items-center gap-2 border-t border-gray-200 py-3 dark:border-white/[0.07] sm:border-l sm:border-t-0 sm:pl-6">
        <button v-role="'finance'" type="button" class="flex h-11 flex-1 items-center justify-center rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800 sm:h-10 sm:flex-none" @click="emit('add-expense')">+ Gasto</button>
        <button v-role="'finance'" type="button" class="flex h-11 flex-1 items-center justify-center rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800 sm:h-10 sm:flex-none" @click="emit('add-credit')">+ Crédito</button>
      </div>
    </div>

    <!-- ─── Cartão ─── -->
    <div v-else-if="mode === 'card' && card" class="grid grid-cols-1 sm:grid-cols-[1.1fr_1fr_1.4fr]">
      <div class="flex flex-col gap-1 py-3 sm:gap-1.5 sm:py-4 sm:pr-6">
        <span class="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 sm:text-sm">
          Fatura de {{ card.invoiceLabel?.toLowerCase() || 'este período' }}
          <span v-if="card.hasInvoice" class="rounded-full px-2 py-px text-[11px] font-semibold" :class="statusClass">{{ card.statusText }}</span>
        </span>
        <span class="text-[22px] font-semibold tabular-nums tracking-tight text-gray-900 dark:text-white sm:text-2xl">{{ formatBRL(card.total) }}</span>
        <span class="text-xs text-gray-500 dark:text-gray-400">
          <template v-if="isBenefit">Fatura = mês do calendário</template>
          <template v-if="card.closingLabel && !isBenefit">Fecha <strong class="text-gray-900 dark:text-white">{{ card.closingLabel }}</strong></template>
          <template v-if="card.dueDate && !isBenefit"> · vence <strong class="text-gray-900 dark:text-white">{{ shortDate(card.dueDate) }}</strong></template>
        </span>
      </div>

      <!-- Benefício: saldo disponível no lugar do limite; sem ações de pagamento -->
      <div v-if="isBenefit" class="flex flex-col justify-center gap-1 border-t border-gray-200 py-3 dark:border-white/[0.07] sm:border-l sm:border-t-0 sm:px-6 sm:py-4">
        <span class="text-xs text-gray-500 dark:text-gray-400 sm:text-sm">Saldo disponível</span>
        <span class="text-lg font-semibold tabular-nums text-teal-700 dark:text-teal-300 sm:text-xl">{{ formatBRL(card.benefitBalance ?? 0) }}</span>
        <span class="text-xs text-gray-400">créditos + estornos − gastos</span>
      </div>

      <div v-else class="flex flex-col justify-center gap-2 border-t border-gray-200 py-3 dark:border-white/[0.07] sm:border-l sm:border-t-0 sm:px-6 sm:py-4">
        <div class="flex justify-between gap-3 text-xs text-gray-500 dark:text-gray-400 sm:text-sm">
          <span>Limite usado <strong class="text-gray-900 dark:text-white">{{ limitPct }}%</strong></span>
          <span>Livre <strong class="tabular-nums text-gray-900 dark:text-white">{{ formatBRL(card.available) }}</strong></span>
        </div>
        <span class="flex h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-white/[0.08] sm:h-2" role="img" :aria-label="`${limitPct}% do limite usado`">
          <span class="bg-gray-500 dark:bg-gray-300" :style="{ width: `${limitPct}%` }"></span>
        </span>
        <span class="hidden text-xs text-gray-400 sm:block">de {{ formatBRL(card.limit) }}</span>
      </div>

      <div v-if="card.hasInvoice && !isBenefit" class="flex flex-col justify-center gap-2 border-t border-gray-200 py-3 dark:border-white/[0.07] sm:border-l sm:border-t-0 sm:py-4 sm:pl-6">
        <span class="hidden text-sm text-gray-500 dark:text-gray-400 sm:block">Ações da fatura</span>
        <div class="flex gap-2">
          <button v-role="'finance'" type="button" class="flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-semibold text-gray-900 hover:bg-brand-600 sm:h-10 sm:flex-none" @click="emit('pay')">
            <VIcon name="fa-hand-holding-usd" class="h-4 w-4" aria-hidden="true" />
            Pagar fatura
          </button>
          <button v-role="'finance'" type="button" class="hidden h-10 items-center gap-2 rounded-lg border border-gray-300 px-3 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800 sm:flex" @click="emit('adjust')">
            <VIcon name="fa-sync-alt" class="h-3.5 w-3.5 text-gray-400" aria-hidden="true" />
            Reajustar
          </button>
          <button v-role="'finance'" type="button" class="hidden h-10 items-center gap-2 rounded-lg border border-gray-300 px-3 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800 sm:flex" @click="emit('installments')">
            <VIcon name="fa-calculator" class="h-3.5 w-3.5 text-gray-400" aria-hidden="true" />
            Parcelar
          </button>
          <DropdownMenu v-role="'finance'"
            class="sm:hidden"
            :menu-items="[
              { label: 'Reajustar fatura', icon: 'fa-sync-alt', onClick: () => emit('adjust') },
              { label: 'Parcelar fatura', icon: 'fa-calculator', onClick: () => emit('installments') },
            ]"
            button-class="flex h-11 w-11 items-center justify-center rounded-lg border border-gray-300 text-gray-600 dark:border-gray-600 dark:text-gray-300"
            menu-class="absolute right-0 bottom-full z-40 mb-2 w-48 space-y-1 rounded-2xl border border-gray-200 bg-white p-2 shadow-lg dark:border-gray-700 dark:bg-gray-800"
          />
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
// Resumo do topo do Extrato. Conta: saldo (e previsão com pendentes), saldo
// do mês anterior, entradas/saídas e o saldo ao longo do mês. Cartão: total da
// fatura, status, fechamento/vencimento, limite e ações da fatura.
import { computed } from 'vue';
import DropdownMenu from '@/components/common/DropdownMenu.vue';
import { formatBRL } from '@/utils/transactionDisplay';

export interface AccountSummaryData {
  balanceLabel: string;
  balance: number;
  projected: number;
  previous: number;
  previousLabel: string;
  inflow: number;
  outflow: number;
  // Saldo no fim de cada dia com movimento, em ordem cronológica.
  series: number[];
}

export interface CardSummaryData {
  invoiceLabel: string | null;
  hasInvoice: boolean;
  status: string;
  statusText: string;
  total: number;
  // "03/10" (fatura exibida) ou "dia 3" quando não dá pra saber o mês.
  closingLabel: string | null;
  dueDate: string | null;
  limit: number;
  available: number;
  // Cartão de benefício: saldo disponível (null = cartão de crédito comum).
  benefitBalance?: number | null;
  benefitCredited?: number;
  benefitSpent?: number;
}

const props = defineProps<{
  mode: 'account' | 'card';
  account?: AccountSummaryData | null;
  card?: CardSummaryData | null;
}>();
const emit = defineEmits<{ pay: []; adjust: []; installments: []; 'add-expense': []; 'add-credit': [] }>();

const isBenefit = computed(() => props.card?.benefitBalance != null);
// Gasto ÷ creditado do mês (mesma conta da seção Benefícios em Cartões).
const benefitPct = computed(() => {
  const credited = props.card?.benefitCredited ?? 0;
  const spent = props.card?.benefitSpent ?? 0;
  if (credited <= 0) return spent > 0 ? 100 : 0;
  return Math.min(100, Math.round((spent / credited) * 100));
});

const shortDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

const statusClass = computed(() => ({
  open: 'bg-green-500/15 text-green-600 dark:text-green-400',
  closed: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  paid: 'bg-gray-500/15 text-gray-600 dark:text-gray-300',
}[props.card?.status ?? 'open'] ?? 'bg-green-500/15 text-green-600 dark:text-green-400'));

const limitPct = computed(() => {
  const card = props.card;
  if (!card || card.limit <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round(((card.limit - card.available) / card.limit) * 100)));
});

// Polilinha do saldo: saldo inicial + fim de cada dia com movimento.
const sparkline = computed(() => {
  const account = props.account;
  if (!account || account.series.length < 2) return null;
  const values = [account.previous, ...account.series];
  const min = Math.min(0, ...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const y = (v: number) => 4 + (1 - (v - min) / span) * 48;
  const step = 300 / (values.length - 1);
  return {
    points: values.map((v, i) => `${(i * step).toFixed(1)},${y(v).toFixed(1)}`).join(' '),
    zeroY: y(0).toFixed(1),
  };
});
</script>
