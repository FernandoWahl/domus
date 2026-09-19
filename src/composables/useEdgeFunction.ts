import { supabase, supabaseUrl } from '@/lib/supabase'

// Wrapper único pra chamar Supabase Edge Functions autenticadas via fetch cru
// com Bearer token — antes desse composable, cada arquivo (PluggyConfig.vue,
// Members.vue) reimplementava o mesmo `fetch` manual copy-paste. Use isso pra
// qualquer function nova em vez de repetir o padrão de novo.
// Usa `supabaseUrl` (não o VITE cru) pra respeitar o rewrite de hostname no
// WebView Android (`10.0.2.2` em vez de `127.0.0.1`) — ver src/lib/supabase.ts.
export async function callEdgeFunction<T = any>(functionName: string, body: Record<string, unknown> = {}): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();

  const response = await fetch(`${supabaseUrl}/functions/v1/${functionName}`, {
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
