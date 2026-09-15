<template>
  <div class="relative" ref="dropdownRef">
    <button
      class="flex h-11 items-center gap-2 rounded-lg border border-gray-200 bg-transparent px-2.5 text-gray-700 transition-colors hover:bg-gray-50 dark:border-gray-800 dark:bg-white/[0.03] dark:text-gray-400 dark:hover:bg-white/[0.05]"
      @click.prevent="toggleDropdown"
    >
      <UserAvatar
        :email="user?.email"
        :name="user?.user_metadata?.full_name"
        :size="32"
      />

      <span class="hidden font-medium text-theme-sm sm:block">
        {{ firstName }}
      </span>

      <ChevronDownIcon :class="{ 'rotate-180': dropdownOpen }" />
    </button>

    <!-- Dropdown Start -->
    <div
      v-if="dropdownOpen"
      class="absolute right-0 mt-[17px] flex w-[260px] flex-col rounded-2xl border border-gray-200 bg-white p-3 shadow-theme-lg dark:border-gray-800 dark:bg-gray-900"
    >
      <div class="flex items-center gap-3 pb-3 mb-3 border-b border-gray-100 dark:border-gray-800">
        <UserAvatar
          :email="user?.email"
          :name="user?.user_metadata?.full_name"
          :size="44"
        />
        <div class="min-w-0">
          <span class="block truncate font-medium text-gray-800 text-theme-sm dark:text-white/90">
            {{ user?.user_metadata?.full_name || 'Usuário' }}
          </span>
          <span class="mt-0.5 block truncate text-theme-xs text-gray-500 dark:text-gray-400">
            {{ user?.email }}
          </span>
        </div>
      </div>

      <ul class="flex flex-col gap-1 pb-3 mb-3 border-b border-gray-100 dark:border-gray-800">
        <li v-for="item in menuItems" :key="item.href">
          <router-link
            :to="item.href"
            class="flex items-center gap-3 px-3 py-2 font-medium text-gray-700 rounded-lg group text-theme-sm hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-gray-300"
          >
            <component
              :is="item.icon"
              class="text-gray-500 group-hover:text-gray-700 dark:group-hover:text-gray-300"
            />
            {{ item.text }}
          </router-link>
        </li>
        <li class="lg:hidden">
          <button
            @click="handleToggleBalances"
            class="flex w-full items-center gap-3 px-3 py-2 font-medium text-gray-700 rounded-lg group text-theme-sm hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-gray-300"
          >
            <VIcon
              :name="showBalances ? 'fa-eye' : 'fa-eye-slash'"
              class="text-gray-500 group-hover:text-gray-700 dark:group-hover:text-gray-300"
            />
            {{ showBalances ? 'Ocultar saldos' : 'Exibir saldos' }}
          </button>
        </li>
        <li v-if="canInstall">
          <button
            @click="handleInstall"
            class="flex w-full items-center gap-3 px-3 py-2 font-medium text-gray-700 rounded-lg group text-theme-sm hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-gray-300"
          >
            <VIcon
              name="fa-download"
              class="text-gray-500 group-hover:text-gray-700 dark:group-hover:text-gray-300"
            />
            Instalar app
          </button>
        </li>
      </ul>
      <button
        @click="handleSignOut"
        class="flex items-center gap-3 px-3 py-2 font-medium text-gray-700 rounded-lg group text-theme-sm hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-gray-300"
      >
        <LogoutIcon
          class="text-gray-500 group-hover:text-gray-700 dark:group-hover:text-gray-300"
        />
        Sair
      </button>
    </div>
    <!-- Dropdown End -->
  </div>
</template>

<script setup lang="ts">
import { UserCircleIcon, ChevronDownIcon, LogoutIcon, HomeIcon } from '@/icons'
import { ref, onMounted, onUnmounted, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuth } from '@/composables/useAuth'
import { useSidebar } from '@/composables/useSidebar'
import { useBalanceVisibility } from '@/composables/useBalanceVisibility'
import { useInstallPrompt } from '@/composables/useInstallPrompt'
import UserAvatar from '@/components/common/UserAvatar.vue'

const router = useRouter()
const { user, signOut } = useAuth()
const { isMobileOpen } = useSidebar()
const { showBalances, toggleBalanceVisibility } = useBalanceVisibility()
const { canInstall, promptInstall } = useInstallPrompt()

const handleInstall = async () => {
  await promptInstall()
  closeDropdown()
}

const handleToggleBalances = () => {
  if (!user.value) return
  toggleBalanceVisibility(user.value.id)
}

const dropdownOpen = ref(false)
const dropdownRef = ref<HTMLElement | null>(null)

// Exclusão mútua com o menu lateral (mobile): abrir um fecha o outro.
watch(isMobileOpen, (open) => {
  if (open) dropdownOpen.value = false
})

const firstName = computed(() => {
  const fullName = user.value?.user_metadata?.full_name
  return fullName ? fullName.split(' ')[0] : 'Usuário'
})

const menuItems = [
  { href: '/settings/user-profile', icon: UserCircleIcon, text: 'Editar perfil' },
  { href: '/settings/my-spaces', icon: HomeIcon, text: 'Meus Espaços' },
]

const toggleDropdown = () => {
  dropdownOpen.value = !dropdownOpen.value
  if (dropdownOpen.value) isMobileOpen.value = false
}

const closeDropdown = () => {
  dropdownOpen.value = false
}

const handleSignOut = async () => {
  try {
    await signOut()
    router.push('/signin')
  } catch (error: any) {
    console.error('Erro ao fazer logout:', error)
    if (error?.code === 'session_not_found' || error?.status === 403) {
      localStorage.clear()
      router.push('/signin')
    }
  }
  closeDropdown()
}

const handleClickOutside = (event: Event) => {
  if (dropdownRef.value && !dropdownRef.value.contains(event.target as Node)) {
    closeDropdown()
  }
}

onMounted(() => {
  document.addEventListener('click', handleClickOutside)
})

onUnmounted(() => {
  document.removeEventListener('click', handleClickOutside)
})
</script>
