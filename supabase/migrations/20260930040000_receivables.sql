-- A receber: dinheiro que alguém devolve por uma compra sua (ex.: celular da
-- Gabriela, 24× no cartão, que ela paga todo mês). O a-receber aponta para a
-- série parcelada (ou um lançamento) e soma o total; cada recebimento vira
-- uma receita "Reembolso" na conta, ligada em receivable_payments.
-- Pessoa em texto livre (sem cadastro de contatos).

create table public.receivables (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  person text not null check (length(btrim(person)) > 0),
  description text,
  recurrence_id uuid references public.recurrences(id) on delete set null,
  transaction_id uuid references public.transactions(id) on delete set null,
  total_amount numeric(12, 2) not null check (total_amount > 0),
  notes text,
  closed_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create index receivables_workspace_idx on public.receivables (workspace_id);
create index receivables_recurrence_idx on public.receivables (recurrence_id) where recurrence_id is not null;

create table public.receivable_payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  receivable_id uuid not null references public.receivables(id) on delete cascade,
  -- Apagar a receita apaga o recebimento (o saldo a receber volta).
  transaction_id uuid references public.transactions(id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  received_at date not null,
  created_at timestamptz not null default now()
);

create index receivable_payments_receivable_idx on public.receivable_payments (receivable_id);

alter table public.receivables enable row level security;
alter table public.receivable_payments enable row level security;

create policy receivables_member_read on public.receivables for select using (public.is_workspace_member(workspace_id));
create policy receivables_finance_insert on public.receivables for insert with check (public.can_write_finance(workspace_id));
create policy receivables_finance_update on public.receivables for update using (public.can_write_finance(workspace_id)) with check (public.can_write_finance(workspace_id));
create policy receivables_finance_delete on public.receivables for delete using (public.can_write_finance(workspace_id));

create policy receivable_payments_member_read on public.receivable_payments for select using (public.is_workspace_member(workspace_id));
create policy receivable_payments_finance_insert on public.receivable_payments for insert with check (public.can_write_finance(workspace_id));
create policy receivable_payments_finance_update on public.receivable_payments for update using (public.can_write_finance(workspace_id)) with check (public.can_write_finance(workspace_id));
create policy receivable_payments_finance_delete on public.receivable_payments for delete using (public.can_write_finance(workspace_id));

-- Registra um recebimento: cria a receita (categoria global Transferência ›
-- Reembolso, efetivada) na conta escolhida e liga ao a-receber, numa
-- transação só.
create or replace function "public"."register_receivable_payment"(
  p_receivable_id uuid,
  p_account_id uuid,
  p_amount numeric,
  p_date date,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  rv public.receivables;
  v_category uuid;
  v_tx uuid;
begin
  select * into rv from public.receivables where id = p_receivable_id;
  if rv.id is null then
    raise exception 'A receber não encontrado';
  end if;
  if not public.can_write_finance(rv.workspace_id) then
    raise exception 'Access denied';
  end if;
  if coalesce(p_amount, 0) <= 0 then
    raise exception 'Informe um valor maior que zero';
  end if;
  if not exists (select 1 from public.accounts where id = p_account_id and workspace_id = rv.workspace_id) then
    raise exception 'Conta inválida';
  end if;

  select c.id into v_category
  from public.categories c
  join public.categories p on p.id = c.parent_id
  where c.workspace_id is null and c.type = 'income' and c.name = 'Reembolso' and p.name = 'Transferência'
  limit 1;

  insert into public.transactions (
    workspace_id, account_id, category_id, category_source, merchant_name, notes,
    amount, type, date, due_date, done, source
  ) values (
    rv.workspace_id, p_account_id, v_category, 'manual',
    'Reembolso · ' || rv.person || coalesce(' · ' || nullif(btrim(rv.description), ''), ''),
    nullif(btrim(coalesce(p_notes, '')), ''),
    round(p_amount, 2), 'income', p_date, p_date, true, 'manual'
  ) returning id into v_tx;

  insert into public.receivable_payments (workspace_id, receivable_id, transaction_id, amount, received_at)
  values (rv.workspace_id, rv.id, v_tx, round(p_amount, 2), p_date);

  return v_tx;
end;
$$;

grant execute on function public.register_receivable_payment(uuid, uuid, numeric, date, text) to authenticated;
