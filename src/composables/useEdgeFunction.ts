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

  // Nem toda resposta de erro é JSON (ex: "Function not found" em texto puro
  // quando a function não está publicada/servida) — sem isso o usuário via
  // o erro de parse ("Unexpected token 'F'...") em vez do motivo real.
  const text = await response.text();
  let result: (T & { error?: string; message?: string }) | null = null;
  try {
    result = text ? JSON.parse(text) : null;
  } catch {
    result = null;
  }

  if (!response.ok) {
    if (result?.error || result?.message) throw new Error(result.error || result.message);
    if (response.status === 404) {
      throw new Error(`Função "${functionName}" não está disponível no servidor. Ela precisa ser publicada (deploy).`);
    }
    throw new Error(text || `Erro ao chamar ${functionName}`);
  }
  if (result === null) {
    throw new Error(`Resposta inválida de ${functionName}.`);
  }

  return result;
}
