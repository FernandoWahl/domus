<template>
  <div class="max-w-xs sm:max-w-sm">
    <p v-if="question" class="mb-2 text-xs text-gray-500">{{ question }}</p>
    <div class="flex flex-wrap gap-2">
      <button
        v-for="(option, i) in options"
        :key="i"
        type="button"
        @click="emit('select', option.value)"
        class="flex h-9 items-center rounded-full border border-gray-200 dark:border-gray-700 px-3.5 text-[13px] text-gray-800 dark:text-gray-200 transition-colors hover:border-gray-300 dark:hover:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800"
      >
        {{ option.label }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
interface ChoiceOption {
  label: string;
  value: string;
}

defineProps<{
  question?: string | null;
  options: ChoiceOption[];
}>();

const emit = defineEmits<{ select: [value: string] }>();
</script>
