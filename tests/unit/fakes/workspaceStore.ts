// Store do espaço falso: o teste troca currentWorkspace.value.
import { ref } from 'vue'
export const currentWorkspace = ref<{ id: string } | null>({ id: 'ws-1' })
export const useWorkspaceStore = () => ({ currentWorkspace })
