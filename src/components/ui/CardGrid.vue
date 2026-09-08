<template>
  <div :class="['grid grid-cols-1', colsClasses, gapClass]">
    <slot></slot>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

const props = withDefaults(
  defineProps<{
    cols?: { sm?: number; lg?: number };
    gap?: "sm" | "md";
  }>(),
  {
    cols: () => ({ sm: 2, lg: 3 }),
    gap: "md",
  }
);

// Tailwind precisa de classes literais no código-fonte pra JIT compilar —
// interpolar o número na string não funciona, por isso o lookup fixo.
const smColsMap: Record<number, string> = { 1: "sm:grid-cols-1", 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-4" };
const lgColsMap: Record<number, string> = { 1: "lg:grid-cols-1", 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4" };

const colsClasses = computed(() => {
  const parts: string[] = [];
  if (props.cols.sm) parts.push(smColsMap[props.cols.sm] || "");
  if (props.cols.lg) parts.push(lgColsMap[props.cols.lg] || "");
  return parts.join(" ");
});

const gapClass = computed(() => (props.gap === "sm" ? "gap-4" : "gap-6"));
</script>
