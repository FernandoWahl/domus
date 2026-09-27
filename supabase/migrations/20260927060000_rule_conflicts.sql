-- Regras › "Lançamentos com outra categoria": listar os lançamentos que batem
-- com a regra mas estão em outra categoria e trocar só os que o usuário
-- escolher. O "Aplicar agora" (apply_categorization_rules) só mexe nos sem
-- categoria — ou em todos, se a regra tiver only_if_empty = false —, sem
-- escolha item a item.
--
-- Mesmo recorte do selo "Conflito" (get_categorization_rules_health):
-- últimos 12 meses, receita/despesa, fora lançamentos de sistema.

create or replace function "public"."get_categorization_rule_conflicts"(
  "p_workspace_id" uuid, "p_rule_id" uuid, "p_months" integer default 12
) returns table(
  "transaction_id" uuid,
  "date" timestamptz,
  "merchant_name" text,
  "amount" numeric,
  "type" text,
  "account_id" uuid,
  "credit_card_id" uuid,
  "category_id" uuid,
  "category_name" text,
  "category_color" text,
  "category_source" text,
  -- primeira regra ativa que pega o lançamento (a que venceria); se não for
  -- esta, outra regra acima já decide esse lançamento.
  "effective_rule_id" uuid
)
    language plpgsql stable security definer
    set search_path to 'public'
    as $$
begin
  if (select auth.role()) is not null and (select auth.role()) <> 'service_role'
     and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  return query
  select
    t.id, t.date, coalesce(t.merchant_name, t.original_description), t.amount, t.type,
    t.account_id, t.credit_card_id,
    t.category_id, cur.name, cur.color, t.category_source,
    eff.id
  from categorization_rules r
  join categories_resolved rc on rc.id = r.category_id and rc.workspace_id = r.workspace_id
  join transactions t on t.workspace_id = r.workspace_id
  left join categories_resolved cur on cur.id = t.category_id and cur.workspace_id = t.workspace_id
  left join lateral (
    select r2.id
    from categorization_rules r2
    left join categories_resolved c2 on c2.id = r2.category_id and c2.workspace_id = r2.workspace_id
    where r2.workspace_id = p_workspace_id
      and r2.is_active
      and (r2.category_id is null or (c2.id is not null and not c2.is_hidden and c2.type in (t.type, 'both')))
      and rule_filters_match(r2.tx_type, r2.min_amount, r2.max_amount, r2.account_id, r2.credit_card_id, t.type, t.amount, t.account_id, t.credit_card_id)
      and rule_text_matches(r2.match_type, r2.terms, coalesce(t.merchant_name, t.original_description))
    order by r2.position, r2.created_at
    limit 1
  ) eff on true
  where r.id = p_rule_id
    and r.workspace_id = p_workspace_id
    and not rc.is_hidden
    and rc.type in (t.type, 'both')
    and t.type in ('income', 'expense')
    and coalesce(t.source, '') <> 'system'
    and t.date >= now() - make_interval(months => greatest(coalesce(p_months, 12), 1))
    and t.category_id is not null
    and t.category_id <> r.category_id
    and rule_filters_match(r.tx_type, r.min_amount, r.max_amount, r.account_id, r.credit_card_id, t.type, t.amount, t.account_id, t.credit_card_id)
    and rule_text_matches(r.match_type, r.terms, coalesce(t.merchant_name, t.original_description))
  order by t.date desc;
end;
$$;

-- Troca a categoria dos lançamentos escolhidos pela da regra (e põe as tags
-- dela). Revalida no banco: só entra id do workspace que ainda bate com a
-- regra, é de tipo compatível e está com outra categoria. Retorna quantos
-- mudaram.
create or replace function "public"."force_apply_categorization_rule"(
  "p_workspace_id" uuid, "p_rule_id" uuid, "p_transaction_ids" uuid[]
) returns integer
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
  v_rule categorization_rules;
  v_ids uuid[];
begin
  if (select auth.role()) is not null and (select auth.role()) <> 'service_role'
     and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  select * into v_rule from categorization_rules where id = p_rule_id and workspace_id = p_workspace_id;
  if not found then
    raise exception 'Regra não encontrada';
  end if;
  if v_rule.category_id is null then
    raise exception 'Essa regra só aplica tags — não tem categoria para trocar';
  end if;

  select coalesce(array_agg(t.id), '{}') into v_ids
  from transactions t
  join categories_resolved rc on rc.id = v_rule.category_id and rc.workspace_id = t.workspace_id
  where t.workspace_id = p_workspace_id
    and t.id = any(coalesce(p_transaction_ids, '{}'))
    and not rc.is_hidden
    and rc.type in (t.type, 'both')
    and t.type in ('income', 'expense')
    and coalesce(t.source, '') <> 'system'
    and t.category_id is distinct from v_rule.category_id
    and rule_filters_match(v_rule.tx_type, v_rule.min_amount, v_rule.max_amount, v_rule.account_id, v_rule.credit_card_id, t.type, t.amount, t.account_id, t.credit_card_id)
    and rule_text_matches(v_rule.match_type, v_rule.terms, coalesce(t.merchant_name, t.original_description));

  if cardinality(v_ids) = 0 then
    return 0;
  end if;

  -- track_transaction_system_fields marca como 'manual' toda troca de
  -- categoria feita por usuário logado em que a origem não mudou. Lançamento
  -- que já veio de (outra) regra teria 'rule' → 'rule' e viraria 'manual';
  -- zera a origem antes pra troca abaixo ficar registrada como da regra.
  update transactions set category_source = null
   where id = any(v_ids) and category_source = 'rule';

  update transactions
     set category_id = v_rule.category_id,
         category_source = 'rule',
         category_rule_id = v_rule.id
   where id = any(v_ids);

  if cardinality(v_rule.tag_ids) > 0 then
    insert into transaction_tags (transaction_id, tag_id)
    select i, tg from unnest(v_ids) i cross join unnest(v_rule.tag_ids) tg
    on conflict do nothing;
  end if;

  update categorization_rules
     set hits = hits + cardinality(v_ids), last_applied_at = now()
   where id = v_rule.id;

  return cardinality(v_ids);
end;
$$;

revoke execute on function "public"."get_categorization_rule_conflicts"(uuid, uuid, integer) from anon, public;
revoke execute on function "public"."force_apply_categorization_rule"(uuid, uuid, uuid[]) from anon, public;
grant execute on function "public"."get_categorization_rule_conflicts"(uuid, uuid, integer) to authenticated, service_role;
grant execute on function "public"."force_apply_categorization_rule"(uuid, uuid, uuid[]) to authenticated, service_role;
