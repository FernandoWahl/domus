// Regras de categorização — partes puras da tela (sem Vue/Supabase),
// testáveis isoladas. Espelham as funções SQL da migration
// 20260927010000_categorization_rules.sql onde precisam bater (termo sugerido).

export type RuleMatchType = 'contains' | 'starts_with' | 'equals';
export type RuleTxType = 'income' | 'expense';

export const MATCH_TYPE_LABELS: Record<RuleMatchType, string> = {
  contains: 'contém',
  starts_with: 'começa com',
  equals: 'é igual a',
};

export interface RuleHealth {
  rule_id: string;
  matches_90d: number;
  applied: number;
  corrected: number;
  conflicts: number;
  category_hidden: boolean;
  last_match_at: string | null;
  next_expected_date: string | null;
  next_expected_amount: number | null;
}

export type HealthBadgeKind = 'paused-hidden' | 'review' | 'conflict' | 'idle';

export interface HealthBadge {
  kind: HealthBadgeKind;
  label: string;
  title: string;
}

// Selos da regra, na ordem de importância. Sem saúde calculada → nenhum.
export function healthBadges(health: RuleHealth | undefined, isActive: boolean): HealthBadge[] {
  if (!health) return [];
  const badges: HealthBadge[] = [];
  if (health.category_hidden) {
    badges.push({ kind: 'paused-hidden', label: 'Pausada', title: 'A categoria da regra está oculta neste espaço — restaure a categoria pra regra voltar a valer.' });
  }
  // Precisão: corrigida em ≥ 20% das vezes (mínimo 2 correções).
  if (health.corrected >= 2 && health.applied > 0 && health.corrected / health.applied >= 0.2) {
    badges.push({ kind: 'review', label: 'Revisar', title: `Você corrigiu ${health.corrected} de ${health.applied} lançamentos que essa regra categorizou.` });
  } else if (health.conflicts > 0) {
    badges.push({ kind: 'conflict', label: 'Conflito', title: `${health.conflicts} lançamento(s) que a regra pega estão com outra categoria.` });
  }
  if (isActive && !health.category_hidden && health.matches_90d === 0) {
    badges.push({ kind: 'idle', label: 'Parada', title: 'Nenhum lançamento bateu com essa regra nos últimos 90 dias.' });
  }
  return badges;
}

export interface RuleCoverage {
  days: number;
  total: number;
  covered: number;
  applied_by_rules: number;
  categorized_by_ai: number;
  uncategorized: number;
}

// % dos lançamentos do período que alguma regra ativa categoriza (inteiro).
export function coveragePercent(coverage: RuleCoverage | null | undefined): number {
  if (!coverage || coverage.total <= 0) return 0;
  return Math.round((coverage.covered / coverage.total) * 100);
}

const STOPWORDS = new Set(['DE', 'DA', 'DO', 'DAS', 'DOS', 'E', 'COM', 'PARA', 'PRA', 'EM', 'NO', 'NA', 'THE', 'OF']);

// Termo sugerido a partir de uma descrição bancária — mesma regra de
// rule_candidate_key no banco: 2 primeiras palavras só com letras, sem
// palavras de ligação, em maiúsculas ("UBER *TRIP HELP.UBER.COM" → "UBER TRIP").
export function suggestTermFromDescription(description: string | null | undefined): string {
  const words = (description ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
  return words.slice(0, 2).join(' ');
}

// Mesma normalização do banco (normalize_rule_text) pra comparar termos.
export function normalizeRuleText(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// Chave do termo (= rule_candidate_key no banco): "LOJA ELETRONICOS" e
// "Loja de Eletrônicos" são a mesma regra.
export function termKey(term: string | null | undefined): string {
  return suggestTermFromDescription(term).toLowerCase();
}

// Mesmo casamento do banco (rule_text_matches): algum termo bate.
export function ruleTextMatches(matchType: RuleMatchType, terms: string[], description: string | null | undefined): boolean {
  const d = normalizeRuleText(description);
  return terms.some((term) => {
    const t = normalizeRuleText(term);
    if (!t) return false;
    if (matchType === 'starts_with') return d.startsWith(t);
    if (matchType === 'equals') return d === t;
    return d.includes(t);
  });
}

// Adiciona termos digitados ("uber, 99 taxi") sem repetir (caixa/acento).
export function addTerms(current: string[], input: string): string[] {
  const out = [...current];
  for (const raw of input.split(/[,;\n]/)) {
    const term = raw.replace(/\s+/g, ' ').trim().slice(0, 40);
    if (term.length < 2) continue;
    if (out.some((t) => normalizeRuleText(t) === normalizeRuleText(term))) continue;
    out.push(term);
  }
  return out.slice(0, 20);
}

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export interface RuleFilterInput {
  tx_type: RuleTxType | null;
  min_amount: number | null;
  max_amount: number | null;
  account_name?: string | null;
  card_name?: string | null;
}

// Selo do tipo da regra (transferência nunca tem categoria — fica de fora).
export interface TxTypeBadge {
  label: string;
  classes: string;
}
export function txTypeBadge(txType: RuleTxType | null): TxTypeBadge {
  if (txType === 'expense') return { label: 'Despesa', classes: 'bg-red-500/10 text-red-600 dark:text-red-400' };
  if (txType === 'income') return { label: 'Receita', classes: 'bg-green-500/10 text-green-700 dark:text-green-400' };
  return { label: 'Receita ou despesa', classes: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300' };
}

// Chips de filtro da regra ("R$ 40 a R$ 70", "Cartão Nubank") — o tipo tem
// selo próprio (txTypeBadge).
export function filterChips(rule: RuleFilterInput): string[] {
  const chips: string[] = [];
  const { min_amount: min, max_amount: max } = rule;
  if (min !== null && max !== null) chips.push(`${BRL.format(min)} a ${BRL.format(max)}`);
  else if (min !== null) chips.push(`a partir de ${BRL.format(min)}`);
  else if (max !== null) chips.push(`até ${BRL.format(max)}`);
  if (rule.account_name) chips.push(rule.account_name);
  else if (rule.card_name) chips.push(rule.card_name);
  else chips.push('Qualquer conta');
  return chips;
}

// "05/10" — data curta pra "última" e "próximo previsto".
export function shortDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}
