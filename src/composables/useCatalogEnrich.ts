import { ref } from 'vue';
import { callEdgeFunction } from '@/composables/useEdgeFunction';
import type { CatalogEnrichResult } from '@/utils/catalogEnrichMessages';

// IA nos cadastros simples (nome + cor + descrição pra IA) — edge function
// enrich-catalog. Usado por Management > Tags e Inventory > Cadastros
// (localizações e marcas) e Management > Categorias: menu "IA" (preencher descrições / escolher cores)
// e botão "Gerar com IA" do form.

export type CatalogEntity = 'tags' | 'estoque_locations' | 'estoque_brands' | 'categories';
// Aba de Categorias (obrigatória quando entity = 'categories').
export type CatalogCategoryType = 'expense' | 'income' | 'estoque' | 'goal';
export type CatalogEnrichMode = 'descriptions' | 'colors';

export { describeFillResult, describeColorsResult, type CatalogEnrichResult, type CatalogNoun } from '@/utils/catalogEnrichMessages';
export function useCatalogEnrich() {
  const enriching = ref<CatalogEnrichMode | null>(null);
  const describing = ref(false);

  // Lança o erro da edge function — a tela decide como mostrar.
  const enrich = async (workspaceId: string, entity: CatalogEntity, mode: CatalogEnrichMode, categoryType?: CatalogCategoryType) => {
    enriching.value = mode;
    try {
      return await callEdgeFunction<CatalogEnrichResult>('enrich-catalog', { workspaceId, entity, mode, categoryType });
    } finally {
      enriching.value = null;
    }
  };

  const describe = async (workspaceId: string, entity: CatalogEntity, name: string) => {
    describing.value = true;
    try {
      const r = await callEdgeFunction<{ description: string }>('enrich-catalog', { workspaceId, entity, mode: 'describe', name });
      return r.description || '';
    } finally {
      describing.value = false;
    }
  };

  return { enriching, describing, enrich, describe };
}
