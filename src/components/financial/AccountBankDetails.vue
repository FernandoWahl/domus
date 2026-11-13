<template>
  <section class="space-y-3 rounded-xl border border-gray-100 p-3 dark:border-gray-800" aria-label="Dados bancários e Pix">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <p class="text-sm font-medium text-gray-700 dark:text-gray-200">Dados bancários e Pix</p>
      <div class="flex gap-2">
        <button
          v-if="!editing && copyAllText"
          type="button"
          class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-brand-600 hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-brand-500/10"
          @click="copy(copyAllText, 'Dados copiados.')"
        >Copiar tudo</button>
        <button
          v-if="!editing && canWriteFinance"
          type="button"
          class="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800"
          @click="startEdit"
        ><ActionIcon name="edit" size="sm" />{{ hasData ? 'Editar' : 'Adicionar' }}</button>
      </div>
    </div>

    <p v-if="loading" class="text-xs text-gray-500 dark:text-gray-400">Carregando…</p>

    <!-- Visualização -->
    <template v-else-if="!editing">
      <p v-if="!hasData" class="text-xs text-gray-500 dark:text-gray-400">
        Nada salvo. Guarde banco, agência, conta e chaves Pix pra consultar aqui ou pedir ao Cato depois.
      </p>
      <dl v-else class="divide-y divide-gray-100 text-sm dark:divide-gray-800">
        <div v-for="row in viewRows" :key="row.label" class="flex items-center justify-between gap-3 py-2">
          <dt class="text-gray-500 dark:text-gray-400">{{ row.label }}</dt>
          <dd class="flex min-w-0 items-center gap-1">
            <span class="truncate font-medium text-gray-900 dark:text-white">{{ row.value }}</span>
            <button
              v-if="row.copy"
              type="button"
              class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-800"
              :aria-label="`Copiar ${row.label}`"
              @click="copy(row.copy, `${row.label} copiado.`)"
            ><VIcon name="fa-copy" class="size-3.5" /></button>
          </dd>
        </div>
        <div v-for="key in pixKeys" :key="key.id" class="flex items-center justify-between gap-3 py-2">
          <dt class="text-gray-500 dark:text-gray-400">Pix · {{ pixTypeLabel(key.key_type) }}<template v-if="key.label"> · {{ key.label }}</template></dt>
          <dd class="flex min-w-0 items-center gap-1">
            <span class="truncate font-medium text-gray-900 dark:text-white">{{ formatPixKey(key.key_type, key.key_value) }}</span>
            <button
              type="button"
              class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-800"
              :aria-label="`Copiar chave Pix ${pixTypeLabel(key.key_type)}`"
              @click="copy(key.key_type === 'phone' ? key.key_value : formatPixKey(key.key_type, key.key_value), 'Chave Pix copiada.')"
            ><VIcon name="fa-copy" class="size-3.5" /></button>
          </dd>
        </div>
      </dl>
      <p v-if="details?.notes" class="whitespace-pre-line text-xs text-gray-600 dark:text-gray-300">{{ details.notes }}</p>
    </template>

    <!-- Edição -->
    <form v-else class="space-y-3" @submit.prevent="saveDetails">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label :for="`${uid}-code`" :class="LABEL">Código do banco</label>
          <input :id="`${uid}-code`" v-model="form.bank_code" inputmode="numeric" maxlength="3" placeholder="336" :class="INPUT" @blur="fillBankName" />
        </div>
        <div class="sm:col-span-2">
          <label :for="`${uid}-bank`" :class="LABEL">Banco</label>
          <input :id="`${uid}-bank`" v-model="form.bank_name" placeholder="C6 Bank" :class="INPUT" />
        </div>
        <div>
          <label :for="`${uid}-branch`" :class="LABEL">Agência</label>
          <input :id="`${uid}-branch`" v-model="form.branch" inputmode="numeric" placeholder="0001" :class="INPUT" />
        </div>
        <div>
          <label :for="`${uid}-account`" :class="LABEL">Conta (com dígito)</label>
          <input :id="`${uid}-account`" v-model="form.account_number" placeholder="12345678-9" :class="INPUT" />
        </div>
        <div>
          <label :for="`${uid}-kind`" :class="LABEL">Tipo</label>
          <select :id="`${uid}-kind`" v-model="form.account_kind" :class="SELECT">
            <option value="">—</option>
            <option v-for="k in ACCOUNT_KINDS" :key="k.value" :value="k.value">{{ k.label }}</option>
          </select>
        </div>
        <div class="sm:col-span-2">
          <label :for="`${uid}-holder`" :class="LABEL">Titular</label>
          <input :id="`${uid}-holder`" v-model="form.holder_name" autocomplete="off" :class="INPUT" />
        </div>
        <div>
          <label :for="`${uid}-doc`" :class="LABEL">CPF/CNPJ do titular</label>
          <input :id="`${uid}-doc`" v-model="form.holder_document" inputmode="numeric" autocomplete="off" :class="INPUT" />
        </div>
      </div>
      <div>
        <label :for="`${uid}-notes`" :class="LABEL">Observações</label>
        <textarea :id="`${uid}-notes`" v-model="form.notes" rows="2" maxlength="500" class="w-full rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-900 dark:border-gray-700 dark:text-white"></textarea>
      </div>

      <!-- Chaves Pix (gravam na hora) -->
      <div class="space-y-2">
        <p :class="LABEL">Chaves Pix</p>
        <ul v-if="pixKeys.length" class="divide-y divide-gray-100 rounded-lg border border-gray-100 text-sm dark:divide-gray-800 dark:border-gray-800">
          <li v-for="key in pixKeys" :key="key.id" class="flex items-center justify-between gap-2 px-3 py-1.5">
            <span class="min-w-0 truncate text-gray-700 dark:text-gray-200">{{ pixTypeLabel(key.key_type) }}<template v-if="key.label"> · {{ key.label }}</template>: {{ formatPixKey(key.key_type, key.key_value) }}</span>
            <button
              type="button"
              class="inline-flex h-9 shrink-0 items-center rounded-lg px-2 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
              :aria-label="`Remover chave ${pixTypeLabel(key.key_type)}`"
              :disabled="savingPix"
              @click="removePixKey(key.id)"
            ><ActionIcon name="delete" size="sm" /></button>
          </li>
        </ul>
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-[8rem_1fr_8rem_auto]">
          <select v-model="newKey.type" aria-label="Tipo da chave" :class="SELECT">
            <option v-for="t in PIX_KEY_TYPES" :key="t.value" :value="t.value">{{ t.label }}</option>
          </select>
          <input v-model="newKey.value" aria-label="Chave Pix" :placeholder="pixPlaceholder" autocomplete="off" :class="INPUT" @blur="guessType" />
          <input v-model="newKey.label" aria-label="Apelido da chave" placeholder="Apelido (opcional)" maxlength="60" :class="INPUT" />
          <Button size="sm" variant="outline" icon="plus" :disabled="savingPix || !newKey.value.trim()" :on-click="addPixKey">Adicionar</Button>
        </div>
      </div>

      <p v-if="formError" class="text-sm text-red-600 dark:text-red-400" role="alert">{{ formError }}</p>
      <div class="flex justify-end gap-2">
        <Button size="sm" variant="outline" icon="cancel" :on-click="cancelEdit">Cancelar</Button>
        <Button size="sm" variant="primary" icon="save" type="submit" :disabled="saving">{{ saving ? 'Salvando…' : 'Salvar dados' }}</Button>
      </div>
    </form>
  </section>
</template>

<script setup lang="ts">
// Dados bancários (banco, agência, conta, titular) e chaves Pix de uma conta.
// Banco: supabase/migrations/20261113220000_account_bank_details.sql.
// Regras e formatação: src/utils/bankDetails.ts. O Cato lê o mesmo dado
// (get_account_bank_details).
import { computed, ref, useId, watch } from 'vue';
import ActionIcon from '@/components/ui/ActionIcon.vue';
import Button from '@/components/ui/Button.vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import { useWorkspaceRole } from '@/composables/useWorkspaceRole';
import {
  ACCOUNT_KINDS, PIX_KEY_TYPES, bankDetailsText, bankNameByCode, formatDocument, formatPixKey, guessPixKeyType,
  hasAnyBankField, normalizeBankFields, normalizePixKey, suggestBank,
  type AccountKind, type BankFields, type PixKeyType,
} from '@/utils/bankDetails';

const props = defineProps<{
  accountId: string;
  workspaceId: string;
  accountName?: string | null;
  institutionName?: string | null;
  /** Código COMPE da instituição da conta (institutions.bank_code) — fonte preferida do banco. */
  institutionBankCode?: string | null;
}>();

const INPUT = 'h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-900 dark:border-gray-700 dark:text-white';
const SELECT = `${INPUT} dark:bg-gray-900`;
const LABEL = 'mb-1 block text-xs text-gray-500 dark:text-gray-400';

interface PixKeyRow { id: string; key_type: PixKeyType; key_value: string; label: string | null }

const uid = useId();
const { success, error: showError } = useToast();
const { canWriteFinance } = useWorkspaceRole();

const loading = ref(false);
const details = ref<BankFields | null>(null);
const pixKeys = ref<PixKeyRow[]>([]);
const editing = ref(false);
const saving = ref(false);
const savingPix = ref(false);
const formError = ref('');
const emptyForm = () => ({ bank_code: '', bank_name: '', branch: '', account_number: '', account_kind: '' as AccountKind | '', holder_name: '', holder_document: '', notes: '' });
const form = ref(emptyForm());
const newKey = ref<{ type: PixKeyType; value: string; label: string }>({ type: 'cpf', value: '', label: '' });

const pixTypeLabel = (t: PixKeyType) => PIX_KEY_TYPES.find((p) => p.value === t)?.label ?? t;
const pixPlaceholder = computed(() => PIX_KEY_TYPES.find((p) => p.value === newKey.value.type)?.placeholder ?? '');
const hasData = computed(() => hasAnyBankField(details.value) || pixKeys.value.length > 0 || !!details.value?.notes);
const copyAllText = computed(() => (hasData.value ? bankDetailsText(details.value, pixKeys.value) : ''));

const viewRows = computed(() => {
  const d = details.value;
  if (!d) return [];
  const rows: { label: string; value: string; copy?: string }[] = [];
  if (d.bank_code || d.bank_name) rows.push({ label: 'Banco', value: [d.bank_code, d.bank_name].filter(Boolean).join(' · '), copy: d.bank_code ?? undefined });
  if (d.branch) rows.push({ label: 'Agência', value: d.branch, copy: d.branch });
  if (d.account_number) rows.push({ label: ACCOUNT_KINDS.find((k) => k.value === d.account_kind)?.label ?? 'Conta', value: d.account_number, copy: d.account_number });
  if (d.holder_name) rows.push({ label: 'Titular', value: d.holder_name, copy: d.holder_name });
  if (d.holder_document) rows.push({ label: d.holder_document.length === 14 ? 'CNPJ' : 'CPF', value: formatDocument(d.holder_document), copy: d.holder_document });
  return rows;
});

const load = async () => {
  loading.value = true;
  try {
    const [det, keys] = await Promise.all([
      supabase.from('account_bank_details')
        .select('bank_code, bank_name, branch, account_number, account_kind, holder_name, holder_document, notes')
        .eq('account_id', props.accountId).maybeSingle(),
      supabase.from('account_pix_keys').select('id, key_type, key_value, label')
        .eq('account_id', props.accountId).order('created_at', { ascending: true }),
    ]);
    if (det.error) throw det.error;
    if (keys.error) throw keys.error;
    details.value = (det.data as BankFields | null) ?? null;
    pixKeys.value = (keys.data ?? []) as PixKeyRow[];
  } catch (err) {
    console.error('Erro ao carregar dados bancários:', err);
    showError('Não foi possível carregar os dados bancários.');
  } finally {
    loading.value = false;
  }
};

watch(() => props.accountId, () => {
  editing.value = false;
  void load();
}, { immediate: true });

const copy = async (text: string, message: string) => {
  try {
    await navigator.clipboard.writeText(text);
    success(message);
  } catch (err) {
    console.error('Erro ao copiar:', err);
    showError('Não foi possível copiar. Selecione e copie manualmente.');
  }
};

const startEdit = () => {
  const d = details.value;
  // Instituição da conta primeiro; a lista fixa só cobre conta sem instituição/código.
  const fromInstitution = props.institutionBankCode
    ? { code: props.institutionBankCode, name: bankNameByCode(props.institutionBankCode) ?? props.institutionName ?? '' }
    : null;
  const suggested = fromInstitution ?? suggestBank(props.institutionName, props.accountName);
  form.value = d
    ? {
        bank_code: d.bank_code ?? '', bank_name: d.bank_name ?? '', branch: d.branch ?? '', account_number: d.account_number ?? '',
        account_kind: d.account_kind ?? '', holder_name: d.holder_name ?? '', holder_document: d.holder_document ? formatDocument(d.holder_document) : '', notes: d.notes ?? '',
      }
    : { ...emptyForm(), bank_code: suggested?.code ?? '', bank_name: suggested?.name ?? '' };
  newKey.value = { type: 'cpf', value: '', label: '' };
  formError.value = '';
  editing.value = true;
};

const cancelEdit = () => {
  editing.value = false;
  formError.value = '';
};

const fillBankName = () => {
  if (form.value.bank_name.trim()) return;
  const name = bankNameByCode(form.value.bank_code.replace(/\D/g, '').padStart(3, '0'));
  if (name) form.value.bank_name = name;
};

const saveDetails = async () => {
  const normalized = normalizeBankFields(form.value);
  if ('error' in normalized) {
    formError.value = normalized.error;
    return;
  }
  formError.value = '';
  saving.value = true;
  try {
    const fields = normalized.fields;
    if (!hasAnyBankField(fields) && !fields.notes) {
      const { error } = await supabase.from('account_bank_details').delete().eq('account_id', props.accountId);
      if (error) throw error;
    } else {
      const { error } = await supabase.from('account_bank_details')
        .upsert({ account_id: props.accountId, workspace_id: props.workspaceId, ...fields }, { onConflict: 'account_id' });
      if (error) throw error;
    }
    success('Dados bancários salvos.');
    editing.value = false;
    await load();
  } catch (err) {
    console.error('Erro ao salvar dados bancários:', err);
    showError('Não foi possível salvar os dados bancários.');
  } finally {
    saving.value = false;
  }
};

const guessType = () => {
  const guessed = guessPixKeyType(newKey.value.value);
  if (guessed) newKey.value.type = guessed;
};

const addPixKey = async () => {
  const normalized = normalizePixKey(newKey.value.type, newKey.value.value);
  if ('error' in normalized) {
    formError.value = normalized.error;
    return;
  }
  if (pixKeys.value.some((k) => k.key_type === newKey.value.type && k.key_value === normalized.value)) {
    formError.value = 'Essa chave já está salva.';
    return;
  }
  formError.value = '';
  savingPix.value = true;
  try {
    const { error } = await supabase.from('account_pix_keys').insert({
      account_id: props.accountId,
      workspace_id: props.workspaceId,
      key_type: newKey.value.type,
      key_value: normalized.value,
      label: newKey.value.label.trim() || null,
    });
    if (error) throw error;
    newKey.value = { type: newKey.value.type, value: '', label: '' };
    success('Chave Pix adicionada.');
    await load();
  } catch (err) {
    console.error('Erro ao adicionar chave Pix:', err);
    showError('Não foi possível adicionar a chave Pix.');
  } finally {
    savingPix.value = false;
  }
};

const removePixKey = async (id: string) => {
  savingPix.value = true;
  try {
    const { error } = await supabase.from('account_pix_keys').delete().eq('id', id);
    if (error) throw error;
    success('Chave Pix removida.');
    await load();
  } catch (err) {
    console.error('Erro ao remover chave Pix:', err);
    showError('Não foi possível remover a chave Pix.');
  } finally {
    savingPix.value = false;
  }
};
</script>
