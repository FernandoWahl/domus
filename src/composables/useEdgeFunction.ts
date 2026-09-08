import { supabase } from '@/lib/supabase';

// Wrapper único pra chamar Supabase Edge Functions autenticadas via fetch cru
// com Bearer token — antes desse composable, cada arquivo (PluggyConfig.vue,
// Members.vue) reimplementava o mesmo `fetch` manual copy-paste. Use isso pra
// qualquer function nova em vez de repetir o padrão de novo.
export async function callEdgeFunction<T = any>(functionName: string, body: Record<string, unknown> = {}): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();

  const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${functionName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${session?.access_token}`
    },
    body: JSON.stringify(body)
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.error || `Erro ao chamar ${functionName}`);
  }

  return result;
}
