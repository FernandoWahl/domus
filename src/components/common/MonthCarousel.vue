<template>
  <div ref="rootRef" class="relative flex items-center gap-2" :class="fullWidth ? 'w-full sm:w-auto' : ''">
    <div class="flex h-11 min-w-0 flex-1 items-center rounded-[10px] border border-gray-300 bg-white dark:border-gray-700 dark:bg-gray-900 sm:h-10 sm:flex-none">
      <button
        type="button"
        aria-label="Mês anterior"
        class="flex h-full w-11 shrink-0 items-center justify-center rounded-l-[10px] text-gray-500 hover:bg-gray-50 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white sm:w-9"
        @click="shift(-1)"
      >
        <svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M12.707 5.293a1 1 0 010 1.414L9.414 10l3.293 3.293a1 1 0 01-1.414 1.414l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 0z" clip-rule="evenodd" /></svg>
      </button>
      <button
        type="button"
        aria-haspopup="dialog"
        :aria-expanded="open"
        class="flex h-full min-w-0 flex-1 items-center justify-center gap-1.5 px-2 text-[15px] font-semibold text-gray-900 hover:bg-gray-50 dark:text-white dark:hover:bg-gray-800 sm:min-w-[150px] sm:text-sm"
        @click="toggle"
      >
        <span class="truncate">{{ label }}</span>
        <svg class="h-3 w-3 shrink-0 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      <button
        type="button"
        aria-label="Próximo mês"
        class="flex h-full w-11 shrink-0 items-center justify-center rounded-r-[10px] text-gray-500 hover:bg-gray-50 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white sm:w-9"
        @click="shift(1)"
      >
        <svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd" /></svg>
      </button>
    </div>

    <button
      v-if="!isCurrentMonthSelected"
      type="button"
      class="inline-flex items-center gap-2 h-11 shrink-0 rounded-[10px] border border-brand-500/40 bg-brand-500/10 px-3 text-sm font-semibold text-brand-600 hover:bg-brand-500/15 dark:text-brand-400 sm:h-10 justify-center"
      :title="`Voltar para ${currentMonthLabel}`"
      @click="goToCurrentMonth"
    ><ActionIcon name="today" size="sm" />
      Hoje
    </button>

    <!-- Desktop: popover abaixo do seletor -->
    <div
      v-if="open"
      role="dialog"
      aria-label="Escolher mês"
      :class="alignRight ? 'right-0' : 'left-0'"
      class="absolute top-full z-50 mt-2 hidden w-[300px] rounded-2xl border border-gray-200 bg-white p-3 shadow-xl dark:border-gray-700 dark:bg-gray-900 sm:block"
    >
      <MonthGrid
        :view-year="viewYear"
        :selected="selected"
        :today="today"
        compact
        @prev-year="viewYear--"
        @next-year="viewYear++"
        @pick="pick"
        @today="goToCurrentMonth"
      />
    </div>

    <!-- Celular: folha de baixo para cima -->
    <Teleport to="body">
      <div v-if="open" class="fixed inset-0 z-[100030] flex flex-col justify-end sm:hidden">
        <div class="absolute inset-0 bg-black/60" aria-hidden="true" @click="open = false"></div>
        <div
          role="dialog"
          aria-label="Escolher mês"
          class="relative rounded-t-2xl border-t border-gray-200 bg-white px-4 pt-2.5 dark:border-gray-700 dark:bg-gray-900"
          style="padding-bottom: max(env(safe-area-inset-bottom, 0px), 1.5rem)"
        >
          <span class="mx-auto mb-3 block h-1 w-10 rounded-full bg-gray-300 dark:bg-gray-600"></span>
          <MonthGrid
            :view-year="viewYear"
            :selected="selected"
            :today="today"
            @prev-year="viewYear--"
            @next-year="viewYear++"
            @pick="pick"
            @today="goToCurrentMonth"
          />
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import ActionIcon from '@/components/ui/ActionIcon.vue';
// Seletor de mês compacto: ‹ Setembro 2026 ▾ ›. As setas trocam de mês; o
// nome abre a grade dos 12 meses (popover no desktop, folha no celular).
// "Hoje" aparece quando o mês escolhido não é o atual. Mesma API do antigo
// carrossel (v-model = Date no dia 1 do mês); fullWidth estica no celular.
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import MonthGrid from '@/components/common/MonthGrid.vue';
import { useOverlayHistory } from '@/composables/useOverlayHistory';

const props = withDefaults(defineProps<{
  modelValue: Date;
  fullWidth?: boolean;
  // Mantido por compatibilidade com o carrossel antigo; sem efeito visual.
  bordered?: boolean;
}>(), {
  fullWidth: false,
  bordered: false,
});

const emit = defineEmits<{ (e: 'update:modelValue', value: Date): void }>();

const rootRef = ref<HTMLElement | null>(null);
const open = ref(false);
// Folha do celular: voltar fecha. No desktop é popover e não vira histórico.
const sheetOpen = computed(() => open.value && window.matchMedia('(max-width: 639px)').matches);
useOverlayHistory(sheetOpen, () => { open.value = false; });

const monthIndex = (date: Date) => date.getFullYear() * 12 + date.getMonth();
const fromIndex = (index: number) => new Date(Math.floor(index / 12), index % 12, 1);

const selected = computed(() => {
  const d = new Date(props.modelValue);
  return { year: d.getFullYear(), month: d.getMonth() };
});
const today = computed(() => {
  const d = new Date();
  return { year: d.getFullYear(), month: d.getMonth() };
});
const viewYear = ref(selected.value.year);

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const label = computed(() => {
  const d = new Date(selected.value.year, selected.value.month, 1);
  return `${capitalize(d.toLocaleString('pt-BR', { month: 'long' }))} ${selected.value.year}`;
});
const currentMonthLabel = computed(() => new Date().toLocaleString('pt-BR', { month: 'long' }));

const isCurrentMonthSelected = computed(() =>
  selected.value.year === today.value.year && selected.value.month === today.value.month
);

const select = (year: number, month: number) => {
  emit('update:modelValue', new Date(year, month, 1));
};

const shift = (delta: number) => {
  const next = fromIndex(monthIndex(new Date(selected.value.year, selected.value.month, 1)) + delta);
  select(next.getFullYear(), next.getMonth());
};

const pick = (month: number) => {
  select(viewYear.value, month);
  open.value = false;
};

const goToCurrentMonth = () => {
  select(today.value.year, today.value.month);
  open.value = false;
};

// Popover tem 300px: abre para a esquerda quando não cabe à direita do seletor.
const POPOVER_WIDTH = 300;
const alignRight = ref(false);

const toggle = () => {
  viewYear.value = selected.value.year;
  const rect = rootRef.value?.getBoundingClientRect();
  alignRight.value = !!rect && rect.left + POPOVER_WIDTH > window.innerWidth - 8;
  open.value = !open.value;
};

// Fecha no clique fora (desktop) e no Esc.
const onDocumentPointer = (event: PointerEvent) => {
  const target = event.target as Node | null;
  if (target && rootRef.value?.contains(target)) return;
  // A folha do celular fica no body (Teleport) e fecha pelo próprio backdrop.
  if (target instanceof Element && target.closest('[role="dialog"]')) return;
  open.value = false;
};
const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape') open.value = false;
};

watch(open, (isOpen) => {
  if (isOpen) {
    document.addEventListener('pointerdown', onDocumentPointer);
    document.addEventListener('keydown', onKeydown);
  } else {
    document.removeEventListener('pointerdown', onDocumentPointer);
    document.removeEventListener('keydown', onKeydown);
  }
});

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointer);
  document.removeEventListener('keydown', onKeydown);
});
</script>
