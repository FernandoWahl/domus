-- Notificações persistentes — substitui o sino mockado do header por um
-- sistema real: 12 tipos de evento financeiro, gerados 1x/dia por cron,
-- com estado de leitura/exclusão por usuário (workspace pode ter vários
-- membros — cada um lê/exclui/configura o próprio conjunto).

create table "public"."notifications" (
    "id" uuid default gen_random_uuid() not null primary key,
    "workspace_id" uuid not null references public.workspaces(id) on delete cascade,
    "type" text not null check (type = any (array[
        'invoice_closing', 'invoice_due', 'invoice_paid',
        'subscription_upcoming', 'subscription_alert',
        'budget_warning', 'card_limit_warning',
        'account_low_balance', 'transaction_pending_stale', 'transaction_anomaly',
        'goal_achieved', 'goal_deadline'
    ])),
    "related_entity_type" text not null,
    "related_entity_id" uuid not null,
    -- chave de dedup do milestone (ex: 'due_minus_3', 'overdue', 'threshold_2026-09-01',
    -- 'paid') — é o que permite a mesma fatura/orçamento/etc gerar VÁRIOS avisos
    -- distintos conforme o prazo/situação evolui, sem repetir o mesmo aviso.
    "milestone_key" text not null,
    "title" text not null,
    "body" text,
    "severity" text not null default 'info' check (severity = any (array['info', 'warning', 'critical', 'success'])),
    "metadata" jsonb not null default '{}'::jsonb,
    "created_at" timestamptz not null default now(),
    unique (workspace_id, type, related_entity_id, milestone_key)
);

-- Estado por usuário — lida/excluída. Linha só existe depois que o usuário
-- interage; ausência de linha = não lida, não excluída.
create table "public"."notification_reads" (
    "id" uuid default gen_random_uuid() not null primary key,
    "notification_id" uuid not null references public.notifications(id) on delete cascade,
    "user_id" uuid not null references auth.users(id) on delete cascade,
    "read_at" timestamptz,
    "dismissed_at" timestamptz,
    "created_at" timestamptz not null default now(),
    unique (notification_id, user_id)
);

-- Config por usuário + tipo. `config` é jsonb genérico (em vez de uma coluna
-- fixa por parâmetro) porque cada tipo usa um parâmetro diferente
-- (lead_days, threshold_pct, threshold_amount, stale_days, multiplier...) —
-- ausência de linha = usa os defaults hardcoded em generate_notifications().
create table "public"."notification_settings" (
    "id" uuid default gen_random_uuid() not null primary key,
    "user_id" uuid not null references auth.users(id) on delete cascade,
    "workspace_id" uuid not null references public.workspaces(id) on delete cascade,
    "type" text not null,
    "enabled" boolean not null default true,
    "config" jsonb not null default '{}'::jsonb,
    "updated_at" timestamptz not null default now(),
    unique (user_id, workspace_id, type)
);

alter table "public"."notifications" enable row level security;
alter table "public"."notification_reads" enable row level security;
alter table "public"."notification_settings" enable row level security;

create policy "notifications_workspace_access" on "public"."notifications" for all
  using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));

create policy "notification_reads_own_access" on "public"."notification_reads" for all
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "notification_settings_own_access" on "public"."notification_settings" for all
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ============================================================================
-- generate_notifications() — roda 1x/dia via cron, um loop por tipo (mesmo
-- idioma de process_subscriptions()/close_overdue_invoices(): loop linha a
-- linha, insert...on conflict do nothing pro dedup). "Zero linhas novas numa
-- segunda execução no mesmo dia" é o comportamento esperado — só milestones
-- novos (prazo mais próximo, período novo, evento novo) geram linha.
--
-- Habilitação por tipo é a união dos membros do workspace: bool_or(enabled)
-- decide SE o tipo roda pro workspace inteiro (sem linha nenhuma = true por
-- padrão, exceto goal_deadline; pelo menos 1 membro com enabled=true = roda;
-- todos com enabled=false = pula o tipo inteiro nesse workspace). lead_days
-- é a união dos valores configurados pelos membros que têm o tipo habilitado.
-- ============================================================================
create or replace function "public"."generate_notifications"() returns void
    language plpgsql
    set search_path to 'public', 'extensions'
    as $$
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
  lead_days_invoice_due int[];
  lead_days_invoice_closing int[];
  lead_days_subscription int[];
  lead_days_goal int[];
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
                 join public.credit_cards c on c.id = i.credit_card_id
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
                 join public.credit_cards c on c.id = i.credit_card_id
                 where i.workspace_id = ws.id and i.status = 'paid'
      loop
        insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
        values (ws.id, 'invoice_paid', 'invoice', inv.id, 'paid',
                'Fatura paga', inv.card_name, 'success',
                jsonb_build_object('amount', inv.total_amount, 'card_name', inv.card_name, 'invoice_id', inv.id, 'credit_card_id', inv.credit_card_id))
        on conflict do nothing;
      end loop;
    end if;

    -- c) invoice_closing — fatura aberta fechando em breve (calcula direto do
    -- cartão+fatura, sem precisar recomputar período: fechamento dinâmico é
    -- due_date - buffer; fixo é o dia closing_day no mês/ano da própria fatura)
    if enabled_invoice_closing then
      for inv in select i.*, c.name as card_name, c.is_closing_date_dynamic, c.closing_days_buffer, c.closing_day
                 from public.invoices i join public.credit_cards c on c.id = i.credit_card_id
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

    -- f) budget_warning — usa a RPC já existente, não reimplementa cálculo de gasto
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

    -- g) card_limit_warning — fatura aberta usando muito do limite do cartão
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

    -- h) account_low_balance — saldo abaixo do limite (reavisa 1x/semana enquanto persistir)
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

    -- i) transaction_pending_stale — pendente há muito tempo sem confirmar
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

    -- j) transaction_anomaly — despesa nova bem acima da média da categoria
    -- (só olha transações criadas desde a última execução, pra não reprocessar
    -- o histórico inteiro todo dia; cálculo estatístico simples, sem IA)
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

    -- k) goal_achieved — bateu o valor alvo (única vez)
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

    -- l) goal_deadline — perto do prazo sem bater o valor (desativado por padrão)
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

  end loop;
end;
$$;

select
  cron.schedule(
    'generate-notifications',
    '10 6 * * *', -- depois de process-subscriptions (06:00), antes do usuário acordar
    'select public.generate_notifications();'
  );
