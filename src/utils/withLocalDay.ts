/**
 * Troca o DIA (no fuso local) de um timestamp ISO mantendo a hora local.
 * `day` vem como YYYY-MM-DD (o formato dos campos de data). Devolve o ISO novo,
 * ou null se o dia for inválido. Se `iso` for inválido, parte de "agora".
 */
export const withLocalDay = (iso: string | null | undefined, day: string): string | null => {
  const [year, month, date] = day.split('-').map(Number);
  if (!year || !month || !date) return null;
  const parsed = iso ? new Date(iso) : new Date();
  const base = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const next = new Date(base);
  // Ano, mês e dia de uma vez: trocar só o dia estouraria em "31" × mês curto.
  next.setFullYear(year, month - 1, date);
  return Number.isNaN(next.getTime()) ? null : next.toISOString();
};
