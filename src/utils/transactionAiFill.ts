// Partes puras do "Preencher com IA" dos modais de transação
// (useTransactionAiFill) — sem Vue, testáveis isoladas.

export interface SuggestedTag {
  id: string;
  name: string;
}

export interface TransactionAiFillResult {
  categoryId: string | null;
  categoryName: string | null;
  tags: SuggestedTag[];
}

// Mínimo de texto pra valer a chamada (e pra habilitar o botão).
export const AI_FILL_MIN_DESCRIPTION = 3;

export function canAiFill(description: string | null | undefined): boolean {
  return (description ?? '').trim().length >= AI_FILL_MIN_DESCRIPTION;
}

// União sem duplicar, mantendo a ordem (as já escolhidas primeiro).
export function mergeTagIds(current: string[], suggested: SuggestedTag[]): string[] {
  const out = [...current];
  for (const tag of suggested) if (!out.includes(tag.id)) out.push(tag.id);
  return out;
}

// Texto do aviso final. null = IA não sugeriu nada.
export function describeAiFill(result: TransactionAiFillResult): string | null {
  const parts: string[] = [];
  if (result.categoryName) parts.push(`Categoria: ${result.categoryName}`);
  if (result.tags.length) parts.push(`Tags: ${result.tags.map((t) => t.name).join(', ')}`);
  return parts.length ? parts.join(' · ') : null;
}
