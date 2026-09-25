-- Recorrência de transações: toda série (parcelada/repetida ou fixa mensal)
-- tem uma linha-pai em `recurrences`; as transações apontam para ela em
-- `recurrence_id` e guardam o número da ocorrência em installment_number
-- (installment_total = total da série; null na fixa, que não tem fim).
--
--   installment  N ocorrências lançadas de uma vez (parcela inicial..total),
--                periodicidade mensal/diária/semanal/trimestral/anual/custom.
--   fixed        todo mês no mesmo dia, sem fim. Sempre existe a próxima
--                ocorrência pendente (gerada 1 mês antes pelo cron
--                process_fixed_recurrences).
--
-- Datas sempre calculadas a partir da âncora (anchor + k meses): dia 31 vira
-- 28/fev e volta a 31/mar — o stepping antigo (+1 mês sobre a anterior)
-- ficava em 28 para sempre.
--
-- Faturas: não há trigger de total — todo caminho ajusta invoices.total_amount
-- à mão (mesma regra do front). Exclusão em lote nunca mexe em fatura
-- fechada/paga: essas parcelas são puladas e só saem uma a uma.

create table public.recurrences (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  kind text not null check (kind in ('fixed', 'installment')),
  origin text not null default 'manual' check (origin in ('manual', 'import', 'invoice_plan')),
  type text not null check (type in ('income', 'expense', 'transfer')),
  account_id uuid references public.accounts(id) on delete cascade,
  destination_account_id uuid references public.accounts(id) on delete cascade,
  credit_card_id uuid references public.credit_cards(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  merchant_name text,
  notes text,
  amount numeric not null check (amount >= 0),
  tag_ids uuid[] not null default '{}',
  period text not null default 'monthly'
    check (period in ('monthly', 'daily', 'weekly', 'quarterly', 'yearly', 'custom')),
  interval_days integer check (interval_days is null or interval_days >= 1),
  anchor_date date not null,
  start_number integer not null default 1 check (start_number >= 1),
  total_count integer,
  day_of_month integer check (day_of_month is null or day_of_month between 1 and 31),
  next_number integer,
  next_date date,
  active boolean not null default true,
  ended_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint recurrences_installment_count check (
    kind <> 'installment' or (total_count >= 2 and start_number <= total_count)
  ),
  constraint recurrences_fixed_monthly check (kind <> 'fixed' or period = 'monthly'),
  constraint recurrences_custom_interval check (period <> 'custom' or interval_days is not null)
);

create index recurrences_workspace_idx on public.recurrences (workspace_id);
create index recurrences_fixed_due_idx on public.recurrences (next_date) where kind = 'fixed' and active;

alter table public.recurrences enable row level security;
create policy "recurrences_workspace_access" on public.recurrences for all
  using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));

alter table public.transactions
  add column recurrence_id uuid references public.recurrences(id) on delete set null;
create index transactions_recurrence_idx on public.transactions (recurrence_id, installment_number)
  where recurrence_id is not null;

-- ─── Backfill: grupos de parcelas existentes viram séries ──────────────────
-- id da série = installment_group_id, então quem ainda lê o grupo continua
-- achando as mesmas transações.
insert into public.recurrences (
  id, workspace_id, kind, origin, type, account_id, credit_card_id, category_id,
  merchant_name, amount, period, anchor_date, start_number, total_count, created_by, created_at
)
select distinct on (t.installment_group_id)
  t.installment_group_id, t.workspace_id, 'installment',
  case when t.merchant_name = 'Parcelamento de Fatura' then 'invoice_plan' else 'manual' end,
  t.type, t.account_id, t.credit_card_id, t.category_id,
  t.merchant_name, abs(t.amount), 'monthly', (t.date at time zone 'UTC')::date,
  coalesce(t.installment_number, 1), t.installment_total, t.created_by, t.created_at
from public.transactions t
where t.installment_group_id is not null
  and coalesce(t.installment_total, 0) >= 2
  and coalesce(t.installment_number, 1) <= t.installment_total
order by t.installment_group_id, t.installment_number;

update public.transactions t
set recurrence_id = t.installment_group_id
where t.installment_group_id is not null
  and exists (select 1 from public.recurrences r where r.id = t.installment_group_id);

-- ─── Data da k-ésima ocorrência (k = 0 é a âncora) ─────────────────────────
create or replace function public.recurrence_occurrence_date(
  p_anchor date, p_period text, p_interval_days integer, p_k integer
) returns date
language sql immutable
as $$
  select case p_period
    when 'monthly'   then (p_anchor + make_interval(months => p_k))::date
    when 'quarterly' then (p_anchor + make_interval(months => 3 * p_k))::date
    when 'yearly'    then (p_anchor + make_interval(years => p_k))::date
    when 'weekly'    then p_anchor + 7 * p_k
    when 'daily'     then p_anchor + p_k
    when 'custom'    then p_anchor + coalesce(p_interval_days, 1) * p_k
  end
$$;

-- ─── Insere 1 ocorrência da série (conta, cartão ou transferência) ─────────
-- Interna: quem chama já validou acesso. Devolve o id da transação (na
-- transferência, a perna de origem; as duas recebem recurrence_id).
create or replace function public.recurrence_insert_occurrence(
  p_recurrence_id uuid, p_number integer, p_date date, p_amount numeric,
  p_done boolean, p_source text
) returns uuid
language plpgsql
set search_path to 'public'
as $$
declare
  r public.recurrences;
  v_tx_id uuid;
  v_transfer_id uuid;
  v_invoice_id uuid;
  v_total integer;
begin
  select * into r from public.recurrences where id = p_recurrence_id;
  v_total := case when r.kind = 'installment' then r.total_count end;

  if r.type = 'transfer' then
    v_transfer_id := public.create_transfer(
      r.workspace_id, r.account_id, r.destination_account_id, p_amount, p_date,
      coalesce(r.merchant_name, 'Transferência'), r.notes, coalesce(p_done, false)
    );
    select origin_transaction_id into v_tx_id from public.transfers where id = v_transfer_id;
    update public.transactions
    set recurrence_id = r.id,
        installment_group_id = case when r.kind = 'installment' then r.id end,
        installment_number = p_number,
        installment_total = v_total,
        source = p_source,
        created_by = coalesce(created_by, r.created_by)
    where id in (
      select origin_transaction_id from public.transfers where id = v_transfer_id
      union all
      select destination_transaction_id from public.transfers where id = v_transfer_id
    );
  else
    if r.credit_card_id is not null then
      v_invoice_id := public.get_or_create_invoice_for_card(r.credit_card_id, p_date);
    end if;

    insert into public.transactions (
      workspace_id, account_id, credit_card_id, invoice_id, category_id,
      merchant_name, notes, amount, type, date, done,
      recurrence_id, installment_group_id, installment_number, installment_total,
      search_text, source, created_by
    ) values (
      r.workspace_id, r.account_id, r.credit_card_id, v_invoice_id, r.category_id,
      r.merchant_name, r.notes, p_amount, r.type, p_date, coalesce(p_done, false),
      r.id, case when r.kind = 'installment' then r.id end, p_number, v_total,
      r.merchant_name, p_source, r.created_by
    ) returning id into v_tx_id;

    if v_invoice_id is not null then
      update public.invoices
      set total_amount = total_amount + case when r.type = 'income' then -p_amount else p_amount end
      where id = v_invoice_id;
    end if;
  end if;

  if array_length(r.tag_ids, 1) > 0 then
    insert into public.transaction_tags (transaction_id, tag_id)
    select v_tx_id, tag_id
    from unnest(r.tag_ids) as tag_id
    where exists (select 1 from public.tags g where g.id = tag_id and g.workspace_id = r.workspace_id)
    on conflict do nothing;
  end if;

  return v_tx_id;
end;
$$;

-- ─── Fixa mensal: gera até existir a próxima ocorrência futura ──────────────
-- Regra "1 mês antes": cria toda ocorrência com data <= hoje + 1 mês.
-- Recupera meses atrasados (cron parado, série criada com data antiga).
create or replace function public.recurrence_fill_fixed(p_recurrence_id uuid, p_source text default 'system')
returns uuid[]
language plpgsql
set search_path to 'public'
as $$
declare
  r public.recurrences;
  v_ids uuid[] := '{}';
  v_guard integer := 0;
begin
  select * into r from public.recurrences where id = p_recurrence_id for update;
  if r.id is null or r.kind <> 'fixed' or not r.active then
    return v_ids;
  end if;

  while r.next_date <= (public.local_today() + interval '1 month')::date and v_guard < 240 loop
    v_ids := v_ids || public.recurrence_insert_occurrence(r.id, r.next_number, r.next_date, r.amount, false, p_source);
    r.next_number := r.next_number + 1;
    r.next_date := public.recurrence_occurrence_date(r.anchor_date, 'monthly', null, r.next_number - 1);
    v_guard := v_guard + 1;
  end loop;

  update public.recurrences set next_number = r.next_number, next_date = r.next_date where id = r.id;
  return v_ids;
end;
$$;

create or replace function public.process_fixed_recurrences() returns integer
language plpgsql
set search_path to 'public'
as $$
declare
  v_id uuid;
  v_count integer := 0;
begin
  for v_id in
    select id from public.recurrences
    where kind = 'fixed' and active and next_date <= (public.local_today() + interval '1 month')::date
  loop
    v_count := v_count + coalesce(array_length(public.recurrence_fill_fixed(v_id, 'system'), 1), 0);
  end loop;
  return v_count;
end;
$$;

-- ─── Criar série ────────────────────────────────────────────────────────────
-- p: workspace_id, kind, type, account_id, destination_account_id,
--    credit_card_id, category_id, merchant_name, notes, amount,
--    value_mode ('total'|'parcel'), tag_ids[], period, interval_days,
--    start_number, total_count, first_date, done
-- Devolve {recurrence_id, transaction_ids}.
create or replace function public.create_recurrence(p jsonb) returns jsonb
language plpgsql
set search_path to 'public'
as $$
declare
  v_ws uuid := (p->>'workspace_id')::uuid;
  v_kind text := p->>'kind';
  v_type text := p->>'type';
  v_period text := coalesce(p->>'period', 'monthly');
  v_interval integer := nullif(p->>'interval_days', '')::integer;
  v_start integer := coalesce(nullif(p->>'start_number', '')::integer, 1);
  v_total integer := nullif(p->>'total_count', '')::integer;
  v_first date := (p->>'first_date')::date;
  v_amount numeric := round(abs((p->>'amount')::numeric), 2);
  v_mode text := coalesce(p->>'value_mode', 'parcel');
  v_done boolean := coalesce((p->>'done')::boolean, false);
  v_card uuid := nullif(p->>'credit_card_id', '')::uuid;
  v_account uuid := nullif(p->>'account_id', '')::uuid;
  v_dest uuid := nullif(p->>'destination_account_id', '')::uuid;
  v_tag_ids uuid[] := coalesce(array(select jsonb_array_elements_text(coalesce(p->'tag_ids', '[]'::jsonb))::uuid), '{}');
  v_id uuid;
  v_ids uuid[] := '{}';
  v_base numeric;
  v_remainder numeric := 0;
  v_value numeric;
  n integer;
begin
  -- service role: import-transactions (via create_installment_transaction_card),
  -- que já validou o membro na edge function.
  if v_ws is null or (coalesce(auth.role(), '') <> 'service_role' and not public.is_workspace_member(v_ws)) then
    raise exception 'Access denied';
  end if;
  if v_kind not in ('fixed', 'installment') then
    raise exception 'Recorrência inválida';
  end if;
  if v_type not in ('income', 'expense', 'transfer') then
    raise exception 'Tipo inválido';
  end if;
  if v_first is null then
    raise exception 'Informe a data';
  end if;
  if v_amount is null or v_amount <= 0 then
    raise exception 'Informe um valor maior que zero';
  end if;
  if v_type = 'transfer' then
    if v_account is null or v_dest is null or v_account = v_dest then
      raise exception 'Escolha contas de origem e destino diferentes';
    end if;
    v_card := null;
  elsif (v_account is null) = (v_card is null) then
    raise exception 'Escolha uma conta ou um cartão';
  end if;

  if v_kind = 'installment' then
    if v_total is null or v_total < 2 or v_total > 120 then
      raise exception 'Quantidade deve ser entre 2 e 120';
    end if;
    if v_start < 1 or v_start > v_total then
      raise exception 'Parcela inicial deve ser entre 1 e a quantidade';
    end if;
    if v_period = 'custom' and (v_interval is null or v_interval < 1) then
      raise exception 'Informe de quantos em quantos dias repetir';
    end if;
    if v_mode = 'total' then
      v_base := trunc(v_amount / v_total, 2);
      v_remainder := v_amount - v_base * v_total;
    else
      v_base := v_amount;
    end if;
  else
    v_period := 'monthly';
    v_interval := null;
    v_start := 1;
    v_total := null;
    v_base := v_amount;
  end if;

  insert into public.recurrences (
    workspace_id, kind, origin, type, account_id, destination_account_id, credit_card_id,
    category_id, merchant_name, notes, amount, tag_ids, period, interval_days,
    anchor_date, start_number, total_count, day_of_month, next_number, next_date, created_by
  ) values (
    v_ws, v_kind, coalesce(p->>'origin', 'manual'), v_type, v_account, v_dest, v_card,
    case when v_type = 'transfer' then null else nullif(p->>'category_id', '')::uuid end,
    nullif(trim(p->>'merchant_name'), ''), nullif(p->>'notes', ''), v_base, v_tag_ids, v_period,
    case when v_period = 'custom' then v_interval end,
    v_first, v_start, v_total,
    case when v_kind = 'fixed' then extract(day from v_first)::integer end,
    case when v_kind = 'fixed' then 1 end,
    case when v_kind = 'fixed' then v_first end,
    auth.uid()
  ) returning id into v_id;

  if v_kind = 'installment' then
    for n in v_start..v_total loop
      v_value := v_base + case when n = v_start then v_remainder else 0 end;
      v_ids := v_ids || public.recurrence_insert_occurrence(
        v_id, n, public.recurrence_occurrence_date(v_first, v_period, v_interval, n - v_start),
        v_value, v_done and n = v_start, 'manual'
      );
    end loop;
  else
    -- 1ª ocorrência com o "Efetivada" do formulário; as seguintes pelo cron.
    v_ids := v_ids || public.recurrence_insert_occurrence(v_id, 1, v_first, v_base, v_done, 'manual');
    update public.recurrences
    set next_number = 2, next_date = public.recurrence_occurrence_date(v_first, 'monthly', null, 1)
    where id = v_id;
    v_ids := v_ids || public.recurrence_fill_fixed(v_id, 'manual');
  end if;

  return jsonb_build_object('recurrence_id', v_id, 'transaction_ids', to_jsonb(v_ids));
end;
$$;

-- ─── Excluir com fatura fechada protegida ───────────────────────────────────
-- Recebe ids já resolvidos. Transferência: apaga só a perna de origem (o
-- trigger apaga a parceira — apagar as duas no mesmo comando dá erro).
-- p_skip_closed: pula transação em fatura não-aberta (exclusão em lote).
create or replace function public.delete_transactions_guarded(p_ids uuid[], p_skip_closed boolean)
returns jsonb
language plpgsql
set search_path to 'public'
as $$
declare
  v_targets uuid[];
  v_skipped integer;
  v_deleted integer;
begin
  with base as (
    select coalesce(tr.origin_transaction_id, t.id) as id
    from public.transactions t
    left join public.transfers tr on t.id in (tr.origin_transaction_id, tr.destination_transaction_id)
    where t.id = any(p_ids)
  ), resolved as (
    select distinct b.id, t.invoice_id, i.status
    from base b
    join public.transactions t on t.id = b.id
    left join public.invoices i on i.id = t.invoice_id
  )
  select
    coalesce(array_agg(id) filter (where not (p_skip_closed and status is not null and status <> 'open')), '{}'),
    count(*) filter (where p_skip_closed and status is not null and status <> 'open')
  into v_targets, v_skipped
  from resolved;

  -- Tira o valor da fatura antes de apagar (mesmo sinal do front).
  update public.invoices i
  set total_amount = i.total_amount - s.signed
  from (
    select invoice_id, sum(case when type = 'income' then -amount else amount end) as signed
    from public.transactions
    where id = any(v_targets) and invoice_id is not null
    group by invoice_id
  ) s
  where i.id = s.invoice_id;

  delete from public.transactions where id = any(v_targets);
  get diagnostics v_deleted = row_count;

  return jsonb_build_object('deleted', v_deleted, 'skipped_closed', v_skipped);
end;
$$;

create or replace function public.delete_recurrence_transactions(p_transaction_id uuid, p_scope text)
returns jsonb
language plpgsql
set search_path to 'public'
as $$
declare
  t public.transactions;
  r public.recurrences;
  v_ids uuid[];
  v_result jsonb;
begin
  select * into t from public.transactions where id = p_transaction_id;
  if t.id is null then
    raise exception 'Transação não encontrada';
  end if;
  if not public.is_workspace_member(t.workspace_id) then
    raise exception 'Access denied';
  end if;
  if p_scope not in ('one', 'forward', 'all') then
    raise exception 'Escopo inválido';
  end if;

  select * into r from public.recurrences where id = t.recurrence_id;
  if r.id is null and p_scope <> 'one' then
    raise exception 'Transação não faz parte de uma recorrência';
  end if;

  select array_agg(x.id) into v_ids
  from public.transactions x
  where (p_scope = 'one' and x.id = t.id)
     or (p_scope = 'forward' and x.recurrence_id = r.id and x.installment_number >= t.installment_number)
     or (p_scope = 'all' and x.recurrence_id = r.id);

  v_result := public.delete_transactions_guarded(coalesce(v_ids, '{}'), p_scope <> 'one');

  if r.id is not null and r.kind = 'fixed' and p_scope in ('forward', 'all') then
    update public.recurrences set active = false, ended_at = now() where id = r.id;
  end if;
  if r.id is not null and not exists (select 1 from public.transactions where recurrence_id = r.id)
     and (p_scope = 'all' or r.kind = 'installment') then
    delete from public.recurrences where id = r.id;
  end if;

  return v_result;
end;
$$;

-- Seleção múltipla da tela da série.
create or replace function public.delete_transactions_bulk(p_ids uuid[]) returns jsonb
language plpgsql
set search_path to 'public'
as $$
declare
  v_ws uuid;
begin
  for v_ws in select distinct workspace_id from public.transactions where id = any(p_ids) loop
    if not public.is_workspace_member(v_ws) then
      raise exception 'Access denied';
    end if;
  end loop;
  return public.delete_transactions_guarded(p_ids, true);
end;
$$;

-- Encerrar fixa mensal sem apagar nada (para os lançamentos automáticos).
create or replace function public.end_recurrence(p_recurrence_id uuid) returns void
language plpgsql
set search_path to 'public'
as $$
begin
  update public.recurrences set active = false, ended_at = now()
  where id = p_recurrence_id and kind = 'fixed' and public.is_workspace_member(workspace_id);
  if not found then
    raise exception 'Recorrência não encontrada';
  end if;
end;
$$;

-- ─── Editar "esta e as próximas" ────────────────────────────────────────────
-- p_changes: amount, merchant_name, category_id, account_id, notes, tag_ids.
-- Aplica na transação e nas seguintes ainda pendentes (passado e efetivadas
-- ficam como estão; fatura não-aberta também). Na fixa atualiza a série,
-- então os próximos lançamentos automáticos já saem com o valor novo.
create or replace function public.update_recurrence_forward(p_transaction_id uuid, p_changes jsonb)
returns integer
language plpgsql
set search_path to 'public'
as $$
declare
  t public.transactions;
  r public.recurrences;
  v_amount numeric := round(abs(nullif(p_changes->>'amount', '')::numeric), 2);
  v_count integer;
  v_ids uuid[];
begin
  select * into t from public.transactions where id = p_transaction_id;
  if t.id is null or not public.is_workspace_member(t.workspace_id) then
    raise exception 'Access denied';
  end if;
  select * into r from public.recurrences where id = t.recurrence_id;
  if r.id is null then
    raise exception 'Transação não faz parte de uma recorrência';
  end if;

  -- Alvos: esta + seguintes pendentes; só pernas de origem na transferência.
  select coalesce(array_agg(x.id), '{}') into v_ids
  from public.transactions x
  left join public.invoices i on i.id = x.invoice_id
  where x.recurrence_id = r.id
    and x.installment_number >= t.installment_number
    and (x.id = t.id or not x.done)
    and (i.id is null or i.status = 'open')
    and not (x.type = 'transfer' and x.amount > 0);

  if v_amount is not null then
    update public.invoices i
    set total_amount = i.total_amount + s.delta
    from (
      select invoice_id,
             sum(case when type = 'income' then -1 else 1 end * (v_amount - abs(amount))) as delta
      from public.transactions
      where id = any(v_ids) and invoice_id is not null
      group by invoice_id
    ) s
    where i.id = s.invoice_id;
  end if;

  update public.transactions x
  set amount = case
        when v_amount is null then x.amount
        when x.type = 'transfer' then -v_amount
        else v_amount end,
      merchant_name = coalesce(nullif(trim(p_changes->>'merchant_name'), ''), x.merchant_name),
      category_id = case when p_changes ? 'category_id' and x.type <> 'transfer'
                         then nullif(p_changes->>'category_id', '')::uuid else x.category_id end,
      account_id = case when p_changes ? 'account_id' and x.type <> 'transfer' and x.credit_card_id is null
                        then coalesce(nullif(p_changes->>'account_id', '')::uuid, x.account_id) else x.account_id end,
      notes = case when p_changes ? 'notes' then nullif(p_changes->>'notes', '') else x.notes end
  where x.id = any(v_ids);
  get diagnostics v_count = row_count;

  if p_changes ? 'tag_ids' then
    delete from public.transaction_tags where transaction_id = any(v_ids);
    insert into public.transaction_tags (transaction_id, tag_id)
    select x, tag::uuid
    from unnest(v_ids) as x, jsonb_array_elements_text(p_changes->'tag_ids') as tag
    on conflict do nothing;
  end if;

  update public.recurrences
  set amount = coalesce(v_amount, amount),
      merchant_name = coalesce(nullif(trim(p_changes->>'merchant_name'), ''), merchant_name),
      category_id = case when p_changes ? 'category_id' and type <> 'transfer'
                         then nullif(p_changes->>'category_id', '')::uuid else category_id end,
      account_id = case when p_changes ? 'account_id' and type <> 'transfer' and credit_card_id is null
                        then coalesce(nullif(p_changes->>'account_id', '')::uuid, account_id) else account_id end,
      notes = case when p_changes ? 'notes' then nullif(p_changes->>'notes', '') else notes end,
      tag_ids = case when p_changes ? 'tag_ids'
                     then array(select jsonb_array_elements_text(p_changes->'tag_ids')::uuid) else tag_ids end
  where id = r.id;

  return v_count;
end;
$$;

-- ─── RPCs antigas de parcelamento passam a criar a série ───────────────────
-- Mesma assinatura (import-transactions e o parcelamento de fatura seguem
-- chamando igual); installment_group_id continua = id da série.
create or replace function public.create_installment_transaction_card(
  p_workspace_id uuid, p_credit_card_id uuid, p_category_id uuid, p_merchant_name text,
  p_amount_total numeric, p_installments_count integer, p_first_purchase_date date, p_description text
) returns uuid
language plpgsql
set search_path to 'public', 'extensions'
as $$
declare
  v_result jsonb;
begin
  v_result := public.create_recurrence(jsonb_build_object(
    'workspace_id', p_workspace_id,
    'kind', 'installment',
    'type', 'expense',
    'credit_card_id', p_credit_card_id,
    'category_id', p_category_id,
    'merchant_name', p_merchant_name,
    'amount', p_amount_total,
    'value_mode', 'total',
    'period', 'monthly',
    'start_number', 1,
    'total_count', p_installments_count,
    'first_date', p_first_purchase_date
  ));
  return (v_result->>'recurrence_id')::uuid;
end;
$$;

create or replace function public.create_invoice_installment_plan(
  p_workspace_id uuid, p_credit_card_id uuid, p_invoice_id uuid, p_down_payment_account_id uuid,
  p_down_payment_amount numeric, p_installment_amount numeric, p_installments_count integer,
  p_first_installment_date date, p_notes text default null
) returns uuid
language plpgsql
set search_path to 'public', 'extensions'
as $$
declare
  v_group_id uuid := gen_random_uuid();
  v_invoice_status text;
  v_invoice_total numeric;
  v_remaining numeric;
  v_total_repayment numeric;
  v_juros numeric;
  v_current_date date;
  v_target_invoice_id uuid;
  v_target_month integer;
  v_target_year integer;
  v_expense_category_id uuid;
  v_income_category_id uuid;
  v_origin_tx_id uuid;
  v_card_tx_id uuid;
  i integer;
begin
  select status, total_amount into v_invoice_status, v_invoice_total
  from public.invoices where id = p_invoice_id;
  if v_invoice_status is null then
    raise exception 'Fatura não encontrada';
  end if;

  select id into v_expense_category_id
  from public.categories
  where workspace_id is null and type = 'expense' and name = 'Pagamento Cartão';

  select id into v_income_category_id
  from public.categories
  where workspace_id is null and type = 'income' and name = 'Pagamento Antecipado';

  if p_down_payment_amount > 0 then
    if p_down_payment_account_id is null then
      raise exception 'Selecione a conta pra pagar a entrada';
    end if;

    insert into public.transactions (
      workspace_id, account_id, category_id, merchant_name, amount, type, date, notes, search_text
    ) values (
      p_workspace_id, p_down_payment_account_id, v_expense_category_id, 'Entrada Parcelamento de Fatura', p_down_payment_amount, 'expense', p_first_installment_date, p_notes, 'Entrada Parcelamento de Fatura'
    ) returning id into v_origin_tx_id;

    insert into public.transactions (
      workspace_id, credit_card_id, invoice_id, category_id, merchant_name, amount, type, date, search_text
    ) values (
      p_workspace_id, p_credit_card_id, p_invoice_id, v_income_category_id, 'Entrada Parcelamento de Fatura', p_down_payment_amount, 'income', p_first_installment_date, 'Entrada Parcelamento de Fatura'
    ) returning id into v_card_tx_id;

    insert into public.transfers (workspace_id, origin_transaction_id, destination_transaction_id, description)
    values (p_workspace_id, v_origin_tx_id, v_card_tx_id, 'Entrada Parcelamento de Fatura');

    update public.invoices set total_amount = total_amount - p_down_payment_amount where id = p_invoice_id;
  end if;

  v_remaining := v_invoice_total - p_down_payment_amount;
  v_total_repayment := p_installment_amount * p_installments_count;
  v_juros := v_total_repayment - v_remaining;

  if v_juros < 0 then
    update public.invoices set total_amount = total_amount + v_juros where id = p_invoice_id;
  end if;

  insert into public.recurrences (
    id, workspace_id, kind, origin, type, credit_card_id, merchant_name, notes, amount,
    period, anchor_date, start_number, total_count, created_by
  ) values (
    v_group_id, p_workspace_id, 'installment', 'invoice_plan', 'expense', p_credit_card_id,
    'Parcelamento de Fatura', p_notes, p_installment_amount,
    'monthly', public.recurrence_occurrence_date(p_first_installment_date, 'monthly', null, 1),
    1, p_installments_count, auth.uid()
  );

  for i in 1..p_installments_count loop
    v_current_date := public.recurrence_occurrence_date(p_first_installment_date, 'monthly', null, i);

    select out_month, out_year into v_target_month, v_target_year
    from public.compute_invoice_period_for_card(p_credit_card_id, v_current_date);

    v_target_invoice_id := public.get_or_create_invoice_for_card_period(p_credit_card_id, v_target_month, v_target_year);

    insert into public.transactions (
      workspace_id, credit_card_id, invoice_id, merchant_name, amount, type, date,
      recurrence_id, installment_group_id, installment_number, installment_total, search_text
    ) values (
      p_workspace_id, p_credit_card_id, v_target_invoice_id, 'Parcelamento de Fatura', p_installment_amount, 'expense', v_current_date,
      v_group_id, v_group_id, i, p_installments_count,
      'Parcelamento de Fatura (Parcela ' || i || '/' || p_installments_count || ')'
    );

    update public.invoices
    set total_amount = total_amount + p_installment_amount
    where id = v_target_invoice_id;
  end loop;

  return v_group_id;
end;
$$;

-- Cron: depois do effectuate_due_transactions (3h05 UTC).
select cron.schedule(
  'process-fixed-recurrences',
  '15 3 * * *',
  'select public.process_fixed_recurrences();'
);
