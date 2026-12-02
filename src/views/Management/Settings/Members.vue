<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle">
      <template #actions>
        <PageAddButton
          v-if="currentUserRole === 'owner' || currentUserRole === 'admin'"
          label="Convidar membro"
          @click="router.push('/settings/members/invite')"
        />
        <button
          v-if="currentUserRole === 'admin' || currentUserRole === 'member' || currentUserRole === 'viewer'"
          type="button"
          class="flex h-10 items-center rounded-lg border border-red-500/40 px-3.5 text-sm font-semibold text-red-600 transition-colors hover:bg-red-500/10 dark:text-red-400 max-sm:h-11"
          @click="confirmLeaveWorkspace"
        >
          Sair do espaço
        </button>
      </template>
    </PageBreadcrumb>
    <PageCard bare>
      <div class="mb-6 flex items-center justify-between">
        <div>
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Gerencie os membros do espaço "{{ currentWorkspace?.name }}"
          </p>
        </div>
      </div>

      <!-- Filtros -->
      <div class="mb-6">
        <FilterPillSelector
          v-model="roleFilter"
          sheet-title="Papel"
          :options="[
            { value: 'all', label: 'Todos', count: members.length },
            { value: 'admin', label: 'Admins', count: filteredMembers.filter(m => m.role === 'admin' || m.role === 'owner').length },
            { value: 'member', label: 'Membros', count: filteredMembers.filter(m => m.role === 'member' || m.role === 'viewer').length },
          ]"
        />
      </div>

      <LoadingSpinner v-if="loading" />

      <EmptyState
        v-else-if="filteredMembers.length === 0"
        :title="roleFilter === 'all' ? 'Nenhum membro encontrado' : `Nenhum ${roleFilter === 'admin' ? 'administrador' : 'membro'} encontrado`"
        :description="roleFilter === 'all' ? 'Convide pessoas para colaborar neste workspace.' : `Não há ${roleFilter === 'admin' ? 'administradores' : 'membros'} neste workspace.`"
      />

      <div v-else class="space-y-4">
        <div
          v-for="member in filteredMembers"
          :key="member.id"
          class="flex flex-col gap-3 p-4 bg-gray-50 rounded-lg dark:bg-gray-800/50 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors sm:flex-row sm:items-center sm:justify-between"
          @click="openDetailModal(member)"
        >
          <div class="flex items-center gap-4 min-w-0 flex-1">
            <UserAvatar
              :email="member.profile?.email"
              :name="member.profile?.full_name"
              :size="40"
            />
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2">
                <h4 class="font-medium text-gray-900 dark:text-white truncate min-w-0">
                  {{ member.profile?.full_name || 'Nome não informado' }}
                </h4>
                <span
                  class="px-2 py-1 text-xs font-medium rounded-full shrink-0"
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
              <p class="text-sm text-gray-500 dark:text-gray-400 truncate min-w-0">
                {{ member.profile?.email }}
              </p>
            </div>
          </div>

          <div class="flex items-center justify-between gap-3 sm:justify-end sm:shrink-0">
            <div class="text-xs text-gray-500 dark:text-gray-400">
              <p>Membro desde {{ formatDate(member.joined_at) }}</p>
            </div>

            <div class="flex items-center gap-1 sm:min-w-[120px] justify-end" @click.stop>
              <IconButton
                v-if="canManage(member)"
                icon="edit"
                title="Alterar função"
                @click="router.push(`/settings/members/${member.id}/role`)"
              />
              <IconButton
                v-if="canManage(member)"
                icon="delete"
                variant="danger"
                title="Remover membro"
                @click="confirmRemove(member)"
              />
            </div>
          </div>
        </div>
      </div>
    </PageCard>

    <!-- Modal de Detalhes do Membro -->
    <BaseModal :show="detailModal.show" size="sm" title="Detalhes do Membro" @close="closeDetailModal" :footer-close="false">
      <div v-if="detailModal.member" class="space-y-4">
        <div class="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-800/50 rounded-xl">
          <UserAvatar
            :email="detailModal.member.profile?.email"
            :name="detailModal.member.profile?.full_name"
            :size="48"
          />
          <div class="flex-1 min-w-0">
            <h3 class="font-semibold text-gray-900 dark:text-white truncate">
              {{ detailModal.member.profile?.full_name || 'Nome não informado' }}
            </h3>
            <span
              class="inline-block mt-0.5 px-2 py-0.5 text-xs font-medium rounded-full"
              :class="{
                'text-purple-700 bg-purple-100 dark:text-purple-400 dark:bg-purple-900/20': detailModal.member.role === 'owner',
                'text-blue-700 bg-blue-100 dark:text-blue-400 dark:bg-blue-900/20': detailModal.member.role === 'admin',
                'text-green-700 bg-green-100 dark:text-green-400 dark:bg-green-900/20': detailModal.member.role === 'member',
                'text-gray-700 bg-gray-100 dark:text-gray-400 dark:bg-gray-900/20': detailModal.member.role === 'viewer'
              }"
            >
              {{ translateRole(detailModal.member.role) }}
            </span>
          </div>
        </div>

        <div class="rounded-xl border border-gray-100 dark:border-gray-800 divide-y divide-gray-100 dark:divide-gray-800">
          <div class="flex justify-between items-center px-3 py-2.5">
            <span class="text-sm text-gray-500 dark:text-gray-400">Email</span>
            <span class="text-sm font-medium text-gray-900 dark:text-white truncate ml-4">{{ detailModal.member.profile?.email }}</span>
          </div>
          <div class="flex justify-between items-center px-3 py-2.5">
            <span class="text-sm text-gray-500 dark:text-gray-400">Membro desde</span>
            <span class="text-sm font-medium text-gray-900 dark:text-white">{{ formatDate(detailModal.member.joined_at) }}</span>
          </div>
        </div>
      </div>

      <template #footer>
        <div class="flex justify-end gap-3">
          <Button
            v-if="canManage(detailModal.member)"
            variant="danger"
            size="sm"
            icon="delete"
            :on-click="() => { const m = detailModal.member; closeDetailModal(); confirmRemove(m); }"
          >
            Remover
          </Button>
          <Button
            v-if="currentUserRole === 'owner' && detailModal.member?.role === 'admin'"
            variant="outline"
            size="sm"
            :on-click="() => { transferTarget = detailModal.member; closeDetailModal(); }"
          >
            Transferir propriedade
          </Button>
          <Button
            v-if="canManage(detailModal.member)"
            variant="primary"
            size="sm"
            icon="edit"
            :on-click="() => { const id = detailModal.member.id; closeDetailModal(); router.push(`/settings/members/${id}/role`); }"
          >
            Alterar função
          </Button>
          <Button variant="outline" size="sm" icon="cancel" :on-click="closeDetailModal">Fechar</Button>
        </div>
      </template>
    </BaseModal>

    <!-- Modal de Convite -->
    <BaseModal :show="isInviteModalOpen" size="sm" title="Convidar Membro" @close="closeInviteModal" :footer-close="false">
        <div class="overflow-y-auto">
          <p class="mb-4 text-sm text-gray-500 dark:text-gray-400">
            Convide uma pessoa para colaborar neste espaço
          </p>
          <form id="invite-member-form" @submit.prevent="inviteMember" class="space-y-4">
            <div>
              <label for="members-email" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Email *
              </label>
              <input id="members-email"
                v-model="inviteForm.email"
                type="email"
                required
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                placeholder="usuario@exemplo.com"
              />
            </div>

            <div>
              <label for="members-funcao" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Função *
              </label>
              <select id="members-funcao"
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

          </form>
        </div>
        <template #footer>
          <div class="flex gap-3">
            <Button type="button" variant="outline" class="flex-1 justify-center" icon="cancel" :on-click="closeInviteModal">Cancelar</Button>
            <Button type="submit" form="invite-member-form" variant="primary" class="flex-1 justify-center" :disabled="inviteLoading">
              {{ inviteLoading ? 'Convidando...' : 'Enviar Convite' }}
            </Button>
          </div>
        </template>
    </BaseModal>

    <!-- Modal de Alteração de Função -->
    <BaseModal :show="isRoleModalOpen" size="sm" title="Alterar Função" @close="closeRoleModal" :footer-close="false">
        <div>
          <p class="mb-4 text-sm text-gray-500 dark:text-gray-400">
            Altere a função de {{ editingMember?.profile?.full_name || editingMember?.profile?.email }}
          </p>
          <form id="update-role-form" @submit.prevent="updateMemberRole" class="space-y-4">
            <div>
              <label for="members-nova-funcao" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Nova Função
              </label>
              <select id="members-nova-funcao"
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

          </form>
        </div>
        <template #footer>
          <div class="flex gap-3">
            <Button type="button" variant="outline" class="flex-1 justify-center" icon="cancel" :on-click="closeRoleModal">Cancelar</Button>
            <Button type="submit" form="update-role-form" variant="primary" class="flex-1 justify-center" icon="save" :disabled="roleLoading">
              {{ roleLoading ? 'Salvando...' : 'Salvar' }}
            </Button>
          </div>
        </template>
    </BaseModal>

    <!-- Modal de Confirmação de Remoção -->
    <ConfirmModal
      :show="isRemoveModalOpen"
      title="Remover Membro"
      :message="`Tem certeza que deseja remover ${memberToRemove?.profile?.full_name || memberToRemove?.profile?.email} deste workspace?`"
      confirm-label="Remover"
      confirming-label="Removendo..."
      :loading="removeLoading"
      @cancel="closeRemoveModal"
      @confirm="removeMember"
    />

    <!-- Modal de Banimento -->
    <BaseModal :show="isBanModalOpen" size="sm" title="Banir Usuário" @close="closeBanModal" :footer-close="false">
        <div>
          <p class="mb-4 text-sm text-gray-500 dark:text-gray-400">
            Banir temporariamente {{ memberToBan?.profile?.full_name || memberToBan?.profile?.email }}
          </p>
          <form id="ban-member-form" @submit.prevent="banMember" class="space-y-4">
            <div>
              <label for="members-duracao-horas" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Duração (horas)
              </label>
              <input id="members-duracao-horas"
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

          </form>
        </div>
        <template #footer>
          <div class="flex gap-3">
            <Button type="button" variant="outline" class="flex-1 justify-center" icon="cancel" :on-click="closeBanModal">Cancelar</Button>
            <button
              type="submit"
              form="ban-member-form"
              :disabled="banLoading"
              class="flex-1 px-4 py-2 text-sm font-medium text-white bg-orange-600 rounded-lg hover:bg-orange-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              <div v-if="banLoading" class="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
              {{ banLoading ? 'Banindo...' : 'Banir' }}
            </button>
          </div>
        </template>
    </BaseModal>

    <!-- Modal de Confirmação para Sair do Workspace -->
    <ConfirmModal
      :show="isLeaveModalOpen"
      title="Sair do Espaço"
      :message="`Tem certeza que deseja sair do espaço &quot;${currentWorkspace?.name}&quot;? Você perderá acesso a todos os dados e precisará ser convidado novamente para retornar.`"
      confirm-label="Sair do Espaço"
      confirming-label="Saindo..."
      :loading="leaveLoading"
      @cancel="closeLeaveModal"
      @confirm="leaveWorkspace"
    />

    <ConfirmModal
      :show="!!transferTarget"
      title="Transferir propriedade?"
      :message="transferTarget ? `${transferTarget.auth_data?.email ?? 'Esse administrador'} passa a ser o proprietário do espaço “${currentWorkspace?.name}” (chave de IA, excluir o espaço). Você vira administrador. Só o novo proprietário pode desfazer.` : ''"
      confirm-label="Transferir"
      confirming-label="Transferindo..."
      :loading="transferLoading"
      @cancel="transferTarget = null"
      @confirm="transferOwnership"
    />
  </AdminLayout>

</template>

<script setup lang="ts">
import { ref, onMounted, computed, watch } from "vue";
import { useRoute, useRouter } from 'vue-router';
import AdminLayout from "@/components/layout/AdminLayout.vue";
import PageBreadcrumb from "@/components/common/PageBreadcrumb.vue";
import PageAddButton from '@/components/common/PageAddButton.vue';
import { supabase, supabaseUrl } from "@/lib/supabase";
import { useAuth } from "@/composables/useAuth";
import { useWorkspaceStore } from "@/stores/workspace";
import { useToast } from "@/composables/useToast";
import { storeToRefs } from 'pinia';
import UserAvatar from '@/components/common/UserAvatar.vue';
import PageCard from '@/components/ui/PageCard.vue';
import FilterPillSelector from '@/components/ui/FilterPillSelector.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import IconButton from '@/components/ui/IconButton.vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import Button from '@/components/ui/Button.vue';

const currentPageTitle = ref("Membros");
const { user } = useAuth();
const { success, error, warning } = useToast();
const router = useRouter();
const route = useRoute();
const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);

const loading = ref(false);
const members = ref<any[]>([]);
const currentUserRole = ref('');

// Estados dos modais
const detailModal = ref<{ show: boolean; member: any }>({ show: false, member: null });
const openDetailModal = (member: any) => { detailModal.value = { show: true, member }; };
const closeDetailModal = () => { detailModal.value.show = false; };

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
const editingMember = ref<any>(null);
const memberToRemove = ref<any>(null);
const memberToBan = ref<any>(null);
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

    const response = await fetch(`${supabaseUrl}/functions/v1/manage-members`, {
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
    const userIds = authUsers.map((u: any) => u.id);

    // profiles agora é legível pra quem compartilha workspace com o dono do
    // perfil (fix de segurança de 04/09) — dá pra buscar direto pelo client.
    const { data: profiles } = userIds.length
      ? await supabase.from('profiles').select('id, email, full_name').in('id', userIds)
      : { data: [] };

    members.value = authUsers.map((authUser: any) => ({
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

const translateRole = (role: string) => {
  const translations: Record<string, string> = {
    'owner': 'Proprietário',
    'admin': 'Administrador',
    'member': 'Membro',
    'viewer': 'Visualizador'
  };
  return translations[role] || role;
};

const getRoleDescription = (role: string) => {
  const descriptions: Record<string, string> = {
    'viewer': 'Vê as finanças e mexe só na casa (compras, estoque, agenda)',
    'member': 'Vê e edita finanças e casa; não mexe em integrações nem membros',
    'admin': 'Tudo do membro + membros (exceto admins) e configurações do espaço'
  };
  return descriptions[role] || '';
};

// Quem gerencia quem (docs/13): dono gerencia todos; admin só membros e
// visualizadores; ninguém mexe no dono nem em si mesmo por aqui.
const canManage = (member: any) =>
  !!member && member.role !== 'owner' && member.user_id !== user.value?.id &&
  (currentUserRole.value === 'owner' || (currentUserRole.value === 'admin' && member.role !== 'admin'));

const transferTarget = ref<any>(null);
const transferLoading = ref(false);
const transferOwnership = async () => {
  if (!transferTarget.value || !currentWorkspace.value) return;
  transferLoading.value = true;
  try {
    const { error: err } = await supabase.rpc('transfer_workspace_ownership', {
      p_workspace_id: currentWorkspace.value.id,
      p_new_owner: transferTarget.value.user_id,
    });
    if (err) throw err;
    success('Propriedade transferida. Agora você é administrador deste espaço.');
    transferTarget.value = null;
    await workspaceStore.refreshRole();
    await fetchMembers();
  } catch (err: any) {
    error(err?.message || 'Não foi possível transferir a propriedade.');
  } finally {
    transferLoading.value = false;
  }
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
  if (route.name === 'MembersInvite') void router.push('/settings/members');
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
  if (route.name === 'MembersRole') void router.push('/settings/members');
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
  if (route.name === 'MembersBan') void router.push('/settings/members');
};

// Abre o modal certo com base na rota — cobre link direto (a lista já
// carregada ou ainda carregando, por isso reage a `members` também).
watch(
  [() => route.name, () => route.params.id, members],
  () => {
    if (route.name === 'MembersInvite') {
      openInviteModal();
    } else if (route.name === 'MembersRole' && route.params.id) {
      const member = members.value.find((m: any) => m.id === route.params.id);
      if (member) openRoleModal(member);
    } else if (route.name === 'MembersBan' && route.params.id) {
      const member = members.value.find((m: any) => m.id === route.params.id);
      if (member) openBanModal(member);
    }
  },
  { immediate: true }
);

// Funções de ação
const inviteMember = async () => {
  if (!inviteForm.value.email) {
    warning('Email é obrigatório');
    return;
  }

  inviteLoading.value = true;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    
    const response = await fetch(`${supabaseUrl}/functions/v1/manage-members`, {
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
    void fetchMembers();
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

    const response = await fetch(`${supabaseUrl}/functions/v1/manage-members`, {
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
    void fetchMembers();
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

    const response = await fetch(`${supabaseUrl}/functions/v1/manage-members`, {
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
    void fetchMembers();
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
    
    const response = await fetch(`${supabaseUrl}/functions/v1/manage-members`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session?.access_token}`
      },
      body: JSON.stringify({
        action: 'remove',
        workspace_id: currentWorkspace.value.id,
        user_id: user.value?.id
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
    void router.push('/settings/my-spaces');
  } catch (err) {
    console.error('Erro ao sair do workspace:', err);
    error('Erro ao sair do workspace');
  } finally {
    leaveLoading.value = false;
  }
};

const banMember = async () => {
  if (!memberToBan.value) return;

  const hours = Number.parseInt(banHours.value);
  if (!hours || hours <= 0) {
    warning('Digite um número válido de horas');
    return;
  }

  banLoading.value = true;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    
    const response = await fetch(`${supabaseUrl}/functions/v1/manage-members`, {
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
    void fetchMembers();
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
    
    const response = await fetch(`${supabaseUrl}/functions/v1/manage-members`, {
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
    void fetchMembers();
  } catch (err) {
    console.error('Erro ao desbanir membro:', err);
    error('Erro ao desbanir membro');
  }
};

onMounted(() => {
  if (currentWorkspace.value) {
    void fetchMembers();
  }

  // Verificar se veio de um convite
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('invite') === 'true') {
    // Mostrar mensagem de boas-vindas ou configuração obrigatória
    success('Bem-vindo! Configure os membros do workspace para começar.');
  }
});

// currentWorkspace pode ainda não estar hidratado no mount (ex: localStorage
// vazio na primeira abertura do PWA) — WorkspaceSelector popula a store depois,
// então precisa reagir a essa mudança em vez de só checar uma vez no onMounted.
watch(currentWorkspace, (newWorkspace) => {
  if (newWorkspace) {
    void fetchMembers();
  }
});
</script>
