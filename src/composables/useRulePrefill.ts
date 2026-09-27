import { onBeforeUnmount, ref, watch, type Ref } from 'vue';
import { matchRule, type RuleMatch } from '@/composables/useCategorizationRules';
import type { RuleTxType } from '@/utils/categorizationRules';

// Modal de lançamento (criação): enquanto a descrição é digitada, procura a
// regra de categorização que bate e devolve a categoria/tags pra pré-preencher.
// `ruleMatch` fica com a regra aplicada — o modal manda category_rule_id ao
// salvar (se a categoria ainda for a da regra) e sabe quando o usuário
// trocou a sugestão (aviso "Criar regra?").

export interface RulePrefillInput {
  workspaceId: string;
  description: string;
  amount: number;
  type: RuleTxType;
  account_id: string | null;
  credit_card_id: string | null;
}

export function useRulePrefill(
  input: () => RulePrefillInput | null,
  apply: (match: RuleMatch) => void,
) {
  const ruleMatch: Ref<RuleMatch | null> = ref(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let seq = 0;

  watch(
    () => {
      const i = input();
      return i ? `${i.workspaceId}|${i.description.trim()}|${i.type}|${i.amount}|${i.account_id}|${i.credit_card_id}` : '';
    },
    () => {
      clearTimeout(timer);
      const current = input();
      if (!current || current.description.trim().length < 3) return;
      timer = setTimeout(async () => {
        const mySeq = ++seq;
        try {
          const match = await matchRule(current.workspaceId, { ...current, description: current.description.trim() });
          if (mySeq !== seq) return;
          if (match) {
            ruleMatch.value = match;
            apply(match);
          }
        } catch (err) {
          // Sem regra não é erro de tela: o usuário categoriza à mão.
          console.error('Erro ao buscar regra de categorização:', err);
        }
      }, 400);
    },
  );

  onBeforeUnmount(() => clearTimeout(timer));

  const reset = () => {
    clearTimeout(timer);
    seq++;
    ruleMatch.value = null;
  };

  return { ruleMatch, reset };
}
