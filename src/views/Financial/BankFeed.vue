<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />
    <PhoneNotificationsFeed @changed="refreshPendingReviewCount(currentWorkspace?.id, true)" />
  </AdminLayout>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PhoneNotificationsFeed from '@/components/financial/PhoneNotificationsFeed.vue';
import { usePendingReviewCount } from '@/composables/useBankNotifications';
import { useWorkspaceStore } from '@/stores/workspace';

// Lançamentos › A conferir: notificações do celular (Android) esperando decisão.
const currentPageTitle = 'A conferir';
const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const { refresh: refreshPendingReviewCount } = usePendingReviewCount();
</script>
