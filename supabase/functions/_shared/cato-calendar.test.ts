import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { agendaSection, findCalendar, newStart, dayLabel, isDay, normalizeTime, occurrenceLine, reminderLabel, todayKey, validateEvent, type CalendarInfo, type EventFields, type Occurrence } from './cato-calendar.ts';

const occ = (over: Partial<Occurrence> = {}): Occurrence => ({
  event_id: 'e1', occurrence_day: '2026-09-25', title: 'Dentista', calendar_id: 'c1', calendar_name: 'Casa',
  starts_on: '2026-09-25', ends_on: null, start_time: '14:00:00', end_time: '15:00:00', location: null, notes: null,
  repeat: 'none', repeat_until: null, transaction_id: null, cost_amount: null, cost_done: null, reminder_minutes: null,
  writable: true, is_google: false, ...over,
});

const ev = (over: Partial<EventFields> = {}): EventFields => ({
  title: 'Dentista', starts_on: '2026-10-10', start_time: '14:00', end_time: null, location: null, notes: null,
  repeat: 'none', repeat_until: null, reminder_minutes: null, ...over,
});

Deno.test('hoje é o dia de Brasília, não o UTC', () => {
  assertEquals(todayKey(new Date('2026-09-26T02:30:00Z')), '2026-09-25');
});

Deno.test('rótulo do dia com dia da semana', () => {
  assertEquals(dayLabel('2026-09-25'), 'sex 25/09');
});

Deno.test('linha do contexto com hora, custo, repetição e ids', () => {
  assertEquals(occurrenceLine(occ({ cost_amount: 250 })), '- sex 25/09 14:00–15:00 Dentista (Casa) · custo R$ 250,00 · id=e1 dia=2026-09-25');
  assertEquals(occurrenceLine(occ({ start_time: null, end_time: null, repeat: 'weekly', is_google: true, writable: false })),
    '- sex 25/09 dia todo Dentista (Casa) · toda semana · Google, só leitura · id=e1 dia=2026-09-25');
});

Deno.test('seção da agenda corta no máximo e avisa', () => {
  const list = [occ(), occ({ event_id: 'e2' }), occ({ event_id: 'e3' })];
  const text = agendaSection('2026-09-25', list, ['Casa (Domus)'], 2);
  assertEquals(text.includes('hoje é sex 25/09/2026'), true);
  assertEquals(text.includes('id=e3'), false);
  assertEquals(text.includes('(+1 eventos'), true);
  assertEquals(agendaSection('2026-09-25', [], []).includes('Nenhum compromisso'), true);
});

Deno.test('datas e horas válidas', () => {
  assertEquals([isDay('2026-02-28'), isDay('2026-02-30'), isDay('26-02-01'), isDay(null)], [true, false, false, false]);
  assertEquals([normalizeTime('09:05'), normalizeTime('09:05:00'), normalizeTime('9:5'), normalizeTime(''), normalizeTime(undefined)], ['09:05', '09:05', undefined, null, undefined]);
});

Deno.test('validação do evento', () => {
  assertEquals(validateEvent(ev(), false), null);
  assertEquals(validateEvent(ev({ title: ' ' }), false), 'Título é obrigatório.');
  assertEquals(validateEvent(ev({ end_time: '13:00' }), false), 'Hora de fim precisa ser depois do início.');
  assertEquals(validateEvent(ev({ start_time: null, end_time: '13:00' }), false), 'Hora de fim sem hora de início.');
  assertEquals(validateEvent(ev({ repeat: 'weekly' }), true), 'Evento que se repete não pode ter custo.');
  assertEquals(validateEvent(ev({ repeat_until: '2026-12-01' }), false), 'Data final só vale para evento que se repete.');
  assertEquals(validateEvent(ev({ repeat: 'monthly', repeat_until: '2026-01-01' }), false), 'Data final da repetição inválida.');
  assertEquals(validateEvent(ev({ reminder_minutes: 50000 }), false) !== null, true);
});

Deno.test('rótulo do lembrete', () => {
  assertEquals([reminderLabel(null), reminderLabel(0), reminderLabel(30), reminderLabel(60), reminderLabel(1440)],
    [null, 'na hora', '30 min antes', '1 h antes', '1 dia(s) antes']);
});

Deno.test('data nova da edição conforme o alcance', () => {
  const row = { starts_on: '2026-09-07' };
  assertEquals(newStart(row, false, true, 'one', '2026-09-21', undefined), '2026-09-21');
  assertEquals(newStart(row, false, true, 'forward', '2026-09-21', '2026-09-22'), '2026-09-22');
  // Série toda: ocorrência de 21 → 23 desloca o início 2 dias.
  assertEquals(newStart(row, false, true, 'all', '2026-09-21', '2026-09-23'), '2026-09-09');
  assertEquals(newStart(row, false, false, 'all', undefined, '2026-10-01'), '2026-10-01');
  assertEquals(newStart(row, true, true, 'one', undefined, undefined), '2026-09-07');
});

Deno.test('agenda sem nome cai na padrão, senão na 1ª do Domus', () => {
  const cals: CalendarInfo[] = [
    { id: 'g1', name: 'Google', source: 'google', writable: true, isDefault: false },
    { id: 'c1', name: 'Casa', source: 'local', writable: true, isDefault: false },
    { id: 'f1', name: 'Família', source: 'local', writable: true, isDefault: true },
  ];
  assertEquals(findCalendar(cals, undefined).calendar?.id, 'f1');
  assertEquals(findCalendar([cals[0], cals[1]], undefined).calendar?.id, 'c1');
  assertEquals(findCalendar(cals, 'família').calendar?.id, 'f1');
});
