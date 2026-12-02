<template>
  <div>
    <div class="p-5 mb-6 border border-gray-200 rounded-2xl dark:border-gray-800 lg:p-6">
      <div v-if="loading" class="flex items-center justify-center py-12">
        <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-500"></div>
      </div>
      
      <div v-else class="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
        <div class="flex flex-col items-center w-full gap-6 xl:flex-row">
          <UserAvatar
            :email="profile.email"
            :name="profile.full_name"
            :size="80"
          />
          <div class="order-3 xl:order-2">
            <h4
              class="mb-2 text-lg font-semibold text-center text-gray-800 dark:text-white/90 xl:text-left"
            >
              {{ profile.full_name || 'Nome não informado' }}
            </h4>
            <div class="flex flex-col items-start gap-1 text-left">
              <p class="text-sm text-gray-500 dark:text-gray-400">{{ profile.email }}</p>
              <span
                v-if="isGoogleUser"
                class="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium text-gray-600 bg-gray-100 rounded-full dark:text-gray-300 dark:bg-gray-800"
              >
                <svg width="12" height="12" viewBox="0 0 20 20" fill="none">
                  <path d="M18.7511 10.1944C18.7511 9.47495 18.6915 8.94995 18.5626 8.40552H10.1797V11.6527H15.1003C15.0011 12.4597 14.4654 13.675 13.2749 14.4916L13.2582 14.6003L15.9087 16.6126L16.0924 16.6305C17.7788 15.1041 18.7511 12.8583 18.7511 10.1944Z" fill="#4285F4" />
                  <path d="M10.1788 18.75C12.5895 18.75 14.6133 17.9722 16.0915 16.6305L13.274 14.4916C12.5201 15.0068 11.5081 15.3666 10.1788 15.3666C7.81773 15.3666 5.81379 13.8402 5.09944 11.7305L4.99473 11.7392L2.23868 13.8295L2.20264 13.9277C3.67087 16.786 6.68674 18.75 10.1788 18.75Z" fill="#34A853" />
                  <path d="M5.10014 11.7305C4.91165 11.186 4.80257 10.6027 4.80257 9.99992C4.80257 9.3971 4.91165 8.81379 5.09022 8.26935L5.08523 8.1534L2.29464 6.02954L2.20333 6.0721C1.5982 7.25823 1.25098 8.5902 1.25098 9.99992C1.25098 11.4096 1.5982 12.7415 2.20333 13.9277L5.10014 11.7305Z" fill="#FBBC05" />
                  <path d="M10.1789 4.63331C11.8554 4.63331 12.9864 5.34303 13.6312 5.93612L16.1511 3.525C14.6035 2.11528 12.5895 1.25 10.1789 1.25C6.68676 1.25 3.67088 3.21387 2.20264 6.07218L5.08953 8.26943C5.81381 6.15972 7.81776 4.63331 10.1789 4.63331Z" fill="#EB4335" />
                </svg>
                Conectado com Google
              </span>
              <a
                v-else
                href="https://gravatar.com"
                target="_blank"
                rel="noopener noreferrer"
                class="text-xs text-blue-500 hover:text-blue-600 dark:text-blue-400 dark:hover:text-blue-300"
              >
                Foto fornecida pelo Gravatar
              </a>
            </div>
          </div>
        </div>
        
        <div class="flex gap-2">
          <button class="edit-button flex items-center gap-2 whitespace-nowrap" @click="openModal">
            <svg
              class="fill-current"
              width="18"
              height="18"
              viewBox="0 0 18 18"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                fill-rule="evenodd"
                clip-rule="evenodd"
                d="M15.0911 2.78206C14.2125 1.90338 12.7878 1.90338 11.9092 2.78206L4.57524 10.116C4.26682 10.4244 4.0547 10.8158 3.96468 11.2426L3.31231 14.3352C3.25997 14.5833 3.33653 14.841 3.51583 15.0203C3.69512 15.1996 3.95286 15.2761 4.20096 15.2238L7.29355 14.5714C7.72031 14.4814 8.11172 14.2693 8.42013 13.9609L15.7541 6.62695C16.6327 5.74827 16.6327 4.32365 15.7541 3.44497L15.0911 2.78206ZM12.9698 3.84272C13.2627 3.54982 13.7376 3.54982 14.0305 3.84272L14.6934 4.50563C14.9863 4.79852 14.9863 5.2734 14.6934 5.56629L14.044 6.21573L12.3204 4.49215L12.9698 3.84272ZM11.2597 5.55281L5.6359 11.1766C5.53309 11.2794 5.46238 11.4099 5.43238 11.5522L5.01758 13.5185L6.98394 13.1037C7.1262 13.0737 7.25666 13.003 7.35947 12.9002L12.9833 7.27639L11.2597 5.55281Z"
                fill=""
              />
            </svg>
            Editar
          </button>
          
          <button class="edit-button flex items-center gap-2 whitespace-nowrap" @click="openPasswordModal">
            <svg
              class="fill-current"
              width="18"
              height="18"
              viewBox="0 0 18 18"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                fill-rule="evenodd"
                clip-rule="evenodd"
                d="M4.5 7.5V5.25C4.5 3.17893 6.17893 1.5 8.25 1.5H9.75C11.8211 1.5 13.5 3.17893 13.5 5.25V7.5H14.25C15.0784 7.5 15.75 8.17157 15.75 9V15C15.75 15.8284 15.0784 16.5 14.25 16.5H3.75C2.92157 16.5 2.25 15.8284 2.25 15V9C2.25 8.17157 2.92157 7.5 3.75 7.5H4.5ZM12 7.5V5.25C12 3.59315 10.6569 2.25 9 2.25C7.34315 2.25 6 3.59315 6 5.25V7.5H12ZM9 11.25C9.41421 11.25 9.75 11.5858 9.75 12V13.5C9.75 13.9142 9.41421 14.25 9 14.25C8.58579 14.25 8.25 13.9142 8.25 13.5V12C8.25 11.5858 8.58579 11.25 9 11.25Z"
                fill=""
              />
            </svg>
            Alterar Senha
          </button>
        </div>
      </div>
    </div>

    <!-- Modal de Edição de Perfil -->
    <BaseModal :show="isProfileInfoModal" size="md" title="Editar Informações Pessoais" @close="isProfileInfoModal = false" :footer-close="false">
      <p class="mb-6 text-sm text-gray-500 dark:text-gray-400">
        Atualize seus dados para manter seu perfil atualizado.
      </p>
      <form id="profile-info-form" class="flex flex-col" @submit.prevent="saveProfile">
        <div class="grid grid-cols-1 gap-x-6 gap-y-5">
          <div>
            <label for="profilecard-nome-completo" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">
              Nome Completo
            </label>
            <input id="profilecard-nome-completo"
              v-model="editForm.full_name"
              type="text"
              class="dark:bg-dark-900 h-11 w-full rounded-lg border border-gray-300 bg-transparent bg-none px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
            />
          </div>

          <div>
            <label for="profilecard-email" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">
              Email
            </label>
            <input id="profilecard-email"
              :value="profile.email"
              type="email"
              disabled
              class="dark:bg-dark-900 h-11 w-full appearance-none rounded-lg border border-gray-300 bg-gray-50 bg-none px-4 py-2.5 text-sm text-gray-500 shadow-theme-xs placeholder:text-gray-400 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400"
            />
          </div>
        </div>
      </form>
      <template #footer>
        <div class="flex justify-end gap-3">
          <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="() => (isProfileInfoModal = false)">Fechar</Button>
          <Button type="submit" form="profile-info-form" variant="primary" size="sm" icon="save">Salvar Alterações</Button>
        </div>
      </template>
    </BaseModal>

    <!-- Modal de Alteração de Senha -->
    <BaseModal :show="showPasswordModal" size="md" title="Alterar Senha" @close="closePasswordModal" :footer-close="false">
      <p class="mb-6 text-sm text-gray-500 dark:text-gray-400">
        Digite sua senha atual e a nova senha para alterar.
      </p>
      <form id="change-password-form" @submit.prevent="changePassword" class="space-y-5">
        <div>
          <label for="profilecard-senha-atual" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">
            Senha Atual
          </label>
          <input id="profilecard-senha-atual"
            v-model="currentPassword"
            type="password"
            placeholder="Digite sua senha atual"
            class="dark:bg-dark-900 h-11 w-full rounded-lg border border-gray-300 bg-transparent bg-none px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
            required
          />
        </div>

        <div>
          <label for="profilecard-nova-senha" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">
            Nova Senha
          </label>
          <input id="profilecard-nova-senha"
            v-model="newPassword"
            type="password"
            placeholder="Digite sua nova senha"
            class="dark:bg-dark-900 h-11 w-full rounded-lg border border-gray-300 bg-transparent bg-none px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
            required
          />
        </div>

        <div>
          <label for="profilecard-confirmar-nova-senha" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">
            Confirmar Nova Senha
          </label>
          <input id="profilecard-confirmar-nova-senha"
            v-model="confirmPassword"
            type="password"
            placeholder="Confirme sua nova senha"
            class="dark:bg-dark-900 h-11 w-full rounded-lg border border-gray-300 bg-transparent bg-none px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
            required
          />
        </div>

      </form>
      <template #footer>
        <div class="flex justify-end gap-3">
          <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="closePasswordModal">Cancelar</Button>
          <Button type="submit" form="change-password-form" variant="primary" size="sm" :disabled="passwordLoading">
            {{ passwordLoading ? 'Alterando...' : 'Alterar Senha' }}
          </Button>
        </div>
      </template>
    </BaseModal>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useProfile } from '@/composables/useProfile'
import { useNotification } from '@/composables/useNotification'
import { useAuth } from '@/composables/useAuth'
import { supabase } from '@/lib/supabase'
import BaseModal from '@/components/ui/BaseModal.vue'
import Button from '@/components/ui/Button.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'

const { profile, fetchProfile, updateProfile, loading } = useProfile()
const { success, error } = useNotification()
const { user } = useAuth()

const isGoogleUser = computed(() => user.value?.app_metadata?.provider === 'google')

const isProfileInfoModal = ref(false)
const showPasswordModal = ref(false)
const currentPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const passwordLoading = ref(false)

// Formulário de edição
const editForm = ref({
  full_name: ''
})

// Abrir modal e preencher formulário
const openModal = () => {
  editForm.value.full_name = profile.value.full_name
  isProfileInfoModal.value = true
}

// Salvar alterações
const saveProfile = async () => {
  const result = await updateProfile({
    full_name: editForm.value.full_name
  })
  
  if (result) {
    success('Sucesso', 'Perfil atualizado com sucesso!')
    isProfileInfoModal.value = false
    // Forçar recarregamento do perfil
    await fetchProfile()
    // Emitir evento customizado para outros componentes
    window.dispatchEvent(new CustomEvent('profile-updated'))
  } else {
    error('Erro', 'Erro ao atualizar perfil. Tente novamente.')
  }
}

const openPasswordModal = () => {
  showPasswordModal.value = true
}

const closePasswordModal = () => {
  showPasswordModal.value = false
  currentPassword.value = ''
  newPassword.value = ''
  confirmPassword.value = ''
}

const changePassword = async () => {
  if (newPassword.value !== confirmPassword.value) {
    error('Erro', 'As senhas não coincidem')
    return
  }

  if (newPassword.value.length < 6) {
    error('Erro', 'A nova senha deve ter pelo menos 6 caracteres')
    return
  }

  passwordLoading.value = true

  try {
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: profile.value?.email || '',
      password: currentPassword.value
    })

    if (signInError) {
      error('Erro', 'Senha atual incorreta')
      return
    }

    const { error: updateError } = await supabase.auth.updateUser({
      password: newPassword.value
    })

    if (updateError) {
      error('Erro ao alterar senha', updateError.message)
      return
    }

    success('Sucesso', 'Senha alterada com sucesso!')
    closePasswordModal()
  } catch (err) {
    error('Erro', 'Erro inesperado ao alterar senha')
  } finally {
    passwordLoading.value = false
  }
}

// Carregar dados do perfil ao montar o componente
onMounted(() => {
  void fetchProfile()
})

// Atualizar formulário quando profile mudar
watch(() => profile.value.full_name, (newName) => {
  editForm.value.full_name = newName
})
</script>
