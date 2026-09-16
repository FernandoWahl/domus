<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Estoque" />
    <PageCard bare>
      <div class="mb-6 space-y-4">
        <div class="flex items-center gap-2 w-full sm:w-auto">
          <div class="relative w-full sm:max-w-md">
            <svg class="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              v-model="searchQuery"
              type="text"
              placeholder="Buscar por nome, marca ou EAN..."
              class="h-11 w-full pl-10 pr-4 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
          </div>

          <!-- Abre modal com Categorias/Tags/Marcas/IA -->
          <button
            type="button"
            @click="isFiltersModalOpen = true"
            class="h-11 shrink-0 flex items-center gap-2 px-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
            :class="{ 'border-brand-500 ring-1 ring-brand-500': activeFiltersCount > 0 }"
          >
            <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4a1 1 0 011-1h16a1 1 0 01.8 1.6l-6.3 8.4v5.5a1 1 0 01-1.45.9l-4-2A1 1 0 018 16.5v-3.5L1.7 4.6A1 1 0 013 4z"></path></svg>
            <span class="hidden sm:inline">Filtros</span>
            <span v-if="activeFiltersCount" class="bg-brand-500 text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold">
              {{ activeFiltersCount }}
            </span>
          </button>
        </div>
      </div>

      <!-- Modal de Filtros — Categorias/Tags/Marcas/IA empilhados (largura
           cheia cada um), sem dropdown "escapando" de container estreito. -->
      <BaseModal :show="isFiltersModalOpen" title="Filtros" size="sm" @close="isFiltersModalOpen = false">
        <div class="space-y-4 pb-2">
          <div class="grid grid-cols-1 gap-3">
            <!-- Category Filter -->
            <div>
              <button
                @click="isCategoryFilterOpen = !isCategoryFilterOpen"
                class="h-11 w-full flex items-center gap-2 px-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                :class="{ 'border-brand-500 ring-1 ring-brand-500': isCategoryFilterOpen || selectedCategories.length > 0 }"
              >
                <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"></path></svg>
                <span>Categorias</span>
                <span v-if="selectedCategories.length" class="bg-brand-500 text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold">{{ selectedCategories.length }}</span>
                <svg class="w-3 h-3 text-gray-400 ml-auto transition-transform" :class="{ 'rotate-180': isCategoryFilterOpen }" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
              </button>

              <div
                v-if="isCategoryFilterOpen"
                class="mt-2 bg-gray-50 dark:bg-gray-800/60 rounded-xl border border-gray-100 dark:border-gray-700 p-2"
              >
                <div class="relative mb-2">
                  <input
                    v-model="categorySearchQuery"
                    type="text"
                    placeholder="Buscar categorias..."
                    class="w-full pl-8 pr-3 py-1.5 text-xs text-gray-900 dark:text-gray-100 placeholder-gray-500 border border-gray-200 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-900 focus:outline-none focus:border-brand-500"
                  />
                  <svg class="absolute left-2.5 top-1.5 w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
                </div>

                <div class="max-h-48 overflow-y-auto space-y-1 custom-scrollbar">
                  <div
                    v-for="category in categories.filter(c => c.name.toLowerCase().includes(categorySearchQuery.toLowerCase()))"
                    :key="category.id"
                    class="flex items-center gap-2 px-2 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 rounded cursor-pointer"
                    @click="toggleCategory(category.id)"
                  >
                    <div
                      class="w-4 h-4 rounded border flex items-center justify-center transition-colors shrink-0"
                      :class="selectedCategories.includes(category.id) ? 'bg-brand-500 border-brand-500' : 'border-gray-300 dark:border-gray-600'"
                    >
                      <svg v-if="selectedCategories.includes(category.id)" class="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>
                    </div>
                    <div class="w-5 h-5 rounded flex items-center justify-center shrink-0" :style="{ backgroundColor: category.color || '#6b7280' }">
                      <VIcon :name="category.icon_slug || 'md-category'" class="w-3 h-3 text-white" />
                    </div>
                    <span class="text-gray-700 dark:text-gray-300 truncate">{{ category.name }}</span>
                  </div>
                  <div v-if="categories.length === 0" class="text-xs text-gray-400 text-center py-2">Nenhuma categoria encontrada</div>
                </div>

                <div v-if="selectedCategories.length > 0" class="mt-2 pt-2 border-t border-gray-200 dark:border-gray-700">
                  <button @click="selectedCategories = []" class="w-full text-xs text-brand-600 hover:text-brand-700 font-medium text-center">Limpar Filtros</button>
                </div>
              </div>
            </div>

            <!-- Tag Filter -->
            <div>
              <button
                @click="isTagFilterOpen = !isTagFilterOpen"
                class="h-11 w-full flex items-center gap-2 px-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                :class="{ 'border-brand-500 ring-1 ring-brand-500': isTagFilterOpen || selectedTags.length > 0 }"
              >
                <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z"></path></svg>
                <span>Tags</span>
                <span v-if="selectedTags.length" class="bg-brand-500 text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold">{{ selectedTags.length }}</span>
                <svg class="w-3 h-3 text-gray-400 ml-auto transition-transform" :class="{ 'rotate-180': isTagFilterOpen }" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
              </button>

              <div
                v-if="isTagFilterOpen"
                class="mt-2 bg-gray-50 dark:bg-gray-800/60 rounded-xl border border-gray-100 dark:border-gray-700 p-2"
              >
                <div class="relative mb-2">
                  <input
                    v-model="tagSearchQuery"
                    type="text"
                    placeholder="Buscar tags..."
                    class="w-full pl-8 pr-3 py-1.5 text-xs text-gray-900 dark:text-gray-100 placeholder-gray-500 border border-gray-200 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-900 focus:outline-none focus:border-brand-500"
                  />
                  <svg class="absolute left-2.5 top-1.5 w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
                </div>

                <div class="max-h-48 overflow-y-auto space-y-1 custom-scrollbar">
                  <div
                    v-for="tag in tags.filter(t => t.name.toLowerCase().includes(tagSearchQuery.toLowerCase()))"
                    :key="tag.id"
                    class="flex items-center gap-2 px-2 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 rounded cursor-pointer"
                    @click="toggleTag(tag.id)"
                  >
                    <div
                      class="w-4 h-4 rounded border flex items-center justify-center transition-colors"
                      :class="selectedTags.includes(tag.id) ? 'bg-brand-500 border-brand-500' : 'border-gray-300 dark:border-gray-600'"
                    >
                      <svg v-if="selectedTags.includes(tag.id)" class="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>
                    </div>
                    <span class="px-1.5 py-0.5 rounded text-[10px] font-medium text-white" :style="{ backgroundColor: tag.color || '#64748b' }">#{{ tag.name }}</span>
                  </div>
                  <div v-if="tags.length === 0" class="text-xs text-gray-400 text-center py-2">Nenhuma tag encontrada</div>
                </div>

                <div v-if="selectedTags.length > 0" class="mt-2 pt-2 border-t border-gray-200 dark:border-gray-700">
                  <button @click="selectedTags = []" class="w-full text-xs text-brand-600 hover:text-brand-700 font-medium text-center">Limpar Filtros</button>
                </div>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-3">
            <!-- Brand Filter -->
            <div>
              <button
                @click="isBrandFilterOpen = !isBrandFilterOpen"
                class="h-11 w-full flex items-center gap-2 px-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                :class="{ 'border-brand-500 ring-1 ring-brand-500': isBrandFilterOpen || selectedBrands.length > 0 }"
              >
                <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z"></path></svg>
                <span>Marcas</span>
                <span v-if="selectedBrands.length" class="bg-brand-500 text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold">{{ selectedBrands.length }}</span>
                <svg class="w-3 h-3 text-gray-400 ml-auto transition-transform" :class="{ 'rotate-180': isBrandFilterOpen }" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
              </button>

              <div
                v-if="isBrandFilterOpen"
                class="mt-2 bg-gray-50 dark:bg-gray-800/60 rounded-xl border border-gray-100 dark:border-gray-700 p-2"
              >
                <div class="relative mb-2">
                  <input
                    v-model="brandSearchQuery"
                    type="text"
                    placeholder="Buscar marcas..."
                    class="w-full pl-8 pr-3 py-1.5 text-xs text-gray-900 dark:text-gray-100 placeholder-gray-500 border border-gray-200 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-900 focus:outline-none focus:border-brand-500"
                  />
                  <svg class="absolute left-2.5 top-1.5 w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
                </div>

                <div class="max-h-48 overflow-y-auto space-y-1 custom-scrollbar">
                  <div
                    v-for="brand in brands.filter(b => b.name.toLowerCase().includes(brandSearchQuery.toLowerCase()))"
                    :key="brand.id"
                    class="flex items-center gap-2 px-2 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 rounded cursor-pointer"
                    @click="toggleBrand(brand.id)"
                  >
                    <div
                      class="w-4 h-4 rounded border flex items-center justify-center transition-colors shrink-0"
                      :class="selectedBrands.includes(brand.id) ? 'bg-brand-500 border-brand-500' : 'border-gray-300 dark:border-gray-600'"
                    >
                      <svg v-if="selectedBrands.includes(brand.id)" class="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>
                    </div>
                    <div class="w-3 h-3 rounded-full shrink-0" :style="{ backgroundColor: brand.color || '#6366f1' }"></div>
                    <span class="text-gray-700 dark:text-gray-300 truncate">{{ brand.name }}</span>
                  </div>
                  <div v-if="brands.length === 0" class="text-xs text-gray-400 text-center py-2">Nenhuma marca encontrada</div>
                </div>

                <div v-if="selectedBrands.length > 0" class="mt-2 pt-2 border-t border-gray-200 dark:border-gray-700">
                  <button @click="selectedBrands = []" class="w-full text-xs text-brand-600 hover:text-brand-700 font-medium text-center">Limpar Filtros</button>
                </div>
              </div>
            </div>

            <!-- IA — menu único agrupando as ações de IA em lote -->
            <DropdownMenu
              v-if="hasOpenRouterKey !== false"
              root-class="relative w-full"
              buttonClass="h-11 w-full flex items-center justify-center gap-1.5 px-3 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors whitespace-nowrap"
              menuClass="absolute right-0 top-full mt-2 z-40 w-56 p-2 space-y-1 bg-white border border-gray-200 rounded-2xl shadow-lg dark:border-gray-700 dark:bg-gray-800"
            >
              <template #icon>
                <svg class="w-4 h-4 text-brand-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
                <span>IA</span>
                <svg class="w-3 h-3 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
              </template>
              <template #menu>
                <button
                  :disabled="categorizingPending"
                  @click="handleCategorizePending"
                  class="flex items-center gap-2 w-full px-3 py-2 text-sm font-medium text-left text-gray-700 rounded-lg hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-700 disabled:opacity-50"
                >
                  <VIcon name="md-category" class="w-4 h-4 shrink-0 text-gray-400" />
                  {{ categorizingPending ? 'Categorizando...' : 'Categorizar pendentes' }}
                </button>
                <button
                  :disabled="suggestingTagsPending"
                  @click="handleSuggestTagsPending"
                  class="flex items-center gap-2 w-full px-3 py-2 text-sm font-medium text-left text-gray-700 rounded-lg hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-700 disabled:opacity-50"
                >
                  <VIcon name="md-localoffer" class="w-4 h-4 shrink-0 text-gray-400" />
                  {{ suggestingTagsPending ? 'Sugerindo tags...' : 'Sugerir tags' }}
                </button>
              </template>
            </DropdownMenu>
          </div>

          <!-- Clear All Filters (só aparece com algum filtro ativo) -->
          <button
            v-if="activeFiltersCount > 0 || searchQuery"
            @click="clearAllFilters"
            class="h-11 w-full flex items-center justify-center px-3 text-sm text-gray-500 dark:text-gray-400 hover:text-brand-600 dark:hover:text-brand-400 transition-colors"
          >
            Limpar Filtros
          </button>
        </div>
      </BaseModal>

      <!-- Discreto, não bloqueia — mesmo aviso de Transactions.vue -->
      <p v-if="hasOpenRouterKey === false" class="mb-6 text-sm text-gray-500 dark:text-gray-400">
        <router-link to="/settings/openrouter" class="font-medium text-brand-600 hover:underline dark:text-brand-400">Configure sua chave de IA</router-link>
        pra categorizar pendentes, sugerir tags e usar a busca por IA no cadastro de itens.
      </p>

      <LoadingSpinner v-if="loading" />

      <EmptyState
        v-else-if="filteredItems.length === 0"
        icon="fa-box"
        title="Nenhum item encontrado"
        description="Ajuste os filtros ou adicione um novo item do estoque da casa."
        action-label="Novo Item"
        :on-action="() => router.push('/inventory/items/new')"
      />

      <CardGrid :cols="{ sm: 2, lg: 4 }" gap="sm" v-else>
        <div
          v-for="item in filteredItems" :key="item.id"
          class="group h-full flex flex-col rounded-xl border bg-white dark:bg-gray-800/50 overflow-hidden cursor-pointer hover:shadow-lg transition-all"
          :class="cardBorderClass(item)"
          @click="openDetailItem(item)"
        >
          <!-- Foto (estilo PDP) — imagem estática de placeholder quando não tem foto.
               Fundo branco fixo (não dark:bg-gray-900) + padding: fotos de produto vêm
               de fontes bem diferentes (câmera do usuário, thumbnail do OFF) com
               proporção/resolução variadas — object-contain sobre fundo neutro deixa
               o "molde" vazio ao redor consistente em vez de a foto branca destacar
               feio contra fundo escuro no dark mode. -->
          <div
            class="relative aspect-square overflow-hidden shrink-0 min-h-0"
            :class="photoUrls[item.id] ? 'bg-white p-3' : 'bg-gray-50 dark:bg-gray-900'"
          >
            <img v-if="photoUrls[item.id]" :src="photoUrls[item.id]" :alt="item.name" class="w-full h-full object-contain" />
            <div v-else class="w-full h-full flex flex-col items-center justify-center gap-1.5 text-gray-300 dark:text-gray-600">
              <VIcon name="fa-image" class="w-10 h-10" />
              <span class="text-[10px] font-semibold uppercase tracking-wider">Sem imagem</span>
            </div>

            <!-- Categoria, sobreposta na foto -->
            <div v-if="categoryById[item.category_id || '']" class="absolute top-2 left-2 max-w-[calc(100%-3.5rem)]">
              <span
                class="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold text-white shadow-sm truncate"
                :style="{ backgroundColor: categoryById[item.category_id || ''].color || '#71717a' }"
              >
                <VIcon :name="categoryById[item.category_id || ''].icon_slug || 'fa-box'" class="w-2.5 h-2.5 shrink-0" />
                <span class="truncate">{{ categoryById[item.category_id || ''].name }}</span>
              </span>
            </div>

            <!-- Ações — sempre visíveis abaixo de lg (toque não tem :hover
                 persistente); só ficam ocultas até o hover a partir de lg,
                 onde o mouse cobre esse gesto (F13/F14 da auditoria mobile). -->
            <div class="absolute top-2 right-2 flex gap-1.5 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 transition-opacity" @click.stop>
              <button class="w-11 h-11 lg:w-8 lg:h-8 flex items-center justify-center rounded-full bg-white/90 dark:bg-gray-900/90 text-gray-600 dark:text-gray-300 hover:text-brand-600 shadow-sm" title="Editar" aria-label="Editar item" @click="openEditItem(item)">
                <VIcon name="md-edit" class="w-4 h-4 lg:w-3.5 lg:h-3.5" />
              </button>
              <button class="w-11 h-11 lg:w-8 lg:h-8 flex items-center justify-center rounded-full bg-white/90 dark:bg-gray-900/90 text-gray-600 dark:text-gray-300 hover:text-red-600 shadow-sm" title="Excluir" aria-label="Excluir item" @click="confirmDelete(item)">
                <VIcon name="md-delete" class="w-4 h-4 lg:w-3.5 lg:h-3.5" />
              </button>
            </div>

            <!-- Avisos, sobrepostos embaixo da foto -->
            <div v-if="isEmpty(item) || isLow(item) || expiringFor(item.id)" class="absolute bottom-2 left-2 right-2 flex flex-wrap gap-1">
              <span v-if="isEmpty(item)" class="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold uppercase shadow-sm">Zerado</span>
              <span v-else-if="isLow(item)" class="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold uppercase shadow-sm">Estoque baixo</span>
              <span
                v-if="expiringFor(item.id)"
                class="px-1.5 py-0.5 rounded-full text-white text-[10px] font-bold shadow-sm"
                :class="expiringFor(item.id)!.days_until < 0 ? 'bg-red-600' : 'bg-violet-500'"
              >
                {{ expiringFor(item.id)!.days_until < 0 ? 'VENCIDO' : expiringFor(item.id)!.days_until === 0 ? 'VENCE HOJE' : `VENCE EM ${expiringFor(item.id)!.days_until}d` }}
              </span>
            </div>
          </div>

          <!-- Informações -->
          <div class="p-3 flex flex-col flex-1">
            <div v-if="(item.brand_id && brandById[item.brand_id]) || locationById[item.location_id || '']" class="flex flex-wrap items-center gap-1 mb-1.5">
              <span
                v-if="item.brand_id && brandById[item.brand_id]"
                class="px-1.5 py-0.5 rounded text-xs font-semibold text-white truncate max-w-[45%]"
                :style="{ backgroundColor: brandById[item.brand_id].color || '#6366f1' }"
              >
                {{ brandById[item.brand_id].name }}
              </span>
              <span
                v-if="locationById[item.location_id || '']"
                class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-semibold text-white truncate max-w-[50%]"
                :style="{ backgroundColor: locationById[item.location_id || ''].color || '#6366f1' }"
              >
                <VIcon name="fa-map-marker-alt" class="w-2.5 h-2.5 shrink-0" />
                <span class="truncate">{{ locationById[item.location_id || ''].name }}</span>
              </span>
            </div>
            <h4 class="text-base font-semibold text-gray-900 dark:text-white truncate" :title="item.name">{{ item.name }}</h4>

            <p class="flex items-center gap-1 text-[11px] text-gray-400 mt-0.5" :class="{ invisible: !item.ean }">
              <span class="truncate">EAN {{ item.ean }}</span>
              <button
                class="shrink-0 text-gray-400 hover:text-brand-600 dark:hover:text-brand-400"
                title="Copiar EAN"
                @click.stop="copyEan(item.ean)"
              >
                <VIcon name="fa-copy" class="w-2.5 h-2.5" />
              </button>
            </p>

            <!-- Saldo — foco principal do card -->
            <div class="mt-3 flex items-end justify-between">
              <div>
                <p class="text-[10px] text-gray-400 uppercase tracking-wider">Saldo</p>
                <p class="text-2xl font-bold leading-none" :class="isEmpty(item) ? 'text-red-500' : isLow(item) ? 'text-amber-500' : 'text-gray-900 dark:text-white'">
                  {{ balanceFor(item.id) }}<span class="text-xs font-medium text-gray-400 ml-1">{{ item.unit }}</span>
                </p>
              </div>
              <p v-if="item.min_quantity > 0" class="text-[10px] text-gray-400 text-right">mín. {{ item.min_quantity }} {{ item.unit }}</p>
            </div>

            <!-- Acesso rápido pra ajustar saldo sem abrir o item — desconta/soma
                 sempre no lote que vence primeiro (mesmo FIFO do resto do módulo).
                 mt-auto gruda no rodapé do card mesmo com conteúdo de altura
                 variável acima (badge de marca/local, EAN, avisos) — assim os
                 botões ficam sempre na mesma altura entre os cards da mesma
                 linha, mais fácil de tocar. -->
            <div class="flex items-center gap-2 mt-auto pt-3" @click.stop>
              <button
                class="flex-1 h-8 flex items-center justify-center rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                title="Diminuir 1"
                :disabled="adjustingId === item.id || isEmpty(item)"
                @click="handleDecrement(item)"
              >
                <VIcon name="fa-minus" class="w-3 h-3" />
              </button>
              <button
                class="flex-1 h-8 flex items-center justify-center rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                :title="isEmpty(item) ? 'Sem lote — adicione um lote pelo detalhe do item' : 'Aumentar 1'"
                :disabled="adjustingId === item.id || isEmpty(item)"
                @click="handleIncrement(item)"
              >
                <VIcon name="fa-plus" class="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>
      </CardGrid>
    </PageCard>

    <ItemModal :show="showItemModal" :item-to-edit="editingItem" @close="closeModal" @saved="handleItemSaved" />

    <!-- Detalhe do item — abre ao clicar no card, mostra a lista de lotes -->
    <EntityDetailModal
      :show="showDetailModal"
      size="lg"
      :title="detailItem?.name || ''"
      :subtitle="(detailItem?.brand_id && brandById[detailItem.brand_id]?.name) || undefined"
      :icon-slug="(detailItem?.category_id && categoryById[detailItem.category_id]?.icon_slug) || 'fa-box'"
      :avatar-color="(detailItem?.category_id && categoryById[detailItem.category_id]?.color) || undefined"
      :tabs="detailTabs"
      @close="closeDetail"
      @edit="detailItem && openEditItem(detailItem)"
      @delete="detailItem && confirmDelete(detailItem)"
    >
      <template v-if="detailItem?.ean" #footer-left>
        <Button variant="outline" size="sm" :disabled="offLoading" :on-click="fetchOffNutrition">
          <VIcon :name="offLoading ? 'fa-spinner' : 'fa-search'" :class="['w-3.5 h-3.5', { 'animate-spin': offLoading }]" />
          {{ offLoading ? 'Buscando...' : 'Buscar' }}
        </Button>
        <Button variant="outline" size="sm" :on-click="() => openOffProductPage(detailItem!.ean!)">
          <VIcon name="fa-external-link-alt" class="w-3.5 h-3.5" />
          Ver no OFF
        </Button>
      </template>

      <template #details>
        <div v-if="detailItem" class="flex flex-col-reverse sm:flex-row gap-5">
          <div class="flex-1 min-w-0 space-y-4">
            <div>
              <p class="text-xs text-gray-400 uppercase tracking-wider">Saldo total</p>
              <p class="text-3xl font-bold leading-none" :class="isEmpty(detailItem) ? 'text-red-500' : isLow(detailItem) ? 'text-amber-500' : 'text-gray-900 dark:text-white'">
                {{ balanceFor(detailItem.id) }}<span class="text-sm font-medium text-gray-400 ml-1">{{ detailItem.unit }}</span>
              </p>
            </div>

            <div class="grid grid-cols-2 gap-3 text-sm">
              <div>
                <span class="block text-xs text-gray-400 uppercase tracking-wider">Categoria</span>
                <span class="font-medium text-gray-800 dark:text-white">{{ categoryById[detailItem.category_id || '']?.name || 'Sem categoria' }}</span>
              </div>
              <div>
                <span class="block text-xs text-gray-400 uppercase tracking-wider">Marca</span>
                <span class="font-medium text-gray-800 dark:text-white">{{ (detailItem.brand_id && brandById[detailItem.brand_id]?.name) || '—' }}</span>
              </div>
              <div>
                <span class="block text-xs text-gray-400 uppercase tracking-wider">Localização</span>
                <span class="font-medium text-gray-800 dark:text-white">{{ locationById[detailItem.location_id || '']?.name || '—' }}</span>
              </div>
              <div>
                <span class="block text-xs text-gray-400 uppercase tracking-wider">Estoque mínimo</span>
                <span class="font-medium text-gray-800 dark:text-white">{{ detailItem.min_quantity > 0 ? `${detailItem.min_quantity} ${detailItem.unit}` : 'Não definido' }}</span>
              </div>
              <div v-if="detailItem.ean">
                <span class="block text-xs text-gray-400 uppercase tracking-wider">EAN</span>
                <span class="inline-flex items-center gap-1.5 font-medium text-gray-800 dark:text-white">
                  {{ detailItem.ean }}
                  <button class="text-gray-400 hover:text-brand-600 dark:hover:text-brand-400" title="Copiar EAN" @click="copyEan(detailItem.ean)">
                    <VIcon name="fa-copy" class="w-3 h-3" />
                  </button>
                </span>
              </div>
            </div>

            <div v-if="detailItem.notes">
              <span class="block text-xs text-gray-400 uppercase tracking-wider mb-1">Observações</span>
              <p class="text-sm text-gray-700 dark:text-gray-300">{{ detailItem.notes }}</p>
            </div>
          </div>

          <div
            class="w-full sm:w-44 h-44 rounded-lg overflow-hidden flex items-center justify-center shrink-0"
            :class="photoUrls[detailItem.id] ? 'bg-white p-3' : 'bg-gray-100 dark:bg-gray-900'"
          >
            <img v-if="photoUrls[detailItem.id]" :src="photoUrls[detailItem.id]" class="w-full h-full object-contain" />
            <div v-else class="flex flex-col items-center gap-1.5 text-gray-300 dark:text-gray-600">
              <VIcon name="fa-image" class="w-10 h-10" />
              <span class="text-[10px] font-semibold uppercase tracking-wider">Sem imagem</span>
            </div>
          </div>
        </div>
      </template>

      <template #lotes>
        <div class="flex items-center justify-between mb-3">
          <p class="text-sm text-gray-500 dark:text-gray-400">Lotes cadastrados</p>
          <Button variant="outline" size="sm" icon="edit" :on-click="openNewLote">+ Lote</Button>
        </div>
        <EmptyState v-if="detailLotes.length === 0" icon="fa-box-open" title="Nenhum lote cadastrado" description="Adicione um lote pra começar a controlar validade e quantidade." />
        <div v-else class="space-y-2">
          <div
            v-for="lote in detailLotes" :key="lote.id"
            class="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-800/60 rounded-lg text-sm cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800"
            @click="openEditLote(lote)"
          >
            <div>
              <span class="font-medium text-gray-800 dark:text-white">{{ lote.quantity }} {{ detailItem?.unit }}</span>
              <span v-if="lote.expiration_date" class="ml-2 text-xs text-gray-500 dark:text-gray-400">
                Vence {{ new Date(lote.expiration_date + 'T12:00:00').toLocaleDateString('pt-BR') }}
              </span>
              <span v-else class="ml-2 text-xs text-gray-400">Sem validade</span>
            </div>
            <VIcon name="md-edit" class="w-3.5 h-3.5 text-gray-400" />
          </div>
        </div>
      </template>

      <template #off>
        <div class="space-y-5">
          <p v-if="detailItem?.off_nutrition_fetched_at" class="text-xs text-gray-400">
            Buscado em {{ formatOffFetchedAt(detailItem.off_nutrition_fetched_at) }}
          </p>

          <template v-if="detailItem?.off_nutrition">
            <p v-if="!detailItem.off_nutrition.found" class="text-sm text-gray-500 dark:text-gray-400">
              Produto não encontrado no Open Food Facts pelo EAN {{ detailItem.ean }}.
            </p>
            <template v-else>
              <div class="flex items-center gap-6">
                <div v-if="detailItem.off_nutrition.nutriscore_grade" class="flex flex-col items-center gap-1">
                  <span
                    class="w-10 h-10 rounded-full flex items-center justify-center font-bold uppercase"
                    :class="detailItem.off_nutrition.nutriscore_grade?.toLowerCase() === 'c' ? 'text-gray-900' : 'text-white'"
                    :style="{ backgroundColor: nutriscoreColor(detailItem.off_nutrition.nutriscore_grade) }"
                  >
                    {{ detailItem.off_nutrition.nutriscore_grade }}
                  </span>
                  <span class="text-[10px] text-gray-400 uppercase tracking-wider">Nutri-Score</span>
                </div>
                <div v-if="detailItem.off_nutrition.nova_group" class="flex flex-col items-center gap-1">
                  <span class="w-10 h-10 rounded-full flex items-center justify-center bg-gray-100 dark:bg-gray-800 font-bold text-gray-700 dark:text-gray-200">
                    {{ Math.round(detailItem.off_nutrition.nova_group) }}
                  </span>
                  <span class="text-[10px] text-gray-400 uppercase tracking-wider text-center">{{ novaLabel(detailItem.off_nutrition.nova_group) }}</span>
                </div>
              </div>

              <div v-if="nutrimentRows(detailItem.off_nutrition.nutriments).length > 0">
                <p class="text-xs text-gray-400 uppercase tracking-wider mb-2">Informação nutricional</p>
                <div class="rounded-xl border border-gray-100 dark:border-gray-800 divide-y divide-gray-100 dark:divide-gray-800 text-sm">
                  <div class="grid grid-cols-3 px-3 py-1.5 text-[10px] text-gray-400 uppercase tracking-wider">
                    <span></span><span class="text-right">100g</span><span class="text-right">Porção</span>
                  </div>
                  <div v-for="row in nutrimentRows(detailItem.off_nutrition.nutriments)" :key="row.label" class="grid grid-cols-3 px-3 py-2">
                    <span class="text-gray-600 dark:text-gray-300">{{ row.label }}</span>
                    <span class="text-right font-medium text-gray-900 dark:text-white">{{ row.per100g }}</span>
                    <span class="text-right text-gray-500 dark:text-gray-400">{{ row.perServing }}</span>
                  </div>
                </div>
              </div>

              <div v-if="detailItem.off_nutrition.ingredients_text">
                <p class="text-xs text-gray-400 uppercase tracking-wider mb-1">Ingredientes</p>
                <p class="text-sm text-gray-700 dark:text-gray-300">{{ detailItem.off_nutrition.ingredients_text }}</p>
              </div>

              <div v-if="(detailItem.off_nutrition.allergens_hierarchy || []).length > 0">
                <p class="text-xs text-gray-400 uppercase tracking-wider mb-1.5">Alérgenos</p>
                <div class="flex flex-wrap gap-1.5">
                  <span
                    v-for="tag in detailItem.off_nutrition.allergens_hierarchy" :key="tag"
                    class="px-2 py-0.5 rounded-full text-xs font-medium bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-300"
                  >
                    {{ offTagLabel(tag) }}
                  </span>
                </div>
              </div>

              <div v-if="(detailItem.off_nutrition.labels_tags || []).length > 0">
                <p class="text-xs text-gray-400 uppercase tracking-wider mb-1.5">Selos</p>
                <div class="flex flex-wrap gap-1.5">
                  <span
                    v-for="tag in detailItem.off_nutrition.labels_tags" :key="tag"
                    class="px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300"
                  >
                    {{ offTagLabel(tag) }}
                  </span>
                </div>
              </div>
            </template>
          </template>

          <EmptyState
            v-else
            icon="fa-leaf"
            title="Sem dados do Open Food Facts"
            description='Busque o EAN no botão "Buscar" da edição do item pra trazer Nutri-Score, tabela nutricional, ingredientes e mais.'
          />
        </div>
      </template>
    </EntityDetailModal>

    <LoteModal
      :show="loteModalOpen"
      :item-id="detailItem?.id || null"
      :workspace-id="currentWorkspace?.id || null"
      :lote-to-edit="editingLote"
      :unit="detailItem?.unit"
      @close="loteModalOpen = false"
      @saved="handleLoteSaved"
      @deleted="handleLoteSaved"
    />

    <ConfirmModal
      :show="deleteModal.show"
      title="Excluir Item"
      :message="`Tem certeza que deseja excluir '${deleteModal.item?.name}'? Isso também remove os lotes e o histórico de movimentações dele.`"
      :loading="deleteModal.loading"
      @cancel="deleteModal.show = false"
      @confirm="confirmDeleteItem"
    />
  </AdminLayout>

  <!-- Floating Action Button — desktop mantém o "+" de sempre; mobile vira
       scan (vermelho) com submenu, mesmo padrão do FAB de ação rápida da
       Home (Dashboard.vue: showFabMenu/toggleFabMenu/v-click-outside). -->
  <button
    @click="router.push('/inventory/items/new')"
    class="hidden sm:flex fixed bottom-6 right-6 w-14 h-14 bg-brand-500 hover:bg-brand-600 text-white rounded-full shadow-lg hover:shadow-xl transition-all duration-200 items-center justify-center z-50 group"
    title="Novo Item"
  >
    <svg class="w-6 h-6 transition-transform group-hover:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
    </svg>
  </button>

  <div
    class="sm:hidden fixed right-6 flex flex-col items-end space-y-3 z-[99999]"
    style="bottom: max(1.5rem, calc(env(safe-area-inset-bottom, 0px) + 1rem))"
    v-click-outside="() => showFabMenu = false"
  >
    <Transition
      enter-active-class="transition-all duration-200 ease-out"
      enter-from-class="opacity-0 translate-y-4 scale-95"
      enter-to-class="opacity-100 translate-y-0 scale-100"
      leave-active-class="transition-all duration-150 ease-in"
      leave-from-class="opacity-100 translate-y-0 scale-100"
      leave-to-class="opacity-0 translate-y-4 scale-95"
    >
      <div v-if="showFabMenu" class="flex flex-col items-end space-y-3 mb-2 relative z-50">
        <button @click="openManualScanFromFab" class="flex items-center gap-3 group">
          <span class="bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 px-3 py-1.5 rounded-lg shadow-md text-sm font-medium whitespace-nowrap">Digitar código</span>
          <div class="w-11 h-11 bg-gray-600 hover:bg-gray-700 text-white rounded-full shadow-lg flex items-center justify-center transition-transform hover:scale-110">
            <VIcon name="fa-keyboard" class="w-4 h-4" />
          </div>
        </button>
        <button @click="router.push('/inventory/items/new')" class="flex items-center gap-3 group">
          <span class="bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 px-3 py-1.5 rounded-lg shadow-md text-sm font-medium whitespace-nowrap">Criar item manual</span>
          <div class="w-11 h-11 bg-brand-500 hover:bg-brand-600 text-white rounded-full shadow-lg flex items-center justify-center transition-transform hover:scale-110">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" /></svg>
          </div>
        </button>
        <button @click="openScanFromFab" class="flex items-center gap-3 group">
          <span class="bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 px-3 py-1.5 rounded-lg shadow-md text-sm font-medium whitespace-nowrap">Escanear</span>
          <div class="w-11 h-11 bg-red-500 hover:bg-red-600 text-white rounded-full shadow-lg flex items-center justify-center transition-transform hover:scale-110">
            <VIcon name="md-qrcodescanner" class="w-4 h-4" />
          </div>
        </button>
      </div>
    </Transition>

    <button
      @click.stop="toggleFabMenu"
      class="w-14 h-14 bg-red-500 hover:bg-red-600 text-white rounded-full shadow-lg hover:shadow-xl transition-all duration-200 flex items-center justify-center z-50"
      title="Escanear / adicionar item"
    >
      <VIcon v-if="!showFabMenu" name="md-qrcodescanner" class="w-6 h-6" />
      <svg v-else class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
      </svg>
    </button>

    <div v-if="showFabMenu" class="fixed inset-0 bg-black/20 backdrop-blur-[1px] z-40" @click="showFabMenu = false"></div>
  </div>

  <BarcodeScannerModal
    :show="showScanner"
    :manual-entry="scannerManualEntry"
    @close="closeScanner"
    @item-saved="() => fetchItems({ silent: true })"
  />
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageCard from '@/components/ui/PageCard.vue';
import CardGrid from '@/components/ui/CardGrid.vue';
import Button from '@/components/ui/Button.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import EntityDetailModal from '@/components/common/EntityDetailModal.vue';
import ItemModal from '@/components/inventory/ItemModal.vue';
import LoteModal from '@/components/inventory/LoteModal.vue';
import BarcodeScannerModal from '@/components/inventory/BarcodeScannerModal.vue';
import DropdownMenu from '@/components/common/DropdownMenu.vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import vClickOutside from '@/components/common/v-click-outside.vue';
import { supabase } from '@/lib/supabase';
import { trimAndCenter } from '@/utils/imageTrim';
import { useToast } from '@/composables/useToast';
import { useWorkspaceStore } from '@/stores/workspace';
import { callEdgeFunction } from '@/composables/useEdgeFunction';

const route = useRoute();
const router = useRouter();
const { currentWorkspace, hasOpenRouterKey } = storeToRefs(useWorkspaceStore());
const { success: toastSuccess, error: toastError } = useToast();

interface EstoqueItem {
  id: string; workspace_id: string; name: string; brand_id: string | null; ean: string | null;
  unit: string; category_id: string | null; product_catalog_id: string | null; source: string;
  image_path: string | null; min_quantity: number; notes: string | null; location_id: string | null;
  tag_ids: string[]; off_nutrition: Record<string, any> | null; off_nutrition_fetched_at: string | null;
}
interface EstoqueCategory { id: string; name: string; icon_slug: string | null; color: string | null; parent_id: string | null }
interface Lote { id: string; item_id: string; workspace_id: string; quantity: number; expiration_date: string | null; purchased_at: string | null }

const loading = ref(false);
const items = ref<EstoqueItem[]>([]);
const categories = ref<EstoqueCategory[]>([]);
const locations = ref<{ id: string; name: string; color: string | null }[]>([]);
const brands = ref<{ id: string; name: string; color: string | null }[]>([]);
const tags = ref<{ id: string; name: string; color: string }[]>([]);
const balances = ref<Record<string, number>>({});
const expiringByItem = ref<Record<string, { days_until: number }>>({});
const photoUrls = ref<Record<string, string>>({});

const searchQuery = ref('');
const selectedCategories = ref<string[]>([]);
const isCategoryFilterOpen = ref(false);
const categorySearchQuery = ref('');
const selectedTags = ref<string[]>([]);
const isTagFilterOpen = ref(false);
const tagSearchQuery = ref('');
const selectedBrands = ref<string[]>([]);
const isBrandFilterOpen = ref(false);
const brandSearchQuery = ref('');

const categoryById = computed(() => Object.fromEntries(categories.value.map((c) => [c.id, c])));
const locationById = computed(() => Object.fromEntries(locations.value.map((l) => [l.id, l])));
const brandById = computed(() => Object.fromEntries(brands.value.map((b) => [b.id, b])));

const balanceFor = (itemId: string) => balances.value[itemId] ?? 0;
const isLow = (item: EstoqueItem) => item.min_quantity > 0 && balanceFor(item.id) < item.min_quantity;
const isEmpty = (item: EstoqueItem) => balanceFor(item.id) <= 0;

const copyEan = async (ean: string | null) => {
  if (!ean) return;
  try {
    await navigator.clipboard.writeText(ean);
    toastSuccess('EAN copiado.');
  } catch {
    toastError('Não foi possível copiar o EAN.');
  }
};

// Acesso rápido +/- na listagem — desconta/soma sempre no lote que vence
// primeiro (mesmo FIFO de register_estoque_consumption/increment_estoque_stock).
const adjustingId = ref<string | null>(null);
const handleIncrement = async (item: EstoqueItem) => {
  if (adjustingId.value) return;
  adjustingId.value = item.id;
  try {
    const { error } = await supabase.rpc('increment_estoque_stock', { p_item_id: item.id, p_quantity: 1, p_source: 'manual' });
    if (error) throw error;
    await fetchItems({ silent: true });
  } catch (err: any) {
    toastError(err?.message || 'Não foi possível aumentar o estoque.');
  } finally {
    adjustingId.value = null;
  }
};
const handleDecrement = async (item: EstoqueItem) => {
  if (adjustingId.value) return;
  adjustingId.value = item.id;
  try {
    const { error } = await supabase.rpc('register_estoque_consumption', { p_item_id: item.id, p_quantity: 1, p_source: 'manual', p_notes: null });
    if (error) throw error;
    await fetchItems({ silent: true });
  } catch (err: any) {
    toastError(err?.message || 'Não foi possível diminuir o estoque.');
  } finally {
    adjustingId.value = null;
  }
};

// Prioridade da borda quando mais de uma condição bate: zerado/vencido (mais
// urgente, vermelho) > estoque baixo (âmbar) > vencendo em breve, ainda não
// vencido (roxo) > sem aviso (cinza padrão).
const cardBorderClass = (item: EstoqueItem) => {
  const expiring = expiringFor(item.id);
  if (isEmpty(item) || (expiring && expiring.days_until < 0)) {
    return 'border-red-300 dark:border-red-800 ring-1 ring-red-100 dark:ring-red-900/40 hover:border-red-400 dark:hover:border-red-700';
  }
  if (isLow(item)) {
    return 'border-amber-300 dark:border-amber-700 ring-1 ring-amber-100 dark:ring-amber-900/40 hover:border-amber-400 dark:hover:border-amber-600';
  }
  if (expiring) {
    return 'border-violet-300 dark:border-violet-700 ring-1 ring-violet-100 dark:ring-violet-900/40 hover:border-violet-400 dark:hover:border-violet-600';
  }
  return 'border-gray-100 dark:border-gray-800 hover:border-gray-200 dark:hover:border-gray-700';
};
const expiringFor = (itemId: string) => expiringByItem.value[itemId] ?? null;

const toggleTag = (tagId: string) => {
  selectedTags.value = selectedTags.value.includes(tagId)
    ? selectedTags.value.filter((id) => id !== tagId)
    : [...selectedTags.value, tagId];
};
const toggleCategory = (categoryId: string) => {
  selectedCategories.value = selectedCategories.value.includes(categoryId)
    ? selectedCategories.value.filter((id) => id !== categoryId)
    : [...selectedCategories.value, categoryId];
};
const toggleBrand = (brandId: string) => {
  selectedBrands.value = selectedBrands.value.includes(brandId)
    ? selectedBrands.value.filter((id) => id !== brandId)
    : [...selectedBrands.value, brandId];
};
const clearAllFilters = () => {
  selectedTags.value = [];
  selectedCategories.value = [];
  selectedBrands.value = [];
  searchQuery.value = '';
};

const isFiltersModalOpen = ref(false);
const activeFiltersCount = computed(
  () => selectedTags.value.length + selectedCategories.value.length + selectedBrands.value.length
);

// IA — categorizar pendentes / sugerir tags em lote, mesmo padrão de
// Transactions.vue (handleCategorizePending/handleSuggestTagsPending).
const categorizingPending = ref(false);
const suggestingTagsPending = ref(false);

const handleCategorizePending = async () => {
  if (!currentWorkspace.value) return;
  categorizingPending.value = true;
  try {
    const r = await callEdgeFunction<{ processed: number; categorized: number; remaining: number }>(
      'categorize-pending-estoque-items',
      { workspaceId: currentWorkspace.value.id },
    );
    toastSuccess(`${r.categorized} de ${r.processed} itens categorizados por IA.${r.remaining ? ` ${r.remaining} ainda pendentes.` : ''}`);
    await fetchItems();
  } catch (err: any) {
    toastError(err?.message || 'Erro ao categorizar pendentes.');
  } finally {
    categorizingPending.value = false;
  }
};

const handleSuggestTagsPending = async () => {
  if (!currentWorkspace.value) return;
  suggestingTagsPending.value = true;
  try {
    const r = await callEdgeFunction<{ processed: number; tagged: number; remaining: number }>(
      'suggest-tags-pending-estoque-items',
      { workspaceId: currentWorkspace.value.id },
    );
    toastSuccess(`${r.tagged} de ${r.processed} itens receberam tags por IA.${r.remaining ? ` ${r.remaining} ainda pendentes.` : ''}`);
    await fetchItems();
  } catch (err: any) {
    toastError(err?.message || 'Erro ao sugerir tags.');
  } finally {
    suggestingTagsPending.value = false;
  }
};

const filteredItems = computed(() => {
  const term = searchQuery.value.trim().toLowerCase();
  return items.value.filter((item) => {
    const brandName = (item.brand_id && brandById.value[item.brand_id]?.name) || '';
    const ean = item.ean || '';
    if (term && !item.name.toLowerCase().includes(term) && !brandName.toLowerCase().includes(term) && !ean.includes(term)) return false;
    if (selectedCategories.value.length > 0 && (!item.category_id || !selectedCategories.value.includes(item.category_id))) return false;
    if (selectedBrands.value.length > 0 && (!item.brand_id || !selectedBrands.value.includes(item.brand_id))) return false;
    if (selectedTags.value.length > 0 && !item.tag_ids.some((id) => selectedTags.value.includes(id))) return false;
    return true;
  });
});

const fetchCategories = async () => {
  if (!currentWorkspace.value) return;
  const { data } = await supabase
    .from('categories')
    .select('id, name, icon_slug, color, parent_id')
    .eq('type', 'estoque')
    .or(`workspace_id.is.null,workspace_id.eq.${currentWorkspace.value.id}`)
    .order('name');
  categories.value = data || [];
};

const fetchLocations = async () => {
  if (!currentWorkspace.value) return;
  const { data } = await supabase.from('estoque_locations').select('id, name, color').eq('workspace_id', currentWorkspace.value.id).order('name');
  locations.value = data || [];
};

const fetchBrands = async () => {
  if (!currentWorkspace.value) return;
  const { data } = await supabase.from('estoque_brands').select('id, name, color').eq('workspace_id', currentWorkspace.value.id).order('name');
  brands.value = data || [];
};

const fetchTags = async () => {
  if (!currentWorkspace.value) return;
  const { data } = await supabase.from('tags').select('id, name, color').eq('workspace_id', currentWorkspace.value.id).order('name');
  tags.value = data || [];
};

// silent=true pula o loading.value (usado pelo +/- rápido do card): sem
// isso, o CardGrid inteiro some pra dar lugar ao spinner por um instante,
// a página encolhe e o navegador reajusta o scroll pro topo — parecia bug
// de "scroll subindo sozinho" a cada clique.
const fetchItems = async (opts: { silent?: boolean } = {}) => {
  if (!currentWorkspace.value) return;
  if (!opts.silent) loading.value = true;
  try {
    const { data, error } = await supabase
      .from('estoque_items')
      .select('*, estoque_item_tags(tag_id)')
      .eq('workspace_id', currentWorkspace.value.id)
      .order('name');
    if (error) throw error;
    items.value = (data || []).map((row: any) => ({ ...row, tag_ids: (row.estoque_item_tags || []).map((t: any) => t.tag_id) }));

    // URL assinada de todas as fotos em 1 chamada só (createSignedUrls aceita
    // lote de paths e devolve na mesma ordem) — bucket é privado.
    const withImage = items.value.filter((i) => i.image_path);
    if (withImage.length) {
      const { data: signed } = await supabase.storage
        .from('estoque-items')
        .createSignedUrls(withImage.map((i) => i.image_path!), 300);
      const photoMap: Record<string, string> = {};
      (signed || []).forEach((s: any, idx: number) => { if (s.signedUrl) photoMap[withImage[idx].id] = s.signedUrl; });
      photoUrls.value = photoMap;
    } else {
      photoUrls.value = {};
    }

    // Saldo de todos os itens em 1 query só (evita N chamadas de
    // get_estoque_item_balance pra cada card da lista).
    const ids = items.value.map((i) => i.id);
    if (ids.length) {
      const { data: lotes } = await supabase.from('estoque_lotes').select('item_id, quantity').in('item_id', ids);
      const map: Record<string, number> = {};
      (lotes || []).forEach((l: any) => { map[l.item_id] = (map[l.item_id] || 0) + Number(l.quantity); });
      balances.value = map;

      // Aviso de vencimento incorporado direto no card (sem tela separada) —
      // mesma RPC usada antes na tela "Avisos", só que agora vira um badge
      // por item; guarda sempre o lote mais urgente (menor days_until).
      const { data: expiring } = await supabase.rpc('get_expiring_items', { p_workspace_id: currentWorkspace.value.id, p_days_ahead: 30 });
      const expMap: Record<string, { days_until: number }> = {};
      (expiring || []).forEach((row: any) => {
        if (!expMap[row.item_id] || row.days_until < expMap[row.item_id].days_until) {
          expMap[row.item_id] = { days_until: row.days_until };
        }
      });
      expiringByItem.value = expMap;
    } else {
      balances.value = {};
      expiringByItem.value = {};
    }
  } catch (err: any) {
    toastError(err?.message || 'Erro ao carregar itens.');
  } finally {
    if (!opts.silent) loading.value = false;
  }
};

const showItemModal = ref(false);
const editingItem = ref<EstoqueItem | null>(null);

const openNewItem = () => { editingItem.value = null; showItemModal.value = true; };
const openEditItem = (item: EstoqueItem) => router.push(`/inventory/items/${item.id}/edit`);
const closeModal = () => {
  showItemModal.value = false;
  if (route.params.id || route.path === '/inventory/items/new') router.push('/inventory/items');
};
const handleItemSaved = () => { closeModal(); fetchItems(); };

// Scanner de código de barras — FAB mobile (Escanear/Criar manual/Digitar
// código), mesmo padrão de submenu do FAB de ação rápida da Home.
const showFabMenu = ref(false);
const showScanner = ref(false);
const scannerManualEntry = ref(false);
const toggleFabMenu = () => { showFabMenu.value = !showFabMenu.value; };
const openScanFromFab = () => { showFabMenu.value = false; router.push('/inventory/scan'); };
const openManualScanFromFab = () => { showFabMenu.value = false; router.push({ path: '/inventory/scan', query: { manual: '1' } }); };
const closeScanner = () => { router.push('/inventory/items'); };

// Detalhe do item (clique no card) — mostra visão geral + lista de lotes.
const showDetailModal = ref(false);
const detailItem = ref<EstoqueItem | null>(null);
const detailLotes = ref<Lote[]>([]);
const loteModalOpen = ref(false);
const editingLote = ref<Lote | null>(null);

const openDetailItem = (item: EstoqueItem) => router.push(`/inventory/items/${item.id}`);
const closeDetail = () => {
  showDetailModal.value = false;
  if (route.params.id) router.push('/inventory/items');
};

const fetchDetailLotes = async (itemId: string) => {
  const { data } = await supabase.from('estoque_lotes').select('*').eq('item_id', itemId).order('expiration_date', { ascending: true, nullsFirst: false });
  detailLotes.value = data || [];
};

const detailTabs = computed(() => {
  const tabs = [
    { key: 'details', label: 'Detalhes' },
    { key: 'lotes', label: 'Lotes', count: detailLotes.value.length },
  ];
  if (detailItem.value?.ean) tabs.push({ key: 'off', label: 'Open Food Facts' });
  return tabs;
});

// Nutri-Score/NOVA/tabela nutricional/ingredientes/alérgenos/selos — busca
// pelo botão "Buscar" no footer (rodapé) dos detalhes, sobrescreve o que
// tiver salvo. Mesma busca acontece também no ItemModal (busca por EAN na
// edição); aqui é um atalho pra atualizar sem precisar abrir o form de edição.
// Também traz a foto do OFF (mesma regra do ItemModal: só se o item ainda
// não tiver foto própria — nunca substitui foto já cadastrada).
const OFF_NUTRITION_FIELDS = 'nutriscore_grade,nova_group,nutriments,ingredients_text,allergens_hierarchy,labels_tags,image_url';
const PHOTO_ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PHOTO_MAX_SIZE_BYTES = 5 * 1024 * 1024;
const offLoading = ref(false);

const applyRemotePhotoToItem = async (itemId: string, remoteUrl: string) => {
  if (!currentWorkspace.value) return null;
  try {
    const res = await fetch(remoteUrl);
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!PHOTO_ACCEPTED_TYPES.includes(blob.type) || blob.size > PHOTO_MAX_SIZE_BYTES) return null;
    const processed = await trimAndCenter(blob).catch(() => blob);
    const path = `${currentWorkspace.value.id}/${itemId}/${Date.now()}-openfoodfacts.jpg`;
    const { error: upErr } = await supabase.storage.from('estoque-items').upload(path, processed, { upsert: true, contentType: 'image/jpeg' });
    if (upErr) return null;
    await supabase.from('estoque_items').update({ image_path: path }).eq('id', itemId);
    const { data: signed } = await supabase.storage.from('estoque-items').createSignedUrl(path, 300);
    if (signed?.signedUrl) photoUrls.value[itemId] = signed.signedUrl;
    return path;
  } catch {
    return null; // foto é um bônus da busca, não deve gerar erro pro usuário
  }
};

const fetchOffNutrition = async () => {
  if (!detailItem.value?.ean) return;
  const item = detailItem.value;
  offLoading.value = true;
  try {
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${item.ean}.json?fields=${OFF_NUTRITION_FIELDS}`);
    const json = await res.json();
    const found = json.status === 1 && json.product;
    const offNutrition = found ? { found: true, ...json.product } : { found: false };
    const fetchedAt = new Date().toISOString();

    let imagePath = item.image_path;
    if (found && json.product.image_url && !item.image_path) {
      imagePath = await applyRemotePhotoToItem(item.id, json.product.image_url);
    }

    const { error } = await supabase
      .from('estoque_items')
      .update({ off_nutrition: offNutrition, off_nutrition_fetched_at: fetchedAt })
      .eq('id', item.id);
    if (error) throw error;

    detailItem.value = { ...item, off_nutrition: offNutrition, off_nutrition_fetched_at: fetchedAt, image_path: imagePath };
    const idx = items.value.findIndex((i) => i.id === item.id);
    if (idx !== -1) items.value[idx] = { ...items.value[idx], off_nutrition: offNutrition, off_nutrition_fetched_at: fetchedAt, image_path: imagePath };
  } catch (err) {
    console.error('Erro ao buscar dados no Open Food Facts:', err);
    toastError('Erro ao buscar dados no Open Food Facts.');
  } finally {
    offLoading.value = false;
  }
};

const formatOffFetchedAt = (iso: string) => new Date(iso).toLocaleString('pt-BR');

const nutriscoreColor = (grade: string) => {
  const colors: Record<string, string> = { a: '#038141', b: '#85bb2f', c: '#fecb02', d: '#ee8100', e: '#e63e11' };
  return colors[grade?.toLowerCase()] || '#9ca3af';
};

const novaLabel = (group: number) => {
  const labels: Record<number, string> = {
    1: 'Não/minimamente processado',
    2: 'Ingrediente culinário processado',
    3: 'Processado',
    4: 'Ultraprocessado',
  };
  return labels[Math.round(group)] || 'NOVA';
};

const NUTRIMENT_DEFS = [
  { key: 'energy-kcal', label: 'Energia', unit: 'kcal' },
  { key: 'sugars', label: 'Açúcares', unit: 'g' },
  { key: 'fat', label: 'Gorduras', unit: 'g' },
  { key: 'saturated-fat', label: 'Gordura saturada', unit: 'g' },
  { key: 'salt', label: 'Sal', unit: 'g' },
  { key: 'proteins', label: 'Proteínas', unit: 'g' },
];

const nutrimentRows = (nutriments: Record<string, any> | undefined) => {
  if (!nutriments) return [];
  return NUTRIMENT_DEFS
    .filter((d) => nutriments[`${d.key}_100g`] !== undefined || nutriments[`${d.key}_serving`] !== undefined)
    .map((d) => ({
      label: d.label,
      per100g: nutriments[`${d.key}_100g`] !== undefined ? `${nutriments[`${d.key}_100g`]} ${d.unit}` : '—',
      perServing: nutriments[`${d.key}_serving`] !== undefined ? `${nutriments[`${d.key}_serving`]} ${d.unit}` : '—',
    }));
};

const offTagLabel = (tag: string) => {
  const clean = tag.replace(/^[a-z]{2,3}:/, '').replace(/-/g, ' ');
  return clean.charAt(0).toUpperCase() + clean.slice(1);
};

const openOffProductPage = (ean: string) => window.open(`https://world.openfoodfacts.org/product/${ean}`, '_blank');

const openNewLote = () => { editingLote.value = null; loteModalOpen.value = true; };
const openEditLote = (lote: Lote) => { editingLote.value = lote; loteModalOpen.value = true; };
const handleLoteSaved = async () => {
  loteModalOpen.value = false;
  if (detailItem.value) {
    await Promise.all([fetchDetailLotes(detailItem.value.id), fetchItems()]);
  }
};

// Sincroniza modal de detalhe/edição com a URL (/inventory/items/:id e
// /inventory/items/:id/edit) — permite link direto e faz o botão voltar do
// navegador fechar o modal certo.
watch(
  () => [route.params.id, route.path, items.value] as const,
  async () => {
    showScanner.value = route.path === '/inventory/scan';
    if (showScanner.value) {
      scannerManualEntry.value = route.query.manual === '1';
      showDetailModal.value = false;
      showItemModal.value = false;
      return;
    }
    if (route.path === '/inventory/items/new') {
      showDetailModal.value = false;
      openNewItem();
      return;
    }
    const id = route.params.id as string | undefined;
    if (!id) { showItemModal.value = false; showDetailModal.value = false; return; }
    const item = items.value.find((i) => i.id === id);
    if (!item) return;
    if (route.path.endsWith('/edit')) {
      showDetailModal.value = false;
      editingItem.value = item;
      showItemModal.value = true;
    } else {
      showItemModal.value = false;
      detailItem.value = item;
      showDetailModal.value = true;
      await fetchDetailLotes(item.id);
    }
  },
  { immediate: true },
);

const deleteModal = ref<{ show: boolean; loading: boolean; item: EstoqueItem | null }>({ show: false, loading: false, item: null });
const confirmDelete = (item: EstoqueItem) => { deleteModal.value = { show: true, loading: false, item }; };
const confirmDeleteItem = async () => {
  const item = deleteModal.value.item;
  if (!item) return;
  deleteModal.value.loading = true;
  try {
    const { error } = await supabase.from('estoque_items').delete().eq('id', item.id);
    if (error) throw error;
    toastSuccess('Item excluído.');
    deleteModal.value.show = false;
    fetchItems();
  } catch (err: any) {
    toastError(err?.message || 'Não foi possível excluir o item.');
  } finally {
    deleteModal.value.loading = false;
  }
};

watch(currentWorkspace, () => { fetchCategories(); fetchLocations(); fetchBrands(); fetchTags(); fetchItems(); }, { immediate: true });
</script>
