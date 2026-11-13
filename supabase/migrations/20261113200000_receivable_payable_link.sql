-- Reembolso ligado à dívida (fase 2 do reembolso de saúde): o A receber
-- passa a saber de qual A pagar ele veio. Caso real: sessões da psicóloga no
-- A pagar, pedido de reembolso ao plano no A receber.
--
-- Modelo por PEDIDO: um a receber cobre um ou mais itens da dívida
-- (receivable_payable_items). Um item marcado = reembolso por sessão/NF;
-- vários = pedido em lote. Um item só entra em um pedido (não pede a mesma
-- sessão duas vezes); apagar o pedido libera os itens.
--
-- Apagar a dívida não apaga o pedido (o plano ainda deve): payable_id vira
-- null e as ligações com os itens somem junto com os itens.

alter table public.receivables
  add column payable_id uuid references public.payables(id) on delete set null;

create index receivables_payable_idx on public.receivables (payable_id) where payable_id is not null;

create table public.receivable_payable_items (
  receivable_id uuid not null references public.receivables(id) on delete cascade,
  payable_item_id uuid not null references public.payable_items(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (receivable_id, payable_item_id),
  constraint receivable_payable_items_item_once unique (payable_item_id)
);

create index receivable_payable_items_workspace_idx on public.receivable_payable_items (workspace_id);

-- Ligação só entre pedido e item da MESMA dívida e do mesmo espaço.
create or replace function public.receivable_payable_items_check()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_rv_ws uuid;
  v_rv_payable uuid;
  v_item_ws uuid;
  v_item_payable uuid;
begin
  select workspace_id, payable_id into v_rv_ws, v_rv_payable from public.receivables where id = new.receivable_id;
  select workspace_id, payable_id into v_item_ws, v_item_payable from public.payable_items where id = new.payable_item_id;
  if v_rv_ws is null or v_item_ws is null or v_rv_ws <> new.workspace_id or v_item_ws <> new.workspace_id then
    raise exception 'Ligação fora deste espaço';
  end if;
  if v_rv_payable is null or v_rv_payable <> v_item_payable then
    raise exception 'Item não pertence à dívida deste reembolso';
  end if;
  return new;
end;
$$;

revoke all on function public.receivable_payable_items_check() from public, anon, authenticated;

create trigger receivable_payable_items_check
  before insert or update on public.receivable_payable_items
  for each row execute function public.receivable_payable_items_check();

-- payable_id do a receber também precisa ser do mesmo espaço (insert direto
-- pela tela "Novo a receber" ou update).
create or replace function public.receivables_check_payable()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.payable_id is not null
     and not exists (select 1 from public.payables where id = new.payable_id and workspace_id = new.workspace_id) then
    raise exception 'Dívida não pertence a este espaço';
  end if;
  return new;
end;
$$;

revoke all on function public.receivables_check_payable() from public, anon, authenticated;

create trigger receivables_check_payable
  before insert or update of payable_id, workspace_id on public.receivables
  for each row execute function public.receivables_check_payable();

alter table public.receivable_payable_items enable row level security;

create policy receivable_payable_items_member_read on public.receivable_payable_items
  for select using (public.is_workspace_member(workspace_id));
create policy receivable_payable_items_finance_insert on public.receivable_payable_items
  for insert with check (public.can_write_finance(workspace_id));
create policy receivable_payable_items_finance_delete on public.receivable_payable_items
  for delete using (public.can_write_finance(workspace_id));

grant select, insert, delete on public.receivable_payable_items to authenticated;

-- Quem pode gravar finanças: papel owner/admin/member OU service_role (Cato,
-- Telegram e MCP rodam como service_role e já checam o papel na edge
-- function — _shared/cato-roles.ts; mesmo padrão de recipe_assert_access).
create or replace function public.finance_write_allowed(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce((select auth.role()), '') = 'service_role' or public.can_write_finance(p_workspace_id);
$$;

revoke all on function public.finance_write_allowed(uuid) from public, anon;
grant execute on function public.finance_write_allowed(uuid) to authenticated, service_role;

-- Cria o pedido de reembolso e liga os itens numa transação só.
-- p_total é livre (plano com teto por sessão: pede menos que a soma).
create or replace function public.create_reimbursement_request(
  p_payable_id uuid,
  p_item_ids uuid[],
  p_person text,
  p_total numeric,
  p_description text default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  pb public.payables;
  v_items uuid[];
  v_found integer;
  v_taken integer;
  v_id uuid;
begin
  select * into pb from public.payables where id = p_payable_id;
  if pb.id is null then
    raise exception 'A pagar não encontrado';
  end if;
  if not public.finance_write_allowed(pb.workspace_id) then
    raise exception 'Access denied';
  end if;
  if length(btrim(coalesce(p_person, ''))) = 0 then
    raise exception 'Informe quem vai reembolsar';
  end if;
  if coalesce(p_total, 0) <= 0 then
    raise exception 'Informe um valor maior que zero';
  end if;

  select coalesce(array_agg(distinct x), '{}') into v_items from unnest(coalesce(p_item_ids, '{}')) as x where x is not null;
  if cardinality(v_items) = 0 then
    raise exception 'Escolha ao menos um item';
  end if;

  select count(*) into v_found from public.payable_items where id = any(v_items) and payable_id = pb.id;
  if v_found <> cardinality(v_items) then
    raise exception 'Item não pertence a esta dívida';
  end if;

  -- Trava os itens pra dois pedidos simultâneos não pegarem o mesmo.
  perform 1 from public.payable_items where id = any(v_items) for update;
  select count(*) into v_taken from public.receivable_payable_items where payable_item_id = any(v_items);
  if v_taken > 0 then
    raise exception 'Algum item já tem reembolso pedido';
  end if;

  insert into public.receivables (workspace_id, person, description, total_amount, notes, payable_id)
  values (
    pb.workspace_id,
    btrim(p_person),
    nullif(btrim(coalesce(p_description, '')), ''),
    round(p_total, 2),
    nullif(btrim(coalesce(p_notes, '')), ''),
    pb.id
  )
  returning id into v_id;

  insert into public.receivable_payable_items (receivable_id, payable_item_id, workspace_id)
  select v_id, x, pb.workspace_id from unnest(v_items) as x;

  return v_id;
end;
$$;

revoke all on function public.create_reimbursement_request(uuid, uuid[], text, numeric, text, text) from public, anon;
grant execute on function public.create_reimbursement_request(uuid, uuid[], text, numeric, text, text) to authenticated, service_role;
