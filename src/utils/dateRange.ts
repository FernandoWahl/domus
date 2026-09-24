// Intervalos para filtrar `transactions.date` (Data de Efetivação).
//
// Convenção do banco: a efetivação é só DIA, gravada como 00:00 UTC (ver
// migration 20260924200000_normalize_effective_date). Por isso os limites
// precisam ser montados em UTC a partir do dia do calendário — usar
// `new Date(ano, mes, 1).toISOString()` gera 03:00Z (meia-noite de Brasília)
// e deixava de fora as transações do dia 1º, incluindo as do 1º do mês seguinte.

const pad = (n: number) => String(n).padStart(2, '0');

/** Dia do calendário local no formato YYYY-MM-DD. */
export const toDayKey = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Dia (YYYY-MM-DD) de uma Data de Efetivação vinda do banco ("2026-09-24T00:00:00+00:00"). */
export const effectiveDayKey = (value: string): string => value.slice(0, 10);

/** Início (inclusive) e fim (inclusive) de um dia, em UTC, para filtrar `date`. */
export const dayRange = (dayKey: string) => ({
  start: `${dayKey}T00:00:00.000Z`,
  end: `${dayKey}T23:59:59.999Z`,
});

/** Início e fim do mês (monthIndex 0-11), em UTC, para filtrar `date`. */
export const monthRange = (year: number, monthIndex: number) => {
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  return {
    start: `${year}-${pad(monthIndex + 1)}-01T00:00:00.000Z`,
    end: `${year}-${pad(monthIndex + 1)}-${pad(lastDay)}T23:59:59.999Z`,
  };
};
