import { supabase } from '@/lib/supabase';

// Memória do Cato (Configurações › Memória do Cato). Tabela memories — o Cato
// grava/apaga pelas ferramentas save_memory/forget_memory e recebe a lista no
// contexto; aqui o usuário vê, cria, edita e apaga (RLS por espaço).
// Migration 20260929010000_cato_memory_without_embeddings.

export type MemorySource = 'cato' | 'mcp' | 'manual';

export interface CatoMemory {
  id: string;
  content: string;
  importance: number;
  source: MemorySource;
  created_at: string;
  updated_at: string | null;
}

export const MEMORY_MAX_LENGTH = 500;

export const IMPORTANCE_OPTIONS = [
  { value: 5, label: 'Essencial' },
  { value: 4, label: 'Alta' },
  { value: 3, label: 'Normal' },
  { value: 2, label: 'Baixa' },
  { value: 1, label: 'Detalhe' },
] as const;

export const importanceLabel = (value: number) => IMPORTANCE_OPTIONS.find((o) => o.value === value)?.label ?? 'Normal';

export const SOURCE_LABEL: Record<MemorySource, string> = {
  cato: 'Cato',
  mcp: 'Integração (MCP)',
  manual: 'Você',
};

export const normalizeMemory = (value: string) => value.replace(/\s+/g, ' ').trim();

// Unique (workspace_id, lower(content)) → mensagem amigável.
const friendly = (error: { code?: string; message: string }) =>
  new Error(error.code === '23505' ? 'Essa memória já está guardada.' : error.message);

export async function listMemories(workspaceId: string): Promise<CatoMemory[]> {
  const { data, error } = await supabase
    .from('memories')
    .select('id, content, importance, source, created_at, updated_at')
    .eq('workspace_id', workspaceId)
    .order('importance', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as CatoMemory[];
}

export async function createMemory(workspaceId: string, content: string, importance: number): Promise<void> {
  const { error } = await supabase
    .from('memories')
    .insert({ workspace_id: workspaceId, content: normalizeMemory(content), importance, source: 'manual' });
  if (error) throw friendly(error);
}

export async function updateMemory(id: string, content: string, importance: number): Promise<void> {
  const { error } = await supabase.from('memories').update({ content: normalizeMemory(content), importance }).eq('id', id);
  if (error) throw friendly(error);
}

export async function deleteMemory(id: string): Promise<void> {
  const { error } = await supabase.from('memories').delete().eq('id', id);
  if (error) throw error;
}
