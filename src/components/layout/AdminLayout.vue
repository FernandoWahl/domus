<template>
  <div class="min-h-dvh xl:flex">
    <app-sidebar v-if="!isEmbedded" />
    <Backdrop v-if="!isEmbedded" />
    <div
      class="flex-1 transition-all duration-300 ease-in-out"
      :class="isEmbedded ? '' : (isExpanded || isHovered ? 'lg:ml-[290px]' : 'lg:ml-[90px]')"
    >
      <app-header v-if="!isEmbedded" />
      <div class="p-4 mx-auto max-w-(--breakpoint-2xl) md:p-6">
        <slot></slot>
      </div>
    </div>
    <NotificationContainer />
    <WorkspaceSelector />
    <CatoSpotlight v-if="!isEmbedded" />
    <ToastContainer />
    <RulePrompt />
  </div>
</template>

<script setup>
import AppSidebar from './AppSidebar.vue'
import AppHeader from './AppHeader.vue'
import NotificationContainer from '../common/NotificationContainer.vue'
import WorkspaceSelector from '../common/WorkspaceSelector.vue'
import ToastContainer from '../common/ToastContainer.vue'
import CatoSpotlight from '../chat/CatoSpotlight.vue'
import RulePrompt from '../rules/RulePrompt.vue'
import { useSidebar } from '@/composables/useSidebar'
import { useEmbedded } from '@/composables/useEmbedded'
import Backdrop from './Backdrop.vue'
const { isExpanded, isHovered } = useSidebar()
const { isEmbedded } = useEmbedded()
</script>
