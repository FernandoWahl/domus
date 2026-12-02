<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Notificações" />

    <LoadingSpinner v-if="loading" />

    <div v-else class="space-y-4">
      <PageCard v-if="pushSupported" title="Notificações push" desc="Receba avisos mesmo com o app fechado (precisa instalar o Domus na tela inicial)">
        <div class="flex items-center justify-between">
          <span class="text-sm text-gray-600 dark:text-gray-400">
            {{ pushSubscribed ? 'Ativadas neste dispositivo' : 'Desativadas neste dispositivo' }}
          </span>
          <Button
            :variant="pushSubscribed ? 'outline' : 'primary'"
            :disabled="pushSubscribing"
            :on-click="togglePush"
          >
            {{ pushSubscribing ? 'Aguarde...' : (pushSubscribed ? 'Desativar' : 'Ativar') }}
          </Button>
        </div>
      </PageCard>

      <PageCard v-for="type in visibleTypes" :key="type.value" :title="type.label" :desc="type.description">
        <div class="flex flex-col gap-4">
          <div class="flex items-center justify-between">
            <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Ativado</span>
            <label class="relative inline-flex items-center cursor-pointer">
              <input type="checkbox" v-model="rows[type.value].enabled" :aria-label="`Ativar ${type.label}`" class="sr-only peer" />
              <div
                class="w-11 h-6 rounded-full transition-colors duration-200 relative peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-brand-300 dark:peer-focus:ring-brand-800 after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600"
                :class="rows[type.value].enabled ? 'bg-brand-500 after:translate-x-full rtl:after:-translate-x-full after:border-white' : 'bg-gray-200 dark:bg-gray-700'"
              ></div>
            </label>
          </div>

          <div v-if="type.hasLeadDays">
            <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Avisar com quantos dias de antecedência</span>
            <div class="flex gap-2">
              <button
                v-for="d in [7, 3, 1]"
                :key="d"
                type="button"
                @click="toggleLeadDay(type.value, d)"
                class="px-3 py-1.5 text-sm font-medium rounded-lg border transition-colors"
                :class="rows[type.value].config.lead_days?.includes(d)
                  ? 'bg-brand-50 border-brand-300 text-brand-700 dark:bg-brand-900/20 dark:border-brand-700 dark:text-brand-300'
                  : 'bg-white border-gray-200 text-gray-600 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-400'"
              >
                {{ d }} dia{{ d > 1 ? 's' : '' }}
              </button>
            </div>
          </div>

          <div v-if="type.hasThresholdPct">
            <label :for="`notificationsconfig-avisar-a-partir-de-quantos-usado-${type.value}`" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Avisar a partir de quantos % usado</label>
            <input :id="`notificationsconfig-avisar-a-partir-de-quantos-usado-${type.value}`"
              v-model.number="rows[type.value].config.threshold_pct"
              type="number" min="1" max="200"
              class="w-32 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
          </div>

          <div v-if="type.hasThresholdAmount">
            <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Avisar quando o saldo ficar abaixo de</span>
            <CurrencyInput v-model="rows[type.value].config.threshold_amount" />
          </div>

          <div v-if="type.hasStaleDays">
            <label :for="`notificationsconfig-considerar-parada-depois-de-quantos-dias-${type.value}`" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Considerar "parada" depois de quantos dias</label>
            <input :id="`notificationsconfig-considerar-parada-depois-de-quantos-dias-${type.value}`"
              v-model.number="rows[type.value].config.stale_days"
              type="number" min="1" max="90"
              class="w-32 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
          </div>

          <div v-if="type.hasAnomalyConfig" class="grid grid-cols-2 gap-4">
            <div>
              <label :for="`notificationsconfig-multiplo-da-media-${type.value}`" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Múltiplo da média</label>
              <input :id="`notificationsconfig-multiplo-da-media-${type.value}`"
                v-model.number="rows[type.value].config.multiplier"
                type="number" min="1.5" step="0.5"
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              />
            </div>
            <div>
              <label :for="`notificationsconfig-minimo-de-lancamentos-${type.value}`" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Mínimo de lançamentos</label>
              <input :id="`notificationsconfig-minimo-de-lancamentos-${type.value}`"
                v-model.number="rows[type.value].config.min_samples"
                type="number" min="1"
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              />
            </div>
          </div>
        </div>
      </PageCard>

      <p v-if="saving" class="text-xs text-gray-400 dark:text-gray-500 text-right">Salvando...</p>
    </div>
  </AdminLayout>
</template>

<script setup lang="ts">
import { ref, reactive, watch, nextTick, computed } from 'vue';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageCard from '@/components/ui/PageCard.vue';
import Button from '@/components/ui/Button.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { useAuth } from '@/composables/useAuth';
import { useNotification } from '@/composables/useNotification';
import { NOTIFICATION_TYPES, type NotificationType } from '@/composables/useUserNotifications';
import { usePushNotifications } from '@/composables/usePushNotifications';

const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
const { user } = useAuth();
const { success, error } = useNotification();

const visibleTypes = computed(() => NOTIFICATION_TYPES);

const {
  supported: pushSupported,
  subscribing: pushSubscribing,
  subscribed: pushSubscribed,
  checkSubscription: checkPushSubscription,
  subscribe: subscribePush,
  unsubscribe: unsubscribePush,
} = usePushNotifications();

const togglePush = async () => {
  if (pushSubscribed.value) {
    await unsubscribePush();
    success('Sucesso', 'Notificações push desativadas neste dispositivo.');
    return;
  }
  const ok = await subscribePush();
  if (ok) success('Sucesso', 'Notificações push ativadas neste dispositivo.');
  else error('Erro', 'Não deu pra ativar — verifique a permissão de notificação do navegador.');
};

const loading = ref(false);
const saving = ref(false);

const defaultConfig = (type: NotificationType): Record<string, any> => {
  switch (type) {
    case 'invoice_closing': return { lead_days: [3, 1] };
    case 'invoice_due': return { lead_days: [7, 3, 1] };
    case 'subscription_upcoming': return { lead_days: [3] };
    case 'goal_deadline': return { lead_days: [7, 1] };
    case 'budget_warning': return { threshold_pct: 80 };
    case 'card_limit_warning': return { threshold_pct: 80 };
    case 'account_low_balance': return { threshold_amount: 0 };
    case 'cashflow_negative': return { lead_days: [3] };
    case 'transaction_pending_stale': return { stale_days: 5 };
    case 'transaction_anomaly': return { multiplier: 3, min_samples: 5 };
    case 'estoque_expiring': return { lead_days: [7, 3, 1] };
    case 'payable_due': return { lead_days: [3, 1] };
    default: return {};
  }
};

const rows = reactive<Record<NotificationType, { enabled: boolean; config: Record<string, any> }>>(
  Object.fromEntries(NOTIFICATION_TYPES.map(t => [t.value, { enabled: t.value !== 'goal_deadline', config: defaultConfig(t.value) }])) as any
);

const toggleLeadDay = (type: NotificationType, day: number) => {
  const current: number[] = rows[type].config.lead_days || [];
  rows[type].config.lead_days = current.includes(day) ? current.filter(d => d !== day) : [...current, day].sort((a, b) => b - a);
};

// Evita autosave disparar com as próprias mutações do fetch inicial —
// só liga depois que o valor carregado do banco "assentou" (nextTick),
// senão o watcher dispara um upsert redundante logo após abrir a tela.
let initialized = false;

const fetchSettings = async () => {
  if (!currentWorkspace.value || !user.value) return;
  loading.value = true;
  initialized = false;
  try {
    const { data, error: err } = await supabase
      .from('notification_settings')
      .select('type, enabled, config')
      .eq('workspace_id', currentWorkspace.value.id)
      .eq('user_id', user.value.id);
    if (err) throw err;
    (data || []).forEach((row: any) => {
      if (rows[row.type as NotificationType]) {
        rows[row.type as NotificationType].enabled = row.enabled;
        rows[row.type as NotificationType].config = { ...defaultConfig(row.type), ...(row.config || {}) };
      }
    });
  } catch (err: any) {
    error('Erro', err?.message || 'Não deu pra carregar as configurações de notificação.');
  } finally {
    loading.value = false;
    await nextTick();
    initialized = true;
  }
};

const save = async () => {
  if (!currentWorkspace.value || !user.value) return;
  saving.value = true;
  try {
    const payload = NOTIFICATION_TYPES.map(t => ({
      user_id: user.value!.id,
      workspace_id: currentWorkspace.value!.id,
      type: t.value,
      enabled: rows[t.value].enabled,
      config: rows[t.value].config,
      updated_at: new Date().toISOString(),
    }));
    const { error: err } = await supabase.from('notification_settings').upsert(payload, { onConflict: 'user_id,workspace_id,type' });
    if (err) throw err;
  } catch (err: any) {
    error('Erro', err?.message || 'Não deu pra salvar as configurações.');
  } finally {
    saving.value = false;
  }
};

// Autosave — sem botão "Salvar": qualquer mudança (toggle, dias de
// antecedência, limites) já persiste sozinha, com debounce pra não disparar
// um upsert por tecla digitada nos campos numéricos.
let saveTimeout: ReturnType<typeof setTimeout> | null = null;
watch(rows, () => {
  if (!initialized) return;
  if (saveTimeout) clearTimeout(saveTimeout);
  saveTimeout = setTimeout(() => { void save(); }, 600);
}, { deep: true });

watch(currentWorkspace, () => fetchSettings(), { immediate: true });
void checkPushSubscription();
</script>
