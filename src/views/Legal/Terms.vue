<template>
  <LegalPage title="Termos de Uso" :sections="TERMS_SECTIONS" />
</template>

<script setup lang="ts">
import LegalPage from '@/components/legal/LegalPage.vue';
import { TERMS_SECTIONS } from '@/data/legalContent';
</script>
