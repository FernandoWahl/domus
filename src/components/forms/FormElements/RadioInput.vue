<template>
  <div class="flex gap-6">
    <label
      v-for="option in options"
      :key="option.value"
      :for="`radio-${name}-${option.value}`"
      class="flex items-center text-sm font-medium text-gray-700 cursor-pointer select-none dark:text-gray-400"
    >
      <div class="relative">
        <input
          :id="`radio-${name}-${option.value}`"
          type="radio"
          :name="name"
          :value="option.value"
          :model-value="modelValue"
          @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)"
          class="sr-only"
        />
        <div
          :class="
            modelValue === option.value
              ? 'border-brand-500 bg-brand-500'
              : 'bg-transparent border-gray-300 dark:border-gray-700'
          "
          class="mr-3 flex h-5 w-5 items-center justify-center rounded-full border-[1.25px] hover:border-brand-500 dark:hover:border-brand-500"
        >
          <span 
            :class="modelValue === option.value ? '' : 'opacity-0'" 
            class="w-2 h-2 bg-white rounded-full"
          ></span>
        </div>
      </div>
      {{ option.label }}
    </label>
  </div>
</template>

<script setup lang="ts">
interface RadioOption {
  value: string
  label: string
}

defineProps<{
  modelValue: string
  name: string
  options: RadioOption[]
}>()

defineEmits<{
  'update:modelValue': [value: string]
}>()
</script>
