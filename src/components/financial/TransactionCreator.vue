<template>
  <span v-if="userId" class="inline-flex items-center gap-2 min-w-0">
    <UserAvatar :email="profile?.email" :name="profile?.full_name" :size="20" />
    <span class="truncate">{{ label }}</span>
  </span>
  <span v-else class="text-gray-400">Não registrado</span>
</template>

<script setup lang="ts">
// "Criada por" de uma transação (transactions.created_by). Os perfis ficam
// em cache no módulo — listas/detalhes abrem várias vezes o mesmo autor.
import { computed, ref, watch } from 'vue';
import UserAvatar from '@/components/common/UserAvatar.vue';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/composables/useAuth';

interface CreatorProfile { id: string; full_name: string | null; email: string | null }

const profileCache = new Map<string, Promise<CreatorProfile | null>>();

const loadProfile = (id: string): Promise<CreatorProfile | null> => {
  if (!profileCache.has(id)) {
    const request = (async () => {
      const { data, error } = await supabase.from('profiles').select('id, full_name, email').eq('id', id).maybeSingle();
      if (error) {
        profileCache.delete(id);
        console.error('[TransactionCreator] perfil não carregou:', error.message);
        return null;
      }
      return data as CreatorProfile | null;
    })();
    profileCache.set(id, request);
  }
  return profileCache.get(id)!;
};

const props = defineProps<{ userId: string | null | undefined }>();

const { user } = useAuth();
const profile = ref<CreatorProfile | null>(null);

watch(
  () => props.userId,
  async (id) => {
    profile.value = null;
    if (!id) return;
    const loaded = await loadProfile(id);
    if (props.userId === id) profile.value = loaded;
  },
  { immediate: true },
);

const label = computed(() => {
  const name = profile.value?.full_name || profile.value?.email || 'Membro do espaço';
  return props.userId && props.userId === user.value?.id ? `${name} (você)` : name;
});
</script>
