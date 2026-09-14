// Lógica pura de revalidação de categoryId/tagIds no commit da importação
// (F-08, auditoria de segurança 14/09/2026) — separada do I/O do Supabase
// pra ser testável sem precisar de banco (ver import-row-guard.test.ts).

export function sanitizeImportRow(
  row: { categoryId: string | null; tagIds: string[] },
  validCategoryIds: Set<string>,
  validTagIds: Set<string>,
): { categoryId: string | null; tagIds: string[] } {
  return {
    categoryId: row.categoryId && validCategoryIds.has(row.categoryId) ? row.categoryId : null,
    tagIds: (row.tagIds || []).filter((id) => validTagIds.has(id)),
  }
}
