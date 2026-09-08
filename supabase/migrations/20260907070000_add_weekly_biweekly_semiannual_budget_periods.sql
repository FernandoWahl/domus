-- Orçamentos hoje só suportam period 'monthly'/'yearly', e a view budget_status
-- soma o gasto sempre a partir de date_trunc('month', now()) — ignorando o
-- period do orçamento (ex: um orçamento 'yearly' comparava gasto do MÊS contra
-- limite ANUAL). Adiciona 'weekly'/'biweekly'/'semiannual' e corrige a janela
-- de data pra respeitar o period de cada orçamento.

alter table "public"."budgets" drop constraint "budgets_period_check";
alter table "public"."budgets" add constraint "budgets_period_check"
  check (period = any (array['weekly', 'biweekly', 'monthly', 'semiannual', 'yearly']));

-- Início do período corrente (relativo a p_ref, default now()) pra cada tipo.
-- 'biweekly' = quinzena calendário: dias 1-15 e 16-fim do mês (convenção comum
-- no Brasil), não "a cada 14 dias" a partir de uma data de referência arbitrária.
create or replace function "public"."budget_period_start"("p_period" text, "p_ref" timestamptz default now())
returns timestamptz
    language sql immutable
    as $$
  select case p_period
    when 'weekly' then date_trunc('week', p_ref)
    when 'biweekly' then
      case when extract(day from p_ref) <= 15
        then date_trunc('month', p_ref)
        else date_trunc('month', p_ref) + interval '15 days'
      end
    when 'semiannual' then
      case when extract(month from p_ref) <= 6
        then date_trunc('year', p_ref)
        else date_trunc('year', p_ref) + interval '6 months'
      end
    when 'yearly' then date_trunc('year', p_ref)
    else date_trunc('month', p_ref)
  end;
$$;

-- Fim (exclusivo) do período corrente — usado como limite superior da soma.
create or replace function "public"."budget_period_end"("p_period" text, "p_ref" timestamptz default now())
returns timestamptz
    language sql immutable
    as $$
  select case p_period
    when 'weekly' then public.budget_period_start(p_period, p_ref) + interval '7 days'
    when 'biweekly' then
      case when extract(day from p_ref) <= 15
        then date_trunc('month', p_ref) + interval '15 days'
        else date_trunc('month', p_ref) + interval '1 month'
      end
    when 'semiannual' then public.budget_period_start(p_period, p_ref) + interval '6 months'
    when 'yearly' then public.budget_period_start(p_period, p_ref) + interval '1 year'
    else public.budget_period_start(p_period, p_ref) + interval '1 month'
  end;
$$;

drop view if exists "public"."budget_status";
create view "public"."budget_status" with (security_invoker = true) as
 select b.id as budget_id,
    b.workspace_id,
    coalesce(c.name, tg.name) as name,
    coalesce(b.icon_slug, c.icon_slug, tg.name) as icon,
    coalesce(b.color, c.color, tg.color) as color,
        case
            when b.category_id is not null then 'category'
            else 'tag'
        end as type,
    b.amount_limit,
    b.percentage_of_income,
    coalesce(
        case
            when b.category_id is not null then (select sum(t.amount)
               from public.transactions t
              where t.category_id = b.category_id and t.workspace_id = b.workspace_id and t.type = 'expense'
                and t.date >= public.budget_period_start(b.period) and t.date < public.budget_period_end(b.period))
            when b.tag_id is not null then (select sum(t.amount)
               from public.transactions t
                 join public.transaction_tags tt on tt.transaction_id = t.id
              where tt.tag_id = b.tag_id and t.workspace_id = b.workspace_id and t.type = 'expense'
                and t.date >= public.budget_period_start(b.period) and t.date < public.budget_period_end(b.period))
            else null
        end, 0) as current_spent
   from ((public.budgets b
     left join public.categories c on b.category_id = c.id)
     left join public.tags tg on b.tag_id = tg.id);
