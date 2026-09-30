-- A pagar: dívidas que ficam FORA do fluxo geral (IPTU, empréstimo com
-- parente...). Espelho do A receber (20260930040000_receivables.sql), mas com
-- itens livres: cada item tem descrição, valor e vencimento próprios (o front
-- tem um atalho que gera N parcelas iguais e só preenche a lista).
--
-- Item em aberto NÃO é transação: não mexe em saldo, projeção
-- (_cashflow_projection), efetivação automática nem orçamento. Só o
-- pagamento vira despesa efetivada na conta escolhida (register_payable_payment),
-- ligada em payable_payments. Apagar essa despesa apaga o pagamento e o item
-- volta a ficar em aberto (mesma regra do a receber).

create table public.payables (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  creditor text not null check (length(btrim(creditor)) > 0),
  description text,
  category_id uuid references public.categories(id) on delete set null,
  notes text,
  closed_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create index payables_workspace_idx on public.payables (workspace_id);

create table public.payable_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  payable_id uuid not null references public.payables(id) on delete cascade,
  description text,
  amount numeric(12, 2) not null check (amount > 0),
  due_date date not null,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index payable_items_payable_idx on public.payable_items (payable_id);
create index payable_items_workspace_due_idx on public.payable_items (workspace_id, due_date);

create table public.payable_payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  payable_item_id uuid not null references public.payable_items(id) on delete cascade,
  -- Apagar a despesa apaga o pagamento (o item volta a ficar em aberto).
  transaction_id uuid references public.transactions(id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  paid_at date not null,
  created_at timestamptz not null default now()
);

create index payable_payments_item_idx on public.payable_payments (payable_item_id);

alter table public.payables enable row level security;
alter table public.payable_items enable row level security;
alter table public.payable_payments enable row level security;

create policy payables_member_read on public.payables for select using (public.is_workspace_member(workspace_id));
create policy payables_finance_insert on public.payables for insert with check (public.can_write_finance(workspace_id));
create policy payables_finance_update on public.payables for update using (public.can_write_finance(workspace_id)) with check (public.can_write_finance(workspace_id));
create policy payables_finance_delete on public.payables for delete using (public.can_write_finance(workspace_id));

create policy payable_items_member_read on public.payable_items for select using (public.is_workspace_member(workspace_id));
create policy payable_items_finance_insert on public.payable_items for insert with check (public.can_write_finance(workspace_id));
create policy payable_items_finance_update on public.payable_items for update using (public.can_write_finance(workspace_id)) with check (public.can_write_finance(workspace_id));
create policy payable_items_finance_delete on public.payable_items for delete using (public.can_write_finance(workspace_id));

create policy payable_payments_member_read on public.payable_payments for select using (public.is_workspace_member(workspace_id));
create policy payable_payments_finance_insert on public.payable_payments for insert with check (public.can_write_finance(workspace_id));
create policy payable_payments_finance_update on public.payable_payments for update using (public.can_write_finance(workspace_id)) with check (public.can_write_finance(workspace_id));
create policy payable_payments_finance_delete on public.payable_payments for delete using (public.can_write_finance(workspace_id));

-- ─── save_payable ───────────────────────────────────────────────────────────
-- Cria ou edita o a pagar e a lista de itens numa transação só.
--   p = { id?, workspace_id (só na criação), creditor, description?,
--         category_id?, notes?, items: [{ id?, description?, amount, due_date }] }
-- Item com id atualiza, sem id insere, ausente da lista é apagado. Item que já
-- tem pagamento não pode sumir nem ficar menor que o que já foi pago.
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
    select workspace_id into v_ws from public.payables where id = v_id;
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
  if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 then
    raise exception 'Adicione pelo menos um item';
  end if;
  if v_category is not null and not exists (
    select 1 from public.categories c
    where c.id = v_category and (c.workspace_id is null or c.workspace_id = v_ws)
      and coalesce(c.type, 'expense') in ('expense', 'both')
  ) then
    raise exception 'Categoria inválida';
  end if;

  if v_id is null then
    insert into public.payables (workspace_id, creditor, description, category_id, notes)
    values (v_ws, v_creditor, nullif(btrim(coalesce(p ->> 'description', '')), ''), v_category,
            nullif(btrim(coalesce(p ->> 'notes', '')), ''))
    returning id into v_id;
  else
    update public.payables set
      creditor = v_creditor,
      description = nullif(btrim(coalesce(p ->> 'description', '')), ''),
      category_id = v_category,
      notes = nullif(btrim(coalesce(p ->> 'notes', '')), '')
    where id = v_id;
  end if;

  -- Itens que saem da lista: recusa se algum já tem pagamento.
  select coalesce(array_agg(nullif(x ->> 'id', '')::uuid) filter (where nullif(x ->> 'id', '') is not null), '{}')
    into v_keep from jsonb_array_elements(v_items) x;

  select i.description, i.due_date into v_blocked
    from public.payable_items i
    where i.payable_id = v_id and not (i.id = any(v_keep))
      and exists (select 1 from public.payable_payments pp where pp.payable_item_id = i.id)
    limit 1;
  if found then
    raise exception 'O item % (%) já tem pagamento e não pode ser removido',
      coalesce(v_blocked.description, 'sem descrição'), to_char(v_blocked.due_date, 'DD/MM/YYYY');
  end if;
  delete from public.payable_items where payable_id = v_id and not (id = any(v_keep));

  for v_item, v_pos in select value, ordinality from jsonb_array_elements(v_items) with ordinality loop
    v_amount := round((v_item ->> 'amount')::numeric, 2);
    v_due := nullif(v_item ->> 'due_date', '')::date;
    if coalesce(v_amount, 0) <= 0 then
      raise exception 'Informe um valor maior que zero em todos os itens';
    end if;
    if v_due is null then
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
          to_char(v_due, 'DD/MM/YYYY'), public.format_brl(v_paid);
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

revoke execute on function public.save_payable(jsonb) from public, anon;
grant execute on function public.save_payable(jsonb) to authenticated;

-- ─── register_payable_payment ───────────────────────────────────────────────
-- Paga (total ou parte) um item: cria a despesa efetivada na conta escolhida,
-- com a categoria do a pagar, e liga ao item.
create or replace function public.register_payable_payment(
  p_item_id uuid,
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
  it public.payable_items;
  pb public.payables;
  v_paid numeric;
  v_amount numeric := round(coalesce(p_amount, 0), 2);
  v_tx uuid;
begin
  -- Trava o item: dois pagamentos ao mesmo tempo não passam do restante.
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
  if v_amount <= 0 then
    raise exception 'Informe um valor maior que zero';
  end if;
  if p_date is null then
    raise exception 'Informe a data do pagamento';
  end if;
  if not exists (select 1 from public.accounts where id = p_account_id and workspace_id = it.workspace_id) then
    raise exception 'Conta inválida';
  end if;

  select coalesce(sum(amount), 0) into v_paid from public.payable_payments where payable_item_id = it.id;
  if v_amount > it.amount - v_paid + 0.005 then
    raise exception 'Valor maior que o que falta nesse item (%)', public.format_brl(greatest(0, it.amount - v_paid));
  end if;

  insert into public.transactions (
    workspace_id, account_id, category_id, category_source, merchant_name, notes,
    amount, type, date, due_date, done, source
  ) values (
    it.workspace_id, p_account_id, pb.category_id, 'manual',
    pb.creditor || coalesce(' · ' || nullif(btrim(it.description), ''), coalesce(' · ' || nullif(btrim(pb.description), ''), '')),
    nullif(btrim(coalesce(p_notes, '')), ''),
    v_amount, 'expense', p_date, p_date, true, 'manual'
  ) returning id into v_tx;

  insert into public.payable_payments (workspace_id, payable_item_id, transaction_id, amount, paid_at)
  values (it.workspace_id, it.id, v_tx, v_amount, p_date);

  return v_tx;
end;
$$;

revoke execute on function public.register_payable_payment(uuid, uuid, numeric, date, text) from public, anon;
grant execute on function public.register_payable_payment(uuid, uuid, numeric, date, text) to authenticated;

-- ─── Notificação payable_due ────────────────────────────────────────────────
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'invoice_closing', 'invoice_due', 'invoice_paid', 'subscription_upcoming', 'subscription_alert',
  'budget_warning', 'card_limit_warning', 'account_low_balance', 'transaction_pending_stale',
  'transaction_anomaly', 'goal_achieved', 'goal_deadline', 'estoque_expiring', 'estoque_low_stock',
  'event_reminder', 'agenda_daily', 'cashflow_negative',
  'calendar_sync_error', 'receivable_overdue', 'bank_feed_review',
  'payable_due'
]));

-- Mesma função da 20260930060000_notification_review_alerts, com o bloco
-- payable_due no fim (item em aberto: avisa lead_days antes, padrão [3,1], e
-- 1x quando vence).

create or replace function public.generate_review_alerts()
returns integer
language plpgsql
set search_path to 'public'
as $$
declare
  ws record;
  rv record;
  v_today date := public.local_today();
  v_received numeric;
  v_last record;
  v_overdue_count integer;
  v_new_pending integer;
  v_total_pending integer;
  v_changed integer;
  v_lead integer[];
  pi record;
  v_days integer;
  v_open numeric;
  v_count integer := 0;
  v_rows integer;
begin
  for ws in select id from public.workspaces loop

    if public.notification_type_enabled(ws.id, 'receivable_overdue') then
      for rv in select r.id, r.person, r.description, r.recurrence_id
                from public.receivables r
                where r.workspace_id = ws.id and r.closed_at is null and r.recurrence_id is not null
      loop
        select coalesce(sum(amount), 0) into v_received
          from public.receivable_payments where receivable_id = rv.id;

        -- Parcelas da série com o acumulado (mesmo vencimento da tela: fatura
        -- > due_date > data do lançamento).
        with schedule as (
          select t.installment_number, t.installment_total,
                 coalesce(i.due_date, t.due_date, (t.date at time zone 'UTC')::date) as due,
                 sum(t.amount) over (order by t.installment_number, t.id) as cumulative
          from public.transactions t
          left join public.invoices i on i.id = t.invoice_id
          where t.recurrence_id = rv.recurrence_id
        ), overdue as (
          select * from schedule where cumulative > v_received + 0.005 and due < v_today
        )
        select o.installment_number, o.installment_total, o.due, o.cumulative,
               (select count(*) from overdue) as n
          into v_last
          from overdue o
          order by o.installment_number desc
          limit 1;

        if v_last.installment_number is not null then
          v_overdue_count := v_last.n;
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (
            ws.id, 'receivable_overdue', 'receivable', rv.id, 'overdue_inst_' || v_last.installment_number,
            rv.person || ' — ' || case when v_overdue_count = 1 then '1 parcela vencida' else v_overdue_count || ' parcelas vencidas' end,
            public.format_brl(greatest(0, v_last.cumulative - v_received)) || ' em aberto'
              || coalesce(' · ' || nullif(btrim(rv.description), ''), '')
              || ' · parcela ' || v_last.installment_number || coalesce('/' || v_last.installment_total, '')
              || ' venceu em ' || to_char(v_last.due, 'DD/MM'),
            'warning',
            jsonb_build_object('person', rv.person, 'overdue_amount', greatest(0, v_last.cumulative - v_received),
                               'overdue_count', v_overdue_count, 'installment_number', v_last.installment_number,
                               'due', v_last.due, 'recurrence_id', rv.recurrence_id)
          )
          on conflict (workspace_id, type, related_entity_id, milestone_key) do nothing;
          get diagnostics v_rows = row_count;
          v_count := v_count + v_rows;
        end if;
      end loop;
    end if;

    if public.notification_type_enabled(ws.id, 'bank_feed_review') then
      select count(*) filter (where status = 'pending' and received_at >= now() - interval '1 day'),
             count(*) filter (where status = 'pending'),
             count(*) filter (where bank_change is not null and bank_change_at >= now() - interval '1 day')
        into v_new_pending, v_total_pending, v_changed
        from public.bank_feed_entries
        where workspace_id = ws.id;

      if v_new_pending > 0 or v_changed > 0 then
        insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
        values (
          ws.id, 'bank_feed_review', 'workspace', ws.id, 'day:' || v_today,
          case when v_total_pending = 1 then '1 lançamento do banco para revisar'
               else v_total_pending || ' lançamentos do banco para revisar' end,
          concat_ws(' · ',
            case when v_new_pending > 0 then v_new_pending || case when v_new_pending = 1 then ' novo' else ' novos' end || ' desde ontem' end,
            case when v_changed > 0 then v_changed || case when v_changed = 1 then ' alterado' else ' alterados' end || ' pelo banco' end),
          'info',
          jsonb_build_object('new_pending', v_new_pending, 'total_pending', v_total_pending, 'changed', v_changed)
        )
        on conflict (workspace_id, type, related_entity_id, milestone_key) do nothing;
        get diagnostics v_rows = row_count;
        v_count := v_count + v_rows;
      end if;
    end if;

    if public.notification_type_enabled(ws.id, 'payable_due') then
      select coalesce(array_agg(distinct d) filter (where enabled), array[3, 1]) into v_lead
        from public.notification_settings, unnest(
          case when (config -> 'lead_days') is not null
               then array(select jsonb_array_elements_text(config -> 'lead_days')::int)
               else array[3, 1] end
        ) d
        where workspace_id = ws.id and type = 'payable_due';

      for pi in select i.id, i.payable_id, i.description, i.amount, i.due_date, p.creditor,
                       coalesce((select sum(pp.amount) from public.payable_payments pp where pp.payable_item_id = i.id), 0) as paid
                from public.payable_items i
                join public.payables p on p.id = i.payable_id
                where i.workspace_id = ws.id and p.closed_at is null
      loop
        v_open := pi.amount - pi.paid;
        continue when v_open <= 0.005;
        v_days := pi.due_date - v_today;

        if v_days >= 0 and v_days = any(v_lead) then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (
            ws.id, 'payable_due', 'payable_item', pi.id, 'due_minus_' || v_days,
            pi.creditor || coalesce(' · ' || nullif(btrim(pi.description), ''), '')
              || case when v_days = 0 then ' vence hoje' else ' vence em ' || v_days || ' dia(s)' end,
            public.format_brl(v_open) || ' · vencimento ' || to_char(pi.due_date, 'DD/MM/YYYY'),
            case when v_days <= 1 then 'warning' else 'info' end,
            jsonb_build_object('payable_id', pi.payable_id, 'amount', v_open, 'due_date', pi.due_date, 'creditor', pi.creditor)
          )
          on conflict (workspace_id, type, related_entity_id, milestone_key) do nothing;
        elsif v_days < 0 then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (
            ws.id, 'payable_due', 'payable_item', pi.id, 'overdue',
            pi.creditor || coalesce(' · ' || nullif(btrim(pi.description), ''), '') || ' — venceu',
            public.format_brl(v_open) || ' em aberto · venceu em ' || to_char(pi.due_date, 'DD/MM/YYYY'),
            'critical',
            jsonb_build_object('payable_id', pi.payable_id, 'amount', v_open, 'due_date', pi.due_date, 'creditor', pi.creditor)
          )
          on conflict (workspace_id, type, related_entity_id, milestone_key) do nothing;
        else
          continue;
        end if;
        get diagnostics v_rows = row_count;
        v_count := v_count + v_rows;
      end loop;
    end if;

  end loop;
  return v_count;
end;
$$;
