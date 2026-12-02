<template>
  <div>
    <div class="p-5 mb-6 border border-gray-200 rounded-2xl dark:border-gray-800 lg:p-6">
      <div v-if="loading" class="flex items-center justify-center py-12">
        <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-500"></div>
      </div>
      
      <div v-else class="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h4 class="text-lg font-semibold text-gray-800 dark:text-white/90 lg:mb-6">
            Informações Pessoais
          </h4>

          <div class="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-7 2xl:gap-x-32">
            <div>
              <p class="mb-2 text-xs leading-normal text-gray-500 dark:text-gray-400">Primeiro Nome</p>
              <p class="text-sm font-medium text-gray-800 dark:text-white/90">{{ firstName || 'Não informado' }}</p>
            </div>

            <div>
              <p class="mb-2 text-xs leading-normal text-gray-500 dark:text-gray-400">Sobrenome</p>
              <p class="text-sm font-medium text-gray-800 dark:text-white/90">{{ lastName || 'Não informado' }}</p>
            </div>

            <div>
              <p class="mb-2 text-xs leading-normal text-gray-500 dark:text-gray-400">
                Endereço de Email
              </p>
              <p class="text-sm font-medium text-gray-800 dark:text-white/90">
                {{ profile.email || 'Não informado' }}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { useProfile } from '@/composables/useProfile'

const { profile, firstName, lastName, loading, fetchProfile } = useProfile()

const handleProfileUpdate = () => {
  void fetchProfile()
}

onMounted(() => {
  void fetchProfile()
  window.addEventListener('profile-updated', handleProfileUpdate)
})

onUnmounted(() => {
  window.removeEventListener('profile-updated', handleProfileUpdate)
})
</script>
