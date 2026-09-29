import { computed, onMounted } from 'vue';
import { storeToRefs } from 'pinia';
import { useWorkspaceStore } from '@/stores/workspace';

// Papel da pessoa no espaço atual e o que ele libera
// (docs/13-papeis-e-permissoes.md). O banco é quem garante; isto só decide
// o que mostrar.

export type RoleRequirement = 'finance' | 'admin' | 'owner';

export const ROLE_LABEL: Record<string, string> = {
  owner: 'Proprietário',
  admin: 'Administrador',
  member: 'Membro',
  viewer: 'Visualizador',
};

export const roleAllows = (role: string | null | undefined, req: RoleRequirement): boolean => {
  if (req === 'owner') return role === 'owner';
  if (req === 'admin') return role === 'owner' || role === 'admin';
  // Enquanto o papel não carregou (null), não esconde nada: o banco barra.
  return role == null || role === 'owner' || role === 'admin' || role === 'member';
};

export function useWorkspaceRole() {
  const store = useWorkspaceStore();
  const { currentRole } = storeToRefs(store);

  onMounted(() => {
    if (!currentRole.value) void store.ensureRole();
  });

  return {
    role: currentRole,
    roleLabel: computed(() => (currentRole.value ? ROLE_LABEL[currentRole.value] ?? currentRole.value : '')),
    isOwner: computed(() => roleAllows(currentRole.value, 'owner')),
    isAdmin: computed(() => roleAllows(currentRole.value, 'admin')),
    canWriteFinance: computed(() => roleAllows(currentRole.value, 'finance')),
    isViewer: computed(() => currentRole.value === 'viewer'),
  };
}
