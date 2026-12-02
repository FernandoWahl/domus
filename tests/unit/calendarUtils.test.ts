// Rodar: deno test --no-check --allow-read --allow-env --import-map=tests/unit/import_map.json tests/unit/calendarUtils.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import {
  addDays, addMonths, dayMonthLong, monthEndKey, monthGridWeeks, monthStartKey, monthYearLabel,
  rangeLabel, WEEKDAY_HEADERS, weekdayLong, weekdayShort, weekStartKey,
} from '../../src/utils/calendarDates.ts'
import {
  type CalendarEventRow, expandOccurrences, isGoogleWritable, occurrenceDay, REMINDER_OPTIONS, REPEAT_OPTIONS, timeLabel,
} from '../../src/utils/calendarEvents.ts'
import { addMonthsClamped, type FixedRecurrenceRow, projectFixedOccurrences } from '../../src/utils/fixedRecurrenceProjection.ts'

Deno.test('calendarDates: soma dias e meses (limitando ao fim do mês)', () => {
  assertEquals(addDays('2026-12-31', 1), '2027-01-01')
  assertEquals(addDays('2026-03-01', -1), '2026-02-28')
  assertEquals(addMonths('2026-01-31', 1), '2026-02-28')
  assertEquals(addMonths('2026-03-31', -1), '2026-02-28')
  assertEquals(addMonths('2026-11-15', 2), '2027-01-15')
  assertEquals(monthStartKey('2026-09-24'), '2026-09-01')
  assertEquals(monthEndKey('2028-02-10'), '2028-02-29')
  assertEquals(weekStartKey('2026-12-02'), '2026-11-29') // quarta → domingo anterior
  assertEquals(weekStartKey('2026-11-29'), '2026-11-29')
})

Deno.test('calendarDates: rótulos em português', () => {
  assertEquals(weekdayShort('2026-12-02'), 'qua')
  assertEquals(weekdayLong('2026-12-02'), 'quarta-feira')
  assertEquals(dayMonthLong('2026-12-02'), '2 de dezembro')
  assertEquals(monthYearLabel('2026-12-02'), 'Dezembro 2026')
  assertEquals(rangeLabel('2026-09-20', '2026-09-26'), '20 – 26 set 2026')
  assertEquals(rangeLabel('2026-09-28', '2026-10-04'), '28 set – 4 out 2026')
  assertEquals(WEEKDAY_HEADERS[0], 'Dom')
})

Deno.test('calendarDates: grade do mês em semanas de domingo a sábado', () => {
  const weeks = monthGridWeeks('2026-12-15')
  assertEquals(weeks.length, 5)
  assertEquals(weeks[0], [null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'])
  assertEquals(weeks[4], ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', null, null])
  assertEquals(weeks.every((w) => w.length === 7), true)
})

const event = (over: Partial<CalendarEventRow>): CalendarEventRow => ({
  id: 'e1', calendar_id: 'c1', title: 'Evento', starts_on: '2026-12-01', start_time: null, end_time: null,
  location: null, notes: null, repeat: 'none', repeat_until: null, reminder_minutes: null, transaction_id: null, ...over,
})

Deno.test('calendarEvents: k-ésima ocorrência por tipo de repetição', () => {
  assertEquals(occurrenceDay('2026-12-30', 'daily', 3), '2027-01-02')
  assertEquals(occurrenceDay('2026-12-01', 'weekly', 2), '2026-12-15')
  assertEquals(occurrenceDay('2026-01-31', 'monthly', 1), '2026-02-28')
  assertEquals(occurrenceDay('2026-01-31', 'monthly', 2), '2026-03-31')
  assertEquals(occurrenceDay('2028-02-29', 'yearly', 1), '2029-02-28')
  assertEquals(occurrenceDay('2026-12-01', 'none', 5), '2026-12-01')
})

Deno.test('calendarEvents: evento único, de vários dias e fora do período', () => {
  assertEquals(expandOccurrences([event({})], '2026-12-01', '2026-12-31').map((o) => o.key), ['e1'])
  assertEquals(expandOccurrences([event({ starts_on: '2027-01-05' })], '2026-12-01', '2026-12-31'), [])
  const multi = expandOccurrences([event({ starts_on: '2026-11-29', ends_on: '2026-12-02' })], '2026-12-01', '2026-12-31')
  assertEquals(multi.map((o) => o.key), ['e1:2026-12-01', 'e1:2026-12-02'])
})

Deno.test('calendarEvents: série repete, respeita fim, dias excluídos e ordena por hora', () => {
  const weekly = event({ id: 'w', repeat: 'weekly', starts_on: '2026-11-03', start_time: '18:00:00', excluded_days: ['2026-12-08'] })
  const monthly = event({ id: 'm', repeat: 'monthly', starts_on: '2025-01-31', repeat_until: '2026-12-20', start_time: '08:00:00' })
  const daily = event({ id: 'd', repeat: 'daily', starts_on: '2026-12-01', start_time: '09:00:00' })
  const yearly = event({ id: 'y', repeat: 'yearly', starts_on: '2020-12-25' })
  const occ = expandOccurrences([weekly, monthly, daily, yearly], '2026-12-01', '2026-12-03')
  assertEquals(occ.map((o) => o.key), ['d:2026-12-01', 'w:2026-12-01', 'd:2026-12-02', 'd:2026-12-03'])

  const dec = expandOccurrences([weekly, monthly, yearly], '2026-12-01', '2026-12-31')
  assertEquals(dec.filter((o) => o.event.id === 'w').map((o) => o.day), ['2026-12-01', '2026-12-15', '2026-12-22', '2026-12-29'])
  assertEquals(dec.filter((o) => o.event.id === 'm').length, 0) // dia 31 cai depois do fim (20/12)
  assertEquals(dec.filter((o) => o.event.id === 'y').map((o) => o.day), ['2026-12-25'])
  const nov = expandOccurrences([monthly], '2026-11-01', '2026-11-30')
  assertEquals(nov.map((o) => o.day), ['2026-11-30'])
})

Deno.test('calendarEvents: hora, escrita no Google e opções', () => {
  assertEquals(timeLabel({ start_time: null, end_time: null }), 'Dia todo')
  assertEquals(timeLabel({ start_time: '14:00:00', end_time: '15:30:00' }), '14:00 – 15:30')
  assertEquals(timeLabel({ start_time: '14:00:00', end_time: null }), '14:00')
  const cal = { id: 'c', name: 'G', color: '#000', source: 'google' as const, sort_order: 0, google_account_id: 'a', enabled: true, is_default: false, access_role: 'writer', write_enabled: true }
  const acc = { id: 'a', google_email: 'x', status: 'active' as const, last_error: null, last_synced_at: null, can_write: true }
  assertEquals(isGoogleWritable(cal, acc), true)
  assertEquals(isGoogleWritable({ ...cal, access_role: 'reader' }, acc), false)
  assertEquals(isGoogleWritable({ ...cal, write_enabled: false }, acc), false)
  assertEquals(isGoogleWritable(cal, { ...acc, can_write: false }), false)
  assertEquals(isGoogleWritable({ ...cal, source: 'local' }, acc), false)
  assertEquals(isGoogleWritable(null, acc), false)
  assertEquals(REPEAT_OPTIONS.length, 5)
  assertEquals(REMINDER_OPTIONS[0].value, null)
})

const fixed = (over: Partial<FixedRecurrenceRow>): FixedRecurrenceRow => ({
  id: 'r1', type: 'expense', merchant_name: 'Aluguel', amount: -1850, anchor_date: '2026-01-31',
  next_number: 11, account_id: 'acc', category_id: 'cat', ...over,
})

Deno.test('fixedRecurrenceProjection: soma meses limitando o dia', () => {
  assertEquals(addMonthsClamped('2026-01-31', 1), '2026-02-28')
  assertEquals(addMonthsClamped('2026-01-31', 13), '2027-02-28')
  assertEquals(addMonthsClamped('2026-12-15', -1), '2026-11-15')
  assertEquals(addMonthsClamped('2028-01-31', 1), '2028-02-29')
})

Deno.test('fixedRecurrenceProjection: projeta as ocorrências ainda não geradas', () => {
  const out = projectFixedOccurrences([fixed({})], '2027-01-31')
  assertEquals(out.map((o) => o.day), ['2026-11-30', '2026-12-31', '2027-01-31'])
  assertEquals(out[0], {
    key: 'r1-11', recurrenceId: 'r1', day: '2026-11-30', type: 'expense', amount: 1850, name: 'Aluguel', accountId: 'acc', categoryId: 'cat',
  })
  assertEquals(projectFixedOccurrences([fixed({ merchant_name: null, type: 'income', amount: '3000' })], '2026-11-30')[0].name, 'Receita fixa')
  assertEquals(projectFixedOccurrences([fixed({ merchant_name: null })], '2026-11-30')[0].name, 'Despesa fixa')
})

Deno.test('fixedRecurrenceProjection: ignora série inválida, sem conta, sem número ou com valor zero', () => {
  const rows = [fixed({ type: 'transfer' }), fixed({ account_id: null }), fixed({ next_number: null }), fixed({ amount: 0 })]
  assertEquals(projectFixedOccurrences(rows, '2030-01-01'), [])
})
