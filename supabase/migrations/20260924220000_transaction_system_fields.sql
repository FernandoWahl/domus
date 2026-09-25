-- Dados da aba "Sistema" do detalhe da transação.
--
--   source               de onde veio o lançamento
--   category_source      quem definiu a categoria
--   original_description texto cru do banco/planilha, antes de renomear
--   cato_comment(_at)    análise curta gerada pela IA (edge function
--                        transaction-insight), gerada 1x ao abrir o detalhe e
--                        guardada — cato_comment já existia, nada gravava nele

alter table public.transactions
  add column source text not null default 'manual',
  add column category_source text,
  add column original_description text,
  add column cato_comment_at timestamptz,
  add constraint transactions_source_check
    check (source in ('manual', 'import', 'open_finance', 'cato', 'subscription', 'system')),
  add constraint transactions_category_source_check
    check (category_source is null or category_source in ('manual', 'ai', 'import', 'cato'));

-- Histórico: só dá pra deduzir o que tem marca no próprio registro. Importações
-- antigas não são distinguíveis de lançamentos manuais (ficam 'manual').
update public.transactions set source = 'subscription' where subscription_id is not null;
update public.transactions set source = 'open_finance' where pluggy_transaction_id is not null;
update public.transactions t set source = 'system'
from public.accounts a where a.initial_balance_transaction_id = t.id;

-- Origem e quem categorizou, garantidos no banco para todo caminho de escrita:
-- - assinatura (process_subscriptions) vira source='subscription';
-- - usuário logado definindo/trocando a categoria sem dizer a fonte = 'manual'
--   (front); service role (importação, IA, Cato) informa explicitamente;
-- - sem categoria = sem fonte.
create or replace function public.track_transaction_system_fields() returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if TG_OP = 'INSERT' then
    if NEW.subscription_id is not null and NEW.source = 'manual' then
      NEW.source := 'subscription';
    end if;
    if NEW.category_id is null then
      NEW.category_source := null;
    elsif NEW.category_source is null and (auth.uid() is not null or NEW.subscription_id is not null) then
      NEW.category_source := 'manual';
    end if;
  elsif NEW.category_id is distinct from OLD.category_id then
    if NEW.category_id is null then
      NEW.category_source := null;
    elsif NEW.category_source is not distinct from OLD.category_source and auth.uid() is not null then
      NEW.category_source := 'manual';
    end if;
  end if;
  return NEW;
end;
$$;

create trigger trg_track_transaction_system_fields
  before insert or update of category_id, category_source on public.transactions
  for each row execute function public.track_transaction_system_fields();

-- Autor (20260924210000): continua imutável para o usuário, mas o service role
-- pode preencher um autor ainda vazio — RPCs como
-- create_installment_transaction_card não recebem o usuário, e a edge function
-- completa created_by logo depois de criar as parcelas.
create or replace function public.set_transaction_created_by() returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if TG_OP = 'INSERT' then
    if auth.uid() is not null then
      NEW.created_by := auth.uid();
    end if;
  elsif OLD.created_by is not null or auth.uid() is not null then
    NEW.created_by := OLD.created_by;
  end if;
  return NEW;
end;
$$;

-- Saldo Inicial criado por upsert_account → source 'system'.
create or replace function public.upsert_account(
  p_id uuid, p_name text, p_type text, p_initial_balance numeric, p_overdraft_limit numeric,
  p_is_default boolean, p_exclude_from_totals boolean, p_institution_id uuid, p_additional_info text, p_workspace_id uuid
) returns uuid
language plpgsql security definer
set search_path to 'public'
as $$
declare
    v_account_id uuid;
    v_tx_id uuid;
    v_tx_type text;
    v_current_tx_id uuid;
begin
    if not public.is_workspace_member(p_workspace_id) then
        raise exception 'Access denied';
    end if;
    if p_id is null then
        insert into accounts (
            workspace_id, name, type, overdraft_limit, is_default, exclude_from_totals, institution_id, additional_info, created_by
        ) values (
            p_workspace_id, p_name, p_type, p_overdraft_limit, p_is_default, p_exclude_from_totals, p_institution_id, p_additional_info, auth.uid()
        ) returning id into v_account_id;
    else
        update accounts set
            name = p_name,
            type = p_type,
            overdraft_limit = p_overdraft_limit,
            is_default = p_is_default,
            exclude_from_totals = p_exclude_from_totals,
            institution_id = p_institution_id,
            additional_info = p_additional_info
        where id = p_id
          and workspace_id = p_workspace_id
        returning id into v_account_id;
        if v_account_id is null then
            raise exception 'Access denied';
        end if;
    end if;
    if p_initial_balance >= 0 then
        v_tx_type := 'income';
    else
        v_tx_type := 'expense';
    end if;
    select initial_balance_transaction_id into v_current_tx_id from accounts where id = v_account_id;
    if v_current_tx_id is not null then
        update transactions set
            amount = abs(p_initial_balance),
            type = v_tx_type,
            merchant_name = 'Saldo Inicial',
            done = true
        where id = v_current_tx_id;
    else
        insert into transactions (
            workspace_id, account_id, amount, type, date, merchant_name, category_id, done, source
        ) values (
            p_workspace_id, v_account_id, abs(p_initial_balance), v_tx_type,
            (select created_at from accounts where id = v_account_id),
            'Saldo Inicial', null, true, 'system'
        ) returning id into v_tx_id;
        update accounts set initial_balance_transaction_id = v_tx_id where id = v_account_id;
    end if;
    return v_account_id;
end;
$$;

-- Formata valor em reais no padrão brasileiro (1.234,56) para textos.
create or replace function public.format_brl(p_value numeric) returns text
language sql immutable
as $$ select 'R$ ' || translate(to_char(round(coalesce(p_value, 0), 2), 'FM999,999,999,990.00'), ',.', '.,') $$;

-- Números que a análise da IA narra. A IA só reescreve `hint` — nunca calcula.
create or replace function public.get_transaction_insight_context(p_transaction_id uuid) returns jsonb
language plpgsql stable security definer
set search_path to 'public'
as $$
declare
  t record;
  v_category_name text;
  v_avg numeric;
  v_count int;
  v_diff_pct numeric;
  v_merchant_count int;
  v_month_total numeric;
  v_budget numeric;
  v_amount numeric;
  v_hint text;
begin
  select * into t from public.transactions where id = p_transaction_id;
  if t.id is null then
    raise exception 'Transação não encontrada';
  end if;
  if (select auth.role()) <> 'service_role' and not public.is_workspace_member(t.workspace_id) then
    raise exception 'Access denied';
  end if;

  v_amount := abs(t.amount) + abs(coalesce(t.fees, 0));
  select name into v_category_name from public.categories where id = t.category_id;

  if t.category_id is not null then
    select avg(abs(x.amount) + abs(coalesce(x.fees, 0))), count(*)
      into v_avg, v_count
    from public.transactions x
    where x.workspace_id = t.workspace_id and x.category_id = t.category_id
      and x.type = t.type and x.id <> t.id
      and x.date >= t.date - interval '90 days' and x.date <= t.date;

    select coalesce(sum(abs(x.amount) + abs(coalesce(x.fees, 0))), 0) into v_month_total
    from public.transactions x
    where x.workspace_id = t.workspace_id and x.category_id = t.category_id and x.type = t.type
      and date_trunc('month', x.date) = date_trunc('month', t.date);

    select amount_limit into v_budget
    from public.budgets b
    where b.workspace_id = t.workspace_id and b.category_id = t.category_id
    limit 1;
  end if;

  if t.merchant_name is not null then
    select count(*) into v_merchant_count
    from public.transactions x
    where x.workspace_id = t.workspace_id and x.id <> t.id
      and lower(x.merchant_name) = lower(t.merchant_name)
      and x.date >= t.date - interval '365 days';
  end if;

  if v_avg is not null and v_avg > 0 and v_count >= 2 then
    v_diff_pct := round((v_amount - v_avg) / v_avg * 100);
  end if;

  -- Texto de fallback (e base para a IA), já com os números certos.
  if t.type = 'transfer' then
    v_hint := 'Transferência entre contas — não entra nos gastos por categoria.';
  elsif t.category_id is null then
    v_hint := 'Sem categoria: categorize para comparar com seu histórico.';
  elsif v_diff_pct is not null then
    v_hint := format('%s em %s: %s%% %s da sua média de %s nos últimos 90 dias (%s lançamentos).',
      public.format_brl(v_amount), v_category_name, abs(v_diff_pct),
      case when v_diff_pct >= 0 then 'acima' else 'abaixo' end,
      public.format_brl(v_avg), v_count);
  else
    v_hint := format('Poucos lançamentos em %s nos últimos 90 dias para comparar.', v_category_name);
  end if;

  if v_merchant_count = 0 and t.type <> 'transfer' then
    v_hint := v_hint || format(' Primeira compra em "%s" no último ano.', t.merchant_name);
  end if;

  if v_budget is not null and v_budget > 0 then
    v_hint := v_hint || format(' No mês, %s soma %s (%s%% do orçamento de %s).',
      v_category_name, public.format_brl(v_month_total), round(v_month_total / v_budget * 100), public.format_brl(v_budget));
  end if;

  return jsonb_build_object(
    'workspace_id', t.workspace_id,
    'type', t.type,
    'merchant_name', t.merchant_name,
    'amount', v_amount,
    'category_name', v_category_name,
    'category_avg_90d', round(v_avg, 2),
    'category_count_90d', coalesce(v_count, 0),
    'diff_pct', v_diff_pct,
    'merchant_count_12m', v_merchant_count,
    'month_category_total', v_month_total,
    'budget_limit', v_budget,
    'hint', v_hint
  );
end;
$$;
