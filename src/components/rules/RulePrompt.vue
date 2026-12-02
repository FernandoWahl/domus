<template>
  <Transition
    enter-active-class="transition duration-200 ease-out"
    enter-from-class="translate-y-4 opacity-0"
    leave-active-class="transition duration-150 ease-in"
    leave-to-class="translate-y-4 opacity-0"
  >
    <div
      v-if="rulePrompt.visible"
      role="status"
      class="fixed bottom-[calc(var(--app-bottom-nav)+1rem)] left-4 right-4 z-[60] rounded-2xl border border-gray-200 bg-white p-4 shadow-2xl dark:border-gray-700 dark:bg-gray-900 sm:left-auto sm:right-6 sm:w-[520px] lg:bottom-6"
    >
      <div class="flex items-start gap-3">
        <svg class="mt-0.5 h-5 w-5 shrink-0 text-brand-500" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h10M4 12h7M4 18h10" /><path d="M16 10l4 4-4 4" /></svg>
        <div class="min-w-0 flex-1">
          <p class="text-sm font-semibold text-gray-900 dark:text-white">
            Sempre categorizar "{{ rulePrompt.term }}" como {{ rulePrompt.categoryName }}?
          </p>
          <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">Você corrigiu essa categoria agora. Uma regra aplica isso sozinha nos próximos lançamentos.</p>
        </div>
      </div>
      <div class="mt-3 flex flex-wrap justify-end gap-2">
        <button type="button" class="h-10 rounded-lg border border-gray-300 px-3 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-white/5" @click="dismissRulePrompt(true)">Agora não</button>
        <button type="button" class="h-10 rounded-lg border border-gray-300 px-3 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-white/5" @click="adjust">Ajustar regra</button>
        <button type="button" :disabled="creating" class="h-10 rounded-lg bg-brand-500 px-3 text-sm font-semibold text-gray-900 hover:bg-brand-600 disabled:opacity-50" @click="create">
          {{ creating ? 'Criando...' : 'Criar regra' }}
        </button>
      </div>
    </div>
  </Transition>
</template>

<script setup lang="ts">
// Aviso "Criar regra?" depois de corrigir a categoria (ver useRulePrompt).
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useToast } from '@/composables/useToast';
import { applyRules, emptyRuleInput, saveRule } from '@/composables/useCategorizationRules';
import { dismissRulePrompt, rulePrompt } from '@/composables/useRulePrompt';

const router = useRouter();
const { success, error: showError } = useToast();
const creating = ref(false);

const draft = () => ({
  ...emptyRuleInput(),
  terms: [rulePrompt.term],
  tx_type: rulePrompt.txType,
  category_id: rulePrompt.categoryId,
});

const create = async () => {
  creating.value = true;
  try {
    const id = await saveRule(rulePrompt.workspaceId, draft(), null, 'correction');
    const applied = await applyRules(rulePrompt.workspaceId, id);
    success(`Regra "${rulePrompt.term}" criada${applied ? ` e aplicada em ${applied} lançamento${applied === 1 ? '' : 's'} sem categoria` : ''}.`);
    dismissRulePrompt(false);
  } catch (err) {
    showError((err as { message?: string })?.message || 'Não foi possível criar a regra.');
  } finally {
    creating.value = false;
  }
};

const adjust = () => {
  const d = draft();
  dismissRulePrompt(false);
  void router.push({ path: '/rules', query: { draft: JSON.stringify({ match_type: d.match_type, terms: d.terms, tx_type: d.tx_type, category_id: d.category_id }) } });
};
</script>
