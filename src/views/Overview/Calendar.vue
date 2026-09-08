<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Calendário" />

    <div class="flex flex-col lg:flex-row gap-4 items-start">
      <div class="calendar-compact flex-1 min-w-0 w-full rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-white/[0.03]">
        <!-- Toggle de "Visão" (mesmo layout do toggle Despesas/Receitas de
             Categories.vue) — hoje só existe a financeira, mas o calendário
             é pensado pra futuramente ganhar outras visões (ex: Eventos)
             sem trocar de tela. Adicionar uma nova visão = só empilhar em
             `calendarViews` e ramificar o conteúdo renderizado
             (dayCellContent/DayDetailPanel) conforme `activeView`. -->
        <div class="flex p-1 bg-gray-100 dark:bg-gray-800 rounded-xl w-fit mb-3">
          <button
            v-for="view in calendarViews"
            :key="view.id"
            type="button"
            @click="activeView = view.id"
            class="px-4 py-2 text-sm font-medium rounded-lg transition-all duration-200"
            :class="activeView === view.id ? 'bg-white dark:bg-gray-700 text-brand-600 dark:text-brand-400 shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400'"
          >
            {{ view.label }}
          </button>
          <button
            type="button"
            disabled
            class="px-4 py-2 text-sm font-medium rounded-lg text-gray-400 dark:text-gray-600 cursor-not-allowed"
          >
            Eventos <span class="text-xs">(Em breve)</span>
          </button>
        </div>

        <FullCalendar ref="calendarRef" :options="calendarOptions">
          <template #dayCellContent="arg">
            <div class="flex flex-col items-center gap-0.5 py-0.5">
              <span>{{ arg.dayNumberText.replace('.', '') }}</span>
              <div v-if="daySummaries[isoDate(arg.date)]" class="flex gap-0.5">
                <span v-if="daySummaries[isoDate(arg.date)].receitas > 0" class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                <span v-if="daySummaries[isoDate(arg.date)].despesas > 0" class="w-1.5 h-1.5 rounded-full bg-red-500"></span>
                <span v-if="daySummaries[isoDate(arg.date)].cartoes > 0" class="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
              </div>
            </div>
          </template>
        </FullCalendar>
      </div>

      <DayDetailPanel
        :date="selectedDate"
        :summary="selectedSummary"
        :has-transactions="selectedHasTransactions"
        :loading="loading"
      />
    </div>
  </AdminLayout>
</template>

<script setup lang="ts">
import { ref, computed, watch } from "vue";
import AdminLayout from "@/components/layout/AdminLayout.vue";
import PageBreadcrumb from "@/components/common/PageBreadcrumb.vue";
import DayDetailPanel from "@/components/calendar/DayDetailPanel.vue";
import FullCalendar from "@fullcalendar/vue3";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import ptBrLocale from "@fullcalendar/core/locales/pt-br";
import { useWorkspaceStore } from "@/stores/workspace";
import { storeToRefs } from "pinia";
import { supabase } from "@/lib/supabase";

const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);

// Visões do calendário — só "financeiro" existe por enquanto. Uma futura
// visão de "Eventos" (ou outra) entra aqui como mais um item da lista; o
// resto da tela (bolinhas do dia, painel lateral) passaria a checar
// `activeView.value` pra decidir o que buscar/renderizar.
const calendarViews = [{ id: "financeiro", label: "Financeiro" }];
const activeView = ref(calendarViews[0].id);

interface DaySummary {
  receitas: number;
  despesas: number;
  cartoes: number;
  balanco: number;
  transferencias: number;
  hasRealTransactions: boolean;
}

const emptySummary: DaySummary = { receitas: 0, despesas: 0, cartoes: 0, balanco: 0, transferencias: 0, hasRealTransactions: false };

const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const daySummaries = ref<Record<string, DaySummary>>({});
const loading = ref(false);
const selectedDate = ref<Date>(new Date());
const calendarRef = ref();

const selectedSummary = computed<DaySummary>(() => daySummaries.value[isoDate(selectedDate.value)] || emptySummary);
const selectedHasTransactions = computed(() => selectedSummary.value.hasRealTransactions);

// Regras do resumo do dia — não existe um campo genérico de "agendado" em
// transactions (due_date só é usado internamente pra parcelamento de
// cartão, sempre igual a date). Vencimento futuro de verdade só existe em
// invoices.due_date (fatura) e subscriptions.next_due_date (assinatura).
// Cartão de crédito = compra no cartão no dia + fatura vencendo + assinatura
// no cartão vencendo. Transferência conta só a perna de saída (amount<0)
// pra não dobrar o valor (cada transferência é 2 linhas em transactions).
const fetchMonthData = async (rangeStart: Date, rangeEnd: Date) => {
  if (!currentWorkspace.value) return;
  loading.value = true;

  const from = isoDate(rangeStart);
  const to = isoDate(rangeEnd);
  const summaries: Record<string, DaySummary> = {};

  const ensure = (key: string): DaySummary => {
    if (!summaries[key]) summaries[key] = { receitas: 0, despesas: 0, cartoes: 0, balanco: 0, transferencias: 0, hasRealTransactions: false };
    return summaries[key];
  };

  try {
    const [txResult, invoicesResult, subsResult] = await Promise.all([
      supabase
        .from("transactions")
        .select("date, type, amount, account_id, credit_card_id")
        .eq("workspace_id", currentWorkspace.value.id)
        .gte("date", from)
        .lte("date", to),
      supabase
        .from("invoices")
        .select("due_date, total_amount")
        .eq("workspace_id", currentWorkspace.value.id)
        .gte("due_date", from)
        .lte("due_date", to),
      supabase
        .from("subscriptions")
        .select("next_due_date, amount, credit_card_id")
        .eq("workspace_id", currentWorkspace.value.id)
        .eq("active", true)
        .gte("next_due_date", from)
        .lte("next_due_date", to),
    ]);

    (txResult.data || []).forEach((tx: any) => {
      const day = String(tx.date).split("T")[0];
      const s = ensure(day);
      const amount = Math.abs(Number(tx.amount) || 0);
      if (tx.type === "income") {
        s.receitas += amount;
        s.hasRealTransactions = true;
      } else if (tx.type === "expense") {
        if (tx.credit_card_id) {
          s.cartoes += amount;
        } else {
          s.despesas += amount;
        }
        s.hasRealTransactions = true;
      } else if (tx.type === "transfer" && Number(tx.amount) < 0) {
        s.transferencias += amount;
        s.hasRealTransactions = true;
      } else if (tx.type === "transfer") {
        // perna de entrada — não soma no total, mas ainda conta como
        // transação existente pro botão "Visualizar" aparecer.
        s.hasRealTransactions = true;
      }
    });

    (invoicesResult.data || []).forEach((inv: any) => {
      const day = String(inv.due_date).split("T")[0];
      ensure(day).cartoes += Number(inv.total_amount) || 0;
    });

    (subsResult.data || []).forEach((sub: any) => {
      if (!sub.credit_card_id) return;
      const day = String(sub.next_due_date).split("T")[0];
      ensure(day).cartoes += Number(sub.amount) || 0;
    });

    Object.values(summaries).forEach((s) => {
      s.balanco = s.receitas - s.despesas;
    });

    daySummaries.value = summaries;
  } catch (error) {
    console.error("Erro ao carregar dados do calendário:", error);
  } finally {
    loading.value = false;
  }
};

// computed (não objeto fixo) pra que dayCellClassNames seja reavaliado
// quando selectedDate muda — o wrapper @fullcalendar/vue3 observa `options`
// e chama resetOptions() sozinho, atualizando a classe da célula sem precisar
// mexer no DOM na mão.
const calendarOptions = computed(() => ({
  plugins: [dayGridPlugin, interactionPlugin],
  initialView: "dayGridMonth",
  locale: ptBrLocale,
  headerToolbar: {
    left: "prev,next today",
    center: "title",
    right: "",
  },
  height: "auto",
  events: [],
  dayCellClassNames: (arg: any) => (isoDate(arg.date) === isoDate(selectedDate.value) ? ["cato-selected-day"] : []),
  dateClick: (info: any) => {
    selectedDate.value = info.date;
    // dayCellClassNames não é reaplicado automaticamente pelo resetOptions
    // do wrapper vue3 pra células já renderizadas — força recalcular.
    calendarRef.value?.getApi()?.render();
  },
  datesSet: (arg: any) => {
    fetchMonthData(arg.start, arg.end);
  },
}));

watch(currentWorkspace, () => {
  const api = calendarRef.value?.getApi();
  if (api) fetchMonthData(api.view.activeStart, api.view.activeEnd);
});
</script>

<style scoped>
/* Reduz o tamanho padrão bem espaçoso do FullCalendar (linhas/células
   grandes, botões grandes) pra caber mais compacto na tela. */
.calendar-compact :deep(.fc) {
  font-size: 0.8125rem;
}
.calendar-compact :deep(.fc .fc-toolbar) {
  margin-bottom: 0.75rem;
}
.calendar-compact :deep(.fc .fc-toolbar-title) {
  font-size: 1rem;
  font-weight: 600;
}
.calendar-compact :deep(.fc .fc-button) {
  padding: 0.25rem 0.6rem;
  font-size: 0.8125rem;
}
.calendar-compact :deep(.fc .fc-daygrid-day-number) {
  padding: 0.25rem;
}
.calendar-compact :deep(.fc .fc-col-header-cell) {
  padding: 0.35rem 0;
}
.calendar-compact :deep(.fc .fc-daygrid-day-frame) {
  min-height: 60px;
}
.calendar-compact :deep(.fc .fc-daygrid-body-natural .fc-daygrid-day-events) {
  margin-bottom: 0;
}
.calendar-compact :deep(.fc .fc-daygrid-day-frame) {
  cursor: pointer;
  transition: background-color 0.1s ease-in-out;
}
.calendar-compact :deep(.fc .fc-daygrid-day:hover .fc-daygrid-day-frame) {
  background-color: rgba(125, 125, 125, 0.12);
  border-radius: 0.5rem;
}
.calendar-compact :deep(.fc .fc-daygrid-day.cato-selected-day .fc-daygrid-day-frame) {
  background-color: rgb(245 158 11 / 0.4);
  border-radius: 0.5rem;
}
.calendar-compact :deep(.fc .fc-daygrid-day.cato-selected-day .fc-daygrid-day-number) {
  font-weight: 600;
}
.calendar-compact :deep(.fc .fc-day-today .fc-daygrid-day-frame) {
  border-radius: 0.5rem;
}
</style>
