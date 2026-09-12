<template>
  <div class="min-h-screen bg-gray-50 dark:bg-gray-900 py-10 px-4">
    <div class="mx-auto max-w-3xl">
      <router-link to="/" class="inline-flex items-center gap-2 text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18" /></svg>
        Voltar pro Domus
      </router-link>

      <div class="mt-6 rounded-2xl border border-gray-200 bg-white p-6 sm:p-10 dark:border-gray-700 dark:bg-gray-800">
        <h1 class="text-2xl font-bold text-gray-900 dark:text-white/90">{{ title }}</h1>
        <p class="mt-1 text-sm text-gray-400 dark:text-gray-500">Última atualização: {{ LEGAL_LAST_UPDATED }}</p>

        <div class="mt-8 space-y-6">
          <section v-for="section in sections" :key="section.title">
            <h2 class="text-base font-semibold text-gray-800 dark:text-white/90">{{ section.title }}</h2>
            <p v-for="(paragraph, i) in section.paragraphs" :key="i" class="mt-2 text-sm leading-relaxed text-gray-600 dark:text-gray-300">
              {{ paragraph }}
            </p>
          </section>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { LEGAL_LAST_UPDATED, type LegalSection } from '@/data/legalContent';

defineProps<{
  title: string;
  sections: LegalSection[];
}>();
</script>
