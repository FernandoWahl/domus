<template>
  <BaseModal :show="show" size="lg" :title="itemToEdit ? 'Editar Item' : 'Novo Item'" @close="$emit('close')" :footer-close="false" :mobile-top-inset="!initialEan">
    <div ref="formTopRef" class="space-y-5">
      <!-- EAN -->
      <div>
        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Código de barras (EAN)</label>
        <div class="flex gap-2">
          <input
            v-model="form.ean"
            type="text" inputmode="numeric" placeholder="Ex: 7891000100103"
            class="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
          />
          <Button variant="outline" size="sm" :disabled="searchingEan || !form.ean" :on-click="searchByEan">
            <VIcon :name="searchingEan ? 'fa-spinner' : 'fa-search'" :class="['w-3.5 h-3.5', { 'animate-spin': searchingEan }]" />
            {{ searchingEan ? 'Buscando...' : 'Buscar' }}
          </Button>
        </div>
        <p v-if="eanLookupMessage" class="mt-1 text-xs" :class="eanFound ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'">
          {{ eanLookupMessage }}
        </p>
      </div>

      <!-- Nome / Categoria -->
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Nome</label>
          <input
            v-model="form.name" type="text" required placeholder="Ex: Leite Integral"
            class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
          />
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Categoria</label>
          <div class="flex items-center gap-1.5">
            <div class="flex-1 min-w-0">
              <CategoryPicker v-model="form.category_id" :categories="categories" type="estoque" />
            </div>
            <button
              v-if="hasOpenRouterKey !== false"
              type="button"
              :disabled="aiSuggestingCategory || !form.name"
              @click="handleSuggestCategory"
              title="Sugerir categoria com IA"
              class="shrink-0 h-9 w-9 flex items-center justify-center rounded-md border border-gray-300 text-brand-600 hover:bg-brand-50 disabled:opacity-50 dark:border-gray-600 dark:text-brand-400 dark:hover:bg-brand-500/10"
            >
              <VIcon :name="aiSuggestingCategory ? 'fa-spinner' : 'fa-magic'" :class="['w-4 h-4', { 'animate-spin': aiSuggestingCategory }]" />
            </button>
          </div>
        </div>
      </div>

      <!-- Lote inicial (só na criação — depois disso, lotes se gerenciam na
           tela de detalhe do item, aba "Lotes"). -->
      <div v-if="!itemToEdit" class="border-t border-gray-100 dark:border-gray-700 pt-4">
        <p class="text-sm font-medium text-gray-700 dark:text-gray-300 mb-3">Lote inicial (opcional)</p>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label class="block text-xs text-gray-500 dark:text-gray-400 mb-2">Quantidade</label>
            <QuantityStepper v-model="initialQuantity" :unit="unitLabel(form.unit)" />
          </div>
          <div>
            <label class="block text-xs text-gray-500 dark:text-gray-400 mb-2">Validade</label>
            <DateInput v-model="initialExpiration" />
          </div>
        </div>
      </div>

      <!-- Marca / Localização — mesmo padrão de busca do AccountPicker.vue,
           com "Criar ..." inline pra não precisar de outra tela. -->
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Marca</label>
          <ColorEntityPicker
            v-model="form.brand_id"
            :options="brands"
            placeholder="Buscar marca..."
            empty-label="Sem marca definida"
            icon="fa-tag"
            @create="handleCreateBrand"
          />
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Localização</label>
          <div class="flex items-center gap-1.5">
            <div class="flex-1 min-w-0">
              <ColorEntityPicker
                v-model="form.location_id"
                :options="locations"
                placeholder="Buscar localização..."
                empty-label="Sem localização definida"
                icon="fa-map-marker-alt"
                @create="handleCreateLocation"
              />
            </div>
            <button
              v-if="hasOpenRouterKey !== false"
              type="button"
              :disabled="aiSuggestingLocation || !form.name || locations.length === 0"
              @click="handleSuggestLocation"
              title="Sugerir localização com IA"
              class="shrink-0 h-9 w-9 flex items-center justify-center rounded-md border border-gray-300 text-brand-600 hover:bg-brand-50 disabled:opacity-50 dark:border-gray-600 dark:text-brand-400 dark:hover:bg-brand-500/10"
            >
              <VIcon :name="aiSuggestingLocation ? 'fa-spinner' : 'fa-magic'" :class="['w-4 h-4', { 'animate-spin': aiSuggestingLocation }]" />
            </button>
          </div>
        </div>
      </div>

      <!-- Unidade / Estoque mínimo -->
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Unidade</label>
          <UnitSelect v-model="form.unit" :options="UNIT_OPTIONS" />
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Estoque mínimo (avisa quando ficar abaixo)</label>
          <QuantityStepper v-model="form.min_quantity" :unit="unitLabel(form.unit)" />
        </div>
      </div>

      <!-- Tags -->
      <div>
        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Tags</label>
        <div class="flex items-center gap-1.5">
          <div class="flex-1 min-w-0">
            <TagMultiSelect v-model="form.tag_ids" :options="availableTags" />
          </div>
          <button
            v-if="hasOpenRouterKey !== false"
            type="button"
            :disabled="aiSuggestingTags || !form.name"
            @click="handleSuggestTags"
            title="Sugerir tags com IA"
            class="shrink-0 h-9 w-9 flex items-center justify-center rounded-md border border-gray-300 text-brand-600 hover:bg-brand-50 disabled:opacity-50 dark:border-gray-600 dark:text-brand-400 dark:hover:bg-brand-500/10"
          >
            <VIcon :name="aiSuggestingTags ? 'fa-spinner' : 'fa-magic'" :class="['w-4 h-4', { 'animate-spin': aiSuggestingTags }]" />
          </button>
        </div>
      </div>

      <!-- Foto — na criação fica pendente (arquivo local ou URL do Open Food
           Facts) até o item existir de verdade; handleSave sobe pro bucket
           logo depois do insert. Na edição, upload é imediato. -->
      <div>
        <div class="flex items-center justify-between mb-2">
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Foto</label>
          <button
            type="button"
            :disabled="searchingImageSuggestions || !form.name"
            @click="handleSearchImageSuggestions"
            class="flex items-center gap-1.5 text-xs font-medium text-brand-600 hover:text-brand-700 disabled:opacity-50 disabled:cursor-not-allowed dark:text-brand-400 dark:hover:text-brand-300"
          >
            <VIcon :name="searchingImageSuggestions ? 'fa-spinner' : 'fa-search'" :class="['w-3 h-3', { 'animate-spin': searchingImageSuggestions }]" />
            Buscar sugestões de foto
          </button>
        </div>

        <!-- Sugestões (Google Custom Search por nome/marca) — escolhe uma
             pra substituir a foto do OFF, geralmente de baixa qualidade
             (foto de usuário) por uma de loja/e-commerce. -->
        <div v-if="imageSuggestions.length > 0" class="grid grid-cols-4 gap-2 mb-3">
          <button
            v-for="(suggestion, idx) in imageSuggestions" :key="idx"
            type="button"
            @click="selectImageSuggestion(suggestion.url)"
            class="aspect-square rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden bg-white hover:border-brand-500 transition-colors"
            :title="suggestion.title"
          >
            <img :src="suggestion.thumbnailUrl" class="w-full h-full object-contain" />
          </button>
        </div>
        <p v-if="imageSuggestionsMessage" class="text-xs text-amber-600 dark:text-amber-400 mb-3">{{ imageSuggestionsMessage }}</p>

        <!-- Preview: já salva (edição), arquivo escolhido (pendente) ou achada no lookup por EAN (pendente) -->
        <div
          v-if="photoUrl || pendingPhotoPreviewUrl || pendingPhotoUrl"
          class="flex items-center gap-3 px-4 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl"
        >
          <img :src="photoUrl || pendingPhotoPreviewUrl || pendingPhotoUrl || undefined" class="w-12 h-12 rounded-lg object-contain bg-white p-1 shrink-0" />
          <span class="text-sm text-gray-600 dark:text-gray-300 flex-1 truncate">
            <template v-if="photoUrl">Foto atual</template>
            <template v-else-if="pendingPhotoPreviewUrl">Foto selecionada — salva o item pra confirmar.</template>
            <template v-else>Foto encontrada — salva o item pra confirmar.</template>
          </span>
          <div class="flex gap-3 shrink-0">
            <label for="item-photo-input" class="text-sm font-medium text-brand-600 hover:text-brand-700 hover:underline cursor-pointer">Trocar</label>
            <button type="button" class="text-sm font-medium text-red-600 hover:text-red-700 hover:underline" @click="handleRemovePhoto">Remover</button>
          </div>
        </div>

        <!-- Dropzone (arrastar e soltar ou clicar) -->
        <label
          v-else
          for="item-photo-input"
          class="flex flex-col items-center justify-center gap-1 px-4 py-3 border-2 border-dashed rounded-xl cursor-pointer transition-colors"
          :class="isDraggingPhoto ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/10' : 'border-gray-300 dark:border-gray-600 hover:border-brand-400 dark:hover:border-brand-500'"
          @dragover.prevent="isDraggingPhoto = true"
          @dragleave.prevent="isDraggingPhoto = false"
          @drop.prevent="onPhotoDrop"
        >
          <VIcon :name="uploadingPhoto ? 'fa-spinner' : 'fa-image'" :class="['w-5 h-5 text-gray-400', { 'animate-spin': uploadingPhoto }]" />
          <span class="text-sm text-gray-600 dark:text-gray-300 text-center">
            <template v-if="uploadingPhoto">Enviando...</template>
            <template v-else>Arraste uma imagem aqui ou <span class="text-brand-600 dark:text-brand-400 font-medium">clique para selecionar</span></template>
          </span>
        </label>
        <input
          id="item-photo-input"
          ref="photoFileInputRef"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          class="hidden"
          :disabled="uploadingPhoto"
          @change="onPhotoFileSelected"
        />
        <p class="text-xs text-gray-500 mt-1">Imagem (JPG, PNG, WEBP), até 5MB.</p>
      </div>

      <!-- Notas -->
      <div>
        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Observações</label>
        <textarea
          v-model="form.notes" rows="2"
          class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
        ></textarea>
      </div>
    </div>

    <template #footer>
      <div class="flex justify-end gap-3">
        <Button variant="outline" size="sm" icon="cancel" :on-click="() => $emit('close')">Cancelar</Button>
        <Button v-if="initialEan" variant="outline" size="sm" icon="save" :disabled="saving || !form.name" :on-click="() => handleSave(false)">
          {{ saving ? 'Salvando...' : 'Salvar' }}
        </Button>
        <Button v-if="initialEan" variant="primary" size="sm" icon="save" :disabled="saving || !form.name" :on-click="() => handleSave(true)">
          {{ saving ? 'Salvando...' : 'Salvar e escanear' }}
        </Button>
        <Button v-if="!initialEan" variant="primary" size="sm" icon="save" :disabled="saving || !form.name" :on-click="() => handleSave(false)">
          {{ saving ? 'Salvando...' : 'Salvar' }}
        </Button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
import { ref, watch, nextTick } from 'vue';
import { storeToRefs } from 'pinia';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import DateInput from '@/components/ui/DateInput.vue';
import TagMultiSelect from '@/components/common/TagMultiSelect.vue';
import CategoryPicker from '@/components/financial/CategoryPicker.vue';
import ColorEntityPicker from '@/components/inventory/ColorEntityPicker.vue';
import QuantityStepper from '@/components/inventory/QuantityStepper.vue';
import UnitSelect from '@/components/inventory/UnitSelect.vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import { useWorkspaceStore } from '@/stores/workspace';
import { callEdgeFunction } from '@/composables/useEdgeFunction';
import { trimAndCenter } from '@/utils/imageTrim';
import { UNIT_OPTIONS, unitLabel } from '@/utils/units';

interface EstoqueItem {
  id: string;
  workspace_id: string;
  name: string;
  brand_id: string | null;
  ean: string | null;
  unit: string;
  category_id: string | null;
  product_catalog_id: string | null;
  source: string;
  image_path: string | null;
  min_quantity: number;
  notes: string | null;
  location_id: string | null;
}

const props = defineProps<{
  show: boolean;
  itemToEdit: EstoqueItem | null;
  // Vindo do scanner de código de barras: preenche o EAN e já dispara a
  // busca no Open Food Facts sozinho, sem esperar clique em "Buscar".
  initialEan?: string | null;
}>();
const emit = defineEmits<{ close: []; saved: []; 'saved-continue': [summary: { name: string; quantity: number; unit: string }]; 'lookup-ready': [] }>();

const { currentWorkspace, hasOpenRouterKey } = storeToRefs(useWorkspaceStore());
const { success: toastSuccess, error: toastError } = useToast();

const form = ref({
  name: '', brand_id: null as string | null, ean: '', unit: 'un' as string, category_id: null as string | null,
  product_catalog_id: null as string | null, source: 'manual' as string,
  min_quantity: 0, notes: '', tag_ids: [] as string[], location_id: null as string | null,
});

const initialQuantity = ref<number>(0);
const initialExpiration = ref('');

const formTopRef = ref<HTMLElement | null>(null);
const saving = ref(false);
const searchingEan = ref(false);
const eanLookupMessage = ref('');
const eanFound = ref(false);
const aiSuggestingCategory = ref(false);
const aiSuggestingLocation = ref(false);
const aiSuggestingTags = ref(false);

const categories = ref<{ id: string; name: string; parent_id: string | null; type: 'estoque'; color: string | null; icon_slug: string | null }[]>([]);
const availableTags = ref<{ id: string; name: string; color: string }[]>([]);
const brands = ref<{ id: string; name: string; color: string | null }[]>([]);
const locations = ref<{ id: string; name: string; color: string | null }[]>([]);

const photoUrl = ref<string | null>(null);
const imagePath = ref<string | null>(null);
const pendingPhotoUrl = ref<string | null>(null);
const searchingImageSuggestions = ref(false);
const imageSuggestions = ref<{ url: string; thumbnailUrl: string; title: string }[]>([]);
const imageSuggestionsMessage = ref('');
// Arquivo escolhido/arrastado na criação (item ainda sem id) — preview via
// object URL local, upload de verdade só depois do insert em handleSave.
const pendingPhotoFile = ref<File | null>(null);
const pendingPhotoPreviewUrl = ref<string | null>(null);
// Dados de nutrição do OFF (nutriscore/nova/tabela/ingredientes/alérgenos/
// selos), achados junto com a busca por EAN — item novo ainda não tem id
// pra gravar direto, então fica pendente até o handleSave criar a linha
// (mesmo padrão do pendingPhotoUrl acima).
const pendingOffNutrition = ref<{ off_nutrition: Record<string, any>; off_nutrition_fetched_at: string } | null>(null);
const uploadingPhoto = ref(false);
const isDraggingPhoto = ref(false);
const photoFileInputRef = ref<HTMLInputElement | null>(null);
const PHOTO_MAX_SIZE_BYTES = 5 * 1024 * 1024;
const PHOTO_ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const resetForm = () => {
  form.value = { name: '', brand_id: null, ean: '', unit: 'un', category_id: null, product_catalog_id: null, source: 'manual', min_quantity: 0, notes: '', tag_ids: [], location_id: null };
  initialQuantity.value = 0;
  initialExpiration.value = '';
  eanLookupMessage.value = '';
  eanFound.value = false;
  photoUrl.value = null;
  imagePath.value = null;
  pendingPhotoUrl.value = null;
  if (pendingPhotoPreviewUrl.value) URL.revokeObjectURL(pendingPhotoPreviewUrl.value);
  pendingPhotoFile.value = null;
  pendingPhotoPreviewUrl.value = null;
  pendingOffNutrition.value = null;
  imageSuggestions.value = [];
  imageSuggestionsMessage.value = '';
};

const fetchCategories = async () => {
  const { data } = await supabase
    .from('categories')
    .select('id, name, parent_id, type, color, icon_slug')
    .eq('type', 'estoque')
    .or(`workspace_id.is.null,workspace_id.eq.${currentWorkspace.value?.id}`);
  categories.value = data || [];
};

const fetchTags = async () => {
  if (!currentWorkspace.value) return;
  const { data } = await supabase.from('tags').select('id, name, color').eq('workspace_id', currentWorkspace.value.id).order('name');
  availableTags.value = data || [];
};

const fetchLocations = async () => {
  if (!currentWorkspace.value) return;
  const { data } = await supabase.from('estoque_locations').select('id, name, color').eq('workspace_id', currentWorkspace.value.id).order('name');
  locations.value = data || [];
};

const handleCreateLocation = async (name: string) => {
  if (!currentWorkspace.value || !name.trim()) return;
  try {
    const { data, error } = await supabase
      .from('estoque_locations')
      .insert({ workspace_id: currentWorkspace.value.id, name: name.trim() })
      .select('id, name, color')
      .single();
    if (error) throw error;
    locations.value.push(data);
    locations.value.sort((a, b) => a.name.localeCompare(b.name));
    form.value.location_id = data.id;
  } catch (err: any) {
    toastError(err?.code === '23505' ? 'Já existe uma localização com esse nome.' : (err?.message || 'Não foi possível criar a localização.'));
  }
};

const fetchBrands = async () => {
  if (!currentWorkspace.value) return;
  const { data } = await supabase.from('estoque_brands').select('id, name, color').eq('workspace_id', currentWorkspace.value.id).order('name');
  brands.value = data || [];
};

const handleCreateBrand = async (name: string) => {
  if (!currentWorkspace.value || !name.trim()) return;
  try {
    const { data, error } = await supabase
      .from('estoque_brands')
      .insert({ workspace_id: currentWorkspace.value.id, name: name.trim() })
      .select('id, name, color')
      .single();
    if (error) throw error;
    brands.value.push(data);
    brands.value.sort((a, b) => a.name.localeCompare(b.name));
    form.value.brand_id = data.id;
  } catch (err: any) {
    toastError(err?.code === '23505' ? 'Já existe uma marca com esse nome.' : (err?.message || 'Não foi possível criar a marca.'));
  }
};

// Acha marca existente (case-insensitive) ou cria uma nova — usado pelo
// resultado da busca por EAN, que devolve o nome da marca como texto livre.
const resolveBrandByName = async (name: string): Promise<string | null> => {
  if (!currentWorkspace.value || !name) return null;
  const existing = brands.value.find((b) => b.name.toLowerCase() === name.toLowerCase());
  if (existing) return existing.id;
  const { data, error } = await supabase
    .from('estoque_brands')
    .insert({ workspace_id: currentWorkspace.value.id, name })
    .select('id, name, color')
    .single();
  if (error) return null;
  brands.value.push(data);
  brands.value.sort((a, b) => a.name.localeCompare(b.name));
  return data.id;
};

const fetchPhotoUrl = async (path: string | null) => {
  if (!path) { photoUrl.value = null; return; }
  const { data } = await supabase.storage.from('estoque-items').createSignedUrl(path, 300);
  photoUrl.value = data?.signedUrl || null;
};

watch(
  () => props.show,
  async (isShown) => {
    if (!isShown) return;
    resetForm();
    // Reabrir (ex: editar item comprido, fechar, abrir "Novo item") herda o
    // scroll de onde a modal ficou da última vez — sem isso o formulário de
    // item novo já aparecia no meio/fim da tela. Sobe pro <div> scrollável
    // do BaseModal (pai direto do conteúdo) sem precisar mexer nele.
    await nextTick();
    formTopRef.value?.parentElement?.scrollTo({ top: 0 });
    await Promise.all([fetchCategories(), fetchTags(), fetchBrands(), fetchLocations()]);
    if (props.itemToEdit) {
      const item = props.itemToEdit;
      form.value = {
        name: item.name, brand_id: item.brand_id, ean: item.ean || '', unit: item.unit,
        category_id: item.category_id, product_catalog_id: item.product_catalog_id, source: item.source,
        min_quantity: Number(item.min_quantity) || 0, notes: item.notes || '', tag_ids: [],
        location_id: item.location_id,
      };
      const { data: tagRows } = await supabase.from('estoque_item_tags').select('tag_id').eq('item_id', item.id);
      form.value.tag_ids = (tagRows || []).map((r: any) => r.tag_id);
      imagePath.value = item.image_path;
      await fetchPhotoUrl(item.image_path);
    } else if (props.initialEan) {
      form.value.ean = props.initialEan;
      // Veio do scanner/EAN digitado — quem escaneou tem o item em mãos,
      // então o lote inicial já começa em 1 em vez de 0 (usuário ainda pode
      // ajustar/zerar pelo stepper antes de salvar).
      initialQuantity.value = 1;
      await searchByEan();
      // Achou no OFF (scanner) — usa os mesmos assistentes de IA dos botões
      // de categoria/localização/tags pra tentar preencher o resto sozinho,
      // em vez de esperar o usuário clicar em cada um. Falha de um não
      // trava o outro.
      if (eanFound.value && hasOpenRouterKey.value !== false) {
        await Promise.allSettled([handleSuggestCategory(), handleSuggestLocation(), handleSuggestTags()]);
      }
    }
    // Sinaliza fim do carregamento inicial (busca por EAN + IA) — o
    // scanner usa isso pra manter um loader em cima do modal até os dados
    // chegarem, em vez de mostrar o formulário vazio enquanto carrega.
    emit('lookup-ready');
  },
  { immediate: true },
);

// Grava nutriscore/nova/tabela nutricional/ingredientes/alérgenos/selos no
// próprio item (não em product_catalog — ver comentário na migration
// 20260916024334, cache global não tem policy de UPDATE pro client).
// Editando: grava direto. Criando: item ainda não tem id, fica pendente até
// handleSave criar a linha (mesmo padrão do pendingPhotoUrl).
const persistOffNutrition = async (offNutrition: Record<string, any>) => {
  const fetchedAt = new Date().toISOString();
  if (props.itemToEdit) {
    await supabase.from('estoque_items').update({ off_nutrition: offNutrition, off_nutrition_fetched_at: fetchedAt }).eq('id', props.itemToEdit.id);
  } else {
    pendingOffNutrition.value = { off_nutrition: offNutrition, off_nutrition_fetched_at: fetchedAt };
  }
};

interface ProductLookupResult {
  found: boolean;
  source: 'openfoodfacts' | null;
  name: string | null;
  brand: string | null;
  image_url: string | null;
  quantity_value: number | null;
  quantity_unit: 'g' | 'ml' | null;
  categories_tags: string[] | null;
  off_nutrition: Record<string, any> | null;
  product_catalog_id: string | null;
}

// Busca por EAN — Open Food Facts. Roda server-side (edge function
// estoque-product-lookup + _shared/productLookup.ts) em vez de fetch()
// direto do browser porque o download da foto pode esbarrar em CORS
// dependendo do CDN — ver applyRemotePhoto/fetch-remote-image.
const searchByEan = async () => {
  if (!form.value.ean) return;
  searchingEan.value = true;
  eanLookupMessage.value = '';
  try {
    const result = await callEdgeFunction<ProductLookupResult>('estoque-product-lookup', { ean: form.value.ean });

    if (!result.found) {
      eanFound.value = false;
      eanLookupMessage.value = 'Produto não encontrado — preencha os campos manualmente.';
      form.value.source = 'manual';
      form.value.product_catalog_id = null;
      await persistOffNutrition({ found: false });
      return;
    }

    // Só preenche o que o usuário ainda não preencheu — busca não pode
    // sobrescrever nome/marca/foto já definidos manualmente.
    if (!form.value.name.trim() && result.name) form.value.name = result.name;
    if (!form.value.brand_id && result.brand) form.value.brand_id = await resolveBrandByName(result.brand);
    if (result.image_url && !imagePath.value) {
      if (props.itemToEdit) {
        await applyRemotePhoto(props.itemToEdit.id, result.image_url);
      } else {
        pendingPhotoUrl.value = result.image_url;
      }
    }
    form.value.source = result.source || 'manual';
    form.value.product_catalog_id = result.product_catalog_id;

    await persistOffNutrition(result.off_nutrition ? { found: true, ...result.off_nutrition } : { found: false });

    eanFound.value = true;
    eanLookupMessage.value = `Encontrado: ${result.name || 'produto sem nome'}.`;
  } catch (err: any) {
    eanFound.value = false;
    eanLookupMessage.value = 'Erro ao consultar a API — preencha manualmente.';
  } finally {
    searchingEan.value = false;
  }
};

// Sugestão de categoria/tags por IA — mesmo padrão dos botões "IA" por linha
// do preview de import (Import.vue: handleSuggestCategoryForRow/
// handleSuggestTagsForRow), só que pro item do modal em vez de uma linha de
// planilha. Usa nome/marca/notas do item como contexto pro prompt.
const handleSuggestCategory = async () => {
  if (!currentWorkspace.value || !form.value.name) return;
  aiSuggestingCategory.value = true;
  try {
    const brandName = brands.value.find((b) => b.id === form.value.brand_id)?.name || '';
    const result = await callEdgeFunction<{ categoryId: string | null; categoryName: string | null }>(
      'suggest-estoque-item-category',
      { workspaceId: currentWorkspace.value.id, name: form.value.name, brand: brandName, notes: form.value.notes },
    );
    if (result.categoryId) {
      form.value.category_id = result.categoryId;
    } else {
      toastError('IA não encontrou uma categoria adequada pra esse item.');
    }
  } catch (err: any) {
    toastError(err?.message || 'Erro ao sugerir categoria por IA.');
  } finally {
    aiSuggestingCategory.value = false;
  }
};

const handleSuggestLocation = async () => {
  if (!currentWorkspace.value || !form.value.name || locations.value.length === 0) return;
  aiSuggestingLocation.value = true;
  try {
    const brandName = brands.value.find((b) => b.id === form.value.brand_id)?.name || '';
    const result = await callEdgeFunction<{ locationId: string | null; locationName: string | null }>(
      'suggest-estoque-item-location',
      { workspaceId: currentWorkspace.value.id, name: form.value.name, brand: brandName, notes: form.value.notes },
    );
    if (result.locationId) {
      form.value.location_id = result.locationId;
    } else {
      toastError('IA não encontrou uma localização adequada pra esse item.');
    }
  } catch (err: any) {
    toastError(err?.message || 'Erro ao sugerir localização por IA.');
  } finally {
    aiSuggestingLocation.value = false;
  }
};

const handleSuggestTags = async () => {
  if (!currentWorkspace.value || !form.value.name) return;
  aiSuggestingTags.value = true;
  try {
    const brandName = brands.value.find((b) => b.id === form.value.brand_id)?.name || '';
    const result = await callEdgeFunction<{ tags: { id: string; name: string }[] }>(
      'suggest-estoque-item-tags',
      { workspaceId: currentWorkspace.value.id, name: form.value.name, brand: brandName, notes: form.value.notes },
    );
    if (result.tags?.length) {
      for (const tag of result.tags) {
        if (!availableTags.value.some((t) => t.id === tag.id)) {
          availableTags.value.push({ id: tag.id, name: tag.name, color: '#64748b' });
        }
      }
      const newIds = result.tags.map((t) => t.id);
      form.value.tag_ids = Array.from(new Set([...form.value.tag_ids, ...newIds]));
    } else {
      toastError('IA não encontrou (ou não criou) nenhuma tag adequada pra esse item.');
    }
  } catch (err: any) {
    toastError(err?.message || 'Erro ao sugerir tags por IA.');
  } finally {
    aiSuggestingTags.value = false;
  }
};

const validatePhotoFile = (file: File): boolean => {
  if (!PHOTO_ACCEPTED_TYPES.includes(file.type)) {
    toastError('Formato inválido — use JPG, PNG ou WEBP.');
    return false;
  }
  if (file.size > PHOTO_MAX_SIZE_BYTES) {
    toastError('Imagem muito grande — máximo 5MB.');
    return false;
  }
  return true;
};

// Recorta a margem vazia e recentraliza num quadrado branco fixo — foto do
// celular vem com proporção/enquadramento variados, isso padroniza sem
// precisar de IA/serviço externo (ver src/utils/imageTrim.ts). Compartilhado
// pelo upload imediato (edição) e pelo upload adiado (criação, handleSave).
const uploadPhotoToItem = async (itemId: string, file: File | Blob, name = 'foto'): Promise<string> => {
  const processed = await trimAndCenter(file).catch(() => file);
  const path = `${currentWorkspace.value!.id}/${itemId}/${Date.now()}-${name}`;
  const { error: upErr } = await supabase.storage.from('estoque-items').upload(path, processed, { upsert: true, contentType: 'image/jpeg' });
  if (upErr) throw upErr;
  const { error: updErr } = await supabase.from('estoque_items').update({ image_path: path }).eq('id', itemId);
  if (updErr) throw updErr;
  return path;
};

const uploadPhoto = async (file: File) => {
  if (!props.itemToEdit || !currentWorkspace.value || !validatePhotoFile(file)) return;
  uploadingPhoto.value = true;
  try {
    const path = await uploadPhotoToItem(props.itemToEdit.id, file, file.name);
    imagePath.value = path;
    await fetchPhotoUrl(path);
    toastSuccess('Foto atualizada.');
  } catch (err: any) {
    toastError(err?.message || 'Não foi possível enviar a foto.');
  } finally {
    uploadingPhoto.value = false;
  }
};

// Item ainda não existe (criação) — só guarda o arquivo pra preview local,
// upload de verdade acontece em handleSave depois do insert.
const setPendingPhotoFile = (file: File): void => {
  if (!validatePhotoFile(file)) return;
  if (pendingPhotoPreviewUrl.value) URL.revokeObjectURL(pendingPhotoPreviewUrl.value);
  pendingPhotoFile.value = file;
  pendingPhotoPreviewUrl.value = URL.createObjectURL(file);
  pendingPhotoUrl.value = null; // escolha manual substitui a sugestão do OFF
};

// Baixa a foto (Open Food Facts) e sobe pro bucket do item — usado pela
// busca por EAN quando o item ainda não tem foto. Best-effort silencioso
// (falha aqui nunca deve travar a busca/criação do item por causa da
// imagem). O download passa pela edge function fetch-remote-image em vez
// de fetch() direto do browser: dependendo do CDN a fonte não manda header
// CORS, e fetch() cross-origin falha (silenciosamente, sem upload nenhum)
// — só <img> tolera isso, por isso o preview antes de salvar funcionava
// mas o upload de verdade não acontecia.
const applyRemotePhoto = async (itemId: string, remoteUrl: string) => {
  if (!currentWorkspace.value) return;
  try {
    const { base64, contentType } = await callEdgeFunction<{ base64: string; contentType: string }>('fetch-remote-image', { url: remoteUrl });
    if (!PHOTO_ACCEPTED_TYPES.includes(contentType)) return;
    const blob = await (await fetch(`data:${contentType};base64,${base64}`)).blob();
    if (blob.size > PHOTO_MAX_SIZE_BYTES) return;
    const processed = await trimAndCenter(blob).catch(() => blob);
    const path = `${currentWorkspace.value.id}/${itemId}/${Date.now()}-openfoodfacts.jpg`;
    const { error: upErr } = await supabase.storage.from('estoque-items').upload(path, processed, { upsert: true, contentType: 'image/jpeg' });
    if (upErr) return;
    await supabase.from('estoque_items').update({ image_path: path }).eq('id', itemId);
    imagePath.value = path;
    await fetchPhotoUrl(path);
  } catch {
    // silencioso — foto é um bônus da busca, não deve gerar erro pro usuário
  }
};

// Busca sugestões de foto por nome/marca (Google Custom Search) — usuário
// pediu porque a foto do OFF costuma ser foto de usuário, baixa qualidade.
// Mostra uma grade de miniaturas em vez de aplicar a primeira sozinho.
const handleSearchImageSuggestions = async () => {
  if (!form.value.name) return;
  searchingImageSuggestions.value = true;
  imageSuggestionsMessage.value = '';
  imageSuggestions.value = [];
  try {
    const brandName = brands.value.find((b) => b.id === form.value.brand_id)?.name || '';
    const result = await callEdgeFunction<{ items: { url: string; thumbnailUrl: string; title: string }[] }>(
      'search-product-image',
      { name: form.value.name, brand: brandName },
    );
    if (result.items?.length) {
      imageSuggestions.value = result.items;
    } else {
      imageSuggestionsMessage.value = 'Nenhuma sugestão encontrada.';
    }
  } catch (err: any) {
    imageSuggestionsMessage.value = err?.message === 'google_cse_not_configured'
      ? 'Busca de imagem não configurada.'
      : (err?.message || 'Erro ao buscar sugestões de foto.');
  } finally {
    searchingImageSuggestions.value = false;
  }
};

const selectImageSuggestion = async (url: string) => {
  imageSuggestions.value = [];
  imageSuggestionsMessage.value = '';
  if (props.itemToEdit) {
    await applyRemotePhoto(props.itemToEdit.id, url);
    toastSuccess('Foto atualizada.');
  } else {
    if (pendingPhotoPreviewUrl.value) URL.revokeObjectURL(pendingPhotoPreviewUrl.value);
    pendingPhotoFile.value = null;
    pendingPhotoPreviewUrl.value = null;
    pendingPhotoUrl.value = url;
  }
};

const onPhotoFileSelected = (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (props.itemToEdit) uploadPhoto(file);
  else setPendingPhotoFile(file);
};

const onPhotoDrop = (event: DragEvent) => {
  isDraggingPhoto.value = false;
  const file = event.dataTransfer?.files?.[0];
  if (!file) return;
  if (props.itemToEdit) uploadPhoto(file);
  else setPendingPhotoFile(file);
};

const handleRemovePhoto = async () => {
  if (!props.itemToEdit) {
    // Criação: nada foi upado ainda, só limpa o que tava pendente.
    if (pendingPhotoPreviewUrl.value) URL.revokeObjectURL(pendingPhotoPreviewUrl.value);
    pendingPhotoFile.value = null;
    pendingPhotoPreviewUrl.value = null;
    pendingPhotoUrl.value = null;
    return;
  }
  try {
    if (imagePath.value) await supabase.storage.from('estoque-items').remove([imagePath.value]);
    const { error } = await supabase.from('estoque_items').update({ image_path: null }).eq('id', props.itemToEdit.id);
    if (error) throw error;
    imagePath.value = null;
    photoUrl.value = null;
    toastSuccess('Foto removida.');
  } catch (err: any) {
    toastError(err?.message || 'Não foi possível remover a foto.');
  }
};

const handleSave = async (continueScanning: boolean) => {
  if (!currentWorkspace.value || !form.value.name) return;
  saving.value = true;
  try {
    const { data: itemId, error } = await supabase.rpc('upsert_estoque_item_with_lote', {
      p_item_id: props.itemToEdit?.id || null,
      p_workspace_id: currentWorkspace.value.id,
      p_name: form.value.name,
      p_brand_id: form.value.brand_id,
      p_ean: form.value.ean || null,
      p_unit: form.value.unit || 'un',
      p_category_id: form.value.category_id,
      p_product_catalog_id: form.value.product_catalog_id,
      p_source: form.value.source,
      p_min_quantity: form.value.min_quantity || 0,
      p_notes: form.value.notes || null,
      p_image_path: imagePath.value,
      // Lote inicial só na criação — na edição nunca manda quantidade, senão
      // criaria um lote novo a cada salvamento do formulário.
      p_initial_quantity: props.itemToEdit ? null : initialQuantity.value,
      p_expiration_date: props.itemToEdit ? null : (initialExpiration.value || null),
      p_location_id: form.value.location_id,
    });
    if (error) throw error;

    await supabase.from('estoque_item_tags').delete().eq('item_id', itemId);
    if (form.value.tag_ids.length) {
      await supabase.from('estoque_item_tags').insert(form.value.tag_ids.map((tag_id) => ({ item_id: itemId, tag_id })));
    }

    // Item novo com foto pendente — arquivo escolhido na hora tem
    // prioridade sobre a sugestão do OFF (setPendingPhotoFile já zera
    // pendingPhotoUrl ao escolher manual, mas cobre os dois por segurança).
    if (!props.itemToEdit && pendingPhotoFile.value) {
      await uploadPhotoToItem(itemId, pendingPhotoFile.value, pendingPhotoFile.value.name).catch(() => null);
      if (pendingPhotoPreviewUrl.value) URL.revokeObjectURL(pendingPhotoPreviewUrl.value);
      pendingPhotoFile.value = null;
      pendingPhotoPreviewUrl.value = null;
    } else if (!props.itemToEdit && pendingPhotoUrl.value) {
      await applyRemotePhoto(itemId, pendingPhotoUrl.value);
      pendingPhotoUrl.value = null;
    }

    if (!props.itemToEdit && pendingOffNutrition.value) {
      await supabase.from('estoque_items').update(pendingOffNutrition.value).eq('id', itemId);
      pendingOffNutrition.value = null;
    }

    toastSuccess(props.itemToEdit ? 'Item atualizado.' : 'Item criado.');
    if (continueScanning) emit('saved-continue', { name: form.value.name, quantity: initialQuantity.value || 0, unit: form.value.unit || 'un' });
    else emit('saved');
  } catch (err: any) {
    toastError(err?.message || 'Não foi possível salvar o item.');
  } finally {
    saving.value = false;
  }
};
</script>
