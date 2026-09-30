-- A pagar: tipos de dívida, "entra no fluxo de caixa" e financiamento.
--
-- Tipos (kind) são presets no front (categoria, multa/juros, rótulo da
-- referência); no banco só mudam 2 regras: item sem vencimento só em
-- 'personal' e financiamento tem itens gerados pelo contrato.
--
-- in_cashflow: itens em aberto caem na projeção de saldo no dia do
-- vencimento, na conta payment_account_id (dívida "morta" fica só registrada).
--
-- Financiamento (payable_financing, modelado no contrato habitacional CAIXA/
-- SFH): saldo devedor numa data de referência + sistema (Price/SAC) + taxa +
-- parcelas restantes geram as parcelas com a divisão amortização/juros/seguro/
-- taxa (_regenerate_financing). TR/IPCA não são projetados: a cada pagamento
-- a parcela vira o valor real e as futuras são recalculadas a partir do saldo.
-- Amortização extra reduz prazo ou parcela.
--
-- Pagamento ganha origem: 'account' (cria despesa, como antes), 'linked'
-- (liga um lançamento que já existe — débito automático / extrato do banco) e
-- 'fgts' (abate a dívida sem mexer em conta).

-- ─── Colunas novas ──────────────────────────────────────────────────────────
alter table public.payables
  add column kind text not null default 'other'
    check (kind in ('tax', 'financing', 'loan', 'agreement', 'overdue_bill', 'service', 'personal', 'other')),
  add column reference text,
  add column in_cashflow boolean not null default false,
  add column payment_account_id uuid references public.accounts(id) on delete set null;

alter table public.payable_items
  alter column due_date drop not null,
  add column installment_number integer,
  add column amortization numeric(12, 2),
  add column interest numeric(12, 2),
  add column insurance numeric(12, 2),
  add column admin_fee numeric(12, 2);

alter table public.payable_payments
  add column source text not null default 'account' check (source in ('account', 'linked', 'fgts')),
  add column amortization numeric(12, 2),
  add column interest numeric(12, 2),
  add column insurance numeric(12, 2),
  add column admin_fee numeric(12, 2);

-- Um lançamento vincula no máximo um pagamento.
create unique index payable_payments_transaction_uidx on public.payable_payments (transaction_id) where transaction_id is not null;

create table public.payable_financing (
  payable_id uuid primary key references public.payables(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  bank text,
  contract_number text,
  system text not null default 'price' check (system in ('price', 'sac')),
  annual_rate numeric(8, 4) not null check (annual_rate >= 0 and annual_rate <= 100),
  indexer text not null default 'none' check (indexer in ('tr', 'ipca', 'none')),
  reference_balance numeric(14, 2) not null check (reference_balance >= 0),
  reference_date date not null,
  remaining_months integer not null check (remaining_months between 1 and 600),
  due_day integer not null check (due_day between 1 and 31),
  insurance_monthly numeric(12, 2) not null default 0 check (insurance_monthly >= 0),
  admin_fee_monthly numeric(12, 2) not null default 0 check (admin_fee_monthly >= 0),
  updated_at timestamptz not null default now()
);

create table public.payable_amortizations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  payable_id uuid not null references public.payables(id) on delete cascade,
  date date not null,
  amount numeric(14, 2) not null check (amount > 0),
  mode text not null check (mode in ('reduce_term', 'reduce_payment')),
  source text not null check (source in ('account', 'linked', 'fgts')),
  transaction_id uuid references public.transactions(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index payable_amortizations_payable_idx on public.payable_amortizations (payable_id);
create unique index payable_amortizations_transaction_uidx on public.payable_amortizations (transaction_id) where transaction_id is not null;

alter table public.payable_financing enable row level security;
alter table public.payable_amortizations enable row level security;
-- Leitura pelos membros; escrita só pelas RPCs (security definer).
create policy payable_financing_member_read on public.payable_financing for select using (public.is_workspace_member(workspace_id));
create policy payable_amortizations_member_read on public.payable_amortizations for select using (public.is_workspace_member(workspace_id));

-- ─── Categoria Impostos › IPTU ──────────────────────────────────────────────
insert into public.categories (workspace_id, name, description, is_essential, parent_id, type, icon_slug, color)
select null, 'IPTU', 'Imposto sobre o imóvel (prefeitura)', true, p.id, 'expense', 'md-home', p.color
from public.categories p
where p.workspace_id is null and p.parent_id is null and p.name = 'Impostos' and p.type = 'expense'
  and not exists (select 1 from public.categories c where c.parent_id = p.id and c.name = 'IPTU');

-- ─── Financiamento: saldo e geração das parcelas ────────────────────────────
-- Saldo devedor: saldo de referência − amortização das parcelas pagas depois
-- da referência − amortizações extras a partir da referência.
create or replace function public.payable_financing_balance(p_payable_id uuid)
returns numeric
language sql
stable
security definer
set search_path to 'public'
as $$
  select greatest(0, round(f.reference_balance
    - coalesce((select sum(coalesce(pp.amortization, 0))
                from public.payable_payments pp
                join public.payable_items i on i.id = pp.payable_item_id
                where i.payable_id = f.payable_id and i.due_date > f.reference_date), 0)
    - coalesce((select sum(a.amount) from public.payable_amortizations a
                where a.payable_id = f.payable_id and a.date >= f.reference_date), 0), 2))
  from public.payable_financing f
  where f.payable_id = p_payable_id
$$;
revoke execute on function public.payable_financing_balance(uuid) from public, anon;
grant execute on function public.payable_financing_balance(uuid) to authenticated;

-- Dia d do mês (31 em mês curto = último dia).
create or replace function public.month_day(p_year integer, p_month integer, p_day integer)
returns date
language sql
immutable
as $$
  select make_date(p_year, p_month, least(p_day,
    extract(day from (make_date(p_year, p_month, 1) + interval '1 month' - interval '1 day'))::int))
$$;

-- Apaga as parcelas futuras sem pagamento e gera as que faltam a partir do
-- saldo atual. Parcelas com pagamento (mesmo parcial) ficam como estão.
create or replace function public._regenerate_financing(p_payable_id uuid)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  f public.payable_financing;
  v_saldo numeric;
  v_i numeric;
  v_kept integer;
  v_n integer;
  v_last_number integer;
  v_last_due date;
  v_base date;
  v_pmt numeric;
  v_amort_sac numeric;
  v_interest numeric;
  v_amort numeric;
  v_due date;
  k integer;
begin
  select * into f from public.payable_financing where payable_id = p_payable_id;
  if f.payable_id is null then
    return 0;
  end if;

  delete from public.payable_items i
  where i.payable_id = p_payable_id
    and not exists (select 1 from public.payable_payments pp where pp.payable_item_id = i.id);

  select count(*), max(installment_number), max(due_date)
    into v_kept, v_last_number, v_last_due
    from public.payable_items
    where payable_id = p_payable_id and due_date > f.reference_date;

  v_saldo := public.payable_financing_balance(p_payable_id);
  v_n := f.remaining_months - v_kept;
  if v_saldo <= 0.005 or v_n <= 0 then
    return 0;
  end if;

  v_i := f.annual_rate / 100 / 12;
  if f.system = 'price' then
    v_pmt := case when v_i = 0 then v_saldo / v_n else v_saldo * v_i / (1 - power(1 + v_i, -v_n)) end;
    v_pmt := round(v_pmt, 2);
  else
    v_amort_sac := round(v_saldo / v_n, 2);
  end if;

  -- Primeira parcela nova: mês seguinte à última (paga) ou à referência.
  v_base := coalesce(greatest(v_last_due, f.reference_date), f.reference_date);

  for k in 1..v_n loop
    v_due := public.month_day(
      extract(year from (date_trunc('month', v_base) + make_interval(months => k)))::int,
      extract(month from (date_trunc('month', v_base) + make_interval(months => k)))::int,
      f.due_day);
    v_interest := round(v_saldo * v_i, 2);
    if k = v_n then
      v_amort := v_saldo;
    elsif f.system = 'price' then
      v_amort := least(v_saldo, v_pmt - v_interest);
    else
      v_amort := least(v_saldo, v_amort_sac);
    end if;

    insert into public.payable_items (workspace_id, payable_id, description, amount, due_date, position,
                                      installment_number, amortization, interest, insurance, admin_fee)
    values (f.workspace_id, p_payable_id,
            'Parcela ' || (coalesce(v_last_number, 0) + k),
            v_amort + v_interest + f.insurance_monthly + f.admin_fee_monthly,
            v_due, coalesce(v_last_number, 0) + k,
            coalesce(v_last_number, 0) + k, v_amort, v_interest, f.insurance_monthly, f.admin_fee_monthly);

    v_saldo := v_saldo - v_amort;
    exit when v_saldo <= 0.005;
  end loop;

  return v_n;
end;
$$;
revoke execute on function public._regenerate_financing(uuid) from public, anon, authenticated;

-- ─── save_payable ───────────────────────────────────────────────────────────
-- Mesma da 20260930080000 + kind, reference, in_cashflow, payment_account_id e,
-- no financiamento, o contrato em p.financing (os itens vêm da geração, não
-- da lista enviada).
create or replace function public.save_payable(p jsonb)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_ws uuid;
  v_creditor text := btrim(coalesce(p ->> 'creditor', ''));
  v_category uuid := nullif(p ->> 'category_id', '')::uuid;
  v_items jsonb := coalesce(p -> 'items', '[]'::jsonb);
  v_kind text := coalesce(nullif(p ->> 'kind', ''), 'other');
  v_in_cashflow boolean := coalesce((p ->> 'in_cashflow')::boolean, false);
  v_account uuid := nullif(p ->> 'payment_account_id', '')::uuid;
  v_fine_mode text := coalesce(nullif(p ->> 'fine_mode', ''), 'none');
  v_fine_pct numeric := coalesce(nullif(p ->> 'fine_pct', '')::numeric, 0);
  v_fine_cap numeric := nullif(p ->> 'fine_cap_pct', '')::numeric;
  v_interest numeric := coalesce(nullif(p ->> 'interest_monthly_pct', '')::numeric, 0);
  v_fin jsonb := p -> 'financing';
  v_prev_kind text;
  v_keep uuid[];
  v_item jsonb;
  v_pos integer;
  v_item_id uuid;
  v_amount numeric;
  v_due date;
  v_paid numeric;
  v_blocked record;
begin
  if v_id is null then
    v_ws := nullif(p ->> 'workspace_id', '')::uuid;
  else
    select workspace_id, kind into v_ws, v_prev_kind from public.payables where id = v_id;
    if v_ws is null then
      raise exception 'A pagar não encontrado';
    end if;
  end if;
  if v_ws is null or not public.can_write_finance(v_ws) then
    raise exception 'Access denied';
  end if;
  if v_creditor = '' then
    raise exception 'Informe para quem é a dívida';
  end if;
  if v_kind not in ('tax', 'financing', 'loan', 'agreement', 'overdue_bill', 'service', 'personal', 'other') then
    raise exception 'Tipo de dívida inválido';
  end if;
  if v_prev_kind is not null and (v_prev_kind = 'financing') <> (v_kind = 'financing') then
    raise exception 'Financiamento não pode virar outro tipo (nem o contrário); crie um a pagar novo';
  end if;
  if v_kind <> 'financing' and (jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0) then
    raise exception 'Adicione pelo menos um item';
  end if;
  if v_kind = 'financing' and (v_fin is null or jsonb_typeof(v_fin) <> 'object') then
    raise exception 'Informe os dados do contrato';
  end if;
  if v_category is not null and not exists (
    select 1 from public.categories c
    where c.id = v_category and (c.workspace_id is null or c.workspace_id = v_ws)
      and coalesce(c.type, 'expense') in ('expense', 'both')
  ) then
    raise exception 'Categoria inválida';
  end if;
  if v_account is not null and not exists (select 1 from public.accounts where id = v_account and workspace_id = v_ws) then
    raise exception 'Conta inválida';
  end if;
  if v_in_cashflow and v_account is null then
    raise exception 'Escolha a conta em que a dívida entra no fluxo de caixa';
  end if;

  if v_fine_mode not in ('none', 'fixed', 'daily') then
    raise exception 'Tipo de multa inválido';
  end if;
  if v_fine_pct < 0 or v_fine_pct > 100 or v_interest < 0 or v_interest > 100
     or (v_fine_cap is not null and (v_fine_cap < 0 or v_fine_cap > 100)) then
    raise exception 'Percentuais de multa e juros precisam estar entre 0 e 100';
  end if;
  if v_fine_mode = 'none' then
    v_fine_pct := 0;
    v_fine_cap := null;
  elsif v_fine_mode = 'fixed' then
    v_fine_cap := null;
  end if;

  if v_id is null then
    insert into public.payables (workspace_id, creditor, description, category_id, notes,
                                 fine_mode, fine_pct, fine_cap_pct, interest_monthly_pct,
                                 kind, reference, in_cashflow, payment_account_id)
    values (v_ws, v_creditor, nullif(btrim(coalesce(p ->> 'description', '')), ''), v_category,
            nullif(btrim(coalesce(p ->> 'notes', '')), ''),
            v_fine_mode, v_fine_pct, v_fine_cap, v_interest,
            v_kind, nullif(btrim(coalesce(p ->> 'reference', '')), ''), v_in_cashflow, v_account)
    returning id into v_id;
  else
    update public.payables set
      creditor = v_creditor,
      description = nullif(btrim(coalesce(p ->> 'description', '')), ''),
      category_id = v_category,
      notes = nullif(btrim(coalesce(p ->> 'notes', '')), ''),
      fine_mode = v_fine_mode,
      fine_pct = v_fine_pct,
      fine_cap_pct = v_fine_cap,
      interest_monthly_pct = v_interest,
      kind = v_kind,
      reference = nullif(btrim(coalesce(p ->> 'reference', '')), ''),
      in_cashflow = v_in_cashflow,
      payment_account_id = v_account
    where id = v_id;
  end if;

  -- ── Financiamento: grava o contrato e gera as parcelas ──
  if v_kind = 'financing' then
    if coalesce(nullif(v_fin ->> 'annual_rate', '')::numeric, -1) < 0
       or coalesce(nullif(v_fin ->> 'reference_balance', '')::numeric, -1) < 0
       or nullif(v_fin ->> 'reference_date', '') is null
       or coalesce(nullif(v_fin ->> 'remaining_months', '')::int, 0) < 1
       or coalesce(nullif(v_fin ->> 'due_day', '')::int, 0) not between 1 and 31 then
      raise exception 'Preencha taxa, saldo devedor, data de referência, parcelas restantes e dia de vencimento';
    end if;
    insert into public.payable_financing (payable_id, workspace_id, bank, contract_number, system, annual_rate, indexer,
                                          reference_balance, reference_date, remaining_months, due_day,
                                          insurance_monthly, admin_fee_monthly, updated_at)
    values (v_id, v_ws,
            nullif(btrim(coalesce(v_fin ->> 'bank', '')), ''),
            nullif(btrim(coalesce(v_fin ->> 'contract_number', '')), ''),
            coalesce(nullif(v_fin ->> 'system', ''), 'price'),
            (v_fin ->> 'annual_rate')::numeric,
            coalesce(nullif(v_fin ->> 'indexer', ''), 'none'),
            round((v_fin ->> 'reference_balance')::numeric, 2),
            (v_fin ->> 'reference_date')::date,
            (v_fin ->> 'remaining_months')::int,
            (v_fin ->> 'due_day')::int,
            round(coalesce(nullif(v_fin ->> 'insurance_monthly', '')::numeric, 0), 2),
            round(coalesce(nullif(v_fin ->> 'admin_fee_monthly', '')::numeric, 0), 2),
            now())
    on conflict (payable_id) do update set
      bank = excluded.bank, contract_number = excluded.contract_number, system = excluded.system,
      annual_rate = excluded.annual_rate, indexer = excluded.indexer,
      reference_balance = excluded.reference_balance, reference_date = excluded.reference_date,
      remaining_months = excluded.remaining_months, due_day = excluded.due_day,
      insurance_monthly = excluded.insurance_monthly, admin_fee_monthly = excluded.admin_fee_monthly,
      updated_at = now();
    perform public._regenerate_financing(v_id);
    return v_id;
  end if;

  -- ── Demais tipos: lista de itens enviada ──
  select coalesce(array_agg(nullif(x ->> 'id', '')::uuid) filter (where nullif(x ->> 'id', '') is not null), '{}')
    into v_keep from jsonb_array_elements(v_items) x;

  select i.description, i.due_date into v_blocked
    from public.payable_items i
    where i.payable_id = v_id and not (i.id = any(v_keep))
      and exists (select 1 from public.payable_payments pp where pp.payable_item_id = i.id)
    limit 1;
  if found then
    raise exception 'O item % (%) já tem pagamento e não pode ser removido',
      coalesce(v_blocked.description, 'sem descrição'), coalesce(to_char(v_blocked.due_date, 'DD/MM/YYYY'), 'sem vencimento');
  end if;
  delete from public.payable_items where payable_id = v_id and not (id = any(v_keep));

  for v_item, v_pos in select value, ordinality from jsonb_array_elements(v_items) with ordinality loop
    v_amount := round((v_item ->> 'amount')::numeric, 2);
    v_due := nullif(v_item ->> 'due_date', '')::date;
    if coalesce(v_amount, 0) <= 0 then
      raise exception 'Informe um valor maior que zero em todos os itens';
    end if;
    if v_due is null and v_kind <> 'personal' then
      raise exception 'Informe o vencimento de todos os itens';
    end if;
    v_item_id := nullif(v_item ->> 'id', '')::uuid;

    if v_item_id is null then
      insert into public.payable_items (workspace_id, payable_id, description, amount, due_date, position)
      values (v_ws, v_id, nullif(btrim(coalesce(v_item ->> 'description', '')), ''), v_amount, v_due, v_pos);
    else
      if not exists (select 1 from public.payable_items where id = v_item_id and payable_id = v_id) then
        raise exception 'Item inválido';
      end if;
      select coalesce(sum(amount), 0) into v_paid from public.payable_payments where payable_item_id = v_item_id;
      if v_amount < v_paid - 0.005 then
        raise exception 'O item de % já tem % pago; o valor não pode ficar menor',
          coalesce(to_char(v_due, 'DD/MM/YYYY'), 'sem vencimento'), public.format_brl(v_paid);
      end if;
      update public.payable_items set
        description = nullif(btrim(coalesce(v_item ->> 'description', '')), ''),
        amount = v_amount, due_date = v_due, position = v_pos
      where id = v_item_id;
    end if;
  end loop;

  return v_id;
end;
$$;

-- ─── Vínculo de lançamento existente ────────────────────────────────────────
-- Despesa do mesmo espaço, ainda não ligada a pagamento nem amortização.
create or replace function public._check_linkable_transaction(p_transaction_id uuid, p_workspace_id uuid)
returns public.transactions
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  t public.transactions;
begin
  select * into t from public.transactions where id = p_transaction_id;
  if t.id is null or t.workspace_id <> p_workspace_id then
    raise exception 'Lançamento não encontrado';
  end if;
  if t.type <> 'expense' then
    raise exception 'Só dá para vincular uma despesa';
  end if;
  if exists (select 1 from public.payable_payments where transaction_id = t.id)
     or exists (select 1 from public.payable_amortizations where transaction_id = t.id) then
    raise exception 'Esse lançamento já está vinculado a outro pagamento';
  end if;
  return t;
end;
$$;
revoke execute on function public._check_linkable_transaction(uuid, uuid) from public, anon, authenticated;

-- ─── register_payable_payment ───────────────────────────────────────────────
-- p_source: 'account' cria a despesa (principal em amount, multa+juros em
-- fees); 'linked' liga p_transaction_id; 'fgts' sem transação.
-- Financiamento: paga a parcela inteira de uma vez; p_breakdown traz a
-- divisão real {amortization, interest, insurance, admin_fee} — a parcela
-- passa a ter o valor real e as futuras são recalculadas.
drop function if exists public.register_payable_payment(uuid, uuid, numeric, date, text, numeric, numeric);

create or replace function public.register_payable_payment(
  p_item_id uuid,
  p_account_id uuid,
  p_amount numeric,
  p_date date,
  p_notes text default null,
  p_fine numeric default 0,
  p_interest numeric default 0,
  p_source text default 'account',
  p_transaction_id uuid default null,
  p_breakdown jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  it public.payable_items;
  pb public.payables;
  v_paid numeric;
  v_amount numeric := round(coalesce(p_amount, 0), 2);
  v_fine numeric := round(coalesce(p_fine, 0), 2);
  v_interest numeric := round(coalesce(p_interest, 0), 2);
  v_source text := coalesce(nullif(p_source, ''), 'account');
  v_financing boolean;
  v_amort numeric;
  v_int numeric;
  v_ins numeric;
  v_adm numeric;
  v_tx uuid;
begin
  select * into it from public.payable_items where id = p_item_id for update;
  if it.id is null then
    raise exception 'Item não encontrado';
  end if;
  if not public.can_write_finance(it.workspace_id) then
    raise exception 'Access denied';
  end if;
  select * into pb from public.payables where id = it.payable_id;
  if pb.closed_at is not null then
    raise exception 'Esse a pagar está encerrado';
  end if;
  if v_source not in ('account', 'linked', 'fgts') then
    raise exception 'Origem do pagamento inválida';
  end if;
  if v_fine < 0 or v_interest < 0 then
    raise exception 'Multa e juros não podem ser negativos';
  end if;
  if p_date is null then
    raise exception 'Informe a data do pagamento';
  end if;

  v_financing := pb.kind = 'financing';
  select coalesce(sum(amount), 0) into v_paid from public.payable_payments where payable_item_id = it.id;

  if v_financing then
    if v_paid > 0 then
      raise exception 'Essa parcela já foi paga';
    end if;
    v_amort := round(coalesce(nullif(p_breakdown ->> 'amortization', '')::numeric, it.amortization, 0), 2);
    v_int := round(coalesce(nullif(p_breakdown ->> 'interest', '')::numeric, it.interest, 0), 2);
    v_ins := round(coalesce(nullif(p_breakdown ->> 'insurance', '')::numeric, it.insurance, 0), 2);
    v_adm := round(coalesce(nullif(p_breakdown ->> 'admin_fee', '')::numeric, it.admin_fee, 0), 2);
    if least(v_amort, v_int, v_ins, v_adm) < 0 then
      raise exception 'Valores da parcela não podem ser negativos';
    end if;
    v_amount := v_amort + v_int + v_ins + v_adm;
  elsif v_amount > it.amount - v_paid + 0.005 then
    raise exception 'Valor maior que o que falta nesse item (%)', public.format_brl(greatest(0, it.amount - v_paid));
  end if;
  if v_amount <= 0 then
    raise exception 'Informe um valor maior que zero';
  end if;

  if v_source = 'account' then
    if not exists (select 1 from public.accounts where id = p_account_id and workspace_id = it.workspace_id) then
      raise exception 'Conta inválida';
    end if;
    insert into public.transactions (
      workspace_id, account_id, category_id, category_source, merchant_name, notes,
      amount, fees, type, date, due_date, done, source
    ) values (
      it.workspace_id, p_account_id, pb.category_id, 'manual',
      pb.creditor || coalesce(' · ' || nullif(btrim(it.description), ''), coalesce(' · ' || nullif(btrim(pb.description), ''), '')),
      nullif(btrim(coalesce(p_notes, '')), ''),
      v_amount, nullif(v_fine + v_interest, 0), 'expense', p_date, p_date, true, 'manual'
    ) returning id into v_tx;
  elsif v_source = 'linked' then
    perform public._check_linkable_transaction(p_transaction_id, it.workspace_id);
    v_tx := p_transaction_id;
  end if;

  insert into public.payable_payments (workspace_id, payable_item_id, transaction_id, amount, fine_amount, interest_amount,
                                       paid_at, source, amortization, interest, insurance, admin_fee)
  values (it.workspace_id, it.id, v_tx, v_amount, v_fine, v_interest, p_date, v_source,
          case when v_financing then v_amort end, case when v_financing then v_int end,
          case when v_financing then v_ins end, case when v_financing then v_adm end);

  if v_financing then
    -- A parcela vira o valor real; as futuras seguem o saldo real.
    update public.payable_items set amount = v_amount, amortization = v_amort, interest = v_int,
      insurance = v_ins, admin_fee = v_adm where id = it.id;
    perform public._regenerate_financing(pb.id);
  end if;

  return v_tx;
end;
$$;

revoke execute on function public.register_payable_payment(uuid, uuid, numeric, date, text, numeric, numeric, text, uuid, jsonb) from public, anon;
grant execute on function public.register_payable_payment(uuid, uuid, numeric, date, text, numeric, numeric, text, uuid, jsonb) to authenticated;

-- ─── Amortização extra ──────────────────────────────────────────────────────
-- reduce_term: mantém a parcela (amortização + juros) e encurta o prazo;
-- reduce_payment: mantém o prazo e a parcela cai.
create or replace function public.register_extra_amortization(
  p_payable_id uuid,
  p_date date,
  p_amount numeric,
  p_mode text,
  p_source text,
  p_account_id uuid default null,
  p_transaction_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  pb public.payables;
  f public.payable_financing;
  v_amount numeric := round(coalesce(p_amount, 0), 2);
  v_saldo numeric;
  v_i numeric;
  v_next record;
  v_kept integer;
  v_n integer;
  v_tx uuid;
  v_category uuid;
  v_id uuid;
begin
  select * into pb from public.payables where id = p_payable_id for update;
  if pb.id is null then
    raise exception 'A pagar não encontrado';
  end if;
  if not public.can_write_finance(pb.workspace_id) then
    raise exception 'Access denied';
  end if;
  select * into f from public.payable_financing where payable_id = pb.id;
  if f.payable_id is null then
    raise exception 'Amortização extra é só para financiamento';
  end if;
  if pb.closed_at is not null then
    raise exception 'Esse a pagar está encerrado';
  end if;
  if p_mode not in ('reduce_term', 'reduce_payment') then
    raise exception 'Escolha reduzir prazo ou reduzir parcela';
  end if;
  if coalesce(p_source, '') not in ('account', 'linked', 'fgts') then
    raise exception 'Origem inválida';
  end if;
  if p_date is null or p_date < f.reference_date then
    raise exception 'Data da amortização precisa ser a partir da data de referência do saldo';
  end if;
  v_saldo := public.payable_financing_balance(pb.id);
  if v_amount <= 0 or v_amount > v_saldo + 0.005 then
    raise exception 'Valor precisa ser maior que zero e até o saldo devedor (%)', public.format_brl(v_saldo);
  end if;

  -- Parcela atual (amortização + juros) da próxima em aberto, pra reduzir prazo.
  select i.amortization, i.interest into v_next
    from public.payable_items i
    where i.payable_id = pb.id and not exists (select 1 from public.payable_payments pp where pp.payable_item_id = i.id)
    order by i.due_date limit 1;

  if p_source = 'account' then
    if not exists (select 1 from public.accounts where id = p_account_id and workspace_id = pb.workspace_id) then
      raise exception 'Conta inválida';
    end if;
    v_category := coalesce(pb.category_id, (
      select c.id from public.categories c join public.categories p on p.id = c.parent_id
      where c.workspace_id is null and c.name = 'Financiamento' and p.name = 'Dívidas e Empréstimos' limit 1));
    insert into public.transactions (workspace_id, account_id, category_id, category_source, merchant_name,
                                     amount, type, date, due_date, done, source)
    values (pb.workspace_id, p_account_id, v_category, 'manual', pb.creditor || ' · Amortização extra',
            v_amount, 'expense', p_date, p_date, true, 'manual')
    returning id into v_tx;
  elsif p_source = 'linked' then
    perform public._check_linkable_transaction(p_transaction_id, pb.workspace_id);
    v_tx := p_transaction_id;
  end if;

  insert into public.payable_amortizations (workspace_id, payable_id, date, amount, mode, source, transaction_id)
  values (pb.workspace_id, pb.id, p_date, v_amount, p_mode, p_source, v_tx)
  returning id into v_id;

  select count(*) into v_kept from public.payable_items
    where payable_id = pb.id and due_date > f.reference_date
      and exists (select 1 from public.payable_payments pp where pp.payable_item_id = payable_items.id);
  v_saldo := v_saldo - v_amount;

  if p_mode = 'reduce_term' and v_saldo > 0.005 and v_next.amortization is not null then
    v_i := f.annual_rate / 100 / 12;
    if f.system = 'sac' then
      v_n := ceil(v_saldo / greatest(v_next.amortization, 0.01));
    elsif v_i = 0 then
      v_n := ceil(v_saldo / greatest(v_next.amortization + v_next.interest, 0.01));
    elsif v_saldo * v_i >= (v_next.amortization + v_next.interest) then
      v_n := f.remaining_months - v_kept; -- parcela não cobre juros: mantém o prazo
    else
      v_n := ceil(-ln(1 - v_saldo * v_i / (v_next.amortization + v_next.interest)) / ln(1 + v_i));
    end if;
    update public.payable_financing set remaining_months = greatest(1, v_kept + least(v_n, remaining_months - v_kept)), updated_at = now()
      where payable_id = pb.id;
  end if;

  perform public._regenerate_financing(pb.id);
  return v_id;
end;
$$;

revoke execute on function public.register_extra_amortization(uuid, date, numeric, text, text, uuid, uuid) from public, anon;
grant execute on function public.register_extra_amortization(uuid, date, numeric, text, text, uuid, uuid) to authenticated;

-- ─── Resumo anual (declaração de IR) ────────────────────────────────────────
create or replace function public.get_payable_annual_summary(p_payable_id uuid, p_year integer)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  pb public.payables;
  f public.payable_financing;
  v_from date := make_date(p_year, 1, 1);
  v_to date := make_date(p_year, 12, 31);
  r record;
  v_extra numeric;
  v_balance numeric;
begin
  select * into pb from public.payables where id = p_payable_id;
  if pb.id is null or not public.is_workspace_member(pb.workspace_id) then
    raise exception 'Access denied';
  end if;
  select * into f from public.payable_financing where payable_id = pb.id;

  select coalesce(sum(pp.amount), 0) as principal,
         coalesce(sum(pp.amortization), 0) as amortization,
         coalesce(sum(pp.interest), 0) as interest,
         coalesce(sum(pp.insurance), 0) as insurance,
         coalesce(sum(pp.admin_fee), 0) as admin_fee,
         coalesce(sum(pp.fine_amount), 0) as fine,
         coalesce(sum(pp.interest_amount), 0) as late_interest,
         count(*) as payments
    into r
    from public.payable_payments pp
    join public.payable_items i on i.id = pp.payable_item_id
    where i.payable_id = pb.id and pp.paid_at between v_from and v_to;

  select coalesce(sum(amount), 0) into v_extra from public.payable_amortizations
    where payable_id = pb.id and date between v_from and v_to;

  if f.payable_id is not null then
    -- Só dá pra saber o saldo em 31/12 a partir da data de referência.
    if v_to >= f.reference_date then
      v_balance := greatest(0, round(f.reference_balance
        - coalesce((select sum(coalesce(pp.amortization, 0)) from public.payable_payments pp
                    join public.payable_items i on i.id = pp.payable_item_id
                    where i.payable_id = pb.id and i.due_date > f.reference_date and pp.paid_at <= v_to), 0)
        - coalesce((select sum(a.amount) from public.payable_amortizations a
                    where a.payable_id = pb.id and a.date >= f.reference_date and a.date <= v_to), 0), 2));
    end if;
  else
    v_balance := greatest(0, round(
      coalesce((select sum(amount) from public.payable_items where payable_id = pb.id), 0)
      - coalesce((select sum(pp.amount) from public.payable_payments pp join public.payable_items i on i.id = pp.payable_item_id
                  where i.payable_id = pb.id and pp.paid_at <= v_to), 0), 2));
  end if;

  return jsonb_build_object(
    'year', p_year,
    'payments', r.payments,
    'amortization', r.amortization,
    'interest', r.interest,
    'insurance', r.insurance,
    'admin_fee', r.admin_fee,
    'late_fine', r.fine,
    'late_interest', r.late_interest,
    'extra_amortization', v_extra,
    'total_paid', round(r.principal + r.fine + r.late_interest + v_extra, 2),
    'balance_end', v_balance
  );
end;
$$;

revoke execute on function public.get_payable_annual_summary(uuid, integer) from public, anon;
grant execute on function public.get_payable_annual_summary(uuid, integer) to authenticated;

-- ─── Projeção de saldo: dívidas que entram no fluxo ─────────────────────────
-- Mesma função da 20260930050000_cashflow_projection + bloco 'payable'.
create or replace function "public"."_cashflow_projection"(p_workspace_id uuid, p_days integer default 45)
returns jsonb
language sql
stable
set search_path to 'public'
as $$
  with params as (
    select public.local_today() as today, public.local_today() + greatest(p_days, 1) as last_day
  ),
  acc as (
    select a.id, a.name
    from public.accounts a
    where a.workspace_id = p_workspace_id and not coalesce(a.exclude_from_totals, false)
  ),
  start_bal as (
    select a.id,
           coalesce(sum(public.transaction_balance_effect(t.type, t.amount, t.fees)) filter (where t.done), 0) as bal
    from acc a left join public.transactions t on t.account_id = a.id
    group by a.id
  ),
  events as (
    select greatest(coalesce(t.due_date, (t.date at time zone 'UTC')::date), p.today) as d,
           t.account_id,
           coalesce(nullif(btrim(t.merchant_name), ''), 'Lançamento') as name,
           public.transaction_balance_effect(t.type, t.amount, t.fees) as eff,
           case when t.type = 'transfer' then 'transfer' else 'transaction' end as kind,
           t.id as ref_id
    from public.transactions t
    join acc a on a.id = t.account_id
    cross join params p
    left join public.categories c on c.id = t.category_id
    where not t.done
      and coalesce(t.due_date, (t.date at time zone 'UTC')::date) <= p.last_day
      and coalesce(c.name, '') <> 'Pagamento Cartão'
    union all
    select greatest(i.due_date, p.today),
           cc.default_payment_account_id,
           'Fatura ' || cc.name,
           -i.total_amount,
           'invoice',
           i.id
    from public.invoices i
    join public.credit_cards cc on cc.id = i.credit_card_id
    cross join params p
    where cc.workspace_id = p_workspace_id
      and not coalesce(cc.archived, false)
      and coalesce(cc.card_type, 'standard') <> 'benefit'
      and i.status <> 'paid'
      and i.total_amount > 0.005
      and i.due_date <= p.last_day
    union all
    -- A pagar marcado "entra no fluxo": item em aberto no vencimento (vencido → hoje).
    select greatest(pi.due_date, p.today),
           pb.payment_account_id,
           pb.creditor || coalesce(' · ' || nullif(btrim(pi.description), ''), ''),
           -(pi.amount - coalesce((select sum(pp.amount) from public.payable_payments pp where pp.payable_item_id = pi.id), 0)),
           'payable',
           pi.id
    from public.payable_items pi
    join public.payables pb on pb.id = pi.payable_id
    join acc a on a.id = pb.payment_account_id
    cross join params p
    where pb.workspace_id = p_workspace_id
      and pb.in_cashflow
      and pb.closed_at is null
      and pi.due_date is not null
      and pi.due_date <= p.last_day
      and pi.amount - coalesce((select sum(pp.amount) from public.payable_payments pp where pp.payable_item_id = pi.id), 0) > 0.005
  ),
  days as (
    select gs::date as d from params p, generate_series(p.today, p.last_day, interval '1 day') gs
  ),
  total as (
    select dd.d,
           round((select coalesce(sum(bal), 0) from start_bal)
                 + coalesce((select sum(e.eff) from events e where e.d <= dd.d), 0), 2) as bal
    from days dd
  ),
  neg as (
    select min(d) as first_neg from total where bal < -0.005
  ),
  neg_end as (
    select (select min(t.d) from total t, neg n where n.first_neg is not null and t.d > n.first_neg and t.bal >= -0.005) - 1 as last_neg
  ),
  lowest as (
    select d, bal from total order by bal asc, d asc limit 1
  ),
  per_account as (
    select a.id, a.name, dd.d,
           round(sb.bal + coalesce((select sum(e.eff) from events e where e.account_id = a.id and e.d <= dd.d), 0), 2) as bal
    from acc a join start_bal sb on sb.id = a.id cross join days dd
  ),
  account_warn as (
    select distinct on (id) id, name, d, bal
    from per_account
    where bal < -0.005
    order by id, bal asc, d asc
  )
  select jsonb_build_object(
    'today', (select today from params),
    'last_day', (select last_day from params),
    'start_balance', (select round(coalesce(sum(bal), 0), 2) from start_bal),
    'final_balance', (select bal from total order by d desc limit 1),
    'min', (select jsonb_build_object('date', d, 'balance', bal) from lowest),
    'negative_from', (select first_neg from neg),
    'negative_to', (select case when n.first_neg is null then null else coalesce(ne.last_neg, (select last_day from params)) end from neg n, neg_end ne),
    'days', coalesce((select jsonb_agg(jsonb_build_object('date', d, 'balance', bal) order by d) from total), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('date', e.d, 'name', e.name, 'amount', round(e.eff, 2), 'kind', e.kind, 'account', a.name, 'ref_id', e.ref_id) order by e.d, e.eff)
                        from events e left join acc a on a.id = e.account_id), '[]'::jsonb),
    'account_warnings', coalesce((select jsonb_agg(jsonb_build_object('account_id', id, 'account', name, 'date', d, 'balance', bal) order by d) from account_warn), '[]'::jsonb)
  )
$$;
