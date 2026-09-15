<template>
  <Teleport to="body">
    <div v-if="show" :class="['fixed inset-0 flex items-center justify-center sm:overflow-y-auto modal', zIndexClass]">
      <div class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm" aria-hidden="true" @click="onBackdropClick"></div>
      <div
        :class="[
          // Mobile (<sm): ocupa a tela inteira, sem cantos/borda — mais fácil
          // de tocar e ler que um cartão flutuante pequeno em formulários de
          // edição. Diálogos curtos de confirmação (fullScreenOnMobile=false,
          // ex. ConfirmModal) ficam de fora e continuam como cartão compacto
          // em qualquer largura. Desktop (sm+): sempre cartão centralizado.
          'bg-white dark:bg-gray-900 relative z-10 flex flex-col',
          fullScreenOnMobile
            ? 'h-dvh w-full rounded-none border-0 sm:h-auto sm:max-h-[85vh] sm:rounded-2xl sm:border sm:border-gray-200 sm:dark:border-gray-800'
            : 'max-h-[85vh] rounded-2xl border border-gray-200 dark:border-gray-800',
          sizeClasses,
        ]"
      >
        <div
          :class="[
            'flex items-center justify-between px-4 pb-4 shrink-0 sm:px-6 sm:pt-6',
            fullScreenOnMobile ? 'border-b border-gray-100 dark:border-gray-800 sm:border-b-0' : 'pt-6',
          ]"
          :style="fullScreenOnMobile ? 'padding-top: max(env(safe-area-inset-top, 0px), 1rem)' : ''"
        >
          <slot name="header">
            <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">{{ title }}</h3>
          </slot>
          <div class="flex items-center gap-1 shrink-0">
            <slot name="headerActions"></slot>
            <IconButton icon="close" title="Fechar" @click="emit('close')" />
          </div>
        </div>
        <div v-if="$slots.subheader" class="px-4 sm:px-6 shrink-0">
          <slot name="subheader"></slot>
        </div>
        <div
          class="px-4 overflow-y-auto flex-1 min-h-0 sm:px-6 sm:pb-6"
          style="padding-bottom: max(env(safe-area-inset-bottom, 0px), 1.5rem)"
        >
          <slot></slot>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed } from "vue";
import IconButton from "./IconButton.vue";

const props = withDefaults(
  defineProps<{
    show: boolean;
    size?: "sm" | "md" | "lg" | "xl";
    title?: string;
    closeOnBackdrop?: boolean;
    zIndexClass?: string;
    // false pra diálogos curtos de confirmação (ex. ConfirmModal) — ficam
    // como cartão compacto em qualquer largura, em vez de virar tela cheia
    // no mobile como os modais de edição/criação de registro.
    fullScreenOnMobile?: boolean;
  }>(),
  {
    size: "md",
    closeOnBackdrop: true,
    zIndexClass: "z-99999",
    fullScreenOnMobile: true,
  }
);

const emit = defineEmits<{ close: [] }>();

// Com fullScreenOnMobile (padrão): sm:-prefixado — no mobile o painel já é
// w-full h-full (classes base no template); a largura por size só vale a
// partir do breakpoint sm (≥640px), onde o modal volta a ser um cartão
// centralizado. Sem fullScreenOnMobile: a largura vale em qualquer tamanho.
const sizeClasses = computed(() => {
  const prefix = props.fullScreenOnMobile ? "sm:" : "";
  const widths: Record<typeof props.size, string> = {
    sm: `${prefix}w-96 ${prefix}max-w-[90vw]`,
    md: `${prefix}w-full ${prefix}max-w-lg`,
    lg: `${prefix}w-full ${prefix}max-w-2xl`,
    xl: `${prefix}w-full ${prefix}max-w-3xl`,
  };
  return widths[props.size];
});

const onBackdropClick = () => {
  if (props.closeOnBackdrop) emit("close");
};
</script>
