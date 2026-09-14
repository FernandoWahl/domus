<template>
  <Teleport to="body">
    <div v-if="show" :class="['fixed inset-0 flex items-center justify-center overflow-y-auto modal', zIndexClass]">
      <div class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm" aria-hidden="true" @click="onBackdropClick"></div>
      <div :class="['bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 relative z-10 max-h-[85vh] flex flex-col', sizeClasses[size]]">
        <div class="flex items-center justify-between px-6 pt-6 pb-4 shrink-0">
          <slot name="header">
            <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">{{ title }}</h3>
          </slot>
          <div class="flex items-center gap-1 shrink-0">
            <slot name="headerActions"></slot>
            <IconButton icon="close" title="Fechar" @click="emit('close')" />
          </div>
        </div>
        <div v-if="$slots.subheader" class="px-6 shrink-0">
          <slot name="subheader"></slot>
        </div>
        <div class="px-6 pb-6 overflow-y-auto flex-1 min-h-0">
          <slot></slot>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import IconButton from "./IconButton.vue";

const props = withDefaults(
  defineProps<{
    show: boolean;
    size?: "sm" | "md" | "lg" | "xl";
    title?: string;
    closeOnBackdrop?: boolean;
    zIndexClass?: string;
  }>(),
  {
    size: "md",
    closeOnBackdrop: true,
    zIndexClass: "z-99999",
  }
);

const emit = defineEmits<{ close: [] }>();

const sizeClasses = {
  sm: "w-96 max-w-[90vw]",
  md: "w-full max-w-lg",
  lg: "w-full max-w-2xl",
  xl: "w-full max-w-3xl",
};

const onBackdropClick = () => {
  if (props.closeOnBackdrop) emit("close");
};
</script>
