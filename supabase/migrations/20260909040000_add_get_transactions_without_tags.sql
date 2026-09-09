-- RPC pra "sugerir tags pendentes": Postgrest não expressa NOT EXISTS
-- direto, então isolamos o filtro "transação sem nenhuma tag" numa function
-- SQL (mesmo padrão de vault_read_secret — security definer, só service_role
-- executa, chamada de dentro de edge function).

create or replace function public.get_transactions_without_tags(p_workspace_id uuid, p_limit int default 500)
returns table (id uuid, merchant_name text, notes text, amount numeric, type text)
language sql
security definer
set search_path = public
as $$
  select t.id, t.merchant_name, t.notes, t.amount, t.type
  from transactions t
  where t.workspace_id = p_workspace_id
    and not exists (select 1 from transaction_tags tt where tt.transaction_id = t.id)
  limit p_limit;
$$;

revoke all on function public.get_transactions_without_tags(uuid, int) from public;
grant execute on function public.get_transactions_without_tags(uuid, int) to service_role;

-- Contagem separada (sem trazer as linhas) pra suggest-tags-pending-transactions
-- reportar quantas ainda restam depois de processar um lote.
create or replace function public.count_transactions_without_tags(p_workspace_id uuid)
returns int
language sql
security definer
set search_path = public
as $$
  select count(*)::int
  from transactions t
  where t.workspace_id = p_workspace_id
    and not exists (select 1 from transaction_tags tt where tt.transaction_id = t.id);
$$;

revoke all on function public.count_transactions_without_tags(uuid) from public;
grant execute on function public.count_transactions_without_tags(uuid) to service_role;
