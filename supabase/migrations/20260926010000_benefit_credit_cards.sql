-- Cartão de benefício / pré-pago (VR, VA e afins).
--
-- Mesmo cartão de sempre (faturas, extrato, despesa e estorno pelo mesmo
-- modal), com 3 diferenças:
--   1. Sem limite e sem conta de pagamento: recebe um crédito automático todo
--      mês (credit_cards.benefit_amount, no dia benefit_day). Se o dia cair em
--      fim de semana/feriado nacional e benefit_adjust_to_business_day estiver
--      ligado, o crédito entra no dia útil anterior.
--   2. Saldo disponível = créditos + estornos − despesas (todo o histórico do
--      cartão). Nunca pode ficar negativo: trigger recusa qualquer escrita que
--      deixe o saldo < 0 (despesa nova/maior, apagar estorno já gasto...).
--   3. Sem compra parcelada (trigger recusa) e sem pagamento de fatura: fatura
--      fechada de cartão de benefício vira "paga" sozinha.
--
-- O crédito mensal é uma transação income, categoria global "Crédito de
-- Benefício", SEM invoice_id (não mexe no valor da fatura, que continua sendo
-- o gasto do ciclo). benefit_card_credits guarda qual mês já foi creditado —
-- idempotência do cron e não recria um crédito que o usuário apagou.

-- ─── Colunas novas no cartão ────────────────────────────────────────────────
alter table public.credit_cards
  add column if not exists card_type text not null default 'standard',
  add column if not exists benefit_amount numeric,
  add column if not exists benefit_day smallint,
  add column if not exists benefit_adjust_to_business_day boolean not null default true;

alter table public.credit_cards
  drop constraint if exists credit_cards_card_type_check,
  add constraint credit_cards_card_type_check check (card_type in ('standard', 'benefit')),
  drop constraint if exists credit_cards_benefit_fields_check,
  add constraint credit_cards_benefit_fields_check check (
    card_type = 'standard'
    or (benefit_amount is not null and benefit_amount >= 0 and benefit_day between 1 and 31)
  );

-- Tipo não muda depois de criado: virar benefício com saldo já negativo (ou
-- virar crédito com créditos automáticos no histórico) não tem regra sensata.
create or replace function public.prevent_card_type_change() returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if NEW.card_type is distinct from OLD.card_type then
    raise exception 'O tipo do cartão não pode ser alterado depois de criado.';
  end if;
  return NEW;
end;
$$;

drop trigger if exists trg_prevent_card_type_change on public.credit_cards;
create trigger trg_prevent_card_type_change
  before update of card_type on public.credit_cards
  for each row execute function public.prevent_card_type_change();

-- ─── Feriados nacionais ─────────────────────────────────────────────────────
create table if not exists public.holidays (
  day date primary key,
  name text not null
);

alter table public.holidays enable row level security;
drop policy if exists "Holidays readable by authenticated" on public.holidays;
create policy "Holidays readable by authenticated" on public.holidays
  for select to authenticated using (true);

-- Páscoa (algoritmo anônimo gregoriano / Meeus).
create or replace function public.easter_sunday(p_year integer) returns date
language plpgsql immutable
as $$
declare
  a int := p_year % 19;
  b int := p_year / 100;
  c int := p_year % 100;
  d int := b / 4;
  e int := b % 4;
  f int := (b + 8) / 25;
  g int := (b - f + 1) / 3;
  h int := (19 * a + b - d - g + 15) % 30;
  i int := c / 4;
  k int := c % 4;
  l int := (32 + 2 * e + 2 * i - h - k) % 7;
  m int := (a + 11 * h + 22 * l) / 451;
begin
  return make_date(p_year, (h + l - 7 * m + 114) / 31, ((h + l - 7 * m + 114) % 31) + 1);
end;
$$;

-- Feriados nacionais + dias sem expediente bancário (Carnaval, Sexta-feira
-- Santa, Corpus Christi) — o que importa aqui é "dia em que o crédito cai".
create or replace function public.seed_national_holidays(p_year integer) returns integer
language plpgsql
set search_path to 'public'
as $$
declare
  v_easter date := public.easter_sunday(p_year);
  v_count integer;
begin
  insert into public.holidays (day, name)
  select d, n from (values
    (make_date(p_year, 1, 1),   'Confraternização Universal'),
    (v_easter - 48,             'Carnaval'),
    (v_easter - 47,             'Carnaval'),
    (v_easter - 2,              'Sexta-feira Santa'),
    (make_date(p_year, 4, 21),  'Tiradentes'),
    (make_date(p_year, 5, 1),   'Dia do Trabalho'),
    (v_easter + 60,             'Corpus Christi'),
    (make_date(p_year, 9, 7),   'Independência do Brasil'),
    (make_date(p_year, 10, 12), 'Nossa Senhora Aparecida'),
    (make_date(p_year, 11, 2),  'Finados'),
    (make_date(p_year, 11, 15), 'Proclamação da República'),
    (make_date(p_year, 11, 20), 'Dia da Consciência Negra'),
    (make_date(p_year, 12, 25), 'Natal')
  ) as h(d, n)
  on conflict (day) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.seed_national_holidays(integer) from public, anon, authenticated;

do $$
declare
  y integer;
begin
  for y in (extract(year from current_date)::int - 1)..(extract(year from current_date)::int + 3) loop
    perform public.seed_national_holidays(y);
  end loop;
end $$;

-- Todo 2 de janeiro semeia o ano atual +3 (on conflict: nunca duplica).
select cron.unschedule('seed-national-holidays')
where exists (select 1 from cron.job where jobname = 'seed-national-holidays');
select cron.schedule(
  'seed-national-holidays',
  '0 4 2 1 *',
  'select public.seed_national_holidays(extract(year from current_date)::int + 3);'
);

create or replace function public.is_business_day(p_date date) returns boolean
language sql stable
set search_path to 'public'
as $$
  select extract(isodow from p_date) not in (6, 7)
     and not exists (select 1 from public.holidays where day = p_date)
$$;

create or replace function public.previous_business_day(p_date date) returns date
language plpgsql stable
set search_path to 'public'
as $$
declare
  v_date date := p_date;
  v_guard integer := 0;
begin
  while not public.is_business_day(v_date) and v_guard < 10 loop
    v_date := v_date - 1;
    v_guard := v_guard + 1;
  end loop;
  return v_date;
end;
$$;

-- Data em que o crédito do mês (p_year, p_month) cai: dia benefit_day
-- (31 em mês curto = último dia), recuado pro dia útil anterior se ligado.
create or replace function public.benefit_credit_date(
  p_day integer, p_adjust boolean, p_year integer, p_month integer
) returns date
language sql stable
set search_path to 'public'
as $$
  select case when p_adjust then public.previous_business_day(d) else d end
  from (
    select make_date(
      p_year, p_month,
      least(p_day, extract(day from (make_date(p_year, p_month, 1) + interval '1 month - 1 day'))::int)
    ) as d
  ) s
$$;

-- ─── Categoria global "Crédito de Benefício" ────────────────────────────────
-- Fica embaixo de "Cartão de Crédito" (income), junto de Estorno.
do $$
declare
  v_parent_id uuid;
begin
  select id into v_parent_id
  from public.categories
  where workspace_id is null and parent_id is null and type = 'income' and name = 'Cartão de Crédito'
  limit 1;

  if not exists (
    select 1 from public.categories
    where workspace_id is null and type = 'income' and name = 'Crédito de Benefício'
  ) then
    insert into public.categories (name, description, is_essential, type, parent_id, icon_slug, color)
    values ('Crédito de Benefício', 'Crédito automático mensal de cartão de benefício (VR, VA...)', true, 'income', v_parent_id, 'md-redeem', '#14b8a6');
  end if;
end $$;

create or replace function public.benefit_credit_category_id() returns uuid
language sql stable
set search_path to 'public'
as $$
  select id from public.categories
  where workspace_id is null and type = 'income' and name = 'Crédito de Benefício'
  limit 1
$$;

-- ─── Meses já creditados ────────────────────────────────────────────────────
create table if not exists public.benefit_card_credits (
  credit_card_id uuid not null references public.credit_cards(id) on delete cascade,
  year integer not null,
  month integer not null check (month between 1 and 12),
  credit_date date not null,
  transaction_id uuid references public.transactions(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (credit_card_id, year, month)
);

alter table public.benefit_card_credits enable row level security;
drop policy if exists "Members read benefit credits" on public.benefit_card_credits;
create policy "Members read benefit credits" on public.benefit_card_credits
  for select to authenticated using (
    exists (
      select 1 from public.credit_cards c
      join public.workspace_members m on m.workspace_id = c.workspace_id
      where c.id = benefit_card_credits.credit_card_id and m.user_id = (select auth.uid())
    )
  );

-- ─── Saldo do cartão de benefício ───────────────────────────────────────────
-- Tudo que está no cartão: despesa −(valor + taxa), income (crédito ou
-- estorno) +(valor − taxa). Perna de transfer (pagamento de fatura) fica de
-- fora — mesma regra do "pago × estorno" das telas de fatura.
create or replace function public.benefit_card_balance(p_card_id uuid) returns numeric
language sql stable
security definer
set search_path to 'public'
as $$
  select coalesce(round(sum(
    case t.type
      when 'expense' then -(abs(t.amount) + abs(coalesce(t.fees, 0)))
      when 'income'  then abs(t.amount) - abs(coalesce(t.fees, 0))
      else 0
    end
  ), 2), 0)
  from public.transactions t
  where t.credit_card_id = p_card_id
    and not exists (
      select 1 from public.transfers tr
      where tr.origin_transaction_id = t.id or tr.destination_transaction_id = t.id
    )
$$;

-- security definer sem checagem de membro: só pra trigger/RPC/edge function
-- (service_role). O front usa get_benefit_card_balances, que checa o workspace.
revoke execute on function public.benefit_card_balance(uuid) from public, anon, authenticated;
grant execute on function public.benefit_card_balance(uuid) to service_role;

-- Saldos dos cartões de benefício do workspace (telas de cartão/fatura).
create or replace function public.get_benefit_card_balances(p_workspace_id uuid)
returns table (credit_card_id uuid, balance numeric)
language plpgsql stable
security definer
set search_path to 'public'
as $$
begin
  if not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;
  return query
    select c.id, public.benefit_card_balance(c.id)
    from public.credit_cards c
    where c.workspace_id = p_workspace_id and c.card_type = 'benefit';
end;
$$;

revoke execute on function public.get_benefit_card_balances(uuid) from public, anon;
grant execute on function public.get_benefit_card_balances(uuid) to authenticated;

-- Créditos (sem fatura) que caem no ciclo de uma fatura — o Extrato do cartão
-- lista por fatura e mostraria o gasto sem a entrada que o pagou.
create or replace function public.benefit_credits_for_invoice(p_invoice_id uuid) returns setof uuid
language sql stable
set search_path to 'public'
as $$
  select t.id
  from public.invoices i
  join public.transactions t
    on t.credit_card_id = i.credit_card_id and t.invoice_id is null and t.type = 'income'
  cross join lateral public.compute_invoice_period_for_card(i.credit_card_id, (t.date at time zone 'UTC')::date) p
  where i.id = p_invoice_id and p.out_month = i.month and p.out_year = i.year
$$;

revoke execute on function public.benefit_credits_for_invoice(uuid) from public, anon;
grant execute on function public.benefit_credits_for_invoice(uuid) to authenticated;

create or replace function public.format_brl(p_value numeric) returns text
language sql immutable
as $$
  select 'R$ ' || case when p_value < 0 then '-' else '' end
    || translate(to_char(abs(coalesce(p_value, 0)), 'FM999G999G990D00'), ',.', '.,')
$$;

-- ─── Trava: saldo nunca negativo, sem parcelado ─────────────────────────────
-- AFTER ROW: roda no fim do comando, enxergando todas as linhas dele — um
-- delete em lote que tira crédito e despesa juntos é avaliado pelo estado
-- final. Cobre todo caminho de escrita (tela, RPCs, cron, import, Cato).
create or replace function public.check_benefit_card_balance() returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_card record;
  v_card_id uuid;
  v_card_ids uuid[] := '{}';
  v_balance numeric;
  v_delta numeric;
begin
  if TG_OP in ('INSERT', 'UPDATE') and NEW.credit_card_id is not null then
    v_card_ids := v_card_ids || NEW.credit_card_id;
    if NEW.installment_group_id is not null then
      select name, card_type into v_card from public.credit_cards where id = NEW.credit_card_id;
      if v_card.card_type = 'benefit' then
        raise exception 'Cartão de benefício não aceita compra parcelada (%).', v_card.name;
      end if;
    end if;
  end if;
  if TG_OP in ('UPDATE', 'DELETE') then
    if OLD.credit_card_id is not null and not (OLD.credit_card_id = any (v_card_ids)) then
      v_card_ids := v_card_ids || OLD.credit_card_id;
    end if;
  end if;

  foreach v_card_id in array v_card_ids loop
    select name, card_type into v_card from public.credit_cards where id = v_card_id;
    continue when v_card.card_type is distinct from 'benefit';

    v_balance := public.benefit_card_balance(v_card_id);
    if v_balance < -0.005 then
      -- Quanto esta linha mexeu no saldo, pra mostrar o disponível de antes.
      v_delta := 0;
      if TG_OP in ('INSERT', 'UPDATE') then
        if NEW.credit_card_id = v_card_id then
          v_delta := v_delta + public.transaction_balance_effect(NEW.type, NEW.amount, NEW.fees);
        end if;
      end if;
      if TG_OP in ('UPDATE', 'DELETE') then
        if OLD.credit_card_id = v_card_id then
          v_delta := v_delta - public.transaction_balance_effect(OLD.type, OLD.amount, OLD.fees);
        end if;
      end if;
      raise exception 'Saldo insuficiente no % — disponível %, faltam %.',
        v_card.name, public.format_brl(greatest(v_balance - v_delta, 0)), public.format_brl(-v_balance)
        using errcode = 'P0001', hint = 'benefit_insufficient_balance';
    end if;
  end loop;

  return null;
end;
$$;

drop trigger if exists trg_check_benefit_card_balance on public.transactions;
create trigger trg_check_benefit_card_balance
  after insert or update of amount, fees, type, credit_card_id, installment_group_id or delete
  on public.transactions
  for each row execute function public.check_benefit_card_balance();

-- ─── Crédito automático mensal ──────────────────────────────────────────────
-- Olha o mês atual e o seguinte (dia 1 num sábado recua pro mês anterior).
-- Só credita mês cuja data já chegou e que não é anterior à criação do cartão
-- (o saldo de quem já existia entra como saldo inicial).
create or replace function public.process_benefit_card_credits() returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  c record;
  v_today date := public.local_today();
  v_period date;
  v_date date;
  v_tx_id uuid;
  v_count integer := 0;
  v_category_id uuid := public.benefit_credit_category_id();
begin
  for c in
    select * from public.credit_cards
    where card_type = 'benefit' and not archived and coalesce(benefit_amount, 0) > 0
  loop
    foreach v_period in array array[date_trunc('month', v_today)::date, (date_trunc('month', v_today) + interval '1 month')::date] loop
      v_date := public.benefit_credit_date(c.benefit_day, c.benefit_adjust_to_business_day,
        extract(year from v_period)::int, extract(month from v_period)::int);

      continue when v_date > v_today
        or v_date < (c.created_at at time zone 'America/Sao_Paulo')::date
        or exists (
          select 1 from public.benefit_card_credits b
          where b.credit_card_id = c.id
            and b.year = extract(year from v_period)::int
            and b.month = extract(month from v_period)::int
        );

      insert into public.transactions (
        workspace_id, credit_card_id, invoice_id, category_id, merchant_name,
        amount, type, date, done, search_text, source
      ) values (
        c.workspace_id, c.id, null, v_category_id, 'Crédito de benefício',
        c.benefit_amount, 'income', v_date, true, 'Crédito de benefício ' || c.name, 'system'
      ) returning id into v_tx_id;

      insert into public.benefit_card_credits (credit_card_id, year, month, credit_date, transaction_id)
      values (c.id, extract(year from v_period)::int, extract(month from v_period)::int, v_date, v_tx_id);

      v_count := v_count + 1;
    end loop;
  end loop;

  -- Não existe pagamento de fatura de benefício: fechou, está quitada.
  update public.invoices i
  set status = 'paid'
  where i.status = 'closed'
    and exists (select 1 from public.credit_cards cc where cc.id = i.credit_card_id and cc.card_type = 'benefit');

  return v_count;
end;
$$;

revoke execute on function public.process_benefit_card_credits() from public, anon, authenticated;

select cron.unschedule('process-benefit-card-credits')
where exists (select 1 from cron.job where jobname = 'process-benefit-card-credits');
-- Depois do close-overdue-invoices (5h50), antes das notificações (6h10).
select cron.schedule(
  'process-benefit-card-credits',
  '55 5 * * *',
  'select public.process_benefit_card_credits();'
);

-- ─── Criar cartão de benefício ──────────────────────────────────────────────
-- p: workspace_id, name, brand, color, closing_day, due_day,
--    adjust_due_date_to_business_day, is_closing_date_dynamic,
--    closing_days_buffer, is_main, last_4_digits, benefit_amount,
--    benefit_day, benefit_adjust_to_business_day, initial_balance
create or replace function public.create_benefit_credit_card(p jsonb) returns json
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_workspace_id uuid := (p->>'workspace_id')::uuid;
  v_card_id uuid;
  v_invoice_id uuid;
  v_initial numeric := coalesce((p->>'initial_balance')::numeric, 0);
begin
  if not public.is_workspace_member(v_workspace_id) then
    raise exception 'Access denied';
  end if;

  insert into public.credit_cards (
    workspace_id, name, brand, color, limit_amount, closing_day, due_day,
    default_payment_account_id, institution_id,
    adjust_due_date_to_business_day, is_closing_date_dynamic, closing_days_buffer,
    is_main, last_4_digits,
    card_type, benefit_amount, benefit_day, benefit_adjust_to_business_day
  ) values (
    v_workspace_id, p->>'name', coalesce(p->>'brand', 'outros'), coalesce(p->>'color', '#000000'), 0,
    (p->>'closing_day')::int, (p->>'due_day')::int,
    null, null,
    coalesce((p->>'adjust_due_date_to_business_day')::boolean, false),
    coalesce((p->>'is_closing_date_dynamic')::boolean, false),
    (p->>'closing_days_buffer')::int,
    coalesce((p->>'is_main')::boolean, false), nullif(p->>'last_4_digits', ''),
    'benefit', coalesce((p->>'benefit_amount')::numeric, 0), (p->>'benefit_day')::int,
    coalesce((p->>'benefit_adjust_to_business_day')::boolean, true)
  ) returning id into v_card_id;

  v_invoice_id := public.get_or_create_invoice_for_card(v_card_id, public.local_today());

  if v_initial > 0 then
    insert into public.transactions (
      workspace_id, credit_card_id, invoice_id, category_id, merchant_name,
      amount, type, date, done, search_text, source, created_by
    ) values (
      v_workspace_id, v_card_id, null, public.benefit_credit_category_id(), 'Saldo inicial',
      v_initial, 'income', public.local_today(), true, 'Saldo inicial ' || (p->>'name'), 'manual', auth.uid()
    );
  end if;

  return json_build_object('id', v_card_id, 'invoice_id', v_invoice_id);
end;
$$;

revoke execute on function public.create_benefit_credit_card(jsonb) from public, anon;
grant execute on function public.create_benefit_credit_card(jsonb) to authenticated;

-- ─── Crons que inserem despesa em lote: 1 falha não derruba as outras ───────
-- Com a trava de saldo, uma assinatura/fixa num cartão de benefício sem saldo
-- passa a falhar; antes isso abortaria o cron inteiro (todas as outras
-- também). Cada item roda no seu próprio bloco e tenta de novo no dia seguinte.
create or replace function public.process_subscriptions() returns void
language plpgsql
set search_path to 'public', 'extensions'
as $$
declare
  sub record;
  new_date date;
  v_invoice_id uuid;
begin
  for sub in select * from public.subscriptions where active = true and next_due_date <= now()::date loop

    if sub.frequency = 'monthly' then
      new_date := sub.next_due_date + interval '1 month';
    elsif sub.frequency = 'yearly' then
      new_date := sub.next_due_date + interval '1 year';
    elsif sub.frequency = 'weekly' then
      new_date := sub.next_due_date + interval '1 week';
    else
      raise warning 'Assinatura % (%) com frequência desconhecida "%" — pulando.', sub.id, sub.name, sub.frequency;
      continue;
    end if;

    begin
      v_invoice_id := null;
      if sub.credit_card_id is not null then
        v_invoice_id := public.get_or_create_invoice_for_card(sub.credit_card_id, sub.next_due_date);
      end if;

      insert into public.transactions (
        workspace_id, account_id, credit_card_id, invoice_id, category_id, subscription_id,
        merchant_name, amount, type, date, search_text
      ) values (
        sub.workspace_id, sub.account_id, sub.credit_card_id, v_invoice_id, sub.category_id, sub.id,
        sub.name, sub.amount, 'expense', sub.next_due_date,
        'Assinatura Recorrente: ' || sub.name
      );

      if v_invoice_id is not null then
        update public.invoices set total_amount = total_amount + sub.amount where id = v_invoice_id;
      end if;

      update public.subscriptions set next_due_date = new_date where id = sub.id;
    exception when others then
      raise warning 'Assinatura % (%) não lançada: %', sub.id, sub.name, sqlerrm;
    end;

  end loop;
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
    begin
      v_count := v_count + coalesce(array_length(public.recurrence_fill_fixed(v_id, 'system'), 1), 0);
    exception when others then
      raise warning 'Recorrência % não gerada: %', v_id, sqlerrm;
    end;
  end loop;
  return v_count;
end;
$$;

-- ─── Notificações e agenda: fatura de benefício não vence nem é "paga" ────
-- Mesmas funções de antes (20260911040000 / 20260925070000), só com o
-- cartão de benefício fora dos avisos de vencimento, fechamento e pagamento.
CREATE OR REPLACE FUNCTION public.generate_notifications()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  ws record;
  enabled_invoice_due boolean;
  enabled_invoice_closing boolean;
  enabled_invoice_paid boolean;
  enabled_subscription_upcoming boolean;
  enabled_subscription_alert boolean;
  enabled_budget_warning boolean;
  enabled_card_limit_warning boolean;
  enabled_account_low_balance boolean;
  enabled_transaction_pending_stale boolean;
  enabled_transaction_anomaly boolean;
  enabled_goal_achieved boolean;
  enabled_goal_deadline boolean;
  enabled_estoque_expiring boolean;
  enabled_estoque_low_stock boolean;
  lead_days_invoice_due int[];
  lead_days_invoice_closing int[];
  lead_days_subscription int[];
  lead_days_goal int[];
  lead_days_estoque int[];
  threshold_budget int;
  threshold_card int;
  threshold_account numeric;
  stale_days int;
  anomaly_multiplier numeric;
  anomaly_min_samples int;
  inv record;
  card record;
  sub record;
  budget_row record;
  goal_row record;
  tx record;
  acc_balance record;
  lote_row record;
  low_stock_row record;
  v_days_until int;
  v_closing_date date;
  v_pct numeric;
  v_current numeric;
  v_avg numeric;
  v_sample_count int;
  v_last_tx_amount numeric;
  v_last_tx_id uuid;
begin
  for ws in select * from public.workspaces loop

    select coalesce(bool_or(enabled), true) into enabled_invoice_due from public.notification_settings where workspace_id = ws.id and type = 'invoice_due';
    select coalesce(bool_or(enabled), true) into enabled_invoice_closing from public.notification_settings where workspace_id = ws.id and type = 'invoice_closing';
    select coalesce(bool_or(enabled), true) into enabled_invoice_paid from public.notification_settings where workspace_id = ws.id and type = 'invoice_paid';
    select coalesce(bool_or(enabled), true) into enabled_subscription_upcoming from public.notification_settings where workspace_id = ws.id and type = 'subscription_upcoming';
    select coalesce(bool_or(enabled), true) into enabled_subscription_alert from public.notification_settings where workspace_id = ws.id and type = 'subscription_alert';
    select coalesce(bool_or(enabled), true) into enabled_budget_warning from public.notification_settings where workspace_id = ws.id and type = 'budget_warning';
    select coalesce(bool_or(enabled), true) into enabled_card_limit_warning from public.notification_settings where workspace_id = ws.id and type = 'card_limit_warning';
    select coalesce(bool_or(enabled), true) into enabled_account_low_balance from public.notification_settings where workspace_id = ws.id and type = 'account_low_balance';
    select coalesce(bool_or(enabled), true) into enabled_transaction_pending_stale from public.notification_settings where workspace_id = ws.id and type = 'transaction_pending_stale';
    select coalesce(bool_or(enabled), true) into enabled_transaction_anomaly from public.notification_settings where workspace_id = ws.id and type = 'transaction_anomaly';
    select coalesce(bool_or(enabled), true) into enabled_goal_achieved from public.notification_settings where workspace_id = ws.id and type = 'goal_achieved';
    select coalesce(bool_or(enabled), false) into enabled_goal_deadline from public.notification_settings where workspace_id = ws.id and type = 'goal_deadline';
    select coalesce(bool_or(enabled), true) into enabled_estoque_expiring from public.notification_settings where workspace_id = ws.id and type = 'estoque_expiring';
    select coalesce(bool_or(enabled), true) into enabled_estoque_low_stock from public.notification_settings where workspace_id = ws.id and type = 'estoque_low_stock';

    select coalesce(array_agg(distinct d) filter (where enabled), array[7,3,1]) into lead_days_invoice_due
      from public.notification_settings, unnest(
        case when (config->'lead_days') is not null then array(select jsonb_array_elements_text(config->'lead_days')::int) else array[7,3,1] end
      ) d
      where workspace_id = ws.id and type = 'invoice_due';

    select coalesce(array_agg(distinct d) filter (where enabled), array[3,1]) into lead_days_invoice_closing
      from public.notification_settings, unnest(
        case when (config->'lead_days') is not null then array(select jsonb_array_elements_text(config->'lead_days')::int) else array[3,1] end
      ) d
      where workspace_id = ws.id and type = 'invoice_closing';

    select coalesce(array_agg(distinct d) filter (where enabled), array[3]) into lead_days_subscription
      from public.notification_settings, unnest(
        case when (config->'lead_days') is not null then array(select jsonb_array_elements_text(config->'lead_days')::int) else array[3] end
      ) d
      where workspace_id = ws.id and type = 'subscription_upcoming';

    select coalesce(array_agg(distinct d) filter (where enabled), array[7,1]) into lead_days_goal
      from public.notification_settings, unnest(
        case when (config->'lead_days') is not null then array(select jsonb_array_elements_text(config->'lead_days')::int) else array[7,1] end
      ) d
      where workspace_id = ws.id and type = 'goal_deadline';

    select coalesce(array_agg(distinct d) filter (where enabled), array[7,3,1]) into lead_days_estoque
      from public.notification_settings, unnest(
        case when (config->'lead_days') is not null then array(select jsonb_array_elements_text(config->'lead_days')::int) else array[7,3,1] end
      ) d
      where workspace_id = ws.id and type = 'estoque_expiring';

    select coalesce(min((config->>'threshold_pct')::int) filter (where enabled), 80) into threshold_budget
      from public.notification_settings where workspace_id = ws.id and type = 'budget_warning';

    select coalesce(min((config->>'threshold_pct')::int) filter (where enabled), 80) into threshold_card
      from public.notification_settings where workspace_id = ws.id and type = 'card_limit_warning';

    select coalesce(max((config->>'threshold_amount')::numeric) filter (where enabled), 0) into threshold_account
      from public.notification_settings where workspace_id = ws.id and type = 'account_low_balance';

    select coalesce(min((config->>'stale_days')::int) filter (where enabled), 5) into stale_days
      from public.notification_settings where workspace_id = ws.id and type = 'transaction_pending_stale';

    select coalesce(min((config->>'multiplier')::numeric) filter (where enabled), 3) into anomaly_multiplier
      from public.notification_settings where workspace_id = ws.id and type = 'transaction_anomaly';
    select coalesce(min((config->>'min_samples')::int) filter (where enabled), 5) into anomaly_min_samples
      from public.notification_settings where workspace_id = ws.id and type = 'transaction_anomaly';

    -- a) invoice_due — vencendo em breve / vencida
    if enabled_invoice_due then
      for inv in select i.*, c.name as card_name from public.invoices i
                 join public.credit_cards c on c.id = i.credit_card_id and c.card_type <> 'benefit'
                 where i.workspace_id = ws.id and i.due_date is not null and i.status <> 'paid'
      loop
        v_days_until := inv.due_date - current_date;
        if v_days_until >= 0 and v_days_until = any(lead_days_invoice_due) then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'invoice_due', 'invoice', inv.id, 'due_minus_' || v_days_until,
                  inv.card_name || ' vence em ' || v_days_until || ' dia(s)',
                  'R$ ' || replace(to_char(inv.total_amount, 'FM999999990.00'), '.', ',') || ' · vencimento ' || to_char(inv.due_date, 'DD/MM/YYYY'),
                  case when v_days_until <= 1 then 'warning' else 'info' end,
                  jsonb_build_object('amount', inv.total_amount, 'due_date', inv.due_date, 'card_name', inv.card_name, 'invoice_id', inv.id, 'credit_card_id', inv.credit_card_id))
          on conflict do nothing;
        elsif v_days_until < 0 then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'invoice_due', 'invoice', inv.id, 'overdue',
                  inv.card_name || ' — fatura vencida',
                  'R$ ' || replace(to_char(inv.total_amount, 'FM999999990.00'), '.', ',') || ' · venceu em ' || to_char(inv.due_date, 'DD/MM/YYYY'),
                  'critical',
                  jsonb_build_object('amount', inv.total_amount, 'due_date', inv.due_date, 'card_name', inv.card_name, 'invoice_id', inv.id, 'credit_card_id', inv.credit_card_id))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- b) invoice_paid — confirmação (única vez, status paid é terminal)
    if enabled_invoice_paid then
      for inv in select i.*, c.name as card_name from public.invoices i
                 join public.credit_cards c on c.id = i.credit_card_id and c.card_type <> 'benefit'
                 where i.workspace_id = ws.id and i.status = 'paid'
      loop
        insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
        values (ws.id, 'invoice_paid', 'invoice', inv.id, 'paid',
                'Fatura paga', inv.card_name, 'success',
                jsonb_build_object('amount', inv.total_amount, 'card_name', inv.card_name, 'invoice_id', inv.id, 'credit_card_id', inv.credit_card_id))
        on conflict do nothing;
      end loop;
    end if;

    -- c) invoice_closing — fatura aberta fechando em breve
    if enabled_invoice_closing then
      for inv in select i.*, c.name as card_name, c.is_closing_date_dynamic, c.closing_days_buffer, c.closing_day
                 from public.invoices i join public.credit_cards c on c.id = i.credit_card_id and c.card_type <> 'benefit'
                 where i.workspace_id = ws.id and i.status = 'open' and not c.archived
      loop
        if inv.is_closing_date_dynamic then
          v_closing_date := inv.due_date - (coalesce(inv.closing_days_buffer, 10) || ' days')::interval;
        else
          begin
            v_closing_date := make_date(inv.year, inv.month, inv.closing_day);
          exception when others then
            v_closing_date := (date_trunc('month', make_date(inv.year, inv.month, 1)) + interval '1 month' - interval '1 day')::date;
          end;
        end if;
        v_days_until := v_closing_date - current_date;
        if v_days_until >= 0 and v_days_until = any(lead_days_invoice_closing) then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'invoice_closing', 'invoice', inv.id, 'closing_minus_' || v_days_until,
                  inv.card_name || ' fecha em ' || v_days_until || ' dia(s)',
                  'Fechamento em ' || to_char(v_closing_date, 'DD/MM/YYYY'), 'info',
                  jsonb_build_object('closing_date', v_closing_date, 'card_name', inv.card_name, 'invoice_id', inv.id, 'credit_card_id', inv.credit_card_id))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- d) subscription_upcoming — assinatura ativa cobrando em breve
    if enabled_subscription_upcoming then
      for sub in select * from public.subscriptions where workspace_id = ws.id and active = true loop
        v_days_until := sub.next_due_date - current_date;
        if v_days_until >= 0 and v_days_until = any(lead_days_subscription) then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'subscription_upcoming', 'subscription', sub.id, 'upcoming_minus_' || v_days_until,
                  sub.name || ' cobra em ' || v_days_until || ' dia(s)', 'Valor: ' || sub.amount, 'info',
                  jsonb_build_object('amount', sub.amount, 'next_due_date', sub.next_due_date, 'name', sub.name))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- e) subscription_alert — sem categoria, ou preço mudou desde a última cobrança
    if enabled_subscription_alert then
      for sub in select * from public.subscriptions where workspace_id = ws.id and active = true loop
        if sub.category_id is null then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'subscription_alert', 'subscription', sub.id, 'uncategorized',
                  sub.name || ' sem categoria', 'Categorize pra aparecer certo nos relatórios', 'warning',
                  jsonb_build_object('name', sub.name))
          on conflict do nothing;
        end if;

        select amount, id into v_last_tx_amount, v_last_tx_id
          from public.transactions where subscription_id = sub.id order by date desc limit 1;
        if v_last_tx_id is not null and v_last_tx_amount is distinct from sub.amount then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'subscription_alert', 'subscription', sub.id, 'price_changed_' || v_last_tx_id,
                  sub.name || ' mudou de valor', 'Última cobrança: ' || v_last_tx_amount || ', valor atual: ' || sub.amount, 'warning',
                  jsonb_build_object('name', sub.name, 'old_amount', v_last_tx_amount, 'new_amount', sub.amount))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- f) budget_warning
    if enabled_budget_warning then
      for budget_row in select * from public.get_budget_status_for_date(ws.id, now())
                        where type = 'category' and amount_limit > 0
      loop
        v_pct := (budget_row.current_spent / budget_row.amount_limit) * 100;
        if v_pct >= threshold_budget then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'budget_warning', 'budget', budget_row.budget_id, 'threshold_' || budget_row.period_start::date,
                  budget_row.name || ' passou de ' || threshold_budget || '%', round(v_pct) || '% usado', 'warning',
                  jsonb_build_object('pct', round(v_pct), 'name', budget_row.name))
          on conflict do nothing;
        end if;
        if v_pct >= 100 then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'budget_warning', 'budget', budget_row.budget_id, 'exceeded_' || budget_row.period_start::date,
                  budget_row.name || ' estourou o orçamento', round(v_pct) || '% usado', 'critical',
                  jsonb_build_object('pct', round(v_pct), 'name', budget_row.name))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- g) card_limit_warning
    if enabled_card_limit_warning then
      for card in select c.*, i.id as invoice_id, i.total_amount, i.month as inv_month, i.year as inv_year
                  from public.credit_cards c join public.invoices i on i.credit_card_id = c.id and i.status = 'open'
                  where c.workspace_id = ws.id and not c.archived and c.limit_amount > 0
      loop
        v_pct := (card.total_amount / card.limit_amount) * 100;
        if v_pct >= threshold_card then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'card_limit_warning', 'credit_card', card.id, 'threshold_' || card.inv_year || '_' || card.inv_month,
                  card.name || ' passou de ' || threshold_card || '% do limite', round(v_pct) || '% usado', 'warning',
                  jsonb_build_object('pct', round(v_pct), 'card_name', card.name))
          on conflict do nothing;
        end if;
        if v_pct >= 100 then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'card_limit_warning', 'credit_card', card.id, 'exceeded_' || card.inv_year || '_' || card.inv_month,
                  card.name || ' estourou o limite', round(v_pct) || '% usado', 'critical',
                  jsonb_build_object('pct', round(v_pct), 'card_name', card.name))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- h) account_low_balance
    if enabled_account_low_balance then
      for acc_balance in select * from public.get_balances_for_month(now(), ws.id) loop
        if acc_balance.saldo_atual < threshold_account then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'account_low_balance', 'account', acc_balance.account_id, 'below_' || to_char(current_date, 'IYYY-IW'),
                  'Saldo baixo', 'Saldo atual: ' || acc_balance.saldo_atual, 'critical',
                  jsonb_build_object('balance', acc_balance.saldo_atual))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- i) transaction_pending_stale
    if enabled_transaction_pending_stale then
      for tx in select * from public.transactions
                where workspace_id = ws.id and done = false and date < (current_date - stale_days)
      loop
        insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
        values (ws.id, 'transaction_pending_stale', 'transaction', tx.id, 'stale',
                coalesce(tx.merchant_name, 'Sem descrição') || ' — pendente há mais de ' || stale_days || ' dias',
                'R$ ' || replace(to_char(tx.amount, 'FM999999990.00'), '.', ',') || ' · ' || to_char(tx.date, 'DD/MM/YYYY'),
                'info',
                jsonb_build_object('amount', tx.amount, 'merchant_name', tx.merchant_name, 'date', tx.date, 'type', tx.type, 'credit_card_id', tx.credit_card_id))
        on conflict do nothing;
      end loop;
    end if;

    -- j) transaction_anomaly
    if enabled_transaction_anomaly then
      for tx in select * from public.transactions
                where workspace_id = ws.id and type = 'expense' and category_id is not null
                  and created_at >= now() - interval '1 day'
      loop
        select avg(amount), count(*) into v_avg, v_sample_count
          from public.transactions
          where category_id = tx.category_id and workspace_id = ws.id and type = 'expense' and id <> tx.id;
        if v_sample_count >= anomaly_min_samples and v_avg > 0 and tx.amount > v_avg * anomaly_multiplier then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'transaction_anomaly', 'transaction', tx.id, 'anomaly',
                  'Gasto acima do normal', coalesce(tx.merchant_name, 'Sem descrição') || ' — ' || tx.amount || ' (média: ' || round(v_avg, 2) || ')', 'warning',
                  jsonb_build_object('amount', tx.amount, 'average', round(v_avg, 2), 'merchant_name', tx.merchant_name, 'type', tx.type, 'credit_card_id', tx.credit_card_id))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- k) goal_achieved
    if enabled_goal_achieved then
      for goal_row in select * from public.goals where workspace_id = ws.id loop
        if goal_row.mode = 'account' and goal_row.account_id is not null then
          select saldo_atual into v_current from public.get_balances_for_month(now(), ws.id)
            where account_id = goal_row.account_id;
          v_current := coalesce(v_current, 0);
        else
          select coalesce(goal_row.initial_balance, 0) + coalesce(sum(case when is_withdrawal then -amount else amount end), 0)
            into v_current from public.goal_deposits where goal_id = goal_row.id;
        end if;
        if goal_row.target_amount > 0 and v_current >= goal_row.target_amount then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'goal_achieved', 'goal', goal_row.id, 'achieved',
                  goal_row.name || ' foi atingido!', 'Valor alvo alcançado', 'success',
                  jsonb_build_object('name', goal_row.name, 'target_amount', goal_row.target_amount))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- l) goal_deadline
    if enabled_goal_deadline then
      for goal_row in select * from public.goals where workspace_id = ws.id and target_date is not null loop
        v_days_until := goal_row.target_date - current_date;
        if v_days_until >= 0 and v_days_until = any(lead_days_goal) then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'goal_deadline', 'goal', goal_row.id, 'deadline_minus_' || v_days_until,
                  goal_row.name || ' — prazo em ' || v_days_until || ' dia(s)', 'Confira se está no caminho certo', 'warning',
                  jsonb_build_object('name', goal_row.name, 'target_date', goal_row.target_date))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- m) estoque_expiring — lote vencendo em breve ou já vencido. Relacionado
    -- ao LOTE (não ao item — 2 lotes do mesmo item podem vencer em datas
    -- diferentes), item_id vai no metadata pra montar o link de navegação.
    -- Reusa get_expiring_items (mesma RPC da tela Avisos) em vez de duplicar
    -- a query, mesmo motivo de budget_warning reusar get_budget_status_for_date.
    if enabled_estoque_expiring then
      for lote_row in select * from public.get_expiring_items(ws.id, 30) loop
        v_days_until := lote_row.days_until;
        if v_days_until >= 0 and v_days_until = any(lead_days_estoque) then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'estoque_expiring', 'estoque_lote', lote_row.lote_id, 'expiring_minus_' || v_days_until,
                  lote_row.item_name || ' vence em ' || v_days_until || ' dia(s)',
                  lote_row.quantity || ' un · vencimento ' || to_char(lote_row.expiration_date, 'DD/MM/YYYY'),
                  case when v_days_until <= 1 then 'warning' else 'info' end,
                  jsonb_build_object('item_id', lote_row.item_id, 'item_name', lote_row.item_name, 'brand', lote_row.brand, 'expiration_date', lote_row.expiration_date))
          on conflict do nothing;
        elsif v_days_until < 0 then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'estoque_expiring', 'estoque_lote', lote_row.lote_id, 'expired',
                  lote_row.item_name || ' — lote vencido',
                  lote_row.quantity || ' un · venceu em ' || to_char(lote_row.expiration_date, 'DD/MM/YYYY'),
                  'critical',
                  jsonb_build_object('item_id', lote_row.item_id, 'item_name', lote_row.item_name, 'brand', lote_row.brand, 'expiration_date', lote_row.expiration_date))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- n) estoque_low_stock — soma de lotes abaixo do min_quantity do item.
    -- Reavisa 1x/semana enquanto persistir, mesmo padrão de account_low_balance.
    if enabled_estoque_low_stock then
      for low_stock_row in select * from public.get_low_stock_items(ws.id) loop
        insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
        values (ws.id, 'estoque_low_stock', 'estoque_item', low_stock_row.item_id, 'low_' || to_char(current_date, 'IYYY-IW'),
                low_stock_row.item_name || ' com estoque baixo',
                low_stock_row.current_quantity || ' de ' || low_stock_row.min_quantity || ' mínimo', 'warning',
                jsonb_build_object('item_name', low_stock_row.item_name, 'brand', low_stock_row.brand, 'current_quantity', low_stock_row.current_quantity, 'min_quantity', low_stock_row.min_quantity))
        on conflict do nothing;
      end loop;
    end if;

  end loop;
end;
$function$

;

CREATE OR REPLACE FUNCTION public.generate_agenda_daily()
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_count integer := 0;
  v_rows integer;
  ws record;
  v_events text[];
  v_due text[];
  v_title text;
begin
  for ws in
    select w.id from public.workspaces w
    where coalesce((select bool_or(s.enabled) from public.notification_settings s where s.workspace_id = w.id and s.type = 'agenda_daily'), true)
  loop
    select array_agg(
             coalesce(to_char(o.start_time, 'HH24:MI') || ' ', '') || o.title
             || case when o.cost_amount is not null then ' (' || public.calendar_money(o.cost_amount) || ')' else '' end
             order by o.start_time nulls first, o.title)
      into v_events
      from public.calendar_occurrences(ws.id, v_today, v_today) o;

    select array_agg(item order by amount desc)
      into v_due
      from (
        select coalesce(nullif(t.merchant_name, ''), 'Lançamento') || ' ' || public.calendar_money(t.amount) as item, t.amount
        from public.transactions t
        where t.workspace_id = ws.id and not t.done and t.credit_card_id is null
          and t.type in ('expense', 'income') and t.due_date = v_today
        union all
        select 'fatura ' || c.name || ' ' || public.calendar_money(i.total_amount), i.total_amount
        from public.invoices i
        join public.credit_cards c on c.id = i.credit_card_id and c.card_type <> 'benefit'
        where i.workspace_id = ws.id and i.due_date = v_today and i.status <> 'paid' and i.total_amount > 0
      ) d;

    if coalesce(array_length(v_events, 1), 0) = 0 and coalesce(array_length(v_due, 1), 0) = 0 then
      continue;
    end if;

    v_title := case
      when coalesce(array_length(v_events, 1), 0) = 0 then 'Hoje: ' || array_length(v_due, 1) || ' vencimento(s)'
      when coalesce(array_length(v_due, 1), 0) = 0 then 'Hoje: ' || array_length(v_events, 1) || ' compromisso(s)'
      else 'Hoje: ' || array_length(v_events, 1) || ' compromisso(s) e ' || array_length(v_due, 1) || ' vencimento(s)'
    end;

    insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
    values (
      ws.id, 'agenda_daily', 'workspace', ws.id, 'day:' || v_today, v_title,
      concat_ws(E'\n',
        case when array_length(v_events, 1) > 0 then 'Agenda: ' || array_to_string(v_events[1:6], ', ')
          || case when array_length(v_events, 1) > 6 then ' e mais ' || (array_length(v_events, 1) - 6) else '' end end,
        case when array_length(v_due, 1) > 0 then 'Vence: ' || array_to_string(v_due[1:6], ', ')
          || case when array_length(v_due, 1) > 6 then ' e mais ' || (array_length(v_due, 1) - 6) else '' end end),
      'info',
      jsonb_build_object('day', v_today, 'url', '/calendar')
    )
    on conflict do nothing;
    get diagnostics v_rows = row_count;
    v_count := v_count + v_rows;
  end loop;
  return v_count;
end;
$function$

;
