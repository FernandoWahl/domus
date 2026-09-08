<template>
  <div>
    <div v-if="showLabel && labelPosition === 'above'" class="flex items-center justify-between mb-1">
      <span class="text-[11px] text-gray-400">{{ label }}</span>
      <span class="text-xs font-semibold" :class="textColorClass">{{ Math.round(value) }}%</span>
    </div>
    <div :class="['w-full rounded-full', trackClass, size === 'lg' ? 'h-6' : 'h-2']">
      <div
        :class="['rounded-full transition-all duration-300 flex items-center', size === 'lg' ? 'h-6' : 'h-2', barColorClass]"
        :style="{ width: `${clampedWidth}%` }"
      >
        <span v-if="showLabel && labelPosition === 'inside'" class="pl-3 text-white text-xs font-medium">{{ Math.round(value) }}%</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

const props = withDefaults(
  defineProps<{
    value: number;
    variant?: "threshold" | "binary";
    complete?: boolean;
    thresholds?: { warn: number; danger: number };
    label?: string;
    showLabel?: boolean;
    labelPosition?: "above" | "inside";
    size?: "sm" | "lg";
    trackClass?: string;
  }>(),
  {
    variant: "threshold",
    complete: false,
    thresholds: () => ({ warn: 70, danger: 90 }),
    label: "Usado",
    showLabel: true,
    labelPosition: "above",
    size: "sm",
    trackClass: "bg-gray-200 dark:bg-gray-700",
  }
);

const clampedWidth = computed(() => Math.min(Math.max(props.value, 0), 100));

const barColorClass = computed(() => {
  if (props.variant === "binary") return props.complete ? "bg-emerald-500" : "bg-brand-500";
  if (props.value >= props.thresholds.danger) return "bg-red-500";
  if (props.value >= props.thresholds.warn) return "bg-yellow-500";
  return "bg-blue-500";
});

const textColorClass = computed(() => {
  if (props.variant === "binary") return props.complete ? "text-emerald-600 dark:text-emerald-400" : "text-brand-600 dark:text-brand-400";
  if (props.value >= props.thresholds.danger) return "text-red-600 dark:text-red-400";
  if (props.value >= props.thresholds.warn) return "text-amber-600 dark:text-amber-400";
  return "text-blue-600 dark:text-blue-400";
});
</script>
