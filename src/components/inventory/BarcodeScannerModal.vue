<template>
  <Teleport to="body">
    <div v-if="show" class="fixed inset-0 z-[99999] flex flex-col bg-white dark:bg-gray-900">
      <!-- ESCANEAR / permission-denied — fundo escuro, câmera -->
      <template v-if="state === 'scanning' || state === 'looking-up' || state === 'permission-denied'">
        <div class="flex-1 relative bg-[#201e1d] flex flex-col overflow-hidden">
          <!-- Header -->
          <div class="flex items-center justify-between p-4 shrink-0 relative z-10">
            <h2 class="text-white text-sm font-bold uppercase tracking-wider">Escanear</h2>
            <button
              @click="handleClose"
              class="w-11 h-11 flex items-center justify-center rounded-lg border border-white/20 text-white hover:bg-white/10 transition-colors"
              aria-label="Fechar"
            >
              <VIcon name="md-close" class="w-5 h-5" />
            </button>
          </div>

          <!-- Câmera -->
          <div v-if="state !== 'permission-denied'" class="flex-1 relative flex items-center justify-center min-h-0">
            <video ref="videoRef" class="absolute inset-0 w-full h-full object-cover" muted playsinline></video>

            <!-- Moldura de mira -->
            <div
              class="relative w-[290px] h-[170px] transition-colors"
              :class="state === 'looking-up' ? 'border-2 border-red-500' : ''"
            >
              <template v-if="state !== 'looking-up'">
                <span class="absolute -top-0.5 -left-0.5 w-8 h-8 border-t-4 border-l-4 border-red-500 rounded-tl-lg"></span>
                <span class="absolute -top-0.5 -right-0.5 w-8 h-8 border-t-4 border-r-4 border-red-500 rounded-tr-lg"></span>
                <span class="absolute -bottom-0.5 -left-0.5 w-8 h-8 border-b-4 border-l-4 border-red-500 rounded-bl-lg"></span>
                <span class="absolute -bottom-0.5 -right-0.5 w-8 h-8 border-b-4 border-r-4 border-red-500 rounded-br-lg"></span>
                <span class="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-0.5 bg-red-500/80"></span>
              </template>
              <div v-else class="w-full h-full flex items-center justify-center">
                <VIcon name="md-qrcodescanner" class="w-16 h-16 text-red-400" />
              </div>
            </div>
          </div>

          <!-- Permissão negada / sem câmera -->
          <div v-else class="flex-1 flex flex-col items-center justify-center gap-4 px-8 text-center">
            <VIcon name="md-videocamoff-round" class="w-14 h-14 text-red-500" />
            <h3 class="text-white text-lg font-bold">Sem acesso à câmera</h3>
            <p class="text-white/60 text-sm">{{ permissionErrorMessage || 'Pra ler o código de barras o app precisa da câmera. Você pode liberar agora ou digitar o código na mão.' }}</p>
            <Button variant="primary" size="sm" class="w-full" :on-click="startCamera" icon="camera">Permitir acesso à câmera</Button>
            <form @submit.prevent="submitManualCode" class="w-full flex gap-2">
              <input aria-label="Ou digite o código"
                v-model="manualCode"
                type="text" inputmode="numeric" placeholder="Ou digite o código"
                class="flex-1 px-3 py-2 rounded-lg border border-white/30 bg-white/10 text-white placeholder-white/40 focus:ring-2 focus:ring-red-500 focus:border-red-500"
              />
              <Button type="submit" variant="outline" size="sm" class="!text-white !border-white/30" :disabled="!manualCode.trim()" icon="search">Buscar</Button>
            </form>
            <p class="text-white/40 text-xs">Se já tiver negado antes, o navegador não pergunta de novo: libere em Ajustes → Safari/Chrome → Câmera.</p>
          </div>

          <!-- Toast de sucesso (volta da tela de lote/item) -->
          <div v-if="lastSavedToast && state === 'scanning'" class="absolute top-16 left-4 right-4 z-20 flex items-center gap-2 px-4 py-3 bg-emerald-500 text-white rounded-xl shadow-lg">
            <VIcon name="fa-check-circle" class="w-4 h-4 shrink-0" />
            <span class="text-sm font-medium">{{ lastSavedToast }}</span>
          </div>
        </div>

        <!-- Painel inferior -->
        <div class="bg-white dark:bg-gray-900 border-t border-gray-200 dark:border-gray-800 shrink-0 p-4 space-y-3">
          <template v-if="state === 'looking-up'">
            <div class="h-1.5 w-full bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
              <div class="h-full bg-red-500 rounded-full transition-all" style="width: 62%"></div>
            </div>
            <p class="text-xs text-gray-400 uppercase tracking-wider">Código capturado</p>
            <h3 class="text-base font-bold text-gray-900 dark:text-white">Buscando produto…</h3>
            <div class="flex items-center justify-between text-sm">
              <span class="text-gray-600 dark:text-gray-300">EAN {{ pendingEan }}</span>
              <span class="text-gray-400">Open Food Facts</span>
            </div>
          </template>
          <template v-else-if="state === 'scanning'">
            <p class="text-xs text-gray-400 uppercase tracking-wider">Aguardando código</p>
            <h3 class="text-base font-bold text-gray-900 dark:text-white">Aponte a câmera pro código de barras</h3>
            <form @submit.prevent="submitManualCode" class="flex items-center gap-2">
              <input aria-label="Ou digite o código"
                v-model="manualCode"
                type="text" inputmode="numeric" placeholder="Ou digite o código"
                class="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              />
              <Button type="submit" variant="outline" size="sm" :disabled="!manualCode.trim()" icon="search">Buscar</Button>
              <button
                @click="toggleTorch"
                v-if="torchAvailable"
                type="button"
                class="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg border border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"
                :class="{ 'bg-amber-50 text-amber-600 border-amber-300 dark:bg-amber-500/10': torchOn }"
                title="Lanterna"
              >
                <VIcon name="fa-bolt" class="w-4 h-4" />
              </button>
            </form>

            <!-- Nesta sessão — some até o primeiro save, some com o modal (watch reseta sessionItems) -->
            <div v-if="sessionItems.length > 0" class="pt-3 mt-1 border-t border-gray-100 dark:border-gray-800 space-y-2">
              <div class="flex items-center justify-between">
                <p class="text-xs text-gray-400 uppercase tracking-wider">Nesta sessão</p>
                <span class="text-xs text-gray-400">{{ sessionItems.length }} {{ sessionItems.length === 1 ? 'item' : 'itens' }}</span>
              </div>
              <ul class="space-y-1 max-h-24 overflow-y-auto">
                <li v-for="(entry, idx) in sessionItems" :key="idx" class="text-sm text-gray-700 dark:text-gray-300">
                  {{ entry.name }} <span class="text-emerald-600 dark:text-emerald-400 font-medium">+{{ entry.quantity }} {{ unitLabel(entry.unit) }}</span>
                </li>
              </ul>
              <Button variant="outline" size="sm" class="w-full" :on-click="handleClose" icon="save">Concluir e voltar pra Itens</Button>
            </div>
          </template>
        </div>
      </template>

      <!-- Item novo — reaproveita ItemModal com prefill automático. Fica
           coberto pelo loader abaixo até o ItemModal terminar de buscar
           nome/marca/foto/categoria/localização/tags (lookup-ready) — sem
           isso o formulário aparecia vazio e ia preenchendo aos poucos. -->
      <ItemModal
        v-else-if="state === 'item-new'"
        :show="true"
        :item-to-edit="null"
        :initial-ean="pendingEan"
        @close="resumeScanning"
        @saved="() => { emit('item-saved'); emit('close'); }"
        @saved-continue="onItemSavedContinue"
        @lookup-ready="itemLookupReady = true"
      />
      <!-- Teleport próprio: o ItemModal acima também teleporta pro <body>
           (via BaseModal) e escapa do stacking context deste componente —
           sem isso o loader ficava preso atrás do z-index local, mesmo
           com z-index maior no CSS. -->
      <Teleport to="body" v-if="state === 'item-new' && !itemLookupReady">
        <div
          class="fixed inset-0 z-[999999] flex flex-col items-center justify-center gap-3 bg-white dark:bg-gray-900"
        >
          <VIcon name="fa-spinner" class="w-8 h-8 text-brand-500 animate-spin" />
          <p class="text-sm text-gray-500 dark:text-gray-400">Buscando dados do produto…</p>
        </div>
      </Teleport>

      <!-- Item já existe no estoque -->
      <div v-else-if="state === 'item-existing'" class="flex-1 flex flex-col bg-white dark:bg-gray-900 overflow-y-auto">
        <div class="flex items-center justify-between p-4 border-b border-gray-100 dark:border-gray-800 shrink-0">
          <h2 class="text-sm font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">Já no seu estoque</h2>
          <button @click="handleClose" class="w-11 h-11 flex items-center justify-center rounded-lg border border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700">
            <VIcon name="md-close" class="w-5 h-5" />
          </button>
        </div>

        <div class="flex-1 p-4 space-y-5">
          <div class="flex items-center gap-3">
            <div class="w-20 h-20 rounded-lg bg-white flex items-center justify-center p-2 shrink-0 border border-gray-100 dark:border-gray-800">
              <img v-if="foundItemPhotoUrl" :src="foundItemPhotoUrl" class="w-full h-full object-contain" />
              <VIcon v-else name="fa-box" class="w-8 h-8 text-gray-300" />
            </div>
            <div class="min-w-0">
              <h3 class="text-lg font-bold text-gray-900 dark:text-white truncate">{{ foundItem?.name }}</h3>
              <p class="text-sm text-gray-500 dark:text-gray-400 truncate">
                {{ foundItem?.estoque_brands?.name }}<template v-if="foundItem?.estoque_locations?.name"> · {{ foundItem?.estoque_locations?.name }}</template>
              </p>
              <div class="flex items-center gap-1.5 mt-1.5 flex-wrap">
                <span v-if="foundItem?.categories?.name" class="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300">
                  {{ foundItem.categories.name }}
                </span>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300">EAN igual</span>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-2 rounded-xl border border-gray-100 dark:border-gray-800">
            <div class="p-3 border-r border-gray-100 dark:border-gray-800">
              <p class="text-xs text-gray-400 uppercase tracking-wider mb-0.5">Saldo atual</p>
              <p class="text-xl font-bold text-gray-900 dark:text-white">{{ foundBalance }} <span class="text-xs font-medium text-gray-400">{{ unitLabel(foundItem?.unit) }}</span></p>
            </div>
            <div class="p-3">
              <p class="text-xs text-gray-400 uppercase tracking-wider mb-0.5">Mín. / Lotes</p>
              <p class="text-sm text-gray-600 dark:text-gray-300">mín. {{ foundItem?.min_quantity || 0 }} {{ unitLabel(foundItem?.unit) }} · {{ foundLotes.length }} lotes abertos</p>
            </div>
          </div>

          <div>
            <p class="text-xs text-gray-400 uppercase tracking-wider mb-2">Lotes — toque pra editar</p>
            <EmptyState v-if="foundLotes.length === 0" icon="fa-box-open" title="Nenhum lote aberto" description="Crie um lote novo pra dar entrada." />
            <div v-else class="space-y-2">
              <div
                v-for="lote in foundLotes" :key="lote.id"
                class="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-800/60 rounded-lg text-sm cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800"
                @click="openEditLoteForFound(lote)"
              >
                <div>
                  <span class="font-medium text-gray-800 dark:text-white">{{ lote.quantity }} {{ unitLabel(foundItem?.unit) }}</span>
                  <span v-if="lote.expiration_date" class="ml-2 text-xs text-gray-500 dark:text-gray-400">
                    Vence {{ new Date(lote.expiration_date + 'T12:00:00').toLocaleDateString('pt-BR') }}
                  </span>
                  <span v-else class="ml-2 text-xs text-gray-400">Sem validade</span>
                  <span v-if="lote.id === soonestLoteId" class="ml-2 px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold uppercase">Vence 1º</span>
                  <span v-if="lote.purchased_at" class="block text-xs text-gray-400">comprado {{ new Date(lote.purchased_at + 'T12:00:00').toLocaleDateString('pt-BR') }}</span>
                </div>
                <VIcon name="md-edit" class="w-3.5 h-3.5 text-gray-400 shrink-0" />
              </div>
            </div>
          </div>
        </div>

        <div class="p-4 border-t border-gray-100 dark:border-gray-800 shrink-0 space-y-2">
          <Button variant="primary" size="sm" icon="plus" class="w-full" :on-click="openNewLoteForFound">Criar lote novo</Button>
          <button @click="resumeScanning" class="inline-flex items-center gap-1.5 w-full text-center text-sm text-brand-600 dark:text-brand-400 hover:underline py-1"><ActionIcon name="sync" size="sm" />Escanear outro</button>
        </div>

        <LoteModal
          :show="showLoteModal"
          :item-id="foundItem?.id || null"
          :workspace-id="currentWorkspace?.id || null"
          :lote-to-edit="editingLote"
          :unit="unitLabel(foundItem?.unit)"
          from-scanner
          @close="showLoteModal = false"
          @saved="onLoteSaved"
          @saved-continue="onLoteSavedContinue"
          @deleted="onLoteSaved"
        />
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import ActionIcon from '@/components/ui/ActionIcon.vue';
import { ref, computed, watch, onBeforeUnmount, nextTick, toRef } from 'vue';
import { useOverlayHistory } from '@/composables/useOverlayHistory';
import { storeToRefs } from 'pinia';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { DecodeHintType, BarcodeFormat } from '@zxing/library';
import type { IScannerControls } from '@zxing/browser';
import Button from '@/components/ui/Button.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import ItemModal from './ItemModal.vue';
import LoteModal from './LoteModal.vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import { useWorkspaceStore } from '@/stores/workspace';
import { unitLabel } from '@/utils/units';

const props = defineProps<{ show: boolean }>();
const emit = defineEmits<{ close: []; 'item-saved': [] }>();

const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const { error: toastError } = useToast();

type ScanState = 'scanning' | 'looking-up' | 'permission-denied' | 'item-new' | 'item-existing';
const state = ref<ScanState>('scanning');

const videoRef = ref<HTMLVideoElement | null>(null);
let codeReader: BrowserMultiFormatReader | null = null;
let controls: IScannerControls | null = null;

const permissionErrorMessage = ref('');
const torchOn = ref(false);
const torchAvailable = ref(true);
const manualCode = ref('');
const pendingEan = ref('');
const lastSavedToast = ref<string | null>(null);
const sessionItems = ref<{ name: string; quantity: number; unit: string }[]>([]);

const foundItem = ref<any>(null);
const foundLotes = ref<any[]>([]);
const foundItemPhotoUrl = ref<string | null>(null);
const showLoteModal = ref(false);
const editingLote = ref<any>(null);
const itemLookupReady = ref(false);

const foundBalance = computed(() => foundLotes.value.reduce((sum, l) => sum + Number(l.quantity), 0));
const soonestLoteId = computed(() => {
  const withExpiry = foundLotes.value.filter((l) => l.expiration_date);
  if (!withExpiry.length) return null;
  return withExpiry.reduce((min, l) => (l.expiration_date < min.expiration_date ? l : min), withExpiry[0]).id;
});

// Só EAN-13/EAN-8/UPC (código de produto) — não precisa ler QR/Datamatrix,
// restringir os formatos deixa a decodificação mais rápida e mais precisa.
const SCAN_HINTS = new Map();
SCAN_HINTS.set(DecodeHintType.POSSIBLE_FORMATS, [
  BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.CODE_128,
]);

const stopCamera = () => {
  try { controls?.stop(); } catch { /* já parado */ }
  controls = null;
  torchOn.value = false;
};

const startCamera = async () => {
  stopCamera();
  permissionErrorMessage.value = '';
  // Garante que o <video> já existe no DOM antes de anexar o stream — o
  // watch de "show" roda antes do Vue montar o template (timing "pre" do
  // watch), então sem isso o decodeFromVideoDevice recebia videoRef.value
  // nulo, a câmera ligava (permissão concedida) mas nunca aparecia (fica
  // só o fundo escuro, sem vídeo nenhum anexado).
  state.value = 'scanning';
  await nextTick();
  try {
    if (!videoRef.value) throw new Error('Elemento de vídeo não encontrado.');
    codeReader = new BrowserMultiFormatReader(SCAN_HINTS);
    controls = await codeReader.decodeFromVideoDevice(undefined, videoRef.value, (result) => {
      if (result && state.value === 'scanning') void handleCode(result.getText());
    });
    state.value = 'scanning';
  } catch (err: any) {
    permissionErrorMessage.value = err?.name === 'NotFoundError'
      ? 'Nenhuma câmera encontrada nesse aparelho.'
      : 'Pra ler o código de barras o app precisa da câmera. Você pode liberar agora ou digitar o código na mão.';
    state.value = 'permission-denied';
  }
};

// Torch é experimental na spec/no zxing — nunca assume suporte, só some o
// botão se a 1ª tentativa falhar (mais simples e mais confiável entre
// navegadores do que checar capabilities antes).
const toggleTorch = async () => {
  if (!controls?.switchTorch) { torchAvailable.value = false; return; }
  try {
    await controls.switchTorch(!torchOn.value);
    torchOn.value = !torchOn.value;
  } catch {
    torchAvailable.value = false;
    toastError('Lanterna não disponível nesse aparelho.');
  }
};

const fetchFoundLotes = async (itemId: string) => {
  const { data } = await supabase
    .from('estoque_lotes')
    .select('*')
    .eq('item_id', itemId)
    .order('expiration_date', { ascending: true, nullsFirst: false });
  foundLotes.value = data || [];
};

const fetchFoundItemPhoto = async (imagePath: string | null) => {
  if (!imagePath) { foundItemPhotoUrl.value = null; return; }
  const { data } = await supabase.storage.from('estoque-items').createSignedUrl(imagePath, 300);
  foundItemPhotoUrl.value = data?.signedUrl || null;
};

// Checa primeiro se ESSE workspace já tem item com esse EAN (índice
// idx_estoque_items_ean já existe) antes de cair no fluxo de criação
// (que aí sim busca no Open Food Facts, via ItemModal).
const handleCode = async (ean: string) => {
  if (!currentWorkspace.value) return;
  stopCamera();
  state.value = 'looking-up';
  pendingEan.value = ean;
  try {
    const { data: existing, error } = await supabase
      .from('estoque_items')
      .select('*, categories:category_resolved(name, icon_slug, color), estoque_brands(name), estoque_locations(name)')
      .eq('workspace_id', currentWorkspace.value.id)
      .eq('ean', ean)
      .maybeSingle();
    if (error) throw error;

    if (existing) {
      foundItem.value = existing;
      await Promise.all([fetchFoundLotes(existing.id), fetchFoundItemPhoto(existing.image_path)]);
      state.value = 'item-existing';
    } else {
      itemLookupReady.value = false;
      state.value = 'item-new';
    }
  } catch (err: any) {
    toastError(err?.message || 'Erro ao buscar produto.');
    resumeScanning();
  }
};

const submitManualCode = () => {
  const code = manualCode.value.trim();
  if (!code) return;
  manualCode.value = '';
  void handleCode(code);
};

const resumeScanning = () => {
  foundItem.value = null;
  foundLotes.value = [];
  foundItemPhotoUrl.value = null;
  pendingEan.value = '';
  void startCamera();
};

const onItemSavedContinue = (summary: { name: string; quantity: number; unit: string }) => {
  sessionItems.value.push(summary);
  lastSavedToast.value = `Lote salvo — ${summary.name}, ${summary.quantity} ${unitLabel(summary.unit)}`;
  emit('item-saved');
  resumeScanning();
};

const openNewLoteForFound = () => { editingLote.value = null; showLoteModal.value = true; };
const openEditLoteForFound = (lote: any) => { editingLote.value = lote; showLoteModal.value = true; };

const onLoteSaved = async () => {
  showLoteModal.value = false;
  if (foundItem.value) await fetchFoundLotes(foundItem.value.id);
  emit('item-saved');
};

const onLoteSavedContinue = (quantity: number) => {
  showLoteModal.value = false;
  sessionItems.value.push({ name: foundItem.value?.name || '', quantity, unit: foundItem.value?.unit || 'un' });
  lastSavedToast.value = `Lote salvo — ${foundItem.value?.name}, ${quantity} ${unitLabel(foundItem.value?.unit)}`;
  emit('item-saved');
  resumeScanning();
};

const handleClose = () => {
  stopCamera();
  emit('close');
};

// Voltar (botão/gesto do sistema) fecha o leitor.
useOverlayHistory(toRef(props, 'show'), handleClose);

watch(() => props.show, (isShown) => {
  if (isShown) {
    sessionItems.value = [];
    lastSavedToast.value = null;
    foundItem.value = null;
    torchAvailable.value = true;
    void startCamera();
  } else {
    stopCamera();
  }
}, { immediate: true });

onBeforeUnmount(stopCamera);
</script>
