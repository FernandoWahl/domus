<template>
  <Teleport to="body">
    <div
      v-if="show"
      :class="[
        'fixed inset-0 flex justify-center sm:overflow-y-auto modal',
        fullScreenOnMobile ? 'items-stretch sm:items-center' : 'items-center',
        zIndexClass,
      ]"
    >
      <!-- Backdrop — no mobile com fullScreenOnMobile o painel cobre a tela
           toda (inclusive appbar e bottom nav), então o backdrop só aparece
           a partir de sm. -->
      <div
        :class="['fixed inset-0 bg-black/70 backdrop-blur-sm', fullScreenOnMobile ? 'hidden sm:block' : '']"
        aria-hidden="true"
        @click="onBackdropClick"
      ></div>
      <div
        :class="[
          // Mobile (<sm): tela cheia de verdade — topo com seta de voltar,
          // corpo rolável, rodapé fixo. Diálogos curtos de confirmação
          // (fullScreenOnMobile=false, ex. ConfirmModal) continuam como
          // cartão compacto em qualquer largura. Desktop (sm+): sempre
          // cartão centralizado.
          'bg-white dark:bg-gray-900 relative z-10 flex flex-col',
          fullScreenOnMobile
            ? 'w-full rounded-none border-0 h-dvh sm:h-auto sm:max-h-[85vh] sm:rounded-2xl sm:border sm:border-gray-200 sm:dark:border-gray-800'
            : 'max-h-[85vh] rounded-2xl border border-gray-200 dark:border-gray-800',
          sizeClasses,
        ]"
        :style="fullScreenOnMobile ? 'padding-top: env(safe-area-inset-top, 0px)' : ''"
      >
        <div class="flex items-center justify-between gap-2 px-4 pt-4 pb-4 shrink-0 sm:px-6 sm:pt-6">
          <div class="flex min-w-0 flex-1 items-center gap-2">
            <button
              v-if="fullScreenOnMobile"
              type="button"
              aria-label="Voltar"
              class="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800 sm:hidden"
              @click="emit('close')"
            >
              <svg class="h-6 w-6" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z" />
              </svg>
            </button>
            <div class="min-w-0 flex-1">
              <slot name="header">
                <h3 class="truncate text-lg font-semibold text-gray-800 dark:text-white/90">{{ title }}</h3>
              </slot>
            </div>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <slot name="headerActions"></slot>
          </div>
        </div>
        <div v-if="$slots.subheader" class="px-4 sm:px-6 shrink-0">
          <slot name="subheader"></slot>
        </div>
        <div
          ref="bodyRef"
          class="px-4 pb-4 overflow-y-auto flex-1 min-h-0 sm:px-6 sm:pb-6"
          :style="!$slots.footer && !(footerClose && !fullScreenOnMobile) ? 'padding-bottom: max(env(safe-area-inset-bottom, 0px), 1.5rem)' : ''"
        >
          <slot></slot>
        </div>
        <!-- Rodapé — fica sempre visível, sem precisar rolar. Slot #footer
             pra botões próprios do consumidor (Salvar/Cancelar/etc). Sem ele,
             o "Fechar" padrão só aparece onde não há seta de voltar (cartões:
             desktop e diálogos compactos). -->
        <div
          v-if="$slots.footer"
          class="px-4 pt-3 pb-4 shrink-0 border-t border-gray-100 dark:border-gray-800 sm:px-6 sm:pb-6"
          style="padding-bottom: max(env(safe-area-inset-bottom, 0px), 1rem)"
        >
          <slot name="footer"></slot>
        </div>
        <div
          v-else-if="footerClose"
          :class="[
            'px-4 pt-3 pb-4 shrink-0 border-t border-gray-100 dark:border-gray-800 sm:px-6 sm:pb-6',
            fullScreenOnMobile ? 'hidden sm:block' : '',
          ]"
          style="padding-bottom: max(env(safe-area-inset-bottom, 0px), 1rem)"
        >
          <Button variant="outline" icon="cancel" class="w-full" @click="emit('close')">Fechar</Button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, toRef } from "vue";
import Button from "./Button.vue";
import { useScrollLock } from "@/composables/useScrollLock";
import { useOverlayHistory } from "@/composables/useOverlayHistory";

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
    // false pra modais que já têm seus próprios botões de rodapé
    // (Salvar/Cancelar) — evita duplicar um "Fechar" ali.
    footerClose?: boolean;
  }>(),
  {
    size: "md",
    closeOnBackdrop: true,
    zIndexClass: "z-99999",
    fullScreenOnMobile: true,
    footerClose: true,
  }
);

const emit = defineEmits<{ close: [] }>();

// Com fullScreenOnMobile (padrão): sm:-prefixado — no mobile o painel já é
// w-full h-full (classes base no template); a largura por size só vale a
// partir do breakpoint sm (≥640px), onde o modal volta a ser um cartão
// centralizado. Sem fullScreenOnMobile: a largura vale em qualquer tamanho.
// Classes escritas por extenso (não concatenadas em runtime) — o scanner
// estático do Tailwind não enxerga classes montadas via template
// string/prefixo e não gera o CSS delas.
const sizeClassesWithMobile: Record<typeof props.size, string> = {
  sm: "sm:w-96 sm:max-w-[90vw]",
  md: "sm:w-full sm:max-w-lg",
  lg: "sm:w-full sm:max-w-2xl",
  xl: "sm:w-full sm:max-w-3xl",
};
const sizeClassesAlways: Record<typeof props.size, string> = {
  sm: "w-96 max-w-[90vw]",
  md: "w-full max-w-lg",
  lg: "w-full max-w-2xl",
  xl: "w-full max-w-3xl",
};
const sizeClasses = computed(() =>
  props.fullScreenOnMobile ? sizeClassesWithMobile[props.size] : sizeClassesAlways[props.size]
);

const onBackdropClick = () => {
  if (props.closeOnBackdrop) emit("close");
};

useScrollLock(toRef(props, "show"));
// Voltar (botão/gesto do sistema) fecha o modal em vez de sair da página.
useOverlayHistory(toRef(props, "show"), () => emit("close"));
</script>
