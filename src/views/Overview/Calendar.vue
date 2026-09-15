<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Calendário" />

    <div class="flex flex-col lg:flex-row gap-3 lg:gap-4 items-start">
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

        <!-- Tooltip do mapa de calor — segue o mouse. `title` nativo não é
             confiável (delay do SO, não aparece em automação/alguns setups),
             então renderiza a própria caixa. -->
        <Teleport to="body">
          <div
            v-if="heatTooltip.visible"
            class="fixed z-[9999] pointer-events-none px-2.5 py-1.5 rounded-lg text-xs font-medium text-white bg-gray-900 dark:bg-gray-700 shadow-lg whitespace-nowrap"
            :style="{ left: `${heatTooltip.x + 12}px`, top: `${heatTooltip.y + 12}px` }"
          >
            {{ heatTooltip.text }}
          </div>
        </Teleport>
      </div>

      <DayDetailPanel
        :date="selectedDate"
        :summary="selectedSummary"
        :loading="loading"
        :min-expense="minExpense"
        :max-expense="maxExpense"
      />
    </div>
  </AdminLayout>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from "vue";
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

// height:auto — a altura vem do min-height das células (aspectRatio sozinho
// não sobe as linhas quando height é auto).
const isNarrow = ref(typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches);
let narrowMq: MediaQueryList | null = null;
const syncNarrow = () => {
  isNarrow.value = !!narrowMq?.matches;
  nextTick(() => calendarRef.value?.getApi()?.updateSize());
};
onMounted(() => {
  narrowMq = window.matchMedia("(max-width: 1023px)");
  syncNarrow();
  narrowMq.addEventListener("change", syncNarrow);
});
onUnmounted(() => {
  narrowMq?.removeEventListener("change", syncNarrow);
});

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
  // Só soma expense (conta+cartão) direto de `transactions`, sem os extras
  // de invoices/subscriptions que entram em `cartoes` — mantém a métrica
  // do mapa de calor consistente com o que get_daily_expense_minmax calcula.
  gastoTotal: number;
}

const emptySummary: DaySummary = { receitas: 0, despesas: 0, cartoes: 0, balanco: 0, transferencias: 0, hasRealTransactions: false, gastoTotal: 0 };

const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const daySummaries = ref<Record<string, DaySummary>>({});
const loading = ref(false);
const selectedDate = ref<Date>(new Date());
const calendarRef = ref();

const selectedSummary = computed<DaySummary>(() => daySummaries.value[isoDate(selectedDate.value)] || emptySummary);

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
    if (!summaries[key]) summaries[key] = { receitas: 0, despesas: 0, cartoes: 0, balanco: 0, transferencias: 0, hasRealTransactions: false, gastoTotal: 0 };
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
        s.gastoTotal += amount;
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
    nextTick(applyHeatmap);
  }
};

// Mapa de calor — escala calculada sobre o histórico geral do workspace
// (todos os meses), não só o mês visível, via RPC que já agrega no banco.
const minExpense = ref(0);
const maxExpense = ref(0);

const fetchExpenseRange = async () => {
  if (!currentWorkspace.value) return;
  try {
    const { data, error } = await supabase
      .rpc("get_daily_expense_minmax", { p_workspace_id: currentWorkspace.value.id })
      .single();
    if (error) throw error;
    minExpense.value = Number((data as any)?.min_total) || 0;
    maxExpense.value = Number((data as any)?.max_total) || 0;
  } catch (error) {
    console.error("Erro ao carregar faixa de gastos do calendário:", error);
  } finally {
    nextTick(applyHeatmap);
  }
};

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

const currencyFmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

// Interpolação linear em RGB entre vermelho claro (baixo, --color-error-200)
// e vermelho forte (alto, --color-error-700) — mesma paleta usada no resto
// do app. `percent` vai de 1 a 100 (não 0) pra exibir no tooltip.
const heatInfo = (value: number): { color: string; percent: number } | null => {
  if (value <= 0 || maxExpense.value <= minExpense.value) return null;
  // sqrt em vez de linear — sem isso, um único dia bem acima da mediana vira
  // o "máximo" e empurra quase todo o resto pra perto do claro.
  const t = Math.sqrt(clamp01((value - minExpense.value) / (maxExpense.value - minExpense.value)));
  const low = [253, 164, 175]; // --color-error-200 (mais leve)
  const high = [190, 18, 60]; // --color-error-700 (mais forte)
  const r = Math.round(low[0] + (high[0] - low[0]) * t);
  const g = Math.round(low[1] + (high[1] - low[1]) * t);
  const b = Math.round(low[2] + (high[2] - low[2]) * t);
  return { color: `rgba(${r}, ${g}, ${b}, 0.8)`, percent: Math.round(1 + t * 99) };
};

// Tooltip customizado do mapa de calor — `title` nativo tem delay do SO e
// não é confiável em todo setup, então segue o mouse via listeners.
const heatTooltip = ref({ visible: false, x: 0, y: 0, text: "" });

const showHeatTooltip = (evt: MouseEvent, date: string) => {
  const summary = daySummaries.value[date];
  const info = summary ? heatInfo(summary.gastoTotal) : null;
  if (!summary || !info) {
    heatTooltip.value.visible = false;
    return;
  }
  heatTooltip.value = {
    visible: true,
    x: evt.clientX,
    y: evt.clientY,
    text: `${currencyFmt.format(summary.gastoTotal)} gastos (${info.percent}% do maior gasto do histórico)`,
  };
};
const moveHeatTooltip = (evt: MouseEvent) => {
  if (!heatTooltip.value.visible) return;
  heatTooltip.value.x = evt.clientX;
  heatTooltip.value.y = evt.clientY;
};
const hideHeatTooltip = () => {
  heatTooltip.value.visible = false;
};

// Fallback de toque (F11 da auditoria mobile) — mouseenter/mousemove/
// mouseleave não disparam em touch, então o resumo do dia (heatmap) ficava
// invisível no mobile. Um toque no dia mostra o tooltip na posição tocada
// e ele some sozinho depois de um tempo ou no próximo toque em outro lugar.
let heatTooltipTimer: ReturnType<typeof setTimeout> | null = null;
const showHeatTooltipTouch = (evt: TouchEvent, date: string) => {
  const touch = evt.touches[0] ?? evt.changedTouches[0];
  if (!touch) return;
  showHeatTooltip({ clientX: touch.clientX, clientY: touch.clientY } as MouseEvent, date);
  if (heatTooltipTimer) clearTimeout(heatTooltipTimer);
  heatTooltipTimer = setTimeout(hideHeatTooltip, 2500);
};

// Tinge o fundo real da célula do dia via DOM direto — o slot
// #dayCellContent só preenche uma área interna, não a .fc-daygrid-day-frame
// inteira, então não dá pra fazer isso só com template/CSS. Também liga os
// listeners do tooltip (1x por célula, via dataset flag — a mesma célula
// DOM é reaproveitada pelo FullCalendar entre atualizações do mesmo mês).
const applyHeatmap = () => {
  const api = calendarRef.value?.getApi();
  if (!api) return;
  api.el.querySelectorAll(".fc-daygrid-day").forEach((cell: Element) => {
    const date = cell.getAttribute("data-date");
    const frame = cell.querySelector(".fc-daygrid-day-frame") as HTMLElement | null;
    if (!frame) return;
    const summary = date ? daySummaries.value[date] : undefined;
    const info = summary ? heatInfo(summary.gastoTotal) : null;
    frame.style.backgroundColor = info?.color || "";

    if (!frame.dataset.heatBound) {
      frame.dataset.heatBound = "1";
      frame.addEventListener("mouseenter", (e) => showHeatTooltip(e as MouseEvent, date || ""));
      frame.addEventListener("mousemove", (e) => moveHeatTooltip(e as MouseEvent));
      frame.addEventListener("mouseleave", hideHeatTooltip);
      frame.addEventListener("touchstart", (e) => showHeatTooltipTouch(e as TouchEvent, date || ""), { passive: true });
    }
  });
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
    left: "prev,next",
    center: "title",
    right: isNarrow.value ? "" : "today",
  },
  height: "auto",
  handleWindowResize: true,
  events: [],
  dayCellClassNames: (arg: any) => (isoDate(arg.date) === isoDate(selectedDate.value) ? ["cato-selected-day"] : []),
  dateClick: (info: any) => {
    selectedDate.value = info.date;
    // dayCellClassNames não é reaplicado automaticamente pelo resetOptions
    // do wrapper vue3 pra células já renderizadas — força recalcular.
    calendarRef.value?.getApi()?.render();
    nextTick(applyHeatmap);
  },
  datesSet: (arg: any) => {
    fetchMonthData(arg.start, arg.end);
  },
}));

watch(
  currentWorkspace,
  () => {
    fetchExpenseRange();
    const api = calendarRef.value?.getApi();
    if (api) fetchMonthData(api.view.activeStart, api.view.activeEnd);
  },
  { immediate: true },
);
</script>

<style scoped>
/* Desktop: tamanhos originais (células 60px). Mobile: compacta largura/altura
   pra caber sem scroll-x (min-w 718px foi removido no main.css). */
.calendar-compact {
  overflow-x: hidden;
  max-width: 100%;
}
.calendar-compact :deep(.fc) {
  font-size: 0.8125rem;
  width: 100% !important;
  max-width: 100%;
}
.calendar-compact :deep(.fc .fc-view-harness),
.calendar-compact :deep(.fc .fc-scrollgrid),
.calendar-compact :deep(.fc-dayGridMonth-view) {
  width: 100% !important;
  min-width: 0 !important;
  max-width: 100%;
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
  border-radius: 0.5rem;
  cursor: pointer;
  transition: background-color 0.1s ease-in-out;
}
.calendar-compact :deep(.fc .fc-daygrid-body-natural .fc-daygrid-day-events) {
  margin-bottom: 0;
}
@media (max-width: 1023px) {
  .calendar-compact :deep(.fc .fc-toolbar) {
    margin-bottom: 0.35rem;
    gap: 0.35rem !important;
    padding-left: 0 !important;
    padding-right: 0 !important;
    padding-top: 0 !important;
  }
  .calendar-compact :deep(.fc .fc-toolbar-title) {
    font-size: 0.875rem !important;
  }
  .calendar-compact :deep(.fc .fc-button-group .fc-button) {
    height: 2rem !important;
    width: 2rem !important;
  }
  .calendar-compact :deep(.fc .fc-col-header-cell-cushion) {
    padding: 0.25rem 0.1rem !important;
    font-size: 0.65rem !important;
  }
  .calendar-compact :deep(.fc .fc-daygrid-day) {
    padding: 0.15rem !important;
  }
  .calendar-compact :deep(.fc .fc-daygrid-day-frame) {
    min-height: 48px;
  }
  .calendar-compact :deep(.fc .fc-daygrid-day-number) {
    padding: 0.15rem !important;
    font-size: 0.75rem !important;
  }
  .calendar-compact :deep(.fc .fc-daygrid-body-natural .fc-daygrid-day-events) {
    min-height: 0 !important;
  }
}
/* box-shadow em vez de background-color — um bg sólido some por trás da
   cor inline do mapa de calor (que cobre quase todo dia com gasto); um
   contorno sempre pinta por cima, independente do que já tá no fundo. */
.calendar-compact :deep(.fc .fc-daygrid-day:hover .fc-daygrid-day-frame) {
  box-shadow: inset 0 0 0 2px rgba(125, 125, 125, 0.6);
  border-radius: 0.5rem;
}
/* Marca o dia atual só com um contorno (não preenche o quadrado inteiro) —
   um preenchimento sólido escondia/distorcia a cor do mapa de calor daquele
   dia. */
.calendar-compact :deep(.fc .fc-day-today) {
  background-color: transparent !important;
}
.calendar-compact :deep(.fc .fc-day-today .fc-daygrid-day-frame) {
  border-radius: 0.5rem;
  box-shadow: inset 0 0 0 2px var(--color-brand-500, #f59e0b);
}
</style>
