<template>
  <button
    type="button"
    :title="title"
    @click="$emit('click', $event)"
    :class="icon === 'close' ? closeClasses : actionClasses"
  >
    <VIcon v-if="iconDef.type === 'vicon'" :name="iconDef.name" :class="svgSize" />
    <svg v-else :class="svgSize" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" :d="iconDef.path" />
    </svg>
  </button>
</template>

<script setup lang="ts">
import { computed } from "vue";

type IconName = "edit" | "delete" | "view" | "close" | "plus";

const props = withDefaults(
  defineProps<{
    icon: IconName;
    variant?: "default" | "danger";
    size?: "sm" | "md";
    title?: string;
  }>(),
  {
    variant: "default",
    size: "md",
  }
);

defineEmits<{ click: [MouseEvent] }>();

const icons: Record<IconName, { type: "svg"; path: string } | { type: "vicon"; name: string }> = {
  edit: { type: "svg", path: "M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" },
  delete: { type: "svg", path: "M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" },
  close: { type: "svg", path: "M6 18L18 6M6 6l12 12" },
  plus: { type: "svg", path: "M12 4v16m8-8H4" },
  // Documento/extrato — mesmo ícone usado em "Ver extrato" (CreditCards.vue) e
  // afins; fa-eye (padrão anterior) conflita com o significado já estabelecido
  // de "olho" no app (mostrar/ocultar saldo, no header).
  view: { type: "svg", path: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" },
};

const iconDef = computed(() => icons[props.icon]);

// Botão de fechar segue convenção própria (sem padding, cinza mais escuro) —
// diferente dos botões de ação em card (editar/excluir/ver), que usam p-1.5.
const closeClasses = computed(() =>
  "flex items-center justify-center w-11 h-11 -m-2.5 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
);

const actionClasses = computed(() => {
  const padding = props.size === "sm" ? "p-1" : "p-1.5";
  const hover = props.variant === "danger" ? "hover:text-red-500" : "hover:text-gray-600 dark:hover:text-gray-300";
  return `${padding} text-gray-400 ${hover}`;
});

const svgSize = computed(() => {
  if (props.icon === "close") return props.size === "sm" ? "w-5 h-5" : "w-6 h-6";
  return props.size === "sm" ? "w-3.5 h-3.5" : "w-4 h-4";
});
</script>
