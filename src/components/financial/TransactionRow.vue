<template>
  <div
    class="flex items-start gap-3 p-4 hover:bg-white dark:hover:bg-white/[0.05] transition-colors cursor-pointer group"
    @click="emit('click')"
  >
    <!-- Date -->
    <div class="flex flex-col items-center justify-center w-8 shrink-0 self-start">
      <span class="text-sm font-bold text-gray-900 dark:text-gray-100 leading-none">{{ day }}</span>
      <span class="text-[10px] uppercase font-medium text-gray-400 leading-none mt-0.5">{{ weekday }}</span>
    </div>

    <!-- Icon -->
    <div class="w-10 h-10 rounded-full flex items-center justify-center shrink-0 shadow-sm" :style="iconStyle">
      <slot name="icon" />
    </div>

    <!-- Nome + meta (categoria/conta/parcela/tags) -->
    <div class="flex-1 min-w-0 flex flex-col gap-1.5 pt-0.5">
      <span class="font-semibold text-gray-900 dark:text-white truncate group-hover:text-brand-500 transition-colors">
        {{ name }}
      </span>
      <div class="flex items-center gap-1.5 flex-wrap text-xs text-gray-500 dark:text-gray-400">
        <span
          v-if="categoryName"
          class="px-1.5 py-0.5 rounded border border-gray-300 dark:border-gray-600 text-[10px] font-semibold uppercase tracking-wide text-gray-600 dark:text-gray-400 shrink-0"
        >
          {{ categoryName }}
        </span>
        <span class="truncate min-w-0">{{ accountName }}</span>
        <span v-if="installmentsText" class="text-gray-400 shrink-0">{{ installmentsText }}</span>
        <span
          v-for="tag in tags"
          :key="tag.id"
          class="px-1.5 py-0.5 rounded text-[10px] font-medium text-white shrink-0"
          :style="{ backgroundColor: tag.color || '#64748b' }"
        >
          #{{ tag.name }}
        </span>
      </div>
    </div>

    <!-- Valor + tipo, e menu — no mobile empilhado embaixo do tipo (não
         disputa largura com nome/meta, que já usa flex-1); a partir de sm
         volta a ficar ao lado, cabe tranquilo. -->
    <div class="flex flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-1 shrink-0 self-center">
      <div class="flex flex-col items-end gap-1">
        <span :class="['font-bold whitespace-nowrap text-sm sm:text-base', amountColorClass]">{{ amountText }}</span>
        <span class="text-[10px] uppercase font-bold tracking-wider text-gray-400 whitespace-nowrap">{{ typeLabel }}</span>
        <span v-if="feesText" class="text-[10px] text-gray-400 whitespace-nowrap">{{ feesText }}</span>
        <span v-if="pendingText" class="text-[10px] text-amber-500 font-medium whitespace-nowrap">{{ pendingText }}</span>
      </div>
      <div @click.stop class="shrink-0 sm:ml-1">
        <DropdownMenu
          :menuItems="menuItems"
          buttonClass="p-1 -m-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
          menuClass="absolute right-0 z-40 w-44 p-2 space-y-1 bg-white border border-gray-200 top-full mt-1 rounded-2xl shadow-lg dark:border-gray-700 dark:bg-gray-800"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { CSSProperties } from 'vue';
import DropdownMenu from '@/components/common/DropdownMenu.vue';

defineProps<{
  day: number | string;
  weekday: string;
  iconStyle: CSSProperties;
  name: string;
  categoryName?: string | null;
  typeLabel: string;
  accountName: string;
  installmentsText?: string | null;
  tags?: { id: string; name: string; color?: string | null }[];
  amountText: string;
  amountColorClass: string;
  feesText?: string | null;
  pendingText?: string | null;
  menuItems: unknown[];
}>();

const emit = defineEmits<{ click: [] }>();
</script>
