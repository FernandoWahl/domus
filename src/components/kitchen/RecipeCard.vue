<template>
  <router-link
    :to="`/kitchen/recipes/${recipe.id}`"
    class="group flex flex-row overflow-hidden rounded-2xl sm:flex-col border border-gray-200 bg-white transition-colors hover:border-brand-500/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500 dark:border-gray-800 dark:bg-white/[0.03]"
  >
    <div class="relative h-24 w-24 shrink-0 bg-gray-100 dark:bg-gray-900 sm:h-auto sm:w-auto sm:aspect-[16/10]">
      <img v-if="photoUrl" :src="photoUrl" :alt="`Foto de ${recipe.title}`" class="absolute inset-0 h-full w-full object-cover object-center" loading="lazy" />
      <div v-else class="absolute inset-0 flex flex-col items-center justify-center gap-1 text-gray-500">
        <VIcon name="md-restaurant" class="h-6 w-6 sm:h-7 sm:w-7" aria-hidden="true" />
        <span class="hidden text-xs sm:inline">Sem foto</span>
      </div>
      <span
        v-if="recipe.protein"
        class="absolute left-2.5 top-2.5 hidden rounded-full sm:inline bg-gray-950/85 px-2.5 py-1 text-xs font-medium text-gray-100"
      >{{ PROTEIN_LABELS[recipe.protein] ?? recipe.protein }}</span>
    </div>
    <div class="flex min-w-0 flex-1 flex-col justify-center gap-1.5 p-3 sm:justify-start sm:gap-2 sm:p-4">
      <p class="line-clamp-2 text-[15px] font-semibold leading-snug text-gray-800 dark:text-white/90">{{ recipe.title }}</p>
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500 dark:text-gray-400">
        <StarRating v-if="recipe.rating" :model-value="recipe.rating" readonly size="sm" />
        <span v-else>Sem nota</span>
        <template v-if="recipe.protein"><span aria-hidden="true" class="sm:hidden">·</span><span class="sm:hidden">{{ PROTEIN_LABELS[recipe.protein] ?? recipe.protein }}</span></template>
        <template v-if="recipe.total_minutes"><span aria-hidden="true">·</span><span>{{ formatMinutes(recipe.total_minutes) }}</span></template>
        <span aria-hidden="true">·</span>
        <span>{{ recipe.cooked_count ? `feita ${recipe.cooked_count}x` : 'nunca fiz' }}</span>
      </div>
      <div v-if="recipe.tags.length" class="hidden flex-wrap gap-1.5 sm:flex">
        <span
          v-for="t in recipe.tags.slice(0, 3)"
          :key="t"
          class="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300"
        >{{ t }}</span>
      </div>
    </div>
  </router-link>
</template>

<script setup lang="ts">
import StarRating from '@/components/kitchen/StarRating.vue';
import { PROTEIN_LABELS } from '@/utils/recipes';
import type { RecipeSummary } from '@/composables/useRecipes';

defineProps<{
  recipe: RecipeSummary;
  photoUrl?: string | null;
}>();

const formatMinutes = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`);
</script>
