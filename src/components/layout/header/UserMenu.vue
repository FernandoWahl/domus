<template>
  <!-- Sem "relative" aqui: o dropdown se ancora no rodapé da sidebar (pai relative). -->
  <div :class="compact ? '' : 'min-w-0 flex-1'" ref="dropdownRef">
    <button
      class="flex h-11 min-w-0 items-center gap-2.5 rounded-lg text-gray-700 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5"
      :class="compact ? 'w-11 justify-center' : 'w-full px-1.5'"
      :aria-label="compact ? `Conta de ${firstName}` : undefined"
      @click.prevent="toggleDropdown"
    >
      <UserAvatar
        :email="user?.email"
        :name="user?.user_metadata?.full_name"
        :size="32"
      />

      <span v-if="!compact" class="min-w-0 flex-1 truncate text-left font-medium text-theme-sm">
        {{ firstName }}
      </span>
    </button>

    <!-- Dropdown Start -->
    <div
      v-if="dropdownOpen"
      class="absolute bottom-full left-0 z-50 mb-3 flex w-[260px] flex-col rounded-2xl border border-gray-200 bg-white p-3 shadow-theme-lg dark:border-gray-800 dark:bg-gray-900"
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
            @click="closeAll"
            class="flex items-center gap-3 px-3 py-2 font-medium text-gray-700 rounded-lg group text-theme-sm hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-gray-300"
          >
            <component
              :is="item.icon"
              class="text-gray-500 group-hover:text-gray-700 dark:group-hover:text-gray-300"
            />
            {{ item.text }}
          </router-link>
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
      <!-- Versão do build (package.json + hash do commit, injetados em build
           time via vite.config.ts) — confirma se um deploy atualizou de verdade. -->
      <span class="px-3 pt-2 text-right text-[11px] tabular-nums text-gray-400 select-all dark:text-gray-500">
        v{{ appVersion }} · {{ appCommit }}
      </span>
    </div>
    <!-- Dropdown End -->
  </div>
</template>

<script setup lang="ts">
import { UserCircleIcon, LogoutIcon, HomeIcon } from '@/icons'
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useAuth } from '@/composables/useAuth'
import { useSidebar } from '@/composables/useSidebar'
import { useInstallPrompt } from '@/composables/useInstallPrompt'
import UserAvatar from '@/components/common/UserAvatar.vue'

defineProps<{ compact?: boolean }>()

const router = useRouter()
const appVersion = __APP_VERSION__
const appCommit = __APP_COMMIT__
const { user, signOut } = useAuth()
const { isMobileOpen } = useSidebar()
const { canInstall, promptInstall } = useInstallPrompt()

const handleInstall = async () => {
  await promptInstall()
  closeDropdown()
}

const dropdownOpen = ref(false)
const dropdownRef = ref<HTMLElement | null>(null)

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
}

// O menu vive dentro da gaveta lateral no mobile: ao navegar, fecha os dois.
const closeAll = () => {
  dropdownOpen.value = false
  isMobileOpen.value = false
}

const closeDropdown = () => {
  dropdownOpen.value = false
}

const handleSignOut = async () => {
  try {
    await signOut()
    void router.push('/signin')
  } catch (error: any) {
    console.error('Erro ao fazer logout:', error)
    if (error?.code === 'session_not_found' || error?.status === 403) {
      localStorage.clear()
      void router.push('/signin')
    }
  }
  closeAll()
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
