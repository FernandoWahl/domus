-- Débito técnico do commit 9baf947: fatura de cada parcela decidia pela
-- DATA (recalculada mês a mês), não pelo PERÍODO real. Perto da borda do
-- fechamento dinâmico do cartão (due_day - closing_days_buffer), duas
-- parcelas podiam cair na mesma fatura ou pular uma (bug real: PET LOVE
-- 1/3 e 2/3 na mesma fatura de novembro/2026, pulando dezembro).
--
-- Regra nova: 1ª ocorrência de uma série continua pela data real (não tem
-- "anterior" pra andar a partir dela) — ou pela fatura ESCOLHIDA, se
-- create_recurrence receber first_invoice_month/first_invoice_year (pergunta
-- do usuário: "a primeira parcela eu não deveria escolher a fatura?"). Da 2ª
-- em diante, pega a fatura da ocorrência anterior da MESMA série e usa o
-- próximo período — nunca mais recalcula por data. Isso torna colisão/pulo
-- estruturalmente impossível: cada parcela é sempre exatamente 1 fatura
-- depois da anterior. Só vale pra period='monthly' (sempre o caso de
-- kind='fixed'; é o caso comum de kind='installment'). period='custom'
-- (intervalo em dias) segue pela data, como antes — "andar +1 mês" não é
-- uma regra válida ali.
--
-- create_installment_transaction_card (usada por import-transactions) já foi
-- refatorada em 20260925020000_recurrences.sql pra ser um wrapper fino de
-- create_recurrence (kind='installment') — herda esta correção de graça, sem
-- precisar mudar. Nada a fazer ali.

-- p_invoice_month/p_invoice_year: quando informados, forçam a fatura dessa
-- ocorrência específica (get_or_create_invoice_for_card_period) — pula tanto
-- o cálculo por data quanto o andar-a-partir-da-anterior. Parâmetros extras
-- no final, com default — chamada existente (6 args, sem nome) continua
-- igual. "create or replace" com assinatura diferente cria um OVERLOAD, não
-- substitui — precisa dropar a versão de 6 args primeiro.
drop function if exists "public"."recurrence_insert_occurrence"(uuid, integer, date, numeric, boolean, text);

create or replace function "public"."recurrence_insert_occurrence"(
  p_recurrence_id uuid, p_number integer, p_date date, p_amount numeric,
  p_done boolean, p_source text, p_invoice_month integer default null, p_invoice_year integer default null
)
returns uuid
language plpgsql
set search_path to 'public'
as $$
declare
  r public.recurrences;
  v_tx_id uuid;
  v_transfer_id uuid;
  v_invoice_id uuid;
  v_total integer;
  v_date date := p_date;
  v_prev_month integer;
  v_prev_year integer;
  v_next_month integer;
  v_next_year integer;
begin
  select * into r from public.recurrences where id = p_recurrence_id;
  v_total := case when r.kind = 'installment' then r.total_count end;

  if r.credit_card_id is null then
    v_date := public.adjust_business_day(p_date, r.business_day_rule);
  end if;

  if r.type = 'transfer' then
    v_transfer_id := public.create_transfer(
      r.workspace_id, r.account_id, r.destination_account_id, p_amount, v_date,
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
      if p_invoice_month is not null and p_invoice_year is not null then
        v_invoice_id := public.get_or_create_invoice_for_card_period(r.credit_card_id, p_invoice_month, p_invoice_year);
      else
        if r.period = 'monthly' then
          select i.month, i.year into v_prev_month, v_prev_year
          from public.transactions t
          join public.invoices i on i.id = t.invoice_id
          where t.recurrence_id = r.id and t.installment_number = p_number - 1
          limit 1;
        end if;

        if v_prev_month is not null then
          v_next_month := case when v_prev_month = 12 then 1 else v_prev_month + 1 end;
          v_next_year := case when v_prev_month = 12 then v_prev_year + 1 else v_prev_year end;
          v_invoice_id := public.get_or_create_invoice_for_card_period(r.credit_card_id, v_next_month, v_next_year);
        else
          v_invoice_id := public.get_or_create_invoice_for_card(r.credit_card_id, v_date);
        end if;
      end if;
    end if;

    insert into public.transactions (
      workspace_id, account_id, credit_card_id, invoice_id, category_id,
      merchant_name, notes, amount, type, date, done,
      recurrence_id, installment_group_id, installment_number, installment_total,
      search_text, source, created_by
    ) values (
      r.workspace_id, r.account_id, r.credit_card_id, v_invoice_id, r.category_id,
      r.merchant_name, r.notes, p_amount, r.type, v_date, coalesce(p_done, false),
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

-- create_recurrence ganha 2 chaves opcionais no jsonb: first_invoice_month/
-- first_invoice_year — forçam a fatura só da 1ª ocorrência gerada (a âncora;
-- as seguintes continuam andando fatura-a-fatura a partir dela). Ignoradas
-- se vazias (comportamento de hoje).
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
  v_first_invoice_month integer := nullif(p->>'first_invoice_month', '')::integer;
  v_first_invoice_year integer := nullif(p->>'first_invoice_year', '')::integer;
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
        v_value, v_done and n = v_start, 'manual',
        case when n = v_start then v_first_invoice_month end,
        case when n = v_start then v_first_invoice_year end
      );
    end loop;
  else
    -- 1ª ocorrência com o "Efetivada" do formulário; as seguintes pelo cron.
    v_ids := v_ids || public.recurrence_insert_occurrence(v_id, 1, v_first, v_base, v_done, 'manual', v_first_invoice_month, v_first_invoice_year);
    update public.recurrences
    set next_number = 2, next_date = public.recurrence_occurrence_date(v_first, 'monthly', null, 1)
    where id = v_id;
    v_ids := v_ids || public.recurrence_fill_fixed(v_id, 'manual');
  end if;

  return jsonb_build_object('recurrence_id', v_id, 'transaction_ids', to_jsonb(v_ids));
end;
$$;
