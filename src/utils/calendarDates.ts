// Datas do Calendário como chaves YYYY-MM-DD (dia do calendário local).
import { toDayKey } from '@/utils/dateRange';

const at = (key: string) => new Date(`${key}T12:00:00`);

export const addDays = (key: string, days: number) => {
  const d = at(key);
  d.setDate(d.getDate() + days);
  return toDayKey(d);
};

/** Mesmo dia no mês ± n (limitado ao último dia do mês de destino). */
export const addMonths = (key: string, months: number) => {
  const d = at(key);
  const day = d.getDate();
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1, 12);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, lastDay));
  return toDayKey(target);
};

export const monthStartKey = (key: string) => `${key.slice(0, 7)}-01`;

export const monthEndKey = (key: string) => {
  const d = at(key);
  return toDayKey(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12));
};

/** Domingo da semana do dia. */
export const weekStartKey = (key: string) => addDays(key, -at(key).getDay());

export const weekdayShort = (key: string) => at(key).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');

export const weekdayLong = (key: string) => at(key).toLocaleDateString('pt-BR', { weekday: 'long' });

export const dayMonthLong = (key: string) => at(key).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });

export const monthYearLabel = (key: string) => {
  const label = at(key).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).replace(' de ', ' ');
  return label.charAt(0).toUpperCase() + label.slice(1);
};

const shortMonth = (key: string) => at(key).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');

/** "20 – 26 set 2026" / "28 set – 4 out 2026". */
export const rangeLabel = (start: string, end: string) => {
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  const startText = sameMonth ? String(Number(start.slice(8, 10))) : `${Number(start.slice(8, 10))} ${shortMonth(start)}`;
  return `${startText} – ${Number(end.slice(8, 10))} ${shortMonth(end)} ${end.slice(0, 4)}`;
};

/** Semanas (domingo a sábado) que cobrem o mês do dia; dias de fora vêm como null. */
export const monthGridWeeks = (key: string): (string | null)[][] => {
  const first = monthStartKey(key);
  const last = monthEndKey(key);
  const weeks: (string | null)[][] = [];
  let cursor = weekStartKey(first);
  while (cursor <= last) {
    const week: (string | null)[] = [];
    for (let i = 0; i < 7; i++) {
      week.push(cursor >= first && cursor <= last ? cursor : null);
      cursor = addDays(cursor, 1);
    }
    weeks.push(week);
  }
  return weeks;
};

export const WEEKDAY_HEADERS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
