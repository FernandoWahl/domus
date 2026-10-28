// Ocorrências de recorrência fixa (todo mês, sem fim) que o cron ainda não
// gerou como transação: process_fixed_recurrences só cria a próxima ocorrência
// quando ela está a ≤ 1 mês de hoje (supabase/migrations/20260925020000), então
// o Início de um mês mais distante não enxergava o salário/conta fixa dele.
// Mesma conta do banco (recurrence_fill_fixed): data = âncora + (next_number − 1)
// meses, com o dia limitado ao último do mês (31 → 30/nov, 28/fev).
// Função pura para dar pra testar sem Supabase.

export interface FixedRecurrenceRow {
  id: string;
  type: string;
  merchant_name: string | null;
  amount: number | string;
  anchor_date: string;
  next_number: number | null;
  account_id: string | null;
  category_id: string | null;
}

export interface ProjectedOccurrence {
  key: string;
  recurrenceId: string;
  /** Dia YYYY-MM-DD. */
  day: string;
  type: 'income' | 'expense';
  /** Valor positivo; o sentido vem de `type`. */
  amount: number;
  name: string;
  accountId: string;
  categoryId: string | null;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Âncora + k meses (YYYY-MM-DD), com o dia limitado ao último do mês de destino. */
export const addMonthsClamped = (anchor: string, k: number): string => {
  const year = Number(anchor.slice(0, 4));
  const monthIndex = Number(anchor.slice(5, 7)) - 1;
  const day = Number(anchor.slice(8, 10));
  const total = monthIndex + k;
  const targetYear = year + Math.floor(total / 12);
  const targetMonth = ((total % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return `${targetYear}-${pad(targetMonth + 1)}-${pad(Math.min(day, lastDay))}`;
};

/** Ocorrências ainda não geradas até `until` (YYYY-MM-DD), inclusive. */
export const projectFixedOccurrences = (rows: FixedRecurrenceRow[], until: string): ProjectedOccurrence[] => {
  const out: ProjectedOccurrence[] = [];
  for (const row of rows) {
    if ((row.type !== 'income' && row.type !== 'expense') || !row.account_id || row.next_number == null) continue;
    const amount = Math.abs(Number(row.amount) || 0);
    if (amount <= 0) continue;
    // Guarda: a série não tem fim, mas o horizonte é no máximo uns meses à frente.
    for (let n = row.next_number, guard = 0; guard < 240; n++, guard++) {
      const day = addMonthsClamped(row.anchor_date.slice(0, 10), n - 1);
      if (day > until) break;
      out.push({
        key: `${row.id}-${n}`,
        recurrenceId: row.id,
        day,
        type: row.type,
        amount,
        name: row.merchant_name || (row.type === 'income' ? 'Receita fixa' : 'Despesa fixa'),
        accountId: row.account_id,
        categoryId: row.category_id,
      });
    }
  }
  return out;
};
