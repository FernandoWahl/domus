import { reactive } from 'vue';
import { listRules } from '@/composables/useCategorizationRules';
import { normalizeRuleText, ruleTextMatches, suggestTermFromDescription, termKey, type RuleTxType } from '@/utils/categorizationRules';

// Aviso "Sempre categorizar 'UBER' como Transporte?" (mockup): aparece quando
// o usuário corrige a categoria de um lançamento. Estado global — o
// componente RulePrompt (AdminLayout) mostra; os modais de lançamento chamam
// offerRuleFromCorrection depois de salvar.

export interface RulePromptState {
  visible: boolean;
  workspaceId: string;
  term: string;
  categoryId: string;
  categoryName: string;
  txType: RuleTxType;
}

export const rulePrompt = reactive<RulePromptState>({
  visible: false,
  workspaceId: '',
  term: '',
  categoryId: '',
  categoryName: '',
  txType: 'expense',
});

const DISMISSED_KEY = (workspaceId: string) => `domus:rule-prompt-dismissed:${workspaceId}`;

// Termos recusados ("Agora não") não voltam a ser oferecidos neste
// navegador. Conveniência por usuário — falha de storage só reoferece.
function readDismissed(workspaceId: string): string[] {
  try {
    const raw = localStorage.getItem(DISMISSED_KEY(workspaceId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function dismissRulePrompt(remember: boolean) {
  if (remember && rulePrompt.workspaceId && rulePrompt.term) {
    try {
      const list = readDismissed(rulePrompt.workspaceId);
      const key = normalizeRuleText(rulePrompt.term);
      if (!list.includes(key)) localStorage.setItem(DISMISSED_KEY(rulePrompt.workspaceId), JSON.stringify([...list, key].slice(-200)));
    } catch {
      // storage indisponível: ignora
    }
  }
  rulePrompt.visible = false;
}

export async function offerRuleFromCorrection(input: {
  workspaceId: string;
  description: string;
  amount: number;
  type: RuleTxType;
  categoryId: string;
  categoryName: string;
  accountId?: string | null;
  creditCardId?: string | null;
}) {
  const term = suggestTermFromDescription(input.description);
  if (term.length < 3 || !input.categoryId) return;
  if (readDismissed(input.workspaceId).includes(normalizeRuleText(term))) return;

  // Já existe regra pra essa descrição (ativa ou pausada, qualquer
  // categoria): não oferece outra — ajustar é na tela de Regras.
  try {
    const rules = (await listRules(input.workspaceId)).filter((r) => !r.tx_type || r.tx_type === input.type);
    const key = termKey(term);
    if (rules.some((r) => ruleTextMatches(r.match_type, r.terms, input.description) || r.terms.some((t) => termKey(t) === key))) return;
  } catch (err) {
    console.error('Erro ao conferir regras antes de oferecer uma nova:', err);
    return;
  }

  Object.assign(rulePrompt, {
    visible: true,
    workspaceId: input.workspaceId,
    term,
    categoryId: input.categoryId,
    categoryName: input.categoryName,
    txType: input.type,
  });
}
