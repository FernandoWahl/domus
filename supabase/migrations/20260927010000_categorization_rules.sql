-- Regras de categorização (Management > Regras): "se a descrição contém X
-- (e, opcionalmente, tipo/valor/conta) → categoria Y e/ou tags Z". Rodam
-- ANTES da IA: sem custo e previsíveis.
--
--   - trigger em transactions: todo lançamento novo sem categoria (manual,
--     importação, Cato, Telegram, recorrência...) passa pelas regras;
--   - transactions.category_rule_id guarda qual regra categorizou —
--     category_source = 'rule'. Se o usuário trocar a categoria depois, o
--     trigger track_transaction_system_fields já muda a origem pra 'manual':
--     é assim que a tela mede a precisão de cada regra ("corrigida N vezes");
--   - funções de apoio da tela: aplicar agora, prévia com conflitos, saúde,
--     cobertura e candidatas a sugestão.

-- ---------------------------------------------------------------------------
-- 1. Normalização e casamento de texto
-- ---------------------------------------------------------------------------
-- minúsculas, sem acento, espaços colapsados (sem extensão unaccent no banco).
create or replace function "public"."normalize_rule_text"("p_value" text) returns text
    language sql immutable parallel safe
    as $$
  select btrim(regexp_replace(lower(translate(coalesce(p_value, ''),
    'ÁÀÂÃÄÅáàâãäåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
    'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn')), '\s+', ' ', 'g'))
$$;

-- Algum dos termos bate com a descrição (termos são "OU").
create or replace function "public"."rule_text_matches"("p_match_type" text, "p_terms" text[], "p_description" text) returns boolean
    language sql immutable parallel safe
    set search_path to 'public'
    as $$
  select exists (
    select 1
    from unnest(coalesce(p_terms, '{}')) as term,
         lateral (select normalize_rule_text(term) as nt, normalize_rule_text(p_description) as nd) x
    where x.nt <> ''
      and case p_match_type
            when 'contains' then strpos(x.nd, x.nt) > 0
            when 'starts_with' then left(x.nd, length(x.nt)) = x.nt
            when 'equals' then x.nd = x.nt
            else false
          end
  )
$$;

-- Filtros opcionais (null = qualquer).
create or replace function "public"."rule_filters_match"(
  "p_rule_type" text, "p_min" numeric, "p_max" numeric, "p_rule_account" uuid, "p_rule_card" uuid,
  "p_type" text, "p_amount" numeric, "p_account" uuid, "p_card" uuid
) returns boolean
    language sql immutable parallel safe
    as $$
  select (p_rule_type is null or p_rule_type = p_type)
     and (p_min is null or abs(coalesce(p_amount, 0)) >= p_min)
     and (p_max is null or abs(coalesce(p_amount, 0)) <= p_max)
     and (p_rule_account is null or p_rule_account = p_account)
     and (p_rule_card is null or p_rule_card = p_card)
$$;

-- Chave de agrupamento pra sugerir regras: 2 primeiras palavras só com
-- letras, sem palavras de ligação ("UBER *TRIP HELP.UBER.COM" → "uber trip";
-- "Loja de Eletrônicos" → "loja eletronicos").
create or replace function "public"."rule_candidate_key"("p_description" text) returns text
    language sql immutable parallel safe
    set search_path to 'public'
    as $$
  select nullif(array_to_string((array(
    select w
    from unnest(regexp_split_to_array(
      btrim(regexp_replace(regexp_replace(normalize_rule_text(p_description), '[^a-z ]', ' ', 'g'), '\s+', ' ', 'g')),
      ' ')) with ordinality as x(w, i)
    where length(w) >= 2 and w not in ('de', 'da', 'do', 'das', 'dos', 'e', 'com', 'para', 'pra', 'em', 'no', 'na', 'the', 'of')
    order by i
  ))[1:2], ' '), '')
$$;

-- ---------------------------------------------------------------------------
-- 2. Tabela
-- ---------------------------------------------------------------------------
create table "public"."categorization_rules" (
  "id" uuid default gen_random_uuid() not null,
  "workspace_id" uuid not null references "public"."workspaces"("id") on delete cascade,
  "position" integer not null default 0,
  "is_active" boolean not null default true,
  "match_type" text not null default 'contains',
  "terms" text[] not null,
  "tx_type" text,
  "min_amount" numeric(12,2),
  "max_amount" numeric(12,2),
  -- conta/cartão/categoria apagados levam a regra junto (sem eles ela não
  -- faz mais sentido; e categoria nula violaria a ação da regra).
  "account_id" uuid references "public"."accounts"("id") on delete cascade,
  "credit_card_id" uuid references "public"."credit_cards"("id") on delete cascade,
  "category_id" uuid references "public"."categories"("id") on delete cascade,
  "tag_ids" uuid[] not null default '{}',
  -- true: só preenche lançamento sem categoria. false: "Aplicar agora"
  -- também troca a categoria dos que batem com outra.
  "only_if_empty" boolean not null default true,
  "origin" text not null default 'manual',
  "hits" integer not null default 0,
  "last_applied_at" timestamptz,
  "created_by" uuid default auth.uid(),
  "created_at" timestamptz not null default now(),
  "updated_at" timestamptz not null default now(),
  primary key ("id"),
  constraint "categorization_rules_match_type_check" check (match_type in ('contains', 'starts_with', 'equals')),
  constraint "categorization_rules_terms_check" check (cardinality(terms) between 1 and 20),
  constraint "categorization_rules_tx_type_check" check (tx_type is null or tx_type in ('income', 'expense')),
  constraint "categorization_rules_amount_check" check (min_amount is null or max_amount is null or min_amount <= max_amount),
  constraint "categorization_rules_account_card_check" check (account_id is null or credit_card_id is null),
  constraint "categorization_rules_action_check" check (category_id is not null or cardinality(tag_ids) > 0),
  constraint "categorization_rules_origin_check" check (origin in ('manual', 'suggested', 'ai', 'correction', 'cato'))
);
create index "idx_categorization_rules_workspace_position" on "public"."categorization_rules" ("workspace_id", "position");

alter table "public"."categorization_rules" enable row level security;
create policy "categorization_rules_workspace_access" on "public"."categorization_rules" for all
  using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));

-- Valida o que aponta pra fora (categoria/conta/cartão/tags do mesmo
-- workspace, categoria global permitida) e limpa os termos.
create or replace function "public"."validate_categorization_rule"() returns trigger
    language plpgsql security definer
    set search_path to 'public'
    as $$
begin
  NEW.terms := array(
    select distinct on (normalize_rule_text(t)) btrim(t)
    from unnest(NEW.terms) t
    where btrim(coalesce(t, '')) <> ''
  );
  if cardinality(NEW.terms) = 0 then
    raise exception 'A regra precisa de pelo menos um termo';
  end if;
  NEW.tag_ids := array(select distinct x from unnest(coalesce(NEW.tag_ids, '{}')) x);

  if NEW.category_id is not null and not exists (
    select 1 from categories c where c.id = NEW.category_id and (c.workspace_id is null or c.workspace_id = NEW.workspace_id)
  ) then
    raise exception 'Categoria não encontrada neste espaço';
  end if;
  -- A categoria define o tipo (categoria de receita nunca vai em despesa):
  -- com categoria de receita/despesa, tx_type é sempre o dela. "Receita ou
  -- despesa" (null) só sobra pra regra sem categoria (só tags).
  if NEW.category_id is not null then
    NEW.tx_type := coalesce(
      (select c.type from categories c where c.id = NEW.category_id and c.type in ('income', 'expense')),
      NEW.tx_type
    );
  end if;
  if NEW.account_id is not null and not exists (select 1 from accounts a where a.id = NEW.account_id and a.workspace_id = NEW.workspace_id) then
    raise exception 'Conta não encontrada neste espaço';
  end if;
  if NEW.credit_card_id is not null and not exists (select 1 from credit_cards c where c.id = NEW.credit_card_id and c.workspace_id = NEW.workspace_id) then
    raise exception 'Cartão não encontrado neste espaço';
  end if;
  if exists (select 1 from unnest(NEW.tag_ids) t where not exists (select 1 from tags g where g.id = t and g.workspace_id = NEW.workspace_id)) then
    raise exception 'Tag não encontrada neste espaço';
  end if;

  if TG_OP = 'INSERT' and NEW.position = 0 then
    NEW.position := coalesce((select max(position) + 1 from categorization_rules where workspace_id = NEW.workspace_id), 1);
  end if;
  NEW.updated_at := now();
  return NEW;
end;
$$;

create trigger "trg_validate_categorization_rule"
  before insert or update on "public"."categorization_rules"
  for each row execute function "public"."validate_categorization_rule"();

-- ---------------------------------------------------------------------------
-- 3. Rastreio no lançamento
-- ---------------------------------------------------------------------------
alter table "public"."transactions" add column "category_rule_id" uuid references "public"."categorization_rules"("id") on delete set null;
create index "idx_transactions_category_rule_id" on "public"."transactions" ("category_rule_id") where category_rule_id is not null;

alter table "public"."transactions" drop constraint "transactions_category_source_check";
alter table "public"."transactions" add constraint "transactions_category_source_check"
  check (category_source is null or category_source = any (array['manual', 'ai', 'import', 'cato', 'rule']));

-- ---------------------------------------------------------------------------
-- 4. Casamento (1 lançamento / lote)
-- ---------------------------------------------------------------------------
-- Primeira regra ativa que bate (ordem da tela). Categoria oculta no
-- workspace pausa a regra; categoria de tipo diferente do lançamento não
-- casa (regra de despesa nunca categoriza receita).
create or replace function "public"."match_categorization_rule"(
  "p_workspace_id" uuid, "p_description" text, "p_amount" numeric, "p_type" text,
  "p_account_id" uuid default null, "p_credit_card_id" uuid default null
) returns table("rule_id" uuid, "category_id" uuid, "tag_ids" uuid[])
    language plpgsql stable security definer
    set search_path to 'public'
    as $$
begin
  if (select auth.role()) is not null and (select auth.role()) <> 'service_role'
     and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  return query
  select r.id, r.category_id, r.tag_ids
  from categorization_rules r
  left join categories_resolved c on c.id = r.category_id and c.workspace_id = r.workspace_id
  where r.workspace_id = p_workspace_id
    and r.is_active
    and (r.category_id is null or (c.id is not null and not c.is_hidden and c.type in (p_type, 'both')))
    and rule_filters_match(r.tx_type, r.min_amount, r.max_amount, r.account_id, r.credit_card_id, p_type, p_amount, p_account_id, p_credit_card_id)
    and rule_text_matches(r.match_type, r.terms, p_description)
  order by r.position, r.created_at
  limit 1;
end;
$$;

-- Lote (importação): p_rows = [{idx, description, amount, type, account_id, credit_card_id}].
create or replace function "public"."match_categorization_rules_batch"("p_workspace_id" uuid, "p_rows" jsonb)
returns table("idx" integer, "rule_id" uuid, "category_id" uuid, "tag_ids" uuid[])
    language sql stable security definer
    set search_path to 'public'
    as $$
  select (r->>'idx')::int, m.rule_id, m.category_id, m.tag_ids
  from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r
  cross join lateral public.match_categorization_rule(
    p_workspace_id, r->>'description', nullif(r->>'amount', '')::numeric, r->>'type',
    nullif(r->>'account_id', '')::uuid, nullif(r->>'credit_card_id', '')::uuid
  ) m
$$;

-- ---------------------------------------------------------------------------
-- 5. Aplicação automática em lançamento novo
-- ---------------------------------------------------------------------------
-- BEFORE INSERT (nome ordena antes de trg_track_transaction_system_fields,
-- que respeita category_source já preenchido). Nunca troca categoria
-- escolhida; categoria de sistema (saldo inicial etc.) fica de fora.
create or replace function "public"."apply_categorization_rule_on_insert"() returns trigger
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
  m record;
begin
  if NEW.category_rule_id is not null then
    -- Veio preenchida pela tela (modal pré-preencheu pela regra): só aceita
    -- regra do mesmo workspace.
    if not exists (select 1 from categorization_rules r where r.id = NEW.category_rule_id and r.workspace_id = NEW.workspace_id) then
      NEW.category_rule_id := null;
    end if;
    return NEW;
  end if;

  if NEW.type not in ('income', 'expense') or coalesce(NEW.source, '') = 'system' or NEW.category_id is not null then
    return NEW;
  end if;

  select * into m from public.match_categorization_rule(
    NEW.workspace_id, coalesce(NEW.merchant_name, NEW.original_description), NEW.amount, NEW.type,
    NEW.account_id, NEW.credit_card_id
  );
  if m.rule_id is not null then
    NEW.category_rule_id := m.rule_id;
    if m.category_id is not null then
      NEW.category_id := m.category_id;
      NEW.category_source := 'rule';
    end if;
  end if;
  return NEW;
end;
$$;

create trigger "trg_apply_categorization_rule"
  before insert on "public"."transactions"
  for each row execute function "public"."apply_categorization_rule_on_insert"();

-- AFTER INSERT: conta o uso da regra e põe as tags dela (sem duplicar as que
-- a tela também grava).
create or replace function "public"."record_categorization_rule_hit"() returns trigger
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
  v_tags uuid[];
begin
  if NEW.category_rule_id is null then
    return NEW;
  end if;
  update categorization_rules
     set hits = hits + 1, last_applied_at = now()
   where id = NEW.category_rule_id and workspace_id = NEW.workspace_id
  returning tag_ids into v_tags;
  if cardinality(v_tags) > 0 then
    insert into transaction_tags (transaction_id, tag_id)
    select NEW.id, t from unnest(v_tags) t
    on conflict do nothing;
  end if;
  return NEW;
end;
$$;

create trigger "trg_record_categorization_rule_hit"
  after insert on "public"."transactions"
  for each row execute function "public"."record_categorization_rule_hit"();

-- ---------------------------------------------------------------------------
-- 6. Aplicar em lançamentos existentes
-- ---------------------------------------------------------------------------
-- p_rule_id: só essa regra ("Aplicar agora" ao salvar); null: todas, na
-- ordem ("Categorizar pendentes" roda isso antes da IA). Por padrão só
-- lançamentos sem categoria; a regra com only_if_empty = false também troca
-- os que estão com outra categoria. Retorna quantos lançamentos mudaram.
create or replace function "public"."apply_categorization_rules"(
  "p_workspace_id" uuid, "p_rule_id" uuid default null, "p_transaction_ids" uuid[] default null, "p_limit" integer default 5000
) returns integer
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
  v_count integer;
begin
  if (select auth.role()) is not null and (select auth.role()) <> 'service_role'
     and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  with cand as (
    select t.id, m.rule_id, m.category_id, m.tag_ids
    from transactions t
    cross join lateral (
      select r.id as rule_id, r.category_id, r.tag_ids, r.only_if_empty
      from categorization_rules r
      left join categories_resolved c on c.id = r.category_id and c.workspace_id = r.workspace_id
      where r.workspace_id = p_workspace_id
        and r.is_active
        and (p_rule_id is null or r.id = p_rule_id)
        and (r.category_id is null or (c.id is not null and not c.is_hidden and c.type in (t.type, 'both')))
        and rule_filters_match(r.tx_type, r.min_amount, r.max_amount, r.account_id, r.credit_card_id, t.type, t.amount, t.account_id, t.credit_card_id)
        and rule_text_matches(r.match_type, r.terms, coalesce(t.merchant_name, t.original_description))
      order by r.position, r.created_at
      limit 1
    ) m
    where t.workspace_id = p_workspace_id
      and t.type in ('income', 'expense')
      and coalesce(t.source, '') <> 'system'
      and (p_transaction_ids is null or t.id = any(p_transaction_ids))
      and (
        t.category_id is null
        or (p_rule_id is not null and not m.only_if_empty and m.category_id is not null and t.category_id is distinct from m.category_id)
      )
    limit greatest(p_limit, 0)
  ),
  upd as (
    update transactions t
       set category_id = coalesce(cand.category_id, t.category_id),
           category_source = case when cand.category_id is not null then 'rule' else t.category_source end,
           category_rule_id = cand.rule_id
      from cand
     where t.id = cand.id
    returning t.id, cand.rule_id, cand.tag_ids
  ),
  tagged as (
    insert into transaction_tags (transaction_id, tag_id)
    select u.id, tg from upd u cross join unnest(u.tag_ids) tg
    on conflict do nothing
    returning 1
  ),
  counted as (
    update categorization_rules r
       set hits = r.hits + x.n, last_applied_at = now()
      from (select upd.rule_id, count(*) as n from upd group by upd.rule_id) x
     where r.id = x.rule_id
    returning 1
  )
  select count(*) into v_count from upd;

  return v_count;
end;
$$;

-- Reordenar (arrastar na tela): posição = índice em p_rule_ids.
create or replace function "public"."reorder_categorization_rules"("p_workspace_id" uuid, "p_rule_ids" uuid[]) returns void
    language plpgsql security definer
    set search_path to 'public'
    as $$
begin
  if (select auth.role()) is not null and (select auth.role()) <> 'service_role'
     and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;
  update categorization_rules r
     set position = x.ord
    from unnest(p_rule_ids) with ordinality as x(id, ord)
   where r.id = x.id and r.workspace_id = p_workspace_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Prévia (modal): quantos lançamentos batem, conflitos, regras acima que
--    já pegam os mesmos lançamentos.
-- ---------------------------------------------------------------------------
create or replace function "public"."preview_categorization_rule"(
  "p_workspace_id" uuid,
  "p_match_type" text, "p_terms" text[],
  "p_tx_type" text default null, "p_min_amount" numeric default null, "p_max_amount" numeric default null,
  "p_account_id" uuid default null, "p_credit_card_id" uuid default null,
  "p_category_id" uuid default null,
  "p_rule_id" uuid default null,
  "p_months" integer default 12
) returns jsonb
    language plpgsql stable security definer
    set search_path to 'public'
    as $$
declare
  v_position integer;
  v_result jsonb;
begin
  if (select auth.role()) is not null and (select auth.role()) <> 'service_role'
     and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  -- Regra nova entra no fim; editada mantém a posição dela.
  select position into v_position from categorization_rules where id = p_rule_id and workspace_id = p_workspace_id;

  with m as (
    select t.id, t.merchant_name, t.amount, t.type, t.date, t.category_id, t.account_id, t.credit_card_id
    from transactions t
    where t.workspace_id = p_workspace_id
      and t.type in ('income', 'expense')
      and coalesce(t.source, '') <> 'system'
      and t.date >= now() - make_interval(months => greatest(p_months, 1))
      and rule_filters_match(p_tx_type, p_min_amount, p_max_amount, p_account_id, p_credit_card_id, t.type, t.amount, t.account_id, t.credit_card_id)
      and rule_text_matches(p_match_type, p_terms, coalesce(t.merchant_name, t.original_description))
  ),
  conflicts as (
    select m.category_id, c.name, c.color, count(*) as n,
           (array_agg(distinct m.merchant_name))[1:3] as samples
    from m
    join categories_resolved c on c.id = m.category_id and c.workspace_id = p_workspace_id
    where p_category_id is not null and m.category_id is distinct from p_category_id
    group by m.category_id, c.name, c.color
    order by count(*) desc
    limit 5
  ),
  shadow as (
    select r.id, r.terms, r.match_type, r.position, count(*) as n
    from m
    join categorization_rules r on r.workspace_id = p_workspace_id
      and r.is_active
      and r.id is distinct from p_rule_id
      and (v_position is null or r.position < v_position)
      and rule_filters_match(r.tx_type, r.min_amount, r.max_amount, r.account_id, r.credit_card_id, m.type, m.amount, m.account_id, m.credit_card_id)
      and rule_text_matches(r.match_type, r.terms, m.merchant_name)
    group by r.id, r.terms, r.match_type, r.position
    order by r.position
    limit 5
  )
  select jsonb_build_object(
    'total', (select count(*) from m),
    'uncategorized', (select count(*) from m where category_id is null),
    'same_category', (select count(*) from m where p_category_id is not null and category_id = p_category_id),
    'conflicts', coalesce((select jsonb_agg(jsonb_build_object(
        'category_id', category_id, 'name', name, 'color', color, 'count', n, 'samples', to_jsonb(samples))) from conflicts), '[]'::jsonb),
    'shadowed_by', coalesce((select jsonb_agg(jsonb_build_object(
        'rule_id', id, 'terms', to_jsonb(terms), 'match_type', match_type, 'position', position, 'count', n)) from shadow), '[]'::jsonb),
    'samples', coalesce((select jsonb_agg(s) from (
        select m.id, m.merchant_name, m.amount, m.type, m.date,
               m.category_id,
               (p_category_id is not null and m.category_id is not null and m.category_id <> p_category_id) as conflict
        from m order by m.date desc limit 8) s), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Saúde de cada regra (selo "Revisar", "Parada", próxima ocorrência)
-- ---------------------------------------------------------------------------
create or replace function "public"."get_categorization_rules_health"("p_workspace_id" uuid)
returns table(
  "rule_id" uuid,
  "matches_90d" integer,
  "applied" integer,
  "corrected" integer,
  "conflicts" integer,
  "category_hidden" boolean,
  "last_match_at" timestamptz,
  "next_expected_date" date,
  "next_expected_amount" numeric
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
    r.id,
    coalesce(st.matches_90d, 0),
    (select count(*)::int from transactions t where t.category_rule_id = r.id),
    (select count(*)::int from transactions t
      where t.category_rule_id = r.id and t.category_source = 'manual' and t.category_id is distinct from r.category_id),
    coalesce(st.conflicts, 0),
    coalesce(c.is_hidden, false),
    st.last_match_at,
    -- previsão só vale se ainda estiver no futuro (senão a recorrência parou)
    case when rec.next_date >= current_date - 3 then rec.next_date end,
    case when rec.next_date >= current_date - 3 then rec.next_amount end
  from categorization_rules r
  left join categories_resolved c on c.id = r.category_id and c.workspace_id = r.workspace_id
  cross join lateral (
    select count(*) filter (where t.date >= now() - interval '90 days')::int as matches_90d,
           count(*) filter (where r.category_id is not null and t.category_id is not null and t.category_id <> r.category_id)::int as conflicts,
           max(t.date) as last_match_at
    from transactions t
    where t.workspace_id = r.workspace_id
      and t.type in ('income', 'expense')
      and coalesce(t.source, '') <> 'system'
      and t.date >= now() - interval '12 months'
      and rule_filters_match(r.tx_type, r.min_amount, r.max_amount, r.account_id, r.credit_card_id, t.type, t.amount, t.account_id, t.credit_card_id)
      and rule_text_matches(r.match_type, r.terms, coalesce(t.merchant_name, t.original_description))
  ) st
  cross join lateral (
    -- Recorrência mensal: 1 lançamento por mês em ≥ 3 dos últimos 6 meses,
    -- sempre perto do mesmo dia → próximo previsto = mês seguinte ao último.
    select
      case when count(*) >= 3 and max(per_month) = 1 and coalesce(stddev_pop(dom), 0) <= 3 then
        (date_trunc('month', max(last_date)) + interval '1 month' + make_interval(days => greatest(round(avg(dom))::int - 1, 0)))::date
      end as next_date,
      case when count(*) >= 3 and max(per_month) = 1 and coalesce(stddev_pop(dom), 0) <= 3 then
        round(avg(amount_m), 2)
      end as next_amount
    from (
      select date_trunc('month', t.date) as mo, count(*) as per_month,
             min(extract(day from t.date)) as dom, max(t.date) as last_date, avg(abs(t.amount)) as amount_m
      from transactions t
      where t.workspace_id = r.workspace_id
        and t.type in ('income', 'expense')
        and coalesce(t.source, '') <> 'system'
        and t.date >= date_trunc('month', now()) - interval '6 months'
        and rule_filters_match(r.tx_type, r.min_amount, r.max_amount, r.account_id, r.credit_card_id, t.type, t.amount, t.account_id, t.credit_card_id)
        and rule_text_matches(r.match_type, r.terms, coalesce(t.merchant_name, t.original_description))
      group by 1
    ) months
  ) rec
  where r.workspace_id = p_workspace_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Cobertura (topo da tela): quanto as regras categorizam sem IA
-- ---------------------------------------------------------------------------
create or replace function "public"."get_categorization_rules_coverage"("p_workspace_id" uuid, "p_days" integer default 90) returns jsonb
    language plpgsql stable security definer
    set search_path to 'public'
    as $$
declare
  v_result jsonb;
begin
  if (select auth.role()) is not null and (select auth.role()) <> 'service_role'
     and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  with tx as (
    select t.*
    from transactions t
    where t.workspace_id = p_workspace_id
      and t.type in ('income', 'expense')
      and coalesce(t.source, '') <> 'system'
      and t.date >= now() - make_interval(days => greatest(p_days, 1))
  ),
  covered as (
    select tx.id
    from tx
    where exists (
      select 1 from categorization_rules r
      left join categories_resolved c on c.id = r.category_id and c.workspace_id = r.workspace_id
      where r.workspace_id = p_workspace_id and r.is_active
        and (r.category_id is null or (c.id is not null and not c.is_hidden and c.type in (tx.type, 'both')))
        and rule_filters_match(r.tx_type, r.min_amount, r.max_amount, r.account_id, r.credit_card_id, tx.type, tx.amount, tx.account_id, tx.credit_card_id)
        and rule_text_matches(r.match_type, r.terms, coalesce(tx.merchant_name, tx.original_description))
    )
  )
  select jsonb_build_object(
    'days', greatest(p_days, 1),
    'total', (select count(*) from tx),
    'covered', (select count(*) from covered),
    'applied_by_rules', (select count(*) from tx where category_source = 'rule'),
    'categorized_by_ai', (select count(*) from tx where category_source = 'ai'),
    'uncategorized', (select count(*) from tx where category_id is null)
  ) into v_result;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. Candidatas a regra (IA "Sugerir regras" parte daqui)
-- ---------------------------------------------------------------------------
-- a) descrições repetidas (≥ p_min_count) categorizadas quase sempre igual
--    (≥ 80%); b) repetidas e ainda sem categoria. Ignora o que qualquer
--    regra já cobre — ativa ou pausada (pausar não é pedir sugestão de novo).
create or replace function "public"."get_categorization_rule_candidates"("p_workspace_id" uuid, "p_min_count" integer default 3)
returns jsonb
    language plpgsql stable security definer
    set search_path to 'public'
    as $$
declare
  v_result jsonb;
begin
  if (select auth.role()) is not null and (select auth.role()) <> 'service_role'
     and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  with tx as (
    select t.id, t.type, t.category_id, t.date, coalesce(t.merchant_name, t.original_description) as description,
           rule_candidate_key(coalesce(t.merchant_name, t.original_description)) as key,
           t.account_id, t.credit_card_id, t.amount
    from transactions t
    where t.workspace_id = p_workspace_id
      and t.type in ('income', 'expense')
      and coalesce(t.source, '') <> 'system'
      and t.date >= now() - interval '12 months'
  ),
  uncovered as (
    select tx.* from tx
    where tx.key is not null and length(tx.key) >= 3
      -- Já existe "a regra dessa descrição" (ativa ou pausada, com ou sem
      -- filtro de conta/valor) do mesmo tipo: pega o texto, ou tem termo
      -- equivalente ("LOJA ELETRONICOS" ≈ "Loja de Eletrônicos" — mesma chave).
      and not exists (
        select 1 from categorization_rules r
        where r.workspace_id = p_workspace_id
          and (r.tx_type is null or r.tx_type = tx.type)
          and (
            rule_text_matches(r.match_type, r.terms, tx.description)
            or exists (select 1 from unnest(r.terms) term where rule_candidate_key(term) = tx.key)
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
