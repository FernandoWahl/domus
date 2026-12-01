<template>
  <div class="flex flex-wrap gap-2">
    <router-link
      v-for="(link, i) in resolvedLinks"
      :key="i"
      :to="link.to"
      class="flex h-9 items-center rounded-full border border-gray-200 dark:border-gray-700 px-3.5 text-[13px] text-gray-800 dark:text-gray-200 transition-colors hover:border-gray-300 dark:hover:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800"
    >
      {{ link.label }}
    </router-link>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { RouteLocationRaw } from 'vue-router';

interface CatoLink {
  label: string;
  target: string;
  params?: Record<string, string>;
}

const props = defineProps<{
  links: CatoLink[];
}>();

// Mapa fechado target→rota — nunca aceita path/URL vindo da API. Se o target
// não bater com nada aqui (desconhecido ou faltando param obrigatório), o
// link é descartado em silêncio (fail closed) em vez de navegar errado.
function resolveLink(link: CatoLink): RouteLocationRaw | null {
  const p = link.params || {};
  switch (link.target) {
    case 'transactions_by_category':
      return p.categoryId && p.type ? { path: `/transactions/${p.type}`, query: { category: p.categoryId } } : null;
    case 'transactions_by_account':
      return p.accountId && p.type ? { path: `/transactions/${p.type}`, query: { account: p.accountId } } : null;
    case 'transactions_by_tag':
      return p.tagName && p.type ? { path: `/transactions/${p.type}`, query: { tag: p.tagName } } : null;
    case 'account_statement':
      return p.accountId ? { path: '/transactions/statement', query: { account: p.accountId } } : null;
    case 'credit_card_invoice':
      return p.creditCardId
        ? { path: `/credit-cards/${p.creditCardId}/statement`, query: p.month && p.year ? { month: p.month, year: p.year } : {} }
        : null;
    case 'budget_detail':
      return p.budgetId ? { path: `/budgets/${p.budgetId}` } : null;
    case 'goal_detail':
      return p.goalId ? { path: `/goals/${p.goalId}` } : null;
    case 'subscription_detail':
      return p.subscriptionId ? { path: `/subscriptions/${p.subscriptionId}` } : null;
    case 'accounts_search':
      return p.searchQuery ? { path: '/accounts', query: { search: p.searchQuery } } : null;
    default:
      return null;
  }
}

const resolvedLinks = computed(() =>
  props.links
    .map((link) => ({ label: link.label, to: resolveLink(link) }))
    .filter((l): l is { label: string; to: RouteLocationRaw } => l.to != null)
);
</script>
