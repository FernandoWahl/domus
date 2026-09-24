// Utilitários compartilhados pelos modais de criação rápida (QuickTagModal /
// QuickCategoryModal) abertos pelo "+" dos seletores de tag e categoria.

export { randomPresetColor } from '@/utils/colors';

// Erro do PostgREST não é instância de Error — lê `code`/`message` direto.
export const friendlyInsertError = (err: unknown, entity: 'tag' | 'categoria'): string => {
  const e = err as { code?: string; message?: string } | null;
  if (e?.code === '23505') return `Já existe uma ${entity} com esse nome.`;
  return e?.message || `Não foi possível criar a ${entity}.`;
};
