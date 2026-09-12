<template>
  <LegalPage title="Política de Privacidade" :sections="PRIVACY_SECTIONS" />
</template>

<script setup lang="ts">
import LegalPage from '@/components/legal/LegalPage.vue';
import { PRIVACY_SECTIONS } from '@/data/legalContent';
</script>
