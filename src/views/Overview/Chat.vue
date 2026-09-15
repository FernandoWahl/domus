<template>
  <AdminLayout>
    <!-- Cato é 100% dependente de IA — sem chave configurada pro workspace,
         nem mostra a UI de chat. hasOpenRouterKey null = ainda checando. -->
    <div v-if="hasOpenRouterKey === null" class="flex h-[calc(100vh-140px)] items-center justify-center">
      <LoadingSpinner size="lg" />
    </div>

    <div v-else-if="hasOpenRouterKey === false" class="flex h-[calc(100vh-140px)] flex-col items-center justify-center gap-4 text-center px-4">
      <div class="flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 dark:bg-brand-500/10">
        <svg class="w-7 h-7 text-brand-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
        </svg>
      </div>
      <div>
        <h3 class="text-base font-semibold text-gray-800 dark:text-white/90">Cato precisa de uma chave de IA</h3>
        <p class="mt-1 text-sm text-gray-500 dark:text-gray-400 max-w-sm">
          Configure sua chave da OpenRouter pra conversar com o Cato, receber sugestões automáticas e insights.
        </p>
      </div>
      <router-link
        to="/settings/openrouter"
        class="inline-flex items-center rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-600"
      >
        Configurar chave de IA
      </router-link>
    </div>

    <div v-else class="flex -m-4 md:-m-6 h-[calc(100dvh-77px)] border-t border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03] overflow-hidden">
      <!-- Overlay mobile (sidebar de conversas) — abaixo do app bar
           (--app-header-offset inclui safe-area). -->
      <div
        v-if="showSidebar"
        class="fixed inset-x-0 bottom-0 top-[var(--app-header-offset)] bg-black/50 z-99998 md:hidden"
        @click="showSidebar = false"
      ></div>

      <!-- Sidebar de conversas -->
      <!-- No mobile é drawer fixo abaixo do app bar; no desktop flui no layout
           (md:static) e o colapso usa sidebarCollapsed. -->
      <div
        class="shrink-0 w-72 border-r border-gray-200 dark:border-gray-800 flex flex-col fixed md:static top-[var(--app-header-offset)] bottom-0 md:top-auto md:bottom-auto left-0 z-99999 bg-white dark:bg-gray-900 transition-transform md:transition-all md:translate-x-0 overflow-hidden"
        :class="[
          showSidebar ? 'translate-x-0' : '-translate-x-full',
          sidebarCollapsed ? 'md:w-0 md:border-transparent' : 'md:w-72',
        ]"
      >
        <div class="min-h-[73px] px-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between gap-2">
          <span class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">Histórico</span>
          <div class="flex items-center gap-1">
            <button
              type="button"
              @click="startNewConversation"
              class="md:hidden p-2 text-gray-500 hover:text-brand-600 dark:text-gray-400 dark:hover:text-brand-400"
              title="Nova conversa"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
              </svg>
            </button>
            <button
              type="button"
              @click="showSidebar = false"
              class="md:hidden p-2 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
              title="Fechar"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
            <button
              @click="sidebarCollapsed = !sidebarCollapsed"
              class="hidden md:flex p-1.5 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 shrink-0"
              :title="sidebarCollapsed ? 'Expandir histórico' : 'Colapsar histórico'"
            >
              <svg class="w-4 h-4 transition-transform" :class="sidebarCollapsed ? 'rotate-180' : ''" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
              </svg>
            </button>
          </div>
        </div>

        <!-- No mobile o drawer (showSidebar) sempre mostra a lista; sidebarCollapsed
             só controla o colapso no desktop. Antes a lista usava só !sidebarCollapsed
             e no mobile o default é collapsed=true → drawer vazio. -->
        <div v-if="showSidebar || !sidebarCollapsed" class="flex-1 overflow-y-auto p-2 space-y-1">
          <p v-if="!loadingConversations && conversations.length === 0" class="text-xs text-gray-400 text-center py-6 px-3">
            Suas conversas com o Cato aparecem aqui.
          </p>
          <div v-if="conversations.length > 0" class="flex justify-end px-1 pb-1">
            <button
              @click="confirmClearAllConversations"
              class="flex items-center gap-1 text-[11px] text-gray-400 hover:text-red-500 transition-colors"
            >
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
              Limpar tudo
            </button>
          </div>
          <div
            v-for="conv in conversations"
            :key="conv.id"
            class="group relative rounded-lg"
            :class="conv.id === conversationId
              ? 'bg-brand-50 dark:bg-brand-500/10'
              : 'hover:bg-gray-50 dark:hover:bg-gray-800'"
          >
            <button
              @click="selectConversation(conv.id)"
              class="w-full text-left pl-3 pr-9 py-2.5 rounded-lg text-sm transition-colors truncate"
              :class="conv.id === conversationId ? 'text-brand-700 dark:text-brand-400 font-medium' : 'text-gray-600 dark:text-gray-300'"
            >
              <span class="block truncate">{{ conv.title || 'Nova conversa' }}</span>
              <span class="block text-xs text-gray-400 mt-0.5">{{ formatRelativeDate(conv.updated_at) }}</span>
            </button>
            <button
              @click.stop="confirmDeleteConversation(conv)"
              class="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 text-gray-400 hover:text-red-500 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity"
              title="Apagar conversa"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      <!-- Painel de chat -->
      <div class="flex flex-1 flex-col min-w-0">
        <!-- Header -->
        <div class="flex items-center justify-between gap-3 border-b border-gray-200 p-4 dark:border-gray-700">
          <div class="flex items-center gap-3 min-w-0">
            <button
              type="button"
              @click="showSidebar = true"
              class="md:hidden p-1.5 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 shrink-0"
              title="Abrir histórico"
            >
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <rect x="3" y="4" width="18" height="16" rx="2" stroke-width="2" />
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 4v16" />
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.5 9.5L16 12l-2.5 2.5" />
              </svg>
            </button>
            <button
              v-if="sidebarCollapsed"
              type="button"
              @click="sidebarCollapsed = false"
              class="hidden md:flex p-1.5 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 shrink-0"
              title="Expandir histórico"
            >
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <rect x="3" y="4" width="18" height="16" rx="2" stroke-width="2" />
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 4v16" />
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.5 9.5L16 12l-2.5 2.5" />
              </svg>
            </button>
            <img src="/images/cato.png" alt="Cato" class="h-10 w-10 rounded-full shrink-0" />
            <div class="min-w-0">
              <h3 class="font-semibold text-gray-900 dark:text-white truncate">Cato</h3>
              <p class="text-xs text-gray-500 dark:text-gray-400 truncate">{{ catoModeLabel }} · Seu assistente financeiro</p>
            </div>
          </div>
          <button
            @click="startNewConversation"
            class="hidden md:flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-brand-500 border border-brand-500 rounded-lg hover:bg-brand-600 hover:border-brand-600 transition-colors shrink-0"
          >
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
            </svg>
            Nova conversa
          </button>
        </div>

        <!-- Messages Area -->
        <div class="flex-1 overflow-y-auto p-4 space-y-4" ref="messagesContainer">
          <!-- Welcome / Sugestões -->
          <div v-if="messages.length === 0" class="h-full flex flex-col items-center justify-center text-center px-4">
            <img src="/images/cato.png" alt="Cato" class="h-14 w-14 rounded-full mb-4" />
            <h4 class="text-lg font-semibold text-gray-900 dark:text-white mb-1">
              Olá, {{ firstName }}! 👋
            </h4>
            <p class="text-sm text-gray-500 dark:text-gray-400 mb-6 max-w-sm">
              Seja específico sobre períodos, categorias, contas ou cartões pra eu poder te ajudar melhor.
            </p>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-md">
              <button
                v-for="suggestion in suggestions"
                :key="suggestion.text"
                @click="sendSuggestion(suggestion.text)"
                class="flex items-center gap-3 px-4 py-3 text-left bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 rounded-xl hover:border-brand-300 dark:hover:border-brand-700 hover:bg-brand-50/50 dark:hover:bg-brand-500/5 transition-colors"
              >
                <span class="flex items-center justify-center w-8 h-8 rounded-full shrink-0" :class="suggestion.iconBg">
                  <svg class="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" :d="suggestion.icon" />
                  </svg>
                </span>
                <span class="text-sm text-gray-700 dark:text-gray-200 leading-snug">{{ suggestion.label }}</span>
                <svg class="w-4 h-4 text-gray-300 dark:text-gray-600 ml-auto shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </div>
          </div>

          <!-- Grupos de mensagens por data -->
          <template v-for="group in groupedMessages" :key="group.dateKey">
            <div class="flex items-center justify-center">
              <span class="text-xs font-medium text-gray-400 bg-gray-50 dark:bg-gray-800 dark:text-gray-500 px-3 py-1 rounded-full">
                {{ group.label }}
              </span>
            </div>

            <div v-for="message in group.items" :key="message.id" :class="message.isUser ? 'flex justify-end' : 'flex justify-start'">
              <div class="max-w-[85%] sm:max-w-md">
                <div v-if="!message.isUser" class="flex items-start gap-2.5">
                  <img src="/images/cato.png" alt="Cato" class="h-7 w-7 rounded-full flex-shrink-0 mt-0.5" />
                  <div>
                    <div class="bg-gray-100 dark:bg-gray-800 rounded-2xl rounded-tl-sm px-4 py-2.5">
                      <div class="text-sm text-gray-900 dark:text-white chat-markdown" v-html="renderMarkdown(message.content)"></div>
                    </div>
                    <span class="text-[11px] text-gray-400 mt-1 block">{{ formatTime(message.timestamp) }}</span>

                    <div v-if="message.pendingAction" class="mt-2 p-3 border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-500/10 rounded-xl max-w-xs">
                      <CatoCard v-if="message.pendingAction.card" v-bind="message.pendingAction.card" class="mb-2.5 !shadow-none !border-amber-200 dark:!border-amber-800 !bg-white/60 dark:!bg-black/10" />
                      <p v-else class="text-xs text-amber-800 dark:text-amber-300 mb-2.5">{{ message.pendingAction.summary }}</p>
                      <div class="flex gap-2">
                        <Button
                          variant="primary"
                          size="sm"
                          :disabled="confirmingAction"
                          :onClick="() => confirmPendingAction(message)"
                        >
                          {{ confirmingAction ? 'Confirmando...' : 'Confirmar' }}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          icon="cancel"
                          :disabled="confirmingAction"
                          :onClick="() => cancelPendingAction(message)"
                        >
                          Cancelar
                        </Button>
                      </div>
                    </div>

                    <template v-for="(block, i) in message.uiBlocks" :key="i">
                      <CatoCard v-if="block.type === 'card'" v-bind="block" class="mt-2" />
                      <CatoChoices v-else-if="block.type === 'choices'" v-bind="block" class="mt-2" @select="sendSuggestion" />
                    </template>
                  </div>
                </div>
                <div v-else class="flex flex-col items-end">
                  <AttachmentPreview v-if="message.attachmentUrl" :url="message.attachmentUrl" :name="message.attachmentName || undefined" class="mb-1.5" />
                  <div v-if="message.content" class="bg-brand-500 rounded-2xl rounded-tr-sm px-4 py-2.5">
                    <p class="text-sm text-white whitespace-pre-wrap">{{ message.content }}</p>
                  </div>
                  <span class="text-[11px] text-gray-400 mt-1">{{ formatTime(message.timestamp) }}</span>
                </div>
              </div>
            </div>
          </template>

          <!-- Typing Indicator -->
          <div v-if="isTyping" class="flex justify-start">
            <div class="flex items-start gap-2.5">
              <img src="/images/cato.png" alt="Cato" class="h-7 w-7 rounded-full flex-shrink-0" />
              <div class="bg-gray-100 dark:bg-gray-800 rounded-2xl rounded-tl-sm px-4 py-3">
                <div class="flex space-x-1">
                  <div class="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
                  <div class="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style="animation-delay: 0.1s"></div>
                  <div class="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style="animation-delay: 0.2s"></div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Input Area -->
        <div class="border-t border-gray-200 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-gray-700 shrink-0">
          <!-- ANEXO: desativado por enquanto, não tava confiável (ver histórico
               do Cato). Pra reativar, descomentar este preview + o botão/input
               de arquivo abaixo e o @paste="handlePaste" na textarea. -->
          <!--
          <div v-if="pendingAttachment" class="flex items-center gap-2 mb-2.5 px-3 py-2 bg-gray-50 dark:bg-gray-800 rounded-lg w-fit max-w-full">
            <img v-if="pendingAttachment.previewUrl" :src="pendingAttachment.previewUrl" class="w-8 h-8 rounded object-cover shrink-0" />
            <svg v-else class="w-5 h-5 text-gray-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            <span class="text-xs text-gray-600 dark:text-gray-300 truncate max-w-[160px]">{{ pendingAttachment.file.name }}</span>
            <button @click="pendingAttachment = null" type="button" class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 shrink-0">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          -->

          <form @submit.prevent="sendMessage" class="flex items-end gap-2">
            <!--
            <input ref="fileInput" type="file" class="hidden" accept="image/jpeg,image/png,image/webp,application/pdf" @change="handleFileSelected" />
            <button
              type="button"
              @click="fileInput?.click()"
              :disabled="isTyping"
              class="p-2.5 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 disabled:opacity-40 transition-colors shrink-0"
              title="Anexar arquivo"
            >
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
              </svg>
            </button>
            -->
            <textarea
              ref="textareaRef"
              v-model="newMessage"
              rows="2"
              placeholder="Como posso ajudar?"
              class="flex-1 min-h-[3.5rem] md:min-h-[2.75rem] px-4 py-3.5 md:py-2.5 max-h-48 overflow-hidden resize-none text-[16px] leading-normal border border-gray-300 rounded-2xl focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white dark:placeholder-gray-400"
              :disabled="isTyping"
              @keydown="handleTextareaKeydown"
              @input="autoResizeTextarea"
            />
            <button
              type="submit"
              :disabled="(!newMessage.trim() && !pendingAttachment) || isTyping"
              class="w-12 h-12 md:w-10 md:h-10 flex items-center justify-center bg-brand-500 text-white rounded-full hover:bg-brand-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shrink-0"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 10l7-7m0 0l7 7m-7-7v18" />
              </svg>
            </button>
          </form>
        </div>
      </div>
    </div>

    <!-- Modal de confirmação: apagar conversa -->
    <div v-if="deleteModal.show" class="fixed inset-0 flex items-center justify-center z-[100000]">
      <div class="fixed inset-0 bg-black/50" @click="deleteModal.show = false"></div>
      <div class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-[380px] max-w-[90vw] relative z-10">
        <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90 mb-2">Apagar conversa?</h3>
        <p class="text-sm text-gray-500 dark:text-gray-400 mb-5">
          "{{ deleteModal.conversation?.title || 'Nova conversa' }}" e todas as mensagens dela vão ser apagadas. Essa ação não pode ser desfeita.
        </p>
        <div class="flex justify-end gap-2">
          <button @click="deleteModal.show = false" :disabled="deleteModal.loading" class="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
            Cancelar
          </button>
          <button
            @click="deleteConversation"
            :disabled="deleteModal.loading"
            class="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
            {{ deleteModal.loading ? 'Apagando...' : 'Apagar' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Modal de confirmação: limpar todas as conversas -->
    <div v-if="clearAllModal.show" class="fixed inset-0 flex items-center justify-center z-[100000]">
      <div class="fixed inset-0 bg-black/50" @click="clearAllModal.show = false"></div>
      <div class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-[380px] max-w-[90vw] relative z-10">
        <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90 mb-2">Apagar todas as conversas?</h3>
        <p class="text-sm text-gray-500 dark:text-gray-400 mb-5">
          Todo o histórico de conversas com o Cato nesse workspace vai ser apagado. Essa ação não pode ser desfeita.
        </p>
        <div class="flex justify-end gap-2">
          <button @click="clearAllModal.show = false" :disabled="clearAllModal.loading" class="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
            Cancelar
          </button>
          <button
            @click="clearAllConversations"
            :disabled="clearAllModal.loading"
            class="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
            {{ clearAllModal.loading ? 'Apagando...' : 'Apagar tudo' }}
          </button>
        </div>
      </div>
    </div>
  </AdminLayout>
</template>

<script setup lang="ts">
import { ref, computed, nextTick, onMounted, watch, defineComponent, h } from "vue";
import { useRoute } from "vue-router";
import AdminLayout from "@/components/layout/AdminLayout.vue";
import Button from "@/components/ui/Button.vue";
import LoadingSpinner from "@/components/ui/LoadingSpinner.vue";
import CatoCard from "@/components/chat/CatoCard.vue";
import CatoChoices from "@/components/chat/CatoChoices.vue";
import { useWorkspaceStore } from '@/stores/workspace';
import { useAuth } from '@/composables/useAuth';
import { useToast } from '@/composables/useToast';
import { storeToRefs } from 'pinia';
import { supabase } from '@/lib/supabase';
import { marked } from 'marked';
import DOMPurify from 'dompurify';

marked.setOptions({ breaks: true });
const renderMarkdown = (text: string) => DOMPurify.sanitize(marked.parse(text || '', { async: false }) as string);

interface PendingAction {
  action: string;
  summary: string;
  payload: any;
  card?: Omit<UIBlockCard, 'type'> | null;
}

interface UIBlockCard {
  type: 'card';
  title: string;
  subtitle?: string | null;
  items: { label: string; value: string; color?: 'positive' | 'negative' | 'neutral' | 'warning' }[];
  footer?: string | null;
}

interface UIBlockChoices {
  type: 'choices';
  question?: string | null;
  options: { label: string; value: string }[];
}

type UIBlock = UIBlockCard | UIBlockChoices;

interface Message {
  id: string;
  content: string;
  isUser: boolean;
  timestamp: Date;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  pendingAction?: PendingAction | null;
  uiBlocks?: UIBlock[] | null;
}

interface ConversationSummary {
  id: string;
  title: string | null;
  updated_at: string;
}

const workspaceStore = useWorkspaceStore();
const { currentWorkspace, hasOpenRouterKey } = storeToRefs(workspaceStore);
const { user } = useAuth();
const { error: showError } = useToast();
const route = useRoute();

const messages = ref<Message[]>([]);
const newMessage = ref("");
const isTyping = ref(false);
const messagesContainer = ref<HTMLElement>();
const conversationId = ref<string | null>(null);
const conversations = ref<ConversationSummary[]>([]);
const loadingConversations = ref(false);
const showSidebar = ref(false);
const sidebarCollapsed = ref(true);
const deleteModal = ref<{ show: boolean; loading: boolean; conversation: ConversationSummary | null }>({ show: false, loading: false, conversation: null });
const clearAllModal = ref<{ show: boolean; loading: boolean }>({ show: false, loading: false });
// const fileInput = ref<HTMLInputElement>(); // ANEXO desativado — ver nota no template (Input Area)
const textareaRef = ref<HTMLTextAreaElement>();
const pendingAttachment = ref<{ file: File; previewUrl: string | null } | null>(null);

const firstName = computed(() => {
  const fullName = (user.value?.user_metadata as any)?.full_name as string | undefined;
  return fullName ? fullName.split(' ')[0] : 'tudo bem';
});

const catoModeLabel = computed(() => {
  const labels: Record<string, string> = { standard: 'Padrão', sarcastic: 'Sarcástico', mentor: 'Mentor' };
  return labels[currentWorkspace.value?.cato_mode || 'standard'] || 'Padrão';
});

const suggestions = [
  {
    label: 'Quanto gastei com alimentação este mês?',
    text: 'Quanto eu gastei com alimentação este mês?',
    icon: 'M9 7h6m0 10v-3m-3 3v-3m-3 3v-3m11-8H4a1 1 0 00-1 1v11a1 1 0 001 1h16a1 1 0 001-1V8a1 1 0 00-1-1z',
    iconBg: 'bg-blue-500',
  },
  {
    label: 'Como estão meus orçamentos?',
    text: 'Como estão meus orçamentos esse mês?',
    icon: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v4a2 2 0 01-2 2h-2a2 2 0 00-2-2z',
    iconBg: 'bg-emerald-500',
  },
  {
    label: 'Qual a fatura total dos meus cartões?',
    text: 'Qual a fatura total dos meus cartões de crédito?',
    icon: 'M3 10h18M7 15h1m4 0h1m-7 4h12a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z',
    iconBg: 'bg-purple-500',
  },
  {
    label: 'Resuma o saldo das minhas contas',
    text: 'Resuma o saldo das minhas contas',
    icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
    iconBg: 'bg-orange-500',
  },
];

// Componente inline pra renderizar o anexo de uma mensagem enviada — resolve
// a signed URL do bucket privado sob demanda e decide imagem vs. arquivo genérico.
const AttachmentPreview = defineComponent({
  props: { url: { type: String, required: true }, name: { type: String, default: null } },
  setup(props) {
    const signedUrl = ref<string | null>(null);
    const isImage = /\.(png|jpe?g|gif|webp)$/i.test(props.name || props.url);

    supabase.storage.from('chat-attachments').createSignedUrl(props.url, 3600).then(({ data }) => {
      if (data?.signedUrl) signedUrl.value = data.signedUrl;
    });

    return () => h('a', {
      href: signedUrl.value || undefined,
      target: '_blank',
      rel: 'noopener',
      class: 'flex items-center gap-2 px-3 py-2 bg-brand-50 dark:bg-brand-500/10 rounded-xl max-w-[220px]',
    }, isImage && signedUrl.value
      ? [h('img', { src: signedUrl.value, class: 'w-10 h-10 rounded-lg object-cover shrink-0' }), h('span', { class: 'text-xs text-gray-700 dark:text-gray-200 truncate' }, props.name || 'Anexo')]
      : [
          h('svg', { class: 'w-5 h-5 text-brand-600 dark:text-brand-400 shrink-0', fill: 'none', stroke: 'currentColor', viewBox: '0 0 24 24' }, [
            h('path', { 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-width': '2', d: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' }),
          ]),
          h('span', { class: 'text-xs text-gray-700 dark:text-gray-200 truncate' }, props.name || 'Anexo'),
        ]
    );
  },
});

// ANEXO desativado por enquanto (não tava confiável — ver histórico do Cato).
// Pra reativar: descomentar isso + os blocos correspondentes no template
// (Input Area) + o `fileInput` ref acima.
/*
const setPendingFile = (file: File) => {
  if (file.size > 10 * 1024 * 1024) {
    showError('Arquivo muito grande (máx. 10MB).');
    return;
  }
  pendingAttachment.value = {
    file,
    previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
  };
};

const handleFileSelected = (e: Event) => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  setPendingFile(file);
  input.value = '';
};

// Colar imagem do clipboard direto no campo de texto (print de recibo/extrato)
const handlePaste = (e: ClipboardEvent) => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) {
        e.preventDefault();
        setPendingFile(file);
      }
      break;
    }
  }
};
*/

// Textarea de altura automática. Overflow só depois do max — evita scrollbar
// interna na altura mínima (comum no mobile com 1 linha + padding).
const TEXTAREA_MAX_PX = 192; // ~max-h-48
const autoResizeTextarea = () => {
  const el = textareaRef.value;
  if (!el) return;
  const isMobile = window.matchMedia('(max-width: 767px)').matches;
  const minHeight = isMobile ? 56 : 44;
  el.style.overflowY = 'hidden';
  el.style.height = 'auto';
  const next = Math.min(Math.max(el.scrollHeight, minHeight), TEXTAREA_MAX_PX);
  el.style.height = `${next}px`;
  el.style.overflowY = el.scrollHeight > TEXTAREA_MAX_PX ? 'auto' : 'hidden';
};

// Enter envia, Shift+Enter quebra linha; ignora Enter durante composição de IME.
const handleTextareaKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    sendMessage();
  }
};

const uploadPendingAttachment = async (): Promise<{ url: string; name: string } | null> => {
  if (!pendingAttachment.value || !currentWorkspace.value) return null;
  const file = pendingAttachment.value.file;
  const path = `${currentWorkspace.value.id}/${crypto.randomUUID()}-${file.name}`;
  const { error } = await supabase.storage.from('chat-attachments').upload(path, file);
  if (error) throw error;
  return { url: path, name: file.name };
};

const sendSuggestion = (text: string) => {
  newMessage.value = text;
  sendMessage();
};

const sendMessage = async () => {
  if (!newMessage.value.trim() && !pendingAttachment.value) return;
  if (!currentWorkspace.value) return;

  const messageText = newMessage.value;
  const attachmentToSend = pendingAttachment.value;
  newMessage.value = "";
  pendingAttachment.value = null;
  isTyping.value = true;
  await nextTick();
  autoResizeTextarea();

  let uploadedAttachment: { url: string; name: string } | null = null;
  try {
    if (attachmentToSend) {
      pendingAttachment.value = attachmentToSend;
      uploadedAttachment = await uploadPendingAttachment();
      pendingAttachment.value = null;
    }
  } catch (err: any) {
    showError('Erro ao enviar anexo: ' + (err?.message || 'tente novamente.'));
    isTyping.value = false;
    return;
  }

  const userMessage: Message = {
    id: `local-${Date.now()}`,
    content: messageText,
    isUser: true,
    timestamp: new Date(),
    attachmentUrl: uploadedAttachment?.url || null,
    attachmentName: uploadedAttachment?.name || null,
  };
  messages.value.push(userMessage);

  await nextTick();
  scrollToBottom();

  try {
    const { data, error: invokeError } = await supabase.functions.invoke('chat', {
      body: {
        message: messageText,
        conversationId: conversationId.value,
        workspaceId: currentWorkspace.value?.id,
        attachmentUrl: uploadedAttachment?.url || null,
        attachmentName: uploadedAttachment?.name || null,
      }
    });

    if (invokeError) {
      let errMsg = 'Erro na comunicação';
      try {
        const errBody = await invokeError.context?.json();
        if (errBody?.error) errMsg = errBody.error;
      } catch {
        // corpo não era JSON parseável; mantém mensagem genérica
      }
      throw new Error(errMsg);
    }

    const isNewConversation = !conversationId.value;
    if (data.conversationId && !conversationId.value) {
      conversationId.value = data.conversationId;
    }

    messages.value.push({
      id: `local-${Date.now() + 1}`,
      content: data.response,
      isUser: false,
      timestamp: new Date(),
      pendingAction: data.pendingAction || null,
      uiBlocks: data.uiBlocks || null,
    });

    if (isNewConversation) {
      await fetchConversations();
    } else {
      const conv = conversations.value.find(c => c.id === conversationId.value);
      if (conv) conv.updated_at = new Date().toISOString();
    }

    // (BACKGROUND) Aprendizado de memória - não bloqueia UI
    supabase.functions.invoke('learn-memory', {
      body: { message: messageText, workspaceId: currentWorkspace.value?.id }
    }).catch(() => {});

  } catch (error) {
    console.error('Erro ao enviar mensagem:', error);
    messages.value.push({
      id: `local-${Date.now() + 1}`,
      content: 'Desculpe, ocorreu um erro. Tente novamente.',
      isUser: false,
      timestamp: new Date(),
    });
  } finally {
    isTyping.value = false;
    await nextTick();
    scrollToBottom();
  }
};

const confirmingAction = ref(false);

const confirmPendingAction = async (message: Message) => {
  if (!message.pendingAction || !currentWorkspace.value) return;
  confirmingAction.value = true;
  try {
    const { data, error: invokeError } = await supabase.functions.invoke('chat', {
      body: {
        action: 'execute_action',
        actionType: message.pendingAction.action,
        payload: message.pendingAction.payload,
        workspaceId: currentWorkspace.value.id,
        conversationId: conversationId.value,
        card: message.pendingAction.card || null,
      }
    });
    if (invokeError) throw invokeError;

    message.pendingAction = null;
    messages.value.push({
      id: `local-${Date.now()}`,
      content: data.response,
      isUser: false,
      timestamp: new Date(),
      uiBlocks: data.uiBlocks || null,
    });
    await nextTick();
    scrollToBottom();
  } catch (error: any) {
    showError(error?.message || 'Erro ao executar ação.');
  } finally {
    confirmingAction.value = false;
  }
};

const cancelPendingAction = (message: Message) => {
  message.pendingAction = null;
};

const scrollToBottom = () => {
  if (messagesContainer.value) {
    messagesContainer.value.scrollTop = messagesContainer.value.scrollHeight;
  }
};

const formatTime = (date: Date) => date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

const formatRelativeDate = (dateStr: string) => {
  const date = new Date(dateStr);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return formatTime(date);
  if (date.toDateString() === yesterday.toDateString()) return 'Ontem';
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
};

const dateGroupLabel = (date: Date) => {
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Hoje';
  if (date.toDateString() === yesterday.toDateString()) return 'Ontem';
  return date.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });
};

const groupedMessages = computed(() => {
  const groups: { dateKey: string; label: string; items: Message[] }[] = [];
  for (const message of messages.value) {
    const dateKey = message.timestamp.toDateString();
    let group = groups.find(g => g.dateKey === dateKey);
    if (!group) {
      group = { dateKey, label: dateGroupLabel(message.timestamp), items: [] };
      groups.push(group);
    }
    group.items.push(message);
  }
  return groups;
});

const fetchConversations = async () => {
  if (!currentWorkspace.value) return;
  loadingConversations.value = true;
  try {
    const { data } = await supabase
      .from('chat_conversations')
      .select('id, title, updated_at')
      .eq('workspace_id', currentWorkspace.value.id)
      .order('updated_at', { ascending: false })
      .limit(50);
    conversations.value = data || [];
  } catch (error) {
    console.error('Erro ao buscar conversas:', error);
  } finally {
    loadingConversations.value = false;
  }
};

const confirmDeleteConversation = (conv: ConversationSummary) => {
  deleteModal.value = { show: true, loading: false, conversation: conv };
};

const deleteConversation = async () => {
  const conv = deleteModal.value.conversation;
  if (!conv) return;
  deleteModal.value.loading = true;
  try {
    // Apaga os arquivos do storage antes — o delete em cascade da conversa
    // só limpa as linhas (chat_messages), não o objeto no bucket. Sem isso
    // fica lixo órfão em chat-attachments pra sempre.
    const { data: attachments } = await supabase
      .from('chat_messages')
      .select('attachment_url')
      .eq('conversation_id', conv.id)
      .not('attachment_url', 'is', null);
    const paths = (attachments || []).map((m: any) => m.attachment_url).filter(Boolean);
    if (paths.length) {
      await supabase.storage.from('chat-attachments').remove(paths);
    }

    const { error } = await supabase.from('chat_conversations').delete().eq('id', conv.id);
    if (error) throw error;

    conversations.value = conversations.value.filter(c => c.id !== conv.id);
    if (conversationId.value === conv.id) {
      startNewConversation();
    }
    deleteModal.value = { show: false, loading: false, conversation: null };
  } catch (err: any) {
    showError(err?.message || 'Erro ao apagar conversa.');
    deleteModal.value.loading = false;
  }
};

const confirmClearAllConversations = () => {
  clearAllModal.value = { show: true, loading: false };
};

const clearAllConversations = async () => {
  if (!currentWorkspace.value) return;
  clearAllModal.value.loading = true;
  try {
    // Mesma lógica de deleteConversation, mas pra todas as conversas do
    // workspace de uma vez — precisa limpar o storage antes do cascade.
    const { data: attachments } = await supabase
      .from('chat_messages')
      .select('attachment_url')
      .eq('workspace_id', currentWorkspace.value.id)
      .not('attachment_url', 'is', null);
    const paths = (attachments || []).map((m: any) => m.attachment_url).filter(Boolean);
    if (paths.length) {
      await supabase.storage.from('chat-attachments').remove(paths);
    }

    const { error } = await supabase.from('chat_conversations').delete().eq('workspace_id', currentWorkspace.value.id);
    if (error) throw error;

    conversations.value = [];
    startNewConversation();
    clearAllModal.value = { show: false, loading: false };
  } catch (err: any) {
    showError(err?.message || 'Erro ao apagar conversas.');
    clearAllModal.value.loading = false;
  }
};

const startNewConversation = () => {
  conversationId.value = null;
  messages.value = [];
  newMessage.value = '';
  pendingAttachment.value = null;
  showSidebar.value = false;
  saveToLocalStorage();
};

const selectConversation = async (id: string) => {
  if (id === conversationId.value) {
    showSidebar.value = false;
    return;
  }
  conversationId.value = id;
  showSidebar.value = false;
  await loadConversationHistory(id);
  saveToLocalStorage();
};

const saveToLocalStorage = () => {
  if (!currentWorkspace.value) return;
  if (conversationId.value) {
    localStorage.setItem(`chat_session_${currentWorkspace.value.id}`, conversationId.value);
  } else {
    localStorage.removeItem(`chat_session_${currentWorkspace.value.id}`);
  }
};

const loadConversationHistory = async (sessionId: string) => {
  if (!currentWorkspace.value) return;
  try {
    const { data, error: invokeError } = await supabase.functions.invoke('chat', {
      body: { action: 'get_history', conversationId: sessionId, workspaceId: currentWorkspace.value.id }
    });

    if (!invokeError && data) {
      messages.value = data.messages.map((msg: any) => ({
        id: msg.id,
        content: msg.content,
        isUser: msg.is_user,
        timestamp: new Date(msg.created_at),
        attachmentUrl: msg.attachment_url,
        attachmentName: msg.attachment_name,
        uiBlocks: msg.ui_blocks || null,
        pendingAction: msg.pending_action || null,
      }));
      await nextTick();
      scrollToBottom();
    }
  } catch (error) {
    console.error('Erro ao carregar histórico:', error);
  }
};

watch(currentWorkspace, async (newWorkspace) => {
  if (!newWorkspace) return;

  await fetchConversations();

  const savedSessionId = localStorage.getItem(`chat_session_${newWorkspace.id}`);
  if (savedSessionId) {
    conversationId.value = savedSessionId;
    await loadConversationHistory(savedSessionId);
  }

  const queryMessage = route.query.message as string;
  if (queryMessage) {
    newMessage.value = queryMessage;
    setTimeout(() => sendMessage(), 1000);
  }
}, { immediate: true });
</script>

<style scoped>
/* Estilo compacto pro markdown da resposta do Cato — a tipografia padrão do
   Tailwind (@tailwindcss/typography) não está registrada no projeto e, de
   qualquer forma, os espaçamentos dela são grandes demais pra uma bolha de
   chat pequena. */
.chat-markdown :deep(p) {
  margin: 0;
}
.chat-markdown :deep(p + p) {
  margin-top: 0.5rem;
}
.chat-markdown :deep(strong) {
  font-weight: 600;
  color: inherit;
}
.chat-markdown :deep(em) {
  font-style: italic;
}
.chat-markdown :deep(ul),
.chat-markdown :deep(ol) {
  margin: 0.5rem 0;
  padding-left: 1.25rem;
}
.chat-markdown :deep(ul) {
  list-style: disc;
}
.chat-markdown :deep(ol) {
  list-style: decimal;
}
.chat-markdown :deep(li) {
  margin: 0.15rem 0;
}
.chat-markdown :deep(li > p) {
  display: inline;
}
.chat-markdown :deep(a) {
  color: var(--color-brand-500, #f59e0b);
  text-decoration: underline;
}
.chat-markdown :deep(code) {
  background: rgba(125, 125, 125, 0.15);
  border-radius: 0.25rem;
  padding: 0.1rem 0.35rem;
  font-size: 0.85em;
  font-family: ui-monospace, monospace;
}
.chat-markdown :deep(pre) {
  background: rgba(125, 125, 125, 0.15);
  border-radius: 0.5rem;
  padding: 0.5rem 0.75rem;
  overflow-x: auto;
  margin: 0.5rem 0;
}
.chat-markdown :deep(pre code) {
  background: none;
  padding: 0;
}
.chat-markdown :deep(blockquote) {
  border-left: 3px solid currentColor;
  opacity: 0.8;
  padding-left: 0.75rem;
  margin: 0.5rem 0;
}
</style>
