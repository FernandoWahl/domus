<template>
  <BaseModal :show="show" size="md" :title="modalTitle" :footer-close="false" @close="$emit('close')">
    <!-- Evento do Google: só leitura -->
    <div v-if="readonlyEvent && event" class="flex flex-col gap-4">
      <div class="flex items-start gap-3">
        <span class="mt-1.5 h-3 w-3 shrink-0 rounded-full" :style="{ background: eventCalendar?.color || '#a1a1aa' }" aria-hidden="true"></span>
        <div class="flex min-w-0 flex-col gap-0.5">
          <span class="text-lg font-semibold text-gray-900 dark:text-white">{{ event.title }}</span>
          <span class="text-sm text-gray-500 dark:text-gray-400">{{ readonlyWhen }}</span>
          <span class="text-sm text-gray-500 dark:text-gray-400">{{ eventCalendar?.name }}</span>
        </div>
      </div>
      <p v-if="event.location" class="text-sm text-gray-700 dark:text-gray-300">📍 {{ event.location }}</p>
      <p v-if="event.notes" class="whitespace-pre-line text-sm text-gray-700 dark:text-gray-300">{{ event.notes }}</p>
      <p class="text-xs text-gray-400 dark:text-gray-500">
        Essa agenda está como só leitura no Domus. Para editar por aqui, ligue "Ler e escrever" em Gerenciar agendas; ou edite no Google Agenda.
      </p>
    </div>

    <!-- Evento que se repete: qual parte salvar -->
    <fieldset v-else-if="choosingScope" class="flex flex-col gap-2">
      <legend class="mb-2 text-sm text-gray-700 dark:text-gray-300">Esse evento se repete. Aplicar a mudança em:</legend>
      <label v-for="option in scopeOptions" :key="option.value" :class="SCOPE_OPTION">
        <input v-model="scope" type="radio" :value="option.value" class="mt-0.5 h-4 w-4 border-gray-300 text-brand-500 focus:ring-brand-500 dark:border-gray-600 dark:bg-transparent" />
        <span class="flex flex-col"><span class="font-medium text-gray-900 dark:text-white">{{ option.label }}</span><span class="text-xs text-gray-500 dark:text-gray-400">{{ option.hint }}</span></span>
      </label>
    </fieldset>

    <!-- Confirmação de exclusão -->
    <div v-else-if="confirmingDelete" class="flex flex-col gap-4">
      <p class="text-sm text-gray-700 dark:text-gray-300">
        Excluir <strong>{{ form.title }}</strong>?
      </p>
      <fieldset v-if="isSeries" class="flex flex-col gap-2">
        <label v-for="option in scopeOptions" :key="option.value" :class="SCOPE_OPTION">
          <input v-model="scope" type="radio" :value="option.value" class="mt-0.5 h-4 w-4 border-gray-300 text-brand-500 focus:ring-brand-500 dark:border-gray-600 dark:bg-transparent" />
          <span class="flex flex-col"><span class="font-medium text-gray-900 dark:text-white">{{ option.deleteLabel }}</span><span class="text-xs text-gray-500 dark:text-gray-400">{{ option.deleteHint }}</span></span>
        </label>
      </fieldset>
      <label v-if="event?.transaction_id" class="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
        <input v-model="deleteCost" type="checkbox" class="mt-0.5 h-4 w-4 rounded border-gray-300 text-brand-500 focus:ring-brand-500 dark:border-gray-600 dark:bg-transparent" />
        <span>Excluir também a despesa ligada. <span class="text-gray-400">Se já foi paga ou está em fatura fechada, ela fica.</span></span>
      </label>
    </div>

    <form v-else id="event-form" class="flex flex-col gap-4" @submit.prevent="submit">
      <input
        v-model="form.title"
        type="text"
        required
        maxlength="120"
        placeholder="Título"
        aria-label="Título"
        class="h-12 border-0 border-b border-gray-300 bg-transparent px-0 text-xl font-semibold text-gray-900 placeholder:text-gray-400 focus:border-brand-500 focus:ring-0 dark:border-white/[0.12] dark:text-white"
      />

      <div class="flex flex-col gap-1.5">
        <span :class="LABEL">Agenda</span>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="cal in selectableCalendars"
            :key="cal.id"
            type="button"
            :aria-pressed="form.calendar_id === cal.id"
            class="flex h-9 items-center gap-2 rounded-full border px-3 text-sm transition-colors"
            :class="form.calendar_id === cal.id ? 'font-semibold text-gray-900 dark:text-white' : 'border-gray-300 text-gray-700 dark:border-white/[0.12] dark:text-gray-300'"
            :style="form.calendar_id === cal.id ? { borderColor: cal.color, background: `${cal.color}24` } : undefined"
            @click="form.calendar_id = cal.id"
          >
            <span class="h-2.5 w-2.5 rounded-full" :style="{ background: cal.color }" aria-hidden="true"></span>{{ cal.name }}
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-[1.4fr_1fr_1fr]">
        <label class="flex flex-col gap-1.5">
          <span :class="LABEL">Data</span>
          <DateInput v-model="form.starts_on" />
        </label>
        <label class="flex flex-col gap-1.5">
          <span :class="LABEL">Início</span>
          <input v-model="form.start_time" type="time" :disabled="allDay" :class="INPUT" />
        </label>
        <label class="flex flex-col gap-1.5">
          <span :class="LABEL">Fim</span>
          <input v-model="form.end_time" type="time" :disabled="allDay || !form.start_time" :class="INPUT" />
        </label>
      </div>
      <label class="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
        <input v-model="allDay" type="checkbox" class="h-4 w-4 rounded border-gray-300 text-brand-500 focus:ring-brand-500 dark:border-gray-600 dark:bg-transparent" />
        Dia todo
      </label>

      <div v-if="!isGoogleInstance" class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label class="flex flex-col gap-1.5">
          <span :class="LABEL">Repetir</span>
          <select v-model="form.repeat" :class="INPUT">
            <option v-for="option in REPEAT_OPTIONS" :key="option.value" :value="option.value">{{ option.label }}</option>
          </select>
        </label>
        <label v-if="form.repeat !== 'none'" class="flex flex-col gap-1.5">
          <span :class="LABEL">Até (opcional)</span>
          <DateInput v-model="repeatUntil" />
        </label>
      </div>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label class="flex flex-col gap-1.5">
          <span :class="LABEL">Local</span>
          <input v-model="form.location" type="text" maxlength="200" :class="INPUT" />
        </label>
        <label class="flex flex-col gap-1.5">
          <span :class="LABEL">Lembrete</span>
          <select v-model="form.reminder_minutes" :class="INPUT">
            <option v-for="option in reminderOptions" :key="String(option.value)" :value="option.value">{{ option.label }}</option>
          </select>
        </label>
      </div>

      <!-- Custo -->
      <div class="flex flex-col gap-3 rounded-xl border border-gray-200 p-3 dark:border-white/[0.08]">
        <label class="flex items-center gap-3 text-sm" :class="form.repeat !== 'none' ? 'opacity-60' : ''">
          <input v-model="hasCost" type="checkbox" :disabled="form.repeat !== 'none'" class="h-4 w-4 rounded border-gray-300 text-brand-500 focus:ring-brand-500 dark:border-gray-600 dark:bg-transparent" />
          <span class="flex-1 font-medium text-gray-900 dark:text-white">Tem custo</span>
          <span class="text-xs text-gray-400 dark:text-gray-500">{{ form.repeat !== 'none' ? 'só em evento que não repete' : 'cria despesa pendente no dia' }}</span>
        </label>
        <p v-if="costLocked" class="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-500/[0.1] dark:text-amber-200">
          A despesa ligada já foi paga ou está numa fatura fechada: mudanças no custo não serão aplicadas a ela.
        </p>
        <div v-if="hasCost" class="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label class="flex flex-col gap-1.5">
            <span :class="LABEL">Valor</span>
            <CurrencyInput v-model="cost.amount" aria-label="Valor do custo" />
          </label>
          <label class="flex flex-col gap-1.5">
            <span :class="LABEL">Pagar com</span>
            <select v-model="cost.source" required :class="INPUT">
              <option value="" disabled>Escolha</option>
              <optgroup v-if="accounts.length" label="Contas">
                <option v-for="a in accounts" :key="a.id" :value="`account:${a.id}`">{{ a.name }}</option>
              </optgroup>
              <optgroup v-if="cards.length" label="Cartões">
                <option v-for="c in cards" :key="c.id" :value="`card:${c.id}`">{{ c.name }}</option>
              </optgroup>
            </select>
          </label>
          <label class="flex flex-col gap-1.5">
            <span :class="LABEL">Categoria</span>
            <select v-model="cost.category_id" :class="INPUT">
              <option :value="null">Sem categoria</option>
              <option v-for="c in categories" :key="c.id" :value="c.id">{{ c.name }}</option>
            </select>
          </label>
        </div>
      </div>

      <label class="flex flex-col gap-1.5">
        <span :class="LABEL">Observação</span>
        <textarea v-model="form.notes" rows="2" maxlength="1000" :class="`${INPUT} h-auto py-2`"></textarea>
      </label>

      <p v-if="formError" class="text-sm text-red-600 dark:text-red-400">{{ formError }}</p>
    </form>

    <template #footer>
      <div class="flex items-center gap-3">
        <template v-if="readonlyEvent">
          <span class="flex-1"></span>
          <a
            v-if="event?.external_url"
            :href="event.external_url"
            target="_blank"
            rel="noopener noreferrer"
            class="flex h-9 items-center rounded-lg border border-gray-300 px-3 text-sm text-gray-700 hover:bg-gray-50 dark:border-white/[0.1] dark:text-gray-200 dark:hover:bg-white/[0.04]"
          >Abrir no Google Agenda</a>
          <Button variant="outline" size="sm" :on-click="() => $emit('close')" icon="cancel">Fechar</Button>
        </template>
        <template v-else-if="choosingScope">
          <span class="flex-1"></span>
          <Button variant="outline" size="sm" :on-click="() => (choosingScope = false)" icon="back">Voltar</Button>
          <Button variant="primary" size="sm" icon="save" :disabled="saving" :on-click="save">{{ saving ? 'Salvando…' : 'Salvar' }}</Button>
        </template>
        <template v-else-if="confirmingDelete">
          <span class="flex-1"></span>
          <Button variant="outline" size="sm" :on-click="() => (confirmingDelete = false)" icon="back">Voltar</Button>
          <Button variant="danger" size="sm" icon="delete" :disabled="saving" :on-click="remove">{{ saving ? 'Excluindo…' : 'Excluir' }}</Button>
        </template>
        <template v-else>
          <Button v-if="isEdit" variant="danger" size="sm" icon="delete" :on-click="startDelete">Excluir</Button>
          <span class="flex-1"></span>
          <Button variant="outline" size="sm" :on-click="() => $emit('close')" icon="cancel">Cancelar</Button>
          <button
            type="submit"
            form="event-form"
            :disabled="saving"
            class="flex h-9 items-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-semibold text-gray-900 transition-colors hover:bg-brand-600 disabled:opacity-60"
          ><ActionIcon name="save" size="sm" />{{ saving ? 'Salvando…' : 'Salvar' }}</button>
        </template>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
// Criar/editar evento do calendário (Domus ou Google com "Ler e escrever").
// "Tem custo" cria (ou recria) uma despesa pendente no dia do evento, em conta
// ou cartão; só vale para evento que não se repete. Evento que se repete
// pergunta o alcance: só esta, esta e as próximas (só Domus) ou todas.
// Excluir pergunta se apaga a despesa junto.
import { ref, reactive, computed, watch } from 'vue';
import { storeToRefs } from 'pinia';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import DateInput from '@/components/ui/DateInput.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import ActionIcon from '@/components/ui/ActionIcon.vue';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { useToast } from '@/composables/useToast';
import { useCalendarEvents } from '@/composables/useCalendarEvents';
import { REPEAT_OPTIONS, REMINDER_OPTIONS, timeLabel, isGoogleWritable, type CalendarEventRow, type CalendarRow, type EditScope, type EventRepeat, type GoogleAccountRow } from '@/utils/calendarEvents';
import { addDays } from '@/utils/calendarDates';

const LABEL = 'text-xs font-medium text-gray-500 dark:text-gray-400';
const SCOPE_OPTION = 'flex cursor-pointer items-start gap-3 rounded-xl border border-gray-200 p-3 text-sm has-[:checked]:border-brand-500 has-[:checked]:bg-brand-500/[0.06] dark:border-white/[0.08]';
const INPUT = 'h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 focus:border-brand-500 focus:ring-2 focus:ring-brand-500 disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-white';

const props = defineProps<{
  show: boolean;
  calendars: CalendarRow[];
  /** Evento a editar; null = novo. */
  event: CalendarEventRow | null;
  /** Dia sugerido para evento novo (YYYY-MM-DD). */
  initialDay: string;
  /** Hora sugerida (HH:MM), ao clicar num horário da Semana. */
  initialTime?: string | null;
  /** Contas Google (para saber se dá para escrever na agenda). */
  googleAccounts?: GoogleAccountRow[];
  /** Dia da ocorrência clicada (evento que se repete). */
  occurrenceDay?: string | null;
}>();

const emit = defineEmits<{ close: []; saved: [] }>();

const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
const toast = useToast();
const { saveEvent, deleteEvent, saveGoogleEvent, deleteGoogleEvent } = useCalendarEvents();

const isEdit = computed(() => !!props.event?.id);
const accountOf = (cal: CalendarRow | null | undefined) => (props.googleAccounts || []).find((a) => a.id === cal?.google_account_id) || null;
const canWrite = (cal: CalendarRow | null | undefined) => !!cal && (cal.source === 'local' || isGoogleWritable(cal, accountOf(cal)));
const eventCalendar = computed(() => props.calendars.find((c) => c.id === props.event?.calendar_id) || null);
// Evento do Google em agenda só leitura: mostra os dados e o link.
const readonlyEvent = computed(() => !!props.event && eventCalendar.value?.source === 'google' && !canWrite(eventCalendar.value));
const isGoogleEvent = computed(() => eventCalendar.value?.source === 'google');
const isGoogleInstance = computed(() => !!props.event?.external_recurring_id);
// Série: do Domus (repeat) ou instância de série do Google.
const isSeries = computed(() => !!props.event && (props.event.repeat !== 'none' || isGoogleInstance.value));
// Novo: Domus + Google com escrita. Editando: não troca de origem; no Google, fica na mesma agenda.
const selectableCalendars = computed(() => {
  if (!props.event) return props.calendars.filter((c) => c.source === 'local' || (c.enabled && canWrite(c)));
  if (isGoogleEvent.value) return eventCalendar.value ? [eventCalendar.value] : [];
  return props.calendars.filter((c) => c.source === 'local');
});
const modalTitle = computed(() => (readonlyEvent.value ? 'Evento do Google' : isEdit.value ? 'Editar evento' : 'Novo evento'));

const choosingScope = ref(false);
const scope = ref<EditScope>('one');
const scopeOptions = computed(() => [
  { value: 'one' as const, label: 'Só este', hint: 'Os outros dias continuam como estão.', deleteLabel: 'Só este', deleteHint: 'Tira só este dia da série.' },
  ...(isGoogleEvent.value ? [] : [{ value: 'forward' as const, label: 'Este e os próximos', hint: 'Os dias anteriores ficam como estão.', deleteLabel: 'Este e os próximos', deleteHint: 'A série termina no dia anterior.' }]),
  { value: 'all' as const, label: 'Todos', hint: 'A série inteira muda.', deleteLabel: 'Todos', deleteHint: 'Apaga a série inteira.' },
]);
const readonlyWhen = computed(() => {
  const e = props.event;
  if (!e) return '';
  const fmt = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const days = e.ends_on && e.ends_on > e.starts_on ? `${fmt(e.starts_on)} a ${fmt(e.ends_on)}` : fmt(e.starts_on);
  return `${days} · ${timeLabel(e)}`;
});

const form = reactive({
  calendar_id: '',
  title: '',
  starts_on: '',
  start_time: '' as string,
  end_time: '' as string,
  location: '',
  notes: '',
  repeat: 'none' as EventRepeat,
  reminder_minutes: null as number | null,
});
// Valor salvo fora da lista (ex.: criado pelo Cato) continua aparecendo.
const reminderOptions = computed(() => {
  const current = form.reminder_minutes;
  if (current == null || REMINDER_OPTIONS.some((o) => o.value === current)) return REMINDER_OPTIONS;
  return [...REMINDER_OPTIONS, { value: current, label: `${current} min antes` }];
});
const repeatUntil = ref('');
const allDay = ref(false);
const hasCost = ref(false);
const cost = reactive({ amount: 0, source: '', category_id: null as string | null });
const costLocked = ref(false);
const saving = ref(false);
const formError = ref('');
const confirmingDelete = ref(false);
const deleteCost = ref(true);

const accounts = ref<{ id: string; name: string }[]>([]);
const cards = ref<{ id: string; name: string }[]>([]);
const categories = ref<{ id: string; name: string }[]>([]);

const loadOptions = async () => {
  if (!currentWorkspace.value) return;
  const ws = currentWorkspace.value.id;
  try {
    const [acc, crd, cat] = await Promise.all([
      supabase.from('accounts').select('id, name').eq('workspace_id', ws).eq('archived', false).order('is_default', { ascending: false }).order('name'),
      supabase.from('credit_cards').select('id, name').eq('workspace_id', ws).eq('archived', false).order('name'),
      supabase.from('categories_resolved').select('id, name').eq('type', 'expense').eq('workspace_id', ws).eq('is_hidden', false).order('name'),
    ]);
    if (acc.error) throw acc.error;
    if (crd.error) throw crd.error;
    if (cat.error) throw cat.error;
    accounts.value = acc.data || [];
    cards.value = crd.data || [];
    categories.value = (cat.data || []).filter((c: any) => !['Pagamento Cartão', 'Ajuste de Saldo'].includes(c.name));
  } catch (err) {
    console.error('Erro ao carregar opções do evento:', err);
  }
};

// Carrega a despesa ligada para preencher o custo na edição.
const loadCost = async (transactionId: string) => {
  const { data, error } = await supabase
    .from('transactions')
    .select('amount, account_id, credit_card_id, category_id, done, invoices (status)')
    .eq('id', transactionId)
    .maybeSingle();
  if (error || !data) return;
  hasCost.value = true;
  cost.amount = Number(data.amount) || 0;
  cost.source = data.credit_card_id ? `card:${data.credit_card_id}` : data.account_id ? `account:${data.account_id}` : '';
  cost.category_id = data.category_id;
  const invoiceStatus = (data as any).invoices?.status;
  costLocked.value = !!data.done || (!!invoiceStatus && invoiceStatus !== 'open');
};

const reset = () => {
  const e = props.event;
  const defaultCalendar = selectableCalendars.value.find((c) => c.is_default);
  form.calendar_id = e?.calendar_id || defaultCalendar?.id || selectableCalendars.value[0]?.id || '';
  form.title = e?.title || '';
  // Série: a data mostrada é a da ocorrência clicada.
  form.starts_on = e && e.repeat !== 'none' && props.occurrenceDay ? props.occurrenceDay : e?.starts_on || props.initialDay;
  form.start_time = e?.start_time?.slice(0, 5) || (e ? '' : props.initialTime || '');
  form.end_time = e?.end_time?.slice(0, 5) || '';
  form.location = e?.location || '';
  form.notes = e?.notes || '';
  form.repeat = e?.repeat || 'none';
  form.reminder_minutes = e?.reminder_minutes ?? null;
  repeatUntil.value = e?.repeat_until || '';
  allDay.value = !!e && !e.start_time;
  hasCost.value = false;
  cost.amount = 0;
  cost.source = '';
  cost.category_id = null;
  costLocked.value = false;
  formError.value = '';
  confirmingDelete.value = false;
  choosingScope.value = false;
  scope.value = 'one';
  deleteCost.value = true;
  if (e?.transaction_id) void loadCost(e.transaction_id);
};

watch(() => props.show, (open) => {
  if (!open) return;
  reset();
  void loadOptions();
}, { immediate: true });

watch(allDay, (value) => {
  if (value) {
    form.start_time = '';
    form.end_time = '';
  }
});
watch(() => form.repeat, (value) => {
  if (value !== 'none') hasCost.value = false;
});

const validate = (): string => {
  if (!form.title.trim()) return 'Dê um título ao evento.';
  if (!form.calendar_id) return 'Escolha uma agenda.';
  if (!form.starts_on) return 'Escolha a data.';
  if (form.end_time && form.start_time && form.end_time <= form.start_time) return 'O fim precisa ser depois do início.';
  if (form.repeat !== 'none' && repeatUntil.value && repeatUntil.value < form.starts_on) return '"Até" precisa ser depois da data do evento.';
  if (hasCost.value && !costLocked.value) {
    if (!(cost.amount > 0)) return 'Informe o valor do custo.';
    if (!cost.source) return 'Escolha a conta ou o cartão do custo.';
  }
  return '';
};

const costPayload = () => {
  if (!hasCost.value) return null;
  const [kind, id] = cost.source.split(':');
  return {
    amount: cost.amount,
    account_id: kind === 'account' ? id : null,
    credit_card_id: kind === 'card' ? id : null,
    category_id: cost.category_id,
  };
};

const daysBetween = (from: string, to: string) =>
  Math.round((new Date(`${to}T12:00:00`).getTime() - new Date(`${from}T12:00:00`).getTime()) / 86_400_000);

// Formulário → payload conforme o alcance escolhido.
const buildInput = () => {
  const e = props.event;
  const occurrence = props.occurrenceDay || form.starts_on;
  const oneOnly = isSeries.value && scope.value === 'one';
  // "Todos" numa série do Domus: desloca o início da série pelo mesmo tanto
  // que a ocorrência foi movida.
  const startsOn = e && e.repeat !== 'none' && scope.value === 'all' && !isGoogleEvent.value
    ? addDays(e.starts_on, daysBetween(occurrence, form.starts_on))
    : form.starts_on;
  const repeat: EventRepeat = oneOnly || isGoogleInstance.value ? 'none' : form.repeat;
  return {
    id: e?.id || null,
    calendar_id: form.calendar_id,
    title: form.title.trim(),
    starts_on: startsOn,
    start_time: allDay.value || !form.start_time ? null : form.start_time,
    end_time: allDay.value || !form.start_time || !form.end_time ? null : form.end_time,
    location: form.location || null,
    notes: form.notes || null,
    repeat,
    repeat_until: repeat !== 'none' && repeatUntil.value ? repeatUntil.value : null,
    reminder_minutes: form.reminder_minutes,
    cost: repeat === 'none' ? costPayload() : null,
    scope: isSeries.value ? scope.value : ('all' as EditScope),
    occurrence_day: isSeries.value && !isGoogleEvent.value ? occurrence : null,
  };
};

const submit = () => {
  formError.value = validate();
  if (formError.value || !currentWorkspace.value) return;
  if (isSeries.value && !choosingScope.value) {
    choosingScope.value = true;
    return;
  }
  void save();
};

const save = async () => {
  if (!currentWorkspace.value) return;
  saving.value = true;
  try {
    const input = buildInput();
    const target = props.calendars.find((c) => c.id === input.calendar_id);
    let locked = false;
    let withCost = false;
    if (target?.source === 'google') {
      const result = await saveGoogleEvent(currentWorkspace.value.id, { ...input, eventId: props.event?.id || null });
      locked = !!result.cost?.cost_locked;
      withCost = !!result.cost?.transaction_id;
    } else {
      const result = await saveEvent(currentWorkspace.value.id, input);
      locked = result.cost_locked;
      withCost = !!result.transaction_id;
    }
    if (locked) toast.warning('Evento salvo. A despesa ligada já estava paga ou em fatura fechada e não mudou.');
    else toast.success(withCost ? 'Evento salvo com a despesa no dia.' : target?.source === 'google' ? 'Evento salvo no Google Agenda.' : 'Evento salvo.');
    emit('saved');
  } catch (err: any) {
    choosingScope.value = false;
    formError.value = err?.message || 'Não foi possível salvar o evento.';
    // Conflito: a function já trouxe o estado do Google; recarrega a tela.
    if (/mudou no Google/.test(formError.value)) emit('saved');
  } finally {
    saving.value = false;
  }
};

const startDelete = () => {
  scope.value = isSeries.value ? 'one' : 'all';
  confirmingDelete.value = true;
};

const remove = async () => {
  if (!props.event?.id || !currentWorkspace.value) return;
  saving.value = true;
  try {
    const chosen: EditScope = isSeries.value ? scope.value : 'all';
    const result = isGoogleEvent.value
      ? await deleteGoogleEvent(currentWorkspace.value.id, props.event.id, chosen, deleteCost.value)
      : await deleteEvent(props.event.id, deleteCost.value, chosen, props.occurrenceDay || null);
    if (deleteCost.value && result.kept_cost) toast.warning('Evento excluído. A despesa já estava paga ou em fatura fechada e foi mantida.');
    else toast.success(result.deleted_cost ? 'Evento e despesa excluídos.' : 'Evento excluído.');
    emit('saved');
  } catch (err: any) {
    toast.error(err?.message || 'Não foi possível excluir o evento.');
  } finally {
    saving.value = false;
  }
};
</script>
