import { ref } from 'vue';
import { supabase } from '@/lib/supabase';

// Feriados nacionais (tabela holidays, abastecida pelo cron
// seed-national-holidays). Carrega uma vez por sessão; usado na prévia das
// datas com ajuste de dia útil — o banco aplica a mesma regra ao gerar.
const holidays = ref<ReadonlySet<string>>(new Set());
let loading: Promise<void> | null = null;

const load = async () => {
  const { data, error } = await supabase.from('holidays').select('day');
  if (error) {
    console.error('Erro ao carregar feriados:', error.message);
    loading = null; // tenta de novo na próxima vez
    return;
  }
  holidays.value = new Set((data ?? []).map((row) => String(row.day)));
};

export function useHolidays() {
  if (!loading) loading = load();
  return { holidays };
}
