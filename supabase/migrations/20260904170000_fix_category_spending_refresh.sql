-- Fix bug 1: monthly_category_spending é MATERIALIZED VIEW ... WITH DATA,
-- populada uma única vez na criação do banco e nunca mais atualizada (nenhum
-- trigger/cron chamava REFRESH). "Gasto por categoria" em Categories.vue
-- ficava R$ 0,00 pra sempre.
--
-- Achado ao corrigir: mesmo com o refresh funcionando, a view atribuía o
-- gasto ao workspace_id da CATEGORIA (c.workspace_id), não da TRANSAÇÃO —
-- pra qualquer categoria GLOBAL (workspace_id IS NULL, o caso comum: quase
-- todas as categorias do seed são globais), isso resultava em
-- mcs.workspace_id sempre NULL, e get_monthly_category_spending filtra
-- `mcs.workspace_id = p_workspace_id`, que nunca bate com NULL. Ou seja:
-- gasto em categoria global nunca apareceria de qualquer forma, refresh ou
-- não. Fix: agrupar pelo workspace_id da TRANSAÇÃO (uma transação sempre
-- pertence a exatamente 1 workspace; uma categoria pode ser compartilhada
-- por vários). Índice único precisou mudar de (category_id, month) pra
-- (category_id, workspace_id, month) — a mesma categoria global agora pode
-- legitimamente ter uma linha por workspace que gastou nela no mês.
drop materialized view "public"."monthly_category_spending";

create materialized view "public"."monthly_category_spending" as
 with recursive category_tree as (
         select categories.id as root_category_id,
            categories.id as descendant_category_id
           from public.categories
        union all
         select ct_1.root_category_id,
            c_1.id
           from (public.categories c_1
             join category_tree ct_1 on (c_1.parent_id = ct_1.descendant_category_id))
        ), monthly_expenses as (
         select transactions.category_id,
            transactions.workspace_id,
            (date_trunc('month', transactions.date))::date as month,
            sum(transactions.amount) as amount
           from public.transactions
          where transactions.category_id is not null
          group by transactions.category_id, transactions.workspace_id, (date_trunc('month', transactions.date))
        )
 select ct.root_category_id as category_id,
    me.workspace_id,
    me.month,
    sum(me.amount) as total_amount
   from (category_tree ct
     join monthly_expenses me on (ct.descendant_category_id = me.category_id))
  group by ct.root_category_id, me.workspace_id, me.month
  with data;

create unique index "monthly_category_spending_category_workspace_month_idx" on "public"."monthly_category_spending" using btree ("category_id", "workspace_id", "month");

-- Trigger AFTER INSERT/UPDATE/DELETE em transactions (statement-level, roda
-- 1x por comando, não 1x por linha) chamando REFRESH MATERIALIZED VIEW
-- CONCURRENTLY. SECURITY DEFINER porque a materialized view pertence ao role
-- que rodou a migration, não ao usuário autenticado disparando o trigger.
create or replace function "public"."refresh_monthly_category_spending"() returns trigger
    language plpgsql security definer
    set search_path to 'public'
    as $$
begin
  refresh materialized view concurrently public.monthly_category_spending;
  return null;
end;
$$;

create trigger "trg_refresh_monthly_category_spending"
    after insert or update or delete on "public"."transactions"
    for each statement
    execute function "public"."refresh_monthly_category_spending"();
