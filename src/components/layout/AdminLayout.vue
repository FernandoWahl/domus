<template>
  <div class="min-h-dvh xl:flex">
    <app-sidebar v-if="!isEmbedded" />
    <Backdrop v-if="!isEmbedded" />
    <div
      class="min-w-0 flex-1 transition-all duration-300 ease-in-out"
      :class="isEmbedded ? '' : (isExpanded || isHovered ? 'lg:ml-[290px]' : 'lg:ml-[90px]')"
    >
      <app-header v-if="!isEmbedded" />
      <div class="p-4 pb-[calc(var(--app-bottom-nav)+1rem)] mx-auto max-w-(--breakpoint-2xl) md:p-6 md:pb-[calc(var(--app-bottom-nav)+1.5rem)]">
        <!-- Visualizador nas telas de finanças: só leitura (docs/13). -->
        <p
          v-if="isViewer && isFinanceRoute(route.path)"
          class="mb-4 flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-sm text-gray-600 dark:border-gray-800 dark:bg-white/[0.03] dark:text-gray-300"
        >
          <VIcon name="md-visibility" class="h-4 w-4 shrink-0" />
          Você está como <strong class="font-semibold">Visualizador</strong> neste espaço: as finanças são só leitura. A casa (compras, estoque, agenda) fica liberada.
        </p>
        <slot></slot>
      </div>
    </div>
    <MobileBottomNav v-if="!isEmbedded" />
    <NotificationContainer />
    <WorkspaceSelector />
    <CatoSpotlight v-if="!isEmbedded" />
    <CommandPalette v-if="!isEmbedded" />
    <ToastContainer />
    <RulePrompt />
  </div>
</template>

<script setup>
import AppSidebar from './AppSidebar.vue'
import AppHeader from './AppHeader.vue'
import MobileBottomNav from './MobileBottomNav.vue'
import NotificationContainer from '../common/NotificationContainer.vue'
import WorkspaceSelector from '../common/WorkspaceSelector.vue'
import ToastContainer from '../common/ToastContainer.vue'
import CatoSpotlight from '../chat/CatoSpotlight.vue'
import CommandPalette from './CommandPalette.vue'
import RulePrompt from '../rules/RulePrompt.vue'
import { useSidebar } from '@/composables/useSidebar'
import { useEmbedded } from '@/composables/useEmbedded'
import Backdrop from './Backdrop.vue'
import { useRoute } from 'vue-router'
import { useWorkspaceRole } from '@/composables/useWorkspaceRole'
import { isFinanceRoute } from '@/navigation/sections'
const { isExpanded, isHovered } = useSidebar()
const route = useRoute()
const { isViewer } = useWorkspaceRole()
const { isEmbedded } = useEmbedded()

// Zera --app-bottom-nav dentro do app Android (ver main.css).
document.documentElement.classList.toggle('embedded', isEmbedded.value)
</script>
