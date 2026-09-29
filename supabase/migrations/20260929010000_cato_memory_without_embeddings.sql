-- Memória do Cato sem vetor + fim do pipeline de embeddings.
--
-- Antes: learn-memory rodava uma chamada de IA a cada mensagem do chat pra
-- extrair "fatos" e gravar em memories (com embedding via embed-data); o
-- Cato nunca lia essa tabela (search_memories sem caller) e os embeddings de
-- transactions nunca foram gerados (segredos do Vault não configurados).
--
-- Agora: o próprio Cato grava/apaga memórias com as ferramentas
-- save_memory/forget_memory, recebe a lista no contexto do prompt e o
-- usuário vê/edita em Configurações › Memória do Cato. Sem pgvector.

-- 1. Pipeline de embeddings -------------------------------------------------
drop trigger if exists embed_transactions on public.transactions;
drop trigger if exists embed_memories on public.memories;
drop function if exists public.trigger_embed_data();
drop function if exists public.search_memories(extensions.vector, double precision, integer, uuid);
drop function if exists public.search_transactions(extensions.vector, double precision, integer, uuid);
drop index if exists public.memories_embedding_idx;
alter table public.memories drop column if exists embedding;
alter table public.transactions drop column if exists embedding;

-- 2. memories: regras da memória útil ----------------------------------------
-- Texto curto (uma frase), sem duplicata no mesmo espaço.
alter table public.memories
  add constraint memories_content_length check (char_length(btrim(content)) between 1 and 500);
create unique index if not exists memories_workspace_content_key
  on public.memories (workspace_id, lower(btrim(content)));

-- Quem criou e por onde (Cato no app/Telegram, MCP ou a tela).
alter table public.memories
  add column if not exists source text not null default 'cato',
  add column if not exists created_by uuid default auth.uid() references auth.users(id) on delete set null;
alter table public.memories
  add constraint memories_source_check check (source in ('cato', 'mcp', 'manual'));

-- Apagar o espaço apaga as memórias dele (antes a FK bloqueava).
alter table public.memories drop constraint if exists memories_workspace_id_fkey;
alter table public.memories
  add constraint memories_workspace_id_fkey foreign key (workspace_id) references public.workspaces(id) on delete cascade;

-- updated_at automático (edição pela tela).
create or replace function public.touch_memory_updated_at() returns trigger
  language plpgsql
  set search_path to 'public'
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists trg_memories_updated_at on public.memories;
create trigger trg_memories_updated_at
  before update on public.memories
  for each row execute function public.touch_memory_updated_at();
revoke all on function public.touch_memory_updated_at() from public, anon, authenticated;
