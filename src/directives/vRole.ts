import { watchEffect, type Directive, type WatchStopHandle } from 'vue';
import { useWorkspaceStore } from '@/stores/workspace';
import { roleAllows, type RoleRequirement } from '@/composables/useWorkspaceRole';

// v-role="'finance'" | "'admin'" | "'owner'": esconde o elemento quando o
// papel da pessoa no espaço não permite a ação (docs/13). Reage à troca de
// espaço/papel sem precisar re-renderizar o componente. Valor vazio
// (null/undefined) não esconde nada — componente genérico que só às vezes
// é financeiro recebe o requisito por prop.

type RoleEl = HTMLElement & { __roleStop?: WatchStopHandle; __roleDisplay?: string; __roleReq?: RoleRequirement | null };

const apply = (el: RoleEl) => {
  el.__roleStop?.();
  const store = useWorkspaceStore();
  el.__roleStop = watchEffect(() => {
    const allowed = !el.__roleReq || roleAllows(store.currentRole, el.__roleReq);
    if (el.__roleDisplay === undefined) el.__roleDisplay = el.style.display;
    el.style.display = allowed ? el.__roleDisplay : 'none';
  });
};

export const vRole: Directive<RoleEl, RoleRequirement | null | undefined> = {
  mounted(el, binding) {
    el.__roleReq = binding.value ?? null;
    apply(el);
  },
  updated(el, binding) {
    if (binding.value !== binding.oldValue) {
      el.__roleReq = binding.value ?? null;
      apply(el);
    }
  },
  unmounted(el) {
    el.__roleStop?.();
  },
};
