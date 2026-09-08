<template>
  <div class="max-w-xs sm:max-w-sm">
    <p v-if="question" class="text-xs text-gray-500 dark:text-gray-400 mb-2">{{ question }}</p>
    <div class="flex flex-wrap gap-2">
      <Button
        v-for="(option, i) in options"
        :key="i"
        variant="outline"
        size="sm"
        :onClick="() => emit('select', option.value)"
      >
        {{ option.label }}
      </Button>
    </div>
  </div>
</template>

<script setup lang="ts">
import Button from '@/components/ui/Button.vue';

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
