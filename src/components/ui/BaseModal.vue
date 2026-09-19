<template>
  <Teleport to="body">
    <div
      v-if="show"
      :class="[
        'fixed inset-0 flex justify-center sm:overflow-y-auto modal',
        fullScreenOnMobile ? 'items-start sm:items-center' : 'items-center',
        zIndexClass,
      ]"
      :style="effectiveMobileTopInset ? '--mobile-modal-top: calc(env(safe-area-inset-top, 0px) + 70px)' : '--mobile-modal-top: env(safe-area-inset-top, 0px)'"
    >
      <!-- Backdrop — no mobile fullScreenOnMobile começa abaixo do appbar
           (que já é opaco e sticky), pra não escurecer/cobrir ele. -->
      <div
        :class="[
          'fixed inset-x-0 bottom-0 bg-black/70 backdrop-blur-sm',
          fullScreenOnMobile ? 'top-[var(--mobile-modal-top)] sm:top-0' : 'top-0',
        ]"
        aria-hidden="true"
        @click="onBackdropClick"
      ></div>
      <!-- Faixa do appbar — fica visível (sem escurecer), mas precisa
           bloquear clique: sem isso, o appbar por trás continua interativo
           (ex. abre o menu lateral) enquanto o modal está aberto. -->
      <div
        v-if="fullScreenOnMobile && effectiveMobileTopInset"
        class="fixed inset-x-0 top-0 h-[var(--mobile-modal-top)] sm:hidden"
        aria-hidden="true"
        @click="onBackdropClick"
      ></div>
      <div
        :class="[
          // Mobile (<sm): ocupa a tela inteira abaixo do appbar, sem
          // cantos/borda — mais fácil de tocar e ler que um cartão flutuante
          // pequeno em formulários de edição. Diálogos curtos de confirmação
          // (fullScreenOnMobile=false, ex. ConfirmModal) ficam de fora e
          // continuam como cartão compacto em qualquer largura. Desktop
          // (sm+): sempre cartão centralizado.
          'bg-white dark:bg-gray-900 relative z-10 flex flex-col',
          fullScreenOnMobile
            ? 'w-full rounded-none border-0 mt-[var(--mobile-modal-top)] h-[calc(100dvh-var(--mobile-modal-top))] sm:mt-0 sm:h-auto sm:max-h-[85vh] sm:rounded-2xl sm:border sm:border-gray-200 sm:dark:border-gray-800'
            : 'max-h-[85vh] rounded-2xl border border-gray-200 dark:border-gray-800',
          sizeClasses,
        ]"
      >
        <div class="flex items-center justify-between px-4 pt-4 pb-4 shrink-0 sm:px-6 sm:pt-6">
          <slot name="header">
            <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">{{ title }}</h3>
          </slot>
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
          :style="!footerClose && !$slots.footer ? 'padding-bottom: max(env(safe-area-inset-bottom, 0px), 1.5rem)' : ''"
        >
          <slot></slot>
        </div>
        <!-- Rodapé — fica sempre visível, sem precisar rolar. Slot #footer
             pra botões próprios do consumidor (Salvar/Cancelar/etc); sem ele,
             o "Fechar" padrão substitui o X do header. -->
        <div
          v-if="$slots.footer"
          class="px-4 pt-3 pb-4 shrink-0 border-t border-gray-100 dark:border-gray-800 sm:px-6 sm:pb-6"
          style="padding-bottom: max(env(safe-area-inset-bottom, 0px), 1rem)"
        >
          <slot name="footer"></slot>
        </div>
        <div
          v-else-if="footerClose"
          class="px-4 pt-3 pb-4 shrink-0 border-t border-gray-100 dark:border-gray-800 sm:px-6 sm:pb-6"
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
import { useEmbedded } from "@/composables/useEmbedded";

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
    // false quando o modal abre por cima de outra tela full-screen própria
    // (sem o appbar normal do app atrás, ex: ItemModal dentro do scanner de
    // código de barras) — sem isso sobrava uma faixa vazia no topo do
    // mobile reservada pro appbar que não existe nesse contexto.
    mobileTopInset?: boolean;
  }>(),
  {
    size: "md",
    closeOnBackdrop: true,
    zIndexClass: "z-99999",
    fullScreenOnMobile: true,
    footerClose: true,
    mobileTopInset: true,
  }
);

const emit = defineEmits<{ close: [] }>();

// Dentro do WebView do app nativo (embed=1) o AppHeader web some (ver
// AdminLayout.vue) — sem ele, reservar os 70px pro "appbar" vira só uma
// faixa vazia gigante no topo do modal. Ignora mobileTopInset nesse caso.
const { isEmbedded } = useEmbedded();
const effectiveMobileTopInset = computed(() => props.mobileTopInset && !isEmbedded.value);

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
</script>
