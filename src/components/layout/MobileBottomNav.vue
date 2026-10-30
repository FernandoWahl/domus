<template>
  <!-- Barra inferior do celular (PWA/site): os mesmos destinos fixos da
       sidebar + "Mais". Some no desktop (lg+) e dentro do app Android, que
       tem a barra nativa. -->
  <nav
    aria-label="Navegação principal"
    class="fixed inset-x-0 bottom-0 z-9999 border-t border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 lg:hidden"
    style="padding-bottom: env(safe-area-inset-bottom, 0px)"
  >
    <div class="grid h-16 grid-cols-5">
      <router-link
        v-for="dest in barDestinations"
        :key="dest.path"
        :to="dest.path"
        :aria-current="isActive(dest) ? 'page' : undefined"
        :class="[
          'relative flex flex-col items-center justify-center gap-1 text-[11px]',
          isActive(dest) ? 'font-semibold text-brand-500' : 'text-gray-500 dark:text-gray-400',
        ]"
      >
        <span
          v-if="dest.badge === 'bankFeed' && bankFeedCounts.pending"
          class="absolute left-1/2 top-1.5 ml-2 rounded-full bg-brand-500 px-1.5 text-[10px] font-bold leading-4 text-gray-950"
        >{{ bankFeedCounts.pending }}</span>
        <VIcon :name="dest.icon" class="size-5" />
        {{ dest.shortName ?? dest.name }}
      </router-link>
      <button
        type="button"
        :aria-expanded="showMore"
        :class="[
          'flex flex-col items-center justify-center gap-1 text-[11px]',
          showMore || isMoreActive ? 'font-semibold text-brand-500' : 'text-gray-500 dark:text-gray-400',
        ]"
        @click="showMore = true"
      >
        <VIcon name="md-morehoriz" class="size-5" />
        Mais
      </button>
    </div>
  </nav>

  <ActionSheet :show="showMore" @close="showMore = false">
    <div class="grid grid-cols-4 gap-2 px-1 pb-2">
      <router-link
        v-for="dest in sheetTiles"
        :key="dest.path"
        :to="dest.path"
        :class="[
          'flex flex-col items-center gap-1.5 rounded-xl px-1 py-3 text-xs',
          isActive(dest)
            ? 'bg-brand-500/10 font-semibold text-brand-500'
            : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200',
        ]"
        @click="showMore = false"
      >
        <VIcon :name="dest.icon" class="size-5" />
        {{ dest.name }}
      </router-link>
    </div>
    <router-link
      v-for="dest in sheetRows"
      :key="dest.path"
      :to="dest.path"
      :class="[
        'flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium',
        isActive(dest) ? 'text-brand-500' : 'text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5',
      ]"
      @click="showMore = false"
    >
      <VIcon :name="dest.icon" class="size-5 shrink-0" />
      {{ dest.name }}
    </router-link>
  </ActionSheet>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import ActionSheet from '@/components/common/ActionSheet.vue'
import { useBankFeedCounts } from '@/composables/useBankFeed'
import {
  MORE_DESTINATIONS,
  PRIMARY_DESTINATIONS,
  destinationMatches,
  type NavDestination,
} from '@/navigation/sections'

const route = useRoute()
const showMore = ref(false)
const { counts: bankFeedCounts } = useBankFeedCounts()

// Na barra cabem 4 destinos + "Mais": Planejar e Casa vão pro "Mais" no celular.
const barDestinations = PRIMARY_DESTINATIONS.slice(0, 4)
const overflow = PRIMARY_DESTINATIONS.slice(4)

// Atalhos em blocos (Planejar, Casa, Cato, Calendário, Gráficos); cadastros e
// configurações em linhas.
const SHEET_TILE_PATHS = ['/chat', '/calendar', '/graphs']
const sheetTiles = [...overflow, ...MORE_DESTINATIONS.filter((d) => SHEET_TILE_PATHS.includes(d.path))]
const sheetRows = MORE_DESTINATIONS.filter((d) => !SHEET_TILE_PATHS.includes(d.path))

const isActive = (dest: NavDestination) => destinationMatches(dest, route.path)
const isMoreActive = computed(() => [...sheetTiles, ...sheetRows].some(isActive))
</script>
