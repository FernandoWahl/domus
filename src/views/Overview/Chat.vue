<template>
  <AdminLayout>
    <div class="flex h-[calc(100vh-200px)] rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
      <!-- Chat Container -->
      <div class="flex flex-1 flex-col">
        <!-- Header -->
        <div class="border-b border-gray-200 p-4 dark:border-gray-700">
          <div class="flex items-center gap-3">
            <img src="/images/cato.png" alt="Cato" class="h-10 w-10 rounded-full" />
            <div>
              <h3 class="font-semibold text-gray-900 dark:text-white">Cato</h3>
              <p class="text-sm text-gray-500 dark:text-gray-400">Seu assistente financeiro</p>
            </div>
          </div>
        </div>

        <!-- Messages Area -->
        <div class="flex-1 overflow-y-auto p-4 space-y-4" ref="messagesContainer">
          <!-- Welcome Message -->
          <div v-if="messages.length === 0" class="flex justify-start">
            <div class="max-w-xs lg:max-w-md">
              <div class="flex items-start gap-3">
                <img src="/images/cato.png" alt="Cato" class="h-8 w-8 rounded-full flex-shrink-0" />
                <div class="bg-gray-100 dark:bg-gray-800 rounded-lg px-4 py-2">
                  <p class="text-sm text-gray-900 dark:text-white">
                    Olá! Sou o Cato, seu assistente financeiro. Como posso ajudá-lo hoje?
                  </p>
                </div>
              </div>
            </div>
          </div>

          <!-- Chat Messages -->
          <div v-for="message in messages" :key="message.id" :class="message.isUser ? 'flex justify-end' : 'flex justify-start'">
            <div class="max-w-xs lg:max-w-md">
              <div v-if="!message.isUser" class="flex items-start gap-3">
                <img src="/images/cato.png" alt="Cato" class="h-8 w-8 rounded-full flex-shrink-0" />
                <div class="bg-gray-100 dark:bg-gray-800 rounded-lg px-4 py-2">
                  <p class="text-sm text-gray-900 dark:text-white">{{ message.content }}</p>
                </div>
              </div>
              <div v-else class="flex justify-end">
                <div class="bg-brand-500 rounded-lg px-4 py-2">
                  <p class="text-sm text-white">{{ message.content }}</p>
                </div>
              </div>
            </div>
          </div>

          <!-- Typing Indicator -->
          <div v-if="isTyping" class="flex justify-start">
            <div class="max-w-xs lg:max-w-md">
              <div class="flex items-start gap-3">
                <img src="/images/cato.png" alt="Cato" class="h-8 w-8 rounded-full flex-shrink-0" />
                <div class="bg-gray-100 dark:bg-gray-800 rounded-lg px-4 py-2">
                  <div class="flex space-x-1">
                    <div class="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
                    <div class="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style="animation-delay: 0.1s"></div>
                    <div class="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style="animation-delay: 0.2s"></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Input Area -->
        <div class="border-t border-gray-200 p-4 dark:border-gray-700">
          <form @submit.prevent="sendMessage" class="flex gap-3">
            <input
              v-model="newMessage"
              type="text"
              placeholder="Digite sua mensagem..."
              class="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white dark:placeholder-gray-400"
              :disabled="isTyping"
            />
            <button
              type="submit"
              :disabled="!newMessage.trim() || isTyping"
              class="px-4 py-2 bg-brand-500 text-white rounded-lg hover:bg-brand-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
              </svg>
            </button>
          </form>
        </div>
      </div>
    </div>
  </AdminLayout>
</template>

<script setup lang="ts">
import { ref, nextTick, onMounted, watch } from "vue";
import { useRoute } from "vue-router";
import AdminLayout from "@/components/layout/AdminLayout.vue";
import { useWorkspaceStore } from '@/stores/workspace';
import { storeToRefs } from 'pinia';
import { supabase } from '@/lib/supabase';

interface Message {
  id: string;
  content: string;
  isUser: boolean;
  timestamp: Date;
}

const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
const route = useRoute();

const messages = ref<Message[]>([]);
const newMessage = ref("");
const isTyping = ref(false);
const messagesContainer = ref<HTMLElement>();
const conversationId = ref<string | null>(null);

const sendMessage = async () => {
  if (!newMessage.value.trim()) return;

  // Adicionar mensagem do usuário
  const userMessage: Message = {
    id: Date.now().toString(),
    content: newMessage.value,
    isUser: true,
    timestamp: new Date()
  };
  
  messages.value.push(userMessage);
  const messageText = newMessage.value;
  newMessage.value = "";

  // Scroll para baixo
  await nextTick();
  scrollToBottom();

  // Enviar para edge function
  isTyping.value = true;
  
  try {
    const { data, error: invokeError } = await supabase.functions.invoke('chat', {
      body: {
        message: messageText,
        conversationId: conversationId.value,
        workspaceId: currentWorkspace.value?.id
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

    // Atualizar conversationId se necessário
    if (data.conversationId && !conversationId.value) {
      conversationId.value = data.conversationId;
    }

    // Adicionar resposta do Cato
    const catoMessage: Message = {
      id: (Date.now() + 1).toString(),
      content: data.response,
      isUser: false,
      timestamp: new Date()
    };
    
    messages.value.push(catoMessage);

    // (BACKGROUND) Aprendizado de memória - não bloqueia UI
    supabase.functions.invoke('learn-memory', {
      body: {
        message: messageText,
        workspaceId: currentWorkspace.value?.id
      }
    }).then(({ data, error }) => {
      if (error) {
        console.log('Erro no aprendizado (não crítico):', error);
        return;
      }
      if (data?.extracted > 0) {
        console.log(`Cato aprendeu ${data.extracted} novos fatos!`);
      }
    });
    
  } catch (error) {
    console.error('Erro ao enviar mensagem:', error);
    
    // Mensagem de erro
    const errorMessage: Message = {
      id: (Date.now() + 1).toString(),
      content: 'Desculpe, ocorreu um erro. Tente novamente.',
      isUser: false,
      timestamp: new Date()
    };
    
    messages.value.push(errorMessage);
  } finally {
    isTyping.value = false;
    
    await nextTick();
    scrollToBottom();
  }
};

const scrollToBottom = () => {
  if (messagesContainer.value) {
    messagesContainer.value.scrollTop = messagesContainer.value.scrollHeight;
  }
};

const saveToLocalStorage = () => {
  if (!currentWorkspace.value || !conversationId.value) return;
  
  localStorage.setItem(`chat_session_${currentWorkspace.value.id}`, conversationId.value);
};

const loadFromLocalStorage = () => {
  if (!currentWorkspace.value) return;
  
  const savedSessionId = localStorage.getItem(`chat_session_${currentWorkspace.value.id}`);
  if (savedSessionId) {
    conversationId.value = savedSessionId;
    loadConversationHistory(savedSessionId);
  }
};

const loadConversationHistory = async (sessionId: string) => {
  if (!currentWorkspace.value) return;
  
  try {
    const { data, error: invokeError } = await supabase.functions.invoke('chat', {
      body: {
        action: 'get_history',
        conversationId: sessionId,
        workspaceId: currentWorkspace.value.id
      }
    });

    if (!invokeError && data) {
      messages.value = data.messages.map((msg: any) => ({
        id: msg.id,
        content: msg.content,
        isUser: msg.is_user,
        timestamp: new Date(msg.created_at)
      }));

      await nextTick();
      scrollToBottom();
    }
  } catch (error) {
    console.error('Erro ao carregar histórico:', error);
  }
};

// Watch para salvar apenas o conversationId
watch(conversationId, saveToLocalStorage);

// Watch para carregar histórico quando workspace muda
watch(currentWorkspace, (newWorkspace) => {
  if (newWorkspace) {
    loadFromLocalStorage();
    
    // Verificar se há mensagem na query após carregar histórico
    const queryMessage = route.query.message as string;
    if (queryMessage) {
      newMessage.value = queryMessage;
      // Aguardar carregamento do histórico antes de enviar
      setTimeout(() => {
        sendMessage();
      }, 1000);
    }
  }
}, { immediate: true });

onMounted(() => {
  // Remover lógica duplicada - agora está no watch
});
</script>
