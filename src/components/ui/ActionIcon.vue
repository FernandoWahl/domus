<template>
  <svg class="shrink-0" :class="sizeClass" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" :d="ACTION_ICON_PATHS[name]" />
  </svg>
</template>

<script setup lang="ts">
// Ícone de ação dos botões (traço 2px, mesmo desenho do IconButton), usado
// pelo Button e por botões comuns. Regra de uso em todo o app:
//   save     Salvar, Confirmar, Paguei/Recebi, Marcar como efetivada
//   cancel   Cancelar, Fechar, Não
//   delete   Excluir, Remover
//   edit     Editar, Reconfigurar, Trocar
//   plus     Novo, Adicionar (sem "+" no texto)
//   back     Voltar            next      Continuar
//   sync     Sincronizar, Atualizar, Gerar de novo, Escanear outro
//   external Abrir no extrato / no Google / em outra tela
//   filter   Limpar filtros    today     Hoje, Atual, mês atual
//   link     Conectar          unlink    Desconectar, Desvincular
//   search   Buscar            camera    Permitir câmera
//   settings Gerenciar, Configurar
//   star     Padrão, Tornar padrão
//   pay      Pagar, Adiantar   stop      Encerrar
//   ai       Qualquer ação que chama IA (Gerar com IA, Sugerir, Categorizar)
//            — sempre via AiButton ou AI_TRIGGER_CLASS (aiStyles.ts)
import { computed } from 'vue';
import { ACTION_ICON_PATHS, type ActionIconName } from './actionIcons';

const props = withDefaults(defineProps<{ name: ActionIconName; size?: 'sm' | 'md' }>(), { size: 'md' });

const sizeClass = computed(() => (props.size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'));
</script>
