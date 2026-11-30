-- Gastos fixos: gastos que variam todo mês (supermercado, feira, combustível…)
-- entram no relatório numa única tabela junto com os fixos.
--
-- get_variable_spending: média mensal por categoria nos 6 meses fechados antes
-- do mês de referência, para categorias com gasto em >= 5 desses meses e média
-- >= R$ 100. Fica de fora o que já está no relatório de fixos:
--   - lançamentos de assinatura e recorrência;
--   - parcelas de parcelamentos confirmados como fixos (os outros parcelamentos,
--     ex.: mercado em 2x, contam como gasto variável);
--   - lojas que são candidatas a fixo (confirmadas ou a confirmar);
--   - categorias de itens fixos confirmados de assinatura, recorrência, A pagar
--     ou manuais (ex.: Energia manual tira a categoria Energia daqui);
--   - categorias de sistema (pagamento de cartão, transferência, ajuste).

alter table public.fixed_expense_reports add column variable jsonb not null default '[]'::jsonb;

create or replace function public.get_variable_spending(
  p_workspace_id uuid,
  p_ref_date date default (now() at time zone 'America/Sao_Paulo')::date
)
returns table (
  category_id uuid,
  category_name text,
  parent_name text,
  avg_amount numeric,
  current_amount numeric,
  months_seen integer,
  series jsonb
)
language sql
stable
security invoker
set search_path to 'public'
as $$
  with win as (
    select date_trunc('month', p_ref_date)::date as m0,
           (date_trunc('month', p_ref_date) - interval '6 months')::date as w_start
  ),
  candidates as (
    select * from public.get_fixed_expense_candidates(p_workspace_id, p_ref_date)
  ),
  owned_categories as (
    select distinct coalesce(f.category_id, c.category_id) as category_id
    from public.fixed_expense_items f
    left join candidates c on c.source = f.source and c.source_ref = f.source_ref
    where f.workspace_id = p_workspace_id and f.status = 'confirmed'
      and f.source in ('subscription', 'recurrence', 'payable', 'manual')
      and coalesce(f.category_id, c.category_id) is not null
  ),
  fixed_installments as (
    select f.source_ref from public.fixed_expense_items f
    where f.workspace_id = p_workspace_id and f.status = 'confirmed' and f.source = 'installment'
  ),
  merchant_candidates as (
    select c.source_ref from candidates c
    where c.source = 'merchant' and coalesce(c.status, '') <> 'dismissed'
  ),
  tx as (
    select t.amount, t.category_id, date_trunc('month', t.date at time zone 'America/Sao_Paulo')::date as m
    from public.transactions t
    cross join win
    join public.categories cat on cat.id = t.category_id
    where t.workspace_id = p_workspace_id
      and t.type = 'expense'
      and cat.system_key is null
      and t.subscription_id is null
      -- recorrência fixa fora; parcela usa recurrence_id = installment_group_id
      and (t.recurrence_id is null or t.installment_group_id is not null)
      and (t.installment_group_id is null or t.installment_group_id::text not in (select source_ref from fixed_installments))
      and t.category_id not in (select category_id from owned_categories)
      and (t.installment_group_id is not null
           or (public.normalize_merchant_key(t.merchant_name) || '|' || t.category_id::text) not in (select source_ref from merchant_candidates))
      and (t.date at time zone 'America/Sao_Paulo')::date >= win.w_start
      and (t.date at time zone 'America/Sao_Paulo')::date < win.m0
  ),
  bym as (
    select category_id, m, sum(amount) as total from tx group by category_id, m
  )
  select b.category_id, c.name, p.name,
         round(avg(b.total), 2),
         (array_agg(round(b.total, 2) order by b.m desc))[1],
         count(*)::int,
         jsonb_object_agg(to_char(b.m, 'YYYY-MM'), round(b.total, 2))
  from bym b
  join public.categories c on c.id = b.category_id
  left join public.categories p on p.id = c.parent_id
  group by b.category_id, c.name, p.name
  having count(*) >= 5 and avg(b.total) >= 100
  order by 4 desc;
$$;
revoke execute on function public.get_variable_spending(uuid, date) from public, anon;
grant execute on function public.get_variable_spending(uuid, date) to authenticated, service_role;
