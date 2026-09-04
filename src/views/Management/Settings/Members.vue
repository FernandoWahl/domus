<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />
    <div
      class="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/[0.03] lg:p-6"
    >
      <div class="mb-6 flex items-center justify-between">
        <div>
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Gerencie os membros do espaço "{{ currentWorkspace?.name }}"
          </p>
        </div>
      </div>

      <!-- Filtros -->
      <div class="mb-6 flex bg-gray-100 dark:bg-gray-700 rounded-lg p-1 w-fit">
        <button
          @click="roleFilter = 'all'"
          :class="[
            'px-4 py-2 rounded-lg transition-colors text-sm flex items-center gap-2',
            roleFilter === 'all'
              ? 'bg-white dark:bg-gray-600 text-brand-600 dark:text-brand-400 shadow'
              : 'text-gray-600 dark:text-gray-400'
          ]"
        >
          <VIcon name="fa-user-alt" class="w-4 h-4" />
          Todos ({{ members.length }})
        </button>
        <button
          @click="roleFilter = 'admin'"
          :class="[
            'px-4 py-2 rounded-lg transition-colors text-sm flex items-center gap-2',
            roleFilter === 'admin'
              ? 'bg-white dark:bg-gray-600 text-brand-600 dark:text-brand-400 shadow'
              : 'text-gray-600 dark:text-gray-400'
          ]"
        >
          <VIcon name="fa-user-lock" class="w-4 h-4" />
          Admins ({{ filteredMembers.filter(m => m.role === 'admin' || m.role === 'owner').length }})
        </button>
        <button
          @click="roleFilter = 'member'"
          :class="[
            'px-4 py-2 rounded-lg transition-colors text-sm flex items-center gap-2',
            roleFilter === 'member'
              ? 'bg-white dark:bg-gray-600 text-brand-600 dark:text-brand-400 shadow'
              : 'text-gray-600 dark:text-gray-400'
          ]"
        >
          <VIcon name="fa-user-friends" class="w-4 h-4" />
          Membros ({{ filteredMembers.filter(m => m.role === 'member' || m.role === 'viewer').length }})
        </button>
      </div>

      <div v-if="loading" class="flex items-center justify-center py-12">
        <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-500"></div>
      </div>

      <div v-else-if="filteredMembers.length === 0" class="text-center py-12">
        <svg class="w-12 h-12 text-gray-400 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
        </svg>
        <h3 class="text-lg font-medium text-gray-900 dark:text-white mb-2">
          {{ roleFilter === 'all' ? 'Nenhum membro encontrado' : `Nenhum ${roleFilter === 'admin' ? 'administrador' : 'membro'} encontrado` }}
        </h3>
        <p class="text-gray-500 dark:text-gray-400">
          {{ roleFilter === 'all' ? 'Convide pessoas para colaborar neste workspace.' : `Não há ${roleFilter === 'admin' ? 'administradores' : 'membros'} neste workspace.` }}
        </p>
      </div>

      <div v-else class="space-y-4">
        <div
          v-for="member in filteredMembers"
          :key="member.id"
          class="flex items-center justify-between p-4 bg-gray-50 rounded-lg dark:bg-gray-800/50"
        >
          <div class="flex items-center gap-4">
            <div class="w-10 h-10 rounded-full overflow-hidden border border-gray-200 dark:border-gray-700">
              <img 
                :src="getGravatarUrl(member.profile?.email)" 
                :alt="member.profile?.full_name || 'Usuário'"
                class="w-full h-full object-cover"
              />
            </div>
            <div>
              <div class="flex items-center gap-2">
                <h4 class="font-medium text-gray-900 dark:text-white">
                  {{ member.profile?.full_name || 'Nome não informado' }}
                </h4>
                <span
                  class="px-2 py-1 text-xs font-medium rounded-full"
                  :class="{
                    'text-purple-700 bg-purple-100 dark:text-purple-400 dark:bg-purple-900/20': member.role === 'owner',
                    'text-blue-700 bg-blue-100 dark:text-blue-400 dark:bg-blue-900/20': member.role === 'admin',
                    'text-green-700 bg-green-100 dark:text-green-400 dark:bg-green-900/20': member.role === 'member',
                    'text-gray-700 bg-gray-100 dark:text-gray-400 dark:bg-gray-900/20': member.role === 'viewer'
                  }"
                >
                  {{ translateRole(member.role) }}
                </span>
              </div>
              <p class="text-sm text-gray-500 dark:text-gray-400">
                {{ member.profile?.email }}
              </p>
            </div>
          </div>
          
          <div class="flex items-center gap-3">
            <div class="text-xs text-gray-500 dark:text-gray-400">
              <p>Membro desde {{ formatDate(member.joined_at) }}</p>
            </div>
            
            <div class="flex items-center gap-1 min-w-[120px] justify-end">
              <button
                v-if="member.role !== 'owner' && currentUserRole === 'owner'"
                @click="openRoleModal(member)"
                class="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                title="Alterar função"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
              </button>
              
              <button
                v-if="member.role !== 'owner' && member.user_id !== user?.id && (currentUserRole === 'owner' || currentUserRole === 'admin')"
                @click="confirmRemove(member)"
                class="p-2 text-red-400 hover:text-red-600 dark:hover:text-red-300"
                title="Remover membro"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal de Convite -->
    <div v-if="isInviteModalOpen" class="fixed inset-0 flex items-center justify-center p-4 z-50" style="background-color: rgba(0, 0, 0, 0.45)">
      <div class="bg-white dark:bg-gray-800 rounded-lg shadow-xl w-full max-w-md max-h-[90vh] overflow-hidden flex flex-col">
        <div class="flex items-center justify-between p-6 border-b border-gray-200 dark:border-gray-700">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white">
            Convidar Membro
          </h3>
          <button
            @click="closeInviteModal"
            class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          >
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div class="p-6 overflow-y-auto">
          <p class="mb-4 text-sm text-gray-500 dark:text-gray-400">
            Convide uma pessoa para colaborar neste espaço
          </p>
          <form @submit.prevent="inviteMember" class="space-y-4">
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Email *
              </label>
              <input
                v-model="inviteForm.email"
                type="email"
                required
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                placeholder="usuario@exemplo.com"
              />
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Função *
              </label>
              <select
                v-model="inviteForm.role"
                required
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              >
                <option value="viewer">Visualizador</option>
                <option value="member">Membro</option>
                <option v-if="currentUserRole === 'owner'" value="admin">Administrador</option>
              </select>
              <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
                {{ getRoleDescription(inviteForm.role) }}
              </p>
            </div>

            <div class="flex gap-3 pt-4">
              <button
                type="button"
                @click="closeInviteModal"
                class="flex-1 px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600"
              >
                Cancelar
              </button>
              <button
                type="submit"
                :disabled="inviteLoading"
                class="flex-1 px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                <div v-if="inviteLoading" class="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                {{ inviteLoading ? 'Convidando...' : 'Enviar Convite' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>

    <!-- Modal de Alteração de Função -->
    <div v-if="isRoleModalOpen" class="fixed inset-0 flex items-center justify-center p-4 z-50" style="background-color: rgba(0, 0, 0, 0.45)">
      <div class="bg-white dark:bg-gray-800 rounded-lg shadow-xl w-full max-w-md">
        <div class="flex items-center justify-between p-6 border-b border-gray-200 dark:border-gray-700">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white">
            Alterar Função
          </h3>
          <button
            @click="closeRoleModal"
            class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          >
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div class="p-6">
          <p class="mb-4 text-sm text-gray-500 dark:text-gray-400">
            Altere a função de {{ editingMember?.profile?.full_name || editingMember?.profile?.email }}
          </p>
          <form @submit.prevent="updateMemberRole" class="space-y-4">
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Nova Função
              </label>
              <select
                v-model="roleForm.role"
                required
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              >
                <option value="viewer">Visualizador</option>
                <option value="member">Membro</option>
                <option v-if="currentUserRole === 'owner'" value="admin">Administrador</option>
              </select>
              <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
                {{ getRoleDescription(roleForm.role) }}
              </p>
            </div>

            <div class="flex gap-3 pt-4">
              <button
                type="button"
                @click="closeRoleModal"
                class="flex-1 px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600"
              >
                Cancelar
              </button>
              <button
                type="submit"
                :disabled="roleLoading"
                class="flex-1 px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                <div v-if="roleLoading" class="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                {{ roleLoading ? 'Salvando...' : 'Salvar' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>

    <!-- Modal de Confirmação de Remoção -->
    <div v-if="isRemoveModalOpen" class="fixed inset-0 flex items-center justify-center p-4 z-50" style="background-color: rgba(0, 0, 0, 0.45)">
      <div class="bg-white dark:bg-gray-800 rounded-lg shadow-xl w-full max-w-md">
        <div class="flex items-center justify-between p-6 border-b border-gray-200 dark:border-gray-700">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white">
            Remover Membro
          </h3>
          <button
            @click="closeRemoveModal"
            class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          >
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div class="p-6">
          <div class="flex items-center gap-3 mb-4">
            <div class="w-12 h-12 rounded-full bg-red-100 dark:bg-red-900/20 flex items-center justify-center">
              <svg class="w-6 h-6 text-red-600 dark:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z" />
              </svg>
            </div>
            <div>
              <h4 class="text-lg font-medium text-gray-900 dark:text-white">
                Confirmar Remoção
              </h4>
              <p class="text-sm text-gray-500 dark:text-gray-400">
                Esta ação não pode ser desfeita.
              </p>
            </div>
          </div>
          
          <p class="mb-6 text-sm text-gray-600 dark:text-gray-300">
            Tem certeza que deseja remover <strong>{{ memberToRemove?.profile?.full_name || memberToRemove?.profile?.email }}</strong> deste workspace?
          </p>

          <div class="flex gap-3">
            <button
              type="button"
              @click="closeRemoveModal"
              class="flex-1 px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600"
            >
              Cancelar
            </button>
            <button
              @click="removeMember"
              :disabled="removeLoading"
              class="flex-1 px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              <div v-if="removeLoading" class="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
              {{ removeLoading ? 'Removendo...' : 'Remover' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal de Banimento -->
    <div v-if="isBanModalOpen" class="fixed inset-0 flex items-center justify-center p-4 z-50" style="background-color: rgba(0, 0, 0, 0.45)">
      <div class="bg-white dark:bg-gray-800 rounded-lg shadow-xl w-full max-w-md">
        <div class="flex items-center justify-between p-6 border-b border-gray-200 dark:border-gray-700">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white">
            Banir Usuário
          </h3>
          <button
            @click="closeBanModal"
            class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          >
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div class="p-6">
          <p class="mb-4 text-sm text-gray-500 dark:text-gray-400">
            Banir temporariamente {{ memberToBan?.profile?.full_name || memberToBan?.profile?.email }}
          </p>
          <form @submit.prevent="banMember" class="space-y-4">
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Duração (horas)
              </label>
              <input
                v-model="banHours"
                type="number"
                min="1"
                max="8760"
                required
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                placeholder="24"
              />
              <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
                Máximo: 8760 horas (1 ano)
              </p>
            </div>

            <div class="flex gap-3 pt-4">
              <button
                type="button"
                @click="closeBanModal"
                class="flex-1 px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600"
              >
                Cancelar
              </button>
              <button
                type="submit"
                :disabled="banLoading"
                class="flex-1 px-4 py-2 text-sm font-medium text-white bg-orange-600 rounded-lg hover:bg-orange-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                <div v-if="banLoading" class="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                {{ banLoading ? 'Banindo...' : 'Banir' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>

    <!-- Modal de Confirmação para Sair do Workspace -->
    <div v-if="isLeaveModalOpen" class="fixed inset-0 flex items-center justify-center p-4 z-50" style="background-color: rgba(0, 0, 0, 0.45)">
      <div class="bg-white dark:bg-gray-800 rounded-lg shadow-xl w-full max-w-md">
        <div class="flex items-center justify-between p-6 border-b border-gray-200 dark:border-gray-700">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white">
            Sair do Espaço
          </h3>
          <button
            @click="closeLeaveModal"
            class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          >
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div class="p-6">
          <div class="flex items-center gap-3 mb-4">
            <div class="w-12 h-12 rounded-full bg-red-100 dark:bg-red-900/20 flex items-center justify-center">
              <svg class="w-6 h-6 text-red-600 dark:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z" />
              </svg>
            </div>
            <div>
              <h4 class="text-lg font-medium text-gray-900 dark:text-white">
                Confirmar Saída
              </h4>
              <p class="text-sm text-gray-500 dark:text-gray-400">
                Esta ação não pode ser desfeita.
              </p>
            </div>
          </div>
          
          <p class="mb-6 text-sm text-gray-600 dark:text-gray-300">
            Tem certeza que deseja sair do espaço <strong>"{{ currentWorkspace?.name }}"</strong>? Você perderá acesso a todos os dados e precisará ser convidado novamente para retornar.
          </p>

          <div class="flex gap-3">
            <button
              type="button"
              @click="closeLeaveModal"
              class="flex-1 px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600"
            >
              Cancelar
            </button>
            <button
              @click="leaveWorkspace"
              :disabled="leaveLoading"
              class="flex-1 px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              <div v-if="leaveLoading" class="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
              {{ leaveLoading ? 'Saindo...' : 'Sair do Espaço' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </AdminLayout>

  <!-- Floating Action Buttons -->
  <div class="fixed bottom-6 right-6 flex flex-col gap-3 z-50">
    <!-- Botão Convidar (para owners/admins) -->
    <button
      v-if="currentUserRole === 'owner' || currentUserRole === 'admin'"
      @click="openInviteModal"
      class="w-14 h-14 bg-brand-500 hover:bg-brand-600 text-white rounded-full shadow-lg hover:shadow-xl transition-all duration-200 flex items-center justify-center group"
      title="Convidar Membro"
    >
      <svg class="w-6 h-6 transition-transform group-hover:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
      </svg>
    </button>
    
    <!-- Botão Sair (para members/viewers) -->
    <button
      v-if="currentUserRole === 'member' || currentUserRole === 'viewer'"
      @click="confirmLeaveWorkspace"
      class="w-14 h-14 bg-red-500 hover:bg-red-600 text-white rounded-full shadow-lg hover:shadow-xl transition-all duration-200 flex items-center justify-center group"
      title="Sair do Espaço"
    >
      <svg class="w-6 h-6 transition-transform group-hover:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
      </svg>
    </button>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, computed } from "vue";
import { useRouter } from 'vue-router';
import AdminLayout from "@/components/layout/AdminLayout.vue";
import PageBreadcrumb from "@/components/common/PageBreadcrumb.vue";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/composables/useAuth";
import { useWorkspaceStore } from "@/stores/workspace";
import { useToast } from "@/composables/useToast";
import { storeToRefs } from 'pinia';
import md5 from 'md5';

const currentPageTitle = ref("Membros");
const { user } = useAuth();
const { success, error, warning } = useToast();
const router = useRouter();
const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);

const loading = ref(false);
const members = ref([]);
const currentUserRole = ref('');

// Estados dos modais
const isInviteModalOpen = ref(false);
const isRoleModalOpen = ref(false);
const isRemoveModalOpen = ref(false);
const isLeaveModalOpen = ref(false);
const isBanModalOpen = ref(false);

// Filtro de membros
const roleFilter = ref('all');

// Estados de loading
const inviteLoading = ref(false);
const roleLoading = ref(false);
const removeLoading = ref(false);
const leaveLoading = ref(false);
const banLoading = ref(false);

// Formulários
const inviteForm = ref({
  email: '',
  role: 'viewer'
});

const roleForm = ref({
  role: 'viewer'
});

// Membros sendo editados/removidos
const editingMember = ref(null);
const memberToRemove = ref(null);
const memberToBan = ref(null);
const banHours = ref('24');

// Computed para membros filtrados
const filteredMembers = computed(() => {
  if (roleFilter.value === 'all') {
    return members.value;
  } else if (roleFilter.value === 'admin') {
    return members.value.filter(m => m.role === 'admin' || m.role === 'owner');
  } else if (roleFilter.value === 'member') {
    return members.value.filter(m => m.role === 'member' || m.role === 'viewer');
  }
  return members.value;
});

const fetchMembers = async () => {
  if (!currentWorkspace.value) return;

  loading.value = true;
  try {
    // BUG CONHECIDO CORRIGIDO: antes fazia um SELECT direto em
    // workspace_members pra montar a lista — mas a RLS dessa tabela só
    // deixa cada usuário ver a PRÓPRIA linha, então a lista nunca mostrava
    // ninguém além de quem tava logado. A action 'list' da edge function
    // (roda com service_role) agora é a ÚNICA fonte da lista de membros,
    // já incluindo role/joined_at.
    const { data: { session } } = await supabase.auth.getSession();

    const response = await fetch(`${supabase.supabaseUrl}/functions/v1/manage-members`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session?.access_token}`
      },
      body: JSON.stringify({
        action: 'list',
        workspace_id: currentWorkspace.value.id
      })
    });

    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Erro ao carregar membros');

    const authUsers = result.users || [];
    const userIds = authUsers.map(u => u.id);

    // profiles agora é legível pra quem compartilha workspace com o dono do
    // perfil (fix de segurança de 04/09) — dá pra buscar direto pelo client.
    const { data: profiles } = userIds.length
      ? await supabase.from('profiles').select('id, email, full_name').in('id', userIds)
      : { data: [] };

    members.value = authUsers.map(authUser => ({
      id: authUser.membership_id,
      user_id: authUser.id,
      role: authUser.role,
      joined_at: authUser.joined_at,
      profile: profiles?.find(p => p.id === authUser.id) || { email: authUser.email, full_name: null },
      auth_data: authUser
    }));

    // Encontrar role do usuário atual
    const currentMember = members.value.find(m => m.user_id === user.value?.id);
    currentUserRole.value = currentMember?.role || '';
  } catch (err) {
    console.error('Erro ao buscar membros:', err);
    error('Erro ao carregar membros');
  } finally {
    loading.value = false;
  }
};

const getGravatarUrl = (email: string) => {
  if (!email) return '/images/user/owner.jpg';
  const hash = md5(email.toLowerCase().trim());
  return `https://www.gravatar.com/avatar/${hash}?d=identicon&s=40`;
};

const translateRole = (role: string) => {
  const translations = {
    'owner': 'Proprietário',
    'admin': 'Administrador',
    'member': 'Membro',
    'viewer': 'Visualizador'
  };
  return translations[role] || role;
};

const getRoleDescription = (role: string) => {
  const descriptions = {
    'viewer': 'Pode apenas visualizar dados',
    'member': 'Pode visualizar e editar dados',
    'admin': 'Pode gerenciar membros e configurações'
  };
  return descriptions[role] || '';
};

const isBanned = (member: any) => {
  return member.auth_data?.banned_until && new Date(member.auth_data.banned_until) > new Date();
};

const formatDate = (dateString: string) => {
  if (!dateString) return 'Data não disponível';
  try {
    return new Date(dateString).toLocaleDateString('pt-BR');
  } catch {
    return 'Data inválida';
  }
};

// Funções dos modais
const openInviteModal = () => {
  inviteForm.value = {
    email: '',
    role: 'viewer'
  };
  isInviteModalOpen.value = true;
};

const closeInviteModal = () => {
  isInviteModalOpen.value = false;
  inviteForm.value = {
    email: '',
    role: 'viewer'
  };
};

const openRoleModal = (member: any) => {
  editingMember.value = member;
  roleForm.value.role = member.role;
  isRoleModalOpen.value = true;
};

const closeRoleModal = () => {
  isRoleModalOpen.value = false;
  editingMember.value = null;
  roleForm.value.role = 'viewer';
};

const confirmRemove = (member: any) => {
  memberToRemove.value = member;
  isRemoveModalOpen.value = true;
};

const closeRemoveModal = () => {
  isRemoveModalOpen.value = false;
  memberToRemove.value = null;
};

const confirmLeaveWorkspace = () => {
  isLeaveModalOpen.value = true;
};

const closeLeaveModal = () => {
  isLeaveModalOpen.value = false;
};

const openBanModal = (member: any) => {
  memberToBan.value = member;
  banHours.value = '24';
  isBanModalOpen.value = true;
};

const closeBanModal = () => {
  isBanModalOpen.value = false;
  memberToBan.value = null;
  banHours.value = '24';
};

// Funções de ação
const inviteMember = async () => {
  if (!inviteForm.value.email) {
    warning('Email é obrigatório');
    return;
  }

  inviteLoading.value = true;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    
    const response = await fetch(`${supabase.supabaseUrl}/functions/v1/manage-members`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session?.access_token}`
      },
      body: JSON.stringify({
        action: 'invite',
        workspace_id: currentWorkspace.value.id,
        email: inviteForm.value.email,
        role: inviteForm.value.role
      })
    });

    const result = await response.json();

    if (!response.ok) {
      warning(result.error);
      return;
    }

    success(result.message);
    closeInviteModal();
    fetchMembers();
  } catch (err) {
    console.error('Erro ao enviar convite:', err);
    error('Erro ao enviar convite');
  } finally {
    inviteLoading.value = false;
  }
};

const updateMemberRole = async () => {
  if (!editingMember.value) return;

  roleLoading.value = true;
  try {
    // BUG CONHECIDO CORRIGIDO: UPDATE direto em workspace_members pelo
    // client sempre falhava — RLS de UPDATE nessa tabela exige service_role.
    // O PATCH retornava 204 (RLS filtra silenciosamente, 0 linhas afetadas)
    // mas a role nunca mudava de fato. Fix: action 'update_role' nova na
    // edge function manage-members (roda com service_role, checagem de
    // permissão owner/admin já existente lá).
    const { data: { session } } = await supabase.auth.getSession();

    const response = await fetch(`${supabase.supabaseUrl}/functions/v1/manage-members`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session?.access_token}`
      },
      body: JSON.stringify({
        action: 'update_role',
        workspace_id: currentWorkspace.value.id,
        user_id: editingMember.value.user_id,
        role: roleForm.value.role
      })
    });

    const result = await response.json();
    if (!response.ok) {
      warning(result.error);
      return;
    }

    success(result.message);
    closeRoleModal();
    fetchMembers();
  } catch (err) {
    console.error('Erro ao alterar função:', err);
    error('Erro ao alterar função');
  } finally {
    roleLoading.value = false;
  }
};

const removeMember = async () => {
  if (!memberToRemove.value) return;

  removeLoading.value = true;
  try {
    // BUG CONHECIDO CORRIGIDO (mesma classe de updateMemberRole): DELETE
    // direto em workspace_members pelo client sempre falhava — RLS de
    // DELETE nessa tabela também exige service_role. leaveWorkspace() já
    // usava a action 'remove' da edge function corretamente; este botão
    // (remover OUTRO membro) fazia delete direto e nunca funcionava.
    const { data: { session } } = await supabase.auth.getSession();

    const response = await fetch(`${supabase.supabaseUrl}/functions/v1/manage-members`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session?.access_token}`
      },
      body: JSON.stringify({
        action: 'remove',
        workspace_id: currentWorkspace.value.id,
        user_id: memberToRemove.value.user_id
      })
    });

    const result = await response.json();
    if (!response.ok) {
      warning(result.error);
      return;
    }

    success('Membro removido com sucesso');
    closeRemoveModal();
    fetchMembers();
  } catch (err) {
    console.error('Erro ao remover membro:', err);
    error('Erro ao remover membro');
  } finally {
    removeLoading.value = false;
  }
};

const leaveWorkspace = async () => {
  leaveLoading.value = true;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    
    const response = await fetch(`${supabase.supabaseUrl}/functions/v1/manage-members`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session?.access_token}`
      },
      body: JSON.stringify({
        action: 'remove',
        workspace_id: currentWorkspace.value.id,
        user_id: user.value.id
      })
    });

    const result = await response.json();

    if (!response.ok) {
      warning(result.error);
      return;
    }

    success('Você saiu do workspace com sucesso');
    closeLeaveModal();
    
    // Redirecionar para seleção de workspace
    router.push('/settings/my-spaces');
  } catch (err) {
    console.error('Erro ao sair do workspace:', err);
    error('Erro ao sair do workspace');
  } finally {
    leaveLoading.value = false;
  }
};

const banMember = async () => {
  if (!memberToBan.value) return;

  const hours = parseInt(banHours.value);
  if (!hours || hours <= 0) {
    warning('Digite um número válido de horas');
    return;
  }

  banLoading.value = true;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    
    const response = await fetch(`${supabase.supabaseUrl}/functions/v1/manage-members`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session?.access_token}`
      },
      body: JSON.stringify({
        action: 'ban',
        workspace_id: currentWorkspace.value.id,
        user_id: memberToBan.value.user_id,
        hours
      })
    });

    const result = await response.json();

    if (!response.ok) {
      warning(result.error);
      return;
    }

    success(result.message);
    closeBanModal();
    fetchMembers();
  } catch (err) {
    console.error('Erro ao banir membro:', err);
    error('Erro ao banir membro');
  } finally {
    banLoading.value = false;
  }
};

const unbanMember = async (member: any) => {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    
    const response = await fetch(`${supabase.supabaseUrl}/functions/v1/manage-members`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session?.access_token}`
      },
      body: JSON.stringify({
        action: 'unban',
        workspace_id: currentWorkspace.value.id,
        user_id: member.user_id
      })
    });

    const result = await response.json();

    if (!response.ok) {
      warning(result.error);
      return;
    }

    success(result.message);
    fetchMembers();
  } catch (err) {
    console.error('Erro ao desbanir membro:', err);
    error('Erro ao desbanir membro');
  }
};

onMounted(() => {
  if (currentWorkspace.value) {
    fetchMembers();
  }
  
  // Verificar se veio de um convite
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('invite') === 'true') {
    // Mostrar mensagem de boas-vindas ou configuração obrigatória
    success('Bem-vindo! Configure os membros do workspace para começar.');
  }
});
</script>
