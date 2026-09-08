<template>
  <div v-if="inline" class="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent"></div>
  <div v-else :class="['flex items-center justify-center', size === 'lg' ? 'py-12' : 'py-8']">
    <div :class="['animate-spin rounded-full border-b-2 border-brand-500', size === 'lg' ? 'h-8 w-8' : 'h-6 w-6']"></div>
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ size?: "md" | "lg"; inline?: boolean }>(), { size: "lg", inline: false });
</script>
