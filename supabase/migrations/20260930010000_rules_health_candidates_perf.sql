-- Saúde das regras e sugestões de regra estouravam o statement_timeout (8 s)
-- logo depois de criar uma regra: cada par regra × transação normalizava de
-- novo a descrição (e os termos) com regex — 23 regras × ~900 transações já
-- levava 4–5 s cada, e a tela chama as duas juntas.
--
-- Mesma regra de negócio, mesmo retorno: normaliza cada descrição e cada termo
-- uma vez só (CTEs materializados) e compara os textos já prontos.

create or replace function "public"."get_categorization_rules_health"(p_workspace_id uuid)
returns table(
  rule_id uuid, matches_90d integer, applied integer, corrected integer, conflicts integer,
  category_hidden boolean, last_match_at timestamptz, next_expected_date date, next_expected_amount numeric
)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if (select auth.role()) is not null and (select auth.role()) <> 'service_role'
     and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  return query
  with rules as materialized (
    select r.id, r.category_id, r.tx_type, r.min_amount, r.max_amount, r.account_id, r.credit_card_id, r.match_type,
           array(select nt from (select normalize_rule_text(term) as nt from unnest(coalesce(r.terms, '{}')) term) x where nt <> '') as nterms
    from categorization_rules r
    where r.workspace_id = p_workspace_id
  ),
  tx as materialized (
    select t.date, t.type, t.amount, t.account_id, t.credit_card_id, t.category_id,
           normalize_rule_text(coalesce(t.merchant_name, t.original_description)) as nd
    from transactions t
    where t.workspace_id = p_workspace_id
      and t.type in ('income', 'expense')
      and coalesce(t.source, '') <> 'system'
      and t.date >= now() - interval '12 months'
  ),
  hits as materialized (
    select r.id as rid, r.category_id as rule_category, tx.*
    from rules r
    join tx on rule_filters_match(r.tx_type, r.min_amount, r.max_amount, r.account_id, r.credit_card_id, tx.type, tx.amount, tx.account_id, tx.credit_card_id)
           and exists (
             select 1 from unnest(r.nterms) nt
             where case r.match_type
                     when 'contains' then strpos(tx.nd, nt) > 0
                     when 'starts_with' then left(tx.nd, length(nt)) = nt
                     when 'equals' then tx.nd = nt
                     else false
                   end
           )
  ),
  st as (
    select h.rid,
           count(*) filter (where h.date >= now() - interval '90 days')::int as matches_90d,
           count(*) filter (where h.rule_category is not null and h.category_id is not null and h.category_id <> h.rule_category)::int as conflicts,
           max(h.date) as last_match_at
    from hits h
    group by h.rid
  ),
  -- Recorrência mensal: 1 lançamento por mês em ≥ 3 dos últimos 6 meses,
  -- sempre perto do mesmo dia → próximo previsto = mês seguinte ao último.
  months as (
    select h.rid, date_trunc('month', h.date) as mo, count(*) as per_month,
           min(extract(day from h.date)) as dom, max(h.date) as last_date, avg(abs(h.amount)) as amount_m
    from hits h
    where h.date >= date_trunc('month', now()) - interval '6 months'
    group by 1, 2
  ),
  rec as (
    select m.rid,
      case when count(*) >= 3 and max(m.per_month) = 1 and coalesce(stddev_pop(m.dom), 0) <= 3 then
        (date_trunc('month', max(m.last_date)) + interval '1 month' + make_interval(days => greatest(round(avg(m.dom))::int - 1, 0)))::date
      end as next_date,
      case when count(*) >= 3 and max(m.per_month) = 1 and coalesce(stddev_pop(m.dom), 0) <= 3 then
        round(avg(m.amount_m), 2)
      end as next_amount
    from months m
    group by m.rid
  ),
  applied as (
    select t.category_rule_id as rid,
           count(*)::int as applied,
           count(*) filter (where t.category_source = 'manual' and t.category_id is distinct from r.category_id)::int as corrected
    from transactions t
    join categorization_rules r on r.id = t.category_rule_id
    where r.workspace_id = p_workspace_id
    group by t.category_rule_id
  )
  select
    r.id,
    coalesce(st.matches_90d, 0),
    coalesce(a.applied, 0),
    coalesce(a.corrected, 0),
    coalesce(st.conflicts, 0),
    coalesce(c.is_hidden, false),
    st.last_match_at,
    -- previsão só vale se ainda estiver no futuro (senão a recorrência parou)
    case when rec.next_date >= current_date - 3 then rec.next_date end,
    case when rec.next_date >= current_date - 3 then rec.next_amount end
  from categorization_rules r
  left join categories_resolved c on c.id = r.category_id and c.workspace_id = r.workspace_id
  left join st on st.rid = r.id
  left join rec on rec.rid = r.id
  left join applied a on a.rid = r.id
  where r.workspace_id = p_workspace_id;
end;
$$;

create or replace function "public"."get_categorization_rule_candidates"(p_workspace_id uuid, p_min_count integer default 3)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_result jsonb;
begin
  if (select auth.role()) is not null and (select auth.role()) <> 'service_role'
     and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  with rules as materialized (
    select r.tx_type, r.match_type,
           array(select nt from (select normalize_rule_text(term) as nt from unnest(coalesce(r.terms, '{}')) term) x where nt <> '') as nterms,
           array(select rule_candidate_key(term) from unnest(coalesce(r.terms, '{}')) term) as term_keys
    from categorization_rules r
    where r.workspace_id = p_workspace_id
  ),
  tx as materialized (
    select t.type, t.category_id, x.description,
           normalize_rule_text(x.description) as nd,
           rule_candidate_key(x.description) as key
    from transactions t
    cross join lateral (select coalesce(t.merchant_name, t.original_description) as description) x
    where t.workspace_id = p_workspace_id
      and t.type in ('income', 'expense')
      and coalesce(t.source, '') <> 'system'
      and t.date >= now() - interval '12 months'
  ),
  uncovered as materialized (
    select tx.* from tx
    where tx.key is not null and length(tx.key) >= 3
      -- Já existe "a regra dessa descrição" (ativa ou pausada, com ou sem
      -- filtro de conta/valor) do mesmo tipo: pega o texto, ou tem termo
      -- equivalente ("LOJA ELETRONICOS" ≈ "Loja de Eletrônicos" — mesma chave).
      and not exists (
        select 1 from rules r
        where (r.tx_type is null or r.tx_type = tx.type)
          and (
            tx.key = any(r.term_keys)
            or exists (
              select 1 from unnest(r.nterms) nt
              where case r.match_type
                      when 'contains' then strpos(tx.nd, nt) > 0
                      when 'starts_with' then left(tx.nd, length(nt)) = nt
                      when 'equals' then tx.nd = nt
                      else false
                    end
            )
          )
      )
  ),
  groups as (
    select key, type,
           count(*) as total,
           count(*) filter (where category_id is null) as uncategorized,
           mode() within group (order by category_id) filter (where category_id is not null) as top_category,
           (array_agg(distinct description))[1:5] as samples
    from uncovered
    group by key, type
    having count(*) >= greatest(p_min_count, 2)
  ),
  scored as (
    select g.*,
           (select count(*) from uncovered u where u.key = g.key and u.type = g.type and u.category_id = g.top_category) as top_count,
           (select count(*) from uncovered u where u.key = g.key and u.type = g.type and u.category_id is not null) as categorized
    from groups g
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'key', s.key, 'type', s.type, 'count', s.total,
      'uncategorized', s.uncategorized,
      'category_id', case when s.categorized > 0 and s.top_count::numeric / s.categorized >= 0.8 then s.top_category end,
      'consistency', case when s.categorized > 0 then round(s.top_count::numeric / s.categorized, 2) end,
      'samples', to_jsonb(s.samples)
    ) order by s.total desc), '[]'::jsonb)
  into v_result
  from (
    select * from scored
    where (categorized > 0 and top_count::numeric / categorized >= 0.8)  -- consistente
       or (categorized = 0)                                                -- nunca categorizada
    order by total desc
    limit 25
  ) s;

  return v_result;
end;
$$;
