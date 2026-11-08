-- Receitas (Casa › Cozinha) — v1, sem Estoque (docs/14-receitas.md).
--
-- recipes             — receita catalogada (proteína, tipo, ingredientes
--                       principais, tags, equipamento), nota 1..5, foto,
--                       origem (manual, Cato, MCP, texto colado, link) e
--                       contagem de vezes feita.
-- recipe_ingredients  — ingrediente estruturado (qtd, unidade, nome, obs.).
--                       Sem vínculo com estoque_items nesta versão.
-- recipe_steps        — modo de preparo em passos.
-- recipe_cook_log     — "fiz hoje" (data, nota, quem).
--
-- RPCs: upsert_recipe_complete (cria/edita atômico, edição parcial),
-- search_recipes (texto sem acento + filtros + ordenação + paginação),
-- get_recipe (com porções escaladas), log_recipe_cooked,
-- add_recipe_to_shopping (ingredientes escolhidos → shopping_add_item).
--
-- Nenhuma função daqui lê ou grava estoque_*. Quem casa nome com item do
-- estoque é o próprio shopping_add_item (comportamento já existente da
-- lista de compras), não a receita.

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------
create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 140),
  description text check (description is null or char_length(description) <= 2000),
  servings integer check (servings is null or servings between 1 and 100),
  total_minutes integer check (total_minutes is null or total_minutes between 1 and 2880),
  difficulty text check (difficulty is null or difficulty in ('facil', 'media', 'dificil')),
  protein text check (protein is null or protein in
    ('frango', 'carne', 'porco', 'peixe', 'frutos_do_mar', 'ovos', 'vegetariano', 'vegano', 'outro')),
  meal_type text check (meal_type is null or meal_type in
    ('cafe_da_manha', 'prato_principal', 'acompanhamento', 'lanche', 'sobremesa', 'bebida', 'molho')),
  cuisine text check (cuisine is null or char_length(cuisine) <= 60),
  main_ingredients text[] not null default '{}' check (cardinality(main_ingredients) <= 12),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  equipment text[] not null default '{}' check (cardinality(equipment) <= 10),
  rating smallint check (rating is null or rating between 1 and 5),
  notes text check (notes is null or char_length(notes) <= 4000),
  source text not null default 'manual' check (source in ('manual', 'cato', 'mcp', 'paste', 'link')),
  source_url text check (source_url is null or char_length(source_url) <= 2000),
  photo_path text check (photo_path is null or char_length(photo_path) <= 300),
  cooked_count integer not null default 0 check (cooked_count >= 0),
  last_cooked_at timestamptz,
  -- Texto normalizado (minúsculas, sem acento) de título, catalogação e
  -- nomes dos ingredientes; mantido pelo gatilho recipe_guard.
  search_text text not null default '',
  search_tsv tsvector generated always as (to_tsvector('portuguese'::regconfig, search_text)) stored,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index recipes_workspace_idx on public.recipes (workspace_id, created_at desc);
create index recipes_workspace_protein_idx on public.recipes (workspace_id, protein);
create index recipes_workspace_rating_idx on public.recipes (workspace_id, rating);
create index recipes_search_idx on public.recipes using gin (search_tsv);
create index recipes_main_ingredients_idx on public.recipes using gin (main_ingredients);
create index recipes_tags_idx on public.recipes using gin (tags);

create table public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  position integer not null default 0,
  qty numeric(12, 3) check (qty is null or qty > 0),
  unit text check (unit is null or char_length(unit) between 1 and 20),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  name_norm text not null default '',
  note text check (note is null or char_length(note) <= 200),
  created_at timestamptz not null default now()
);
create index recipe_ingredients_recipe_idx on public.recipe_ingredients (recipe_id, position);

create table public.recipe_steps (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  position integer not null default 0,
  instruction text not null check (char_length(btrim(instruction)) between 1 and 2000),
  minutes integer check (minutes is null or minutes between 1 and 1440),
  created_at timestamptz not null default now()
);
create index recipe_steps_recipe_idx on public.recipe_steps (recipe_id, position);

create table public.recipe_cook_log (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  cooked_at timestamptz not null default now(),
  rating smallint check (rating is null or rating between 1 and 5),
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index recipe_cook_log_recipe_idx on public.recipe_cook_log (recipe_id, cooked_at desc);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
-- Lista limpa: espaços colapsados, sem vazios, sem repetidos (comparando sem
-- acento/caixa), ordem preservada; p_lower deixa em minúsculas (com acento).
create or replace function public.recipe_clean_list(p_values text[], p_lower boolean) returns text[]
  language sql immutable parallel safe
  set search_path to 'public'
as $$
  select coalesce(array_agg(d.v order by d.first_pos), '{}')
  from (
    select min(s.ord) as first_pos, (array_agg(s.clean order by s.ord))[1] as v
    from (
      select u.ord,
             left(case when p_lower then lower(btrim(regexp_replace(u.x, '\s+', ' ', 'g')))
                       else btrim(regexp_replace(u.x, '\s+', ' ', 'g')) end, 60) as clean
      from unnest(coalesce(p_values, '{}')) with ordinality as u(x, ord)
    ) s
    where s.clean <> ''
    group by public.normalize_rule_text(s.clean)
  ) d
$$;

-- jsonb (array de strings) → text[]; qualquer outra coisa → '{}'.
create or replace function public.recipe_jsonb_text_array(p_value jsonb) returns text[]
  language sql immutable parallel safe
as $$
  select case when jsonb_typeof(p_value) = 'array'
    then coalesce((select array_agg(x) from jsonb_array_elements_text(p_value) as x), '{}')
    else '{}'::text[] end
$$;

create or replace function public.recipe_build_search_text(p_recipe public.recipes) returns text
  language sql stable
  set search_path to 'public'
as $$
  select public.normalize_rule_text(concat_ws(' ',
    p_recipe.title, p_recipe.description, p_recipe.cuisine,
    replace(coalesce(p_recipe.protein, ''), '_', ' '),
    replace(coalesce(p_recipe.meal_type, ''), '_', ' '),
    array_to_string(p_recipe.main_ingredients, ' '),
    array_to_string(p_recipe.tags, ' '),
    array_to_string(p_recipe.equipment, ' '),
    (select string_agg(i.name, ' ' order by i.position) from public.recipe_ingredients i where i.recipe_id = p_recipe.id)))
$$;

-- Membro do espaço (qualquer papel: receita é "casa") ou service_role.
create or replace function public.recipe_assert_access(p_workspace_id uuid) returns void
  language plpgsql stable
  security definer
  set search_path to 'public'
as $$
begin
  if p_workspace_id is null then raise exception 'Receita não encontrada'; end if;
  if coalesce((select auth.role()), '') <> 'service_role' and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Gatilhos
-- ---------------------------------------------------------------------------
create or replace function public.recipe_guard() returns trigger
  language plpgsql
  security definer
  set search_path to 'public'
as $$
begin
  new.title := btrim(regexp_replace(coalesce(new.title, ''), '\s+', ' ', 'g'));
  new.description := nullif(btrim(coalesce(new.description, '')), '');
  new.cuisine := nullif(btrim(coalesce(new.cuisine, '')), '');
  new.notes := nullif(btrim(coalesce(new.notes, '')), '');
  new.source_url := nullif(btrim(coalesce(new.source_url, '')), '');
  new.photo_path := nullif(btrim(coalesce(new.photo_path, '')), '');
  new.main_ingredients := public.recipe_clean_list(new.main_ingredients, true);
  new.tags := public.recipe_clean_list(new.tags, false);
  new.equipment := public.recipe_clean_list(new.equipment, false);
  if new.photo_path is not null and left(new.photo_path, 37) <> new.workspace_id::text || '/' then
    raise exception 'Foto de outro espaço';
  end if;
  if tg_op = 'UPDATE' then
    new.workspace_id := old.workspace_id;
    new.created_by := old.created_by;
    new.updated_at := now();
  end if;
  new.search_text := public.recipe_build_search_text(new);
  return new;
end;
$$;
create trigger trg_recipe_guard
  before insert or update on public.recipes
  for each row execute function public.recipe_guard();

-- Filhos herdam o espaço da receita; normaliza texto do ingrediente/passo.
create or replace function public.recipe_child_guard() returns trigger
  language plpgsql
  security definer
  set search_path to 'public'
as $$
declare
  v_ws uuid;
begin
  select workspace_id into v_ws from public.recipes where id = new.recipe_id;
  if v_ws is null then raise exception 'Receita não encontrada'; end if;
  new.workspace_id := v_ws;
  if tg_table_name = 'recipe_ingredients' then
    new.name := btrim(regexp_replace(coalesce(new.name, ''), '\s+', ' ', 'g'));
    new.name_norm := public.normalize_rule_text(new.name);
    new.unit := nullif(btrim(coalesce(new.unit, '')), '');
    new.note := nullif(btrim(coalesce(new.note, '')), '');
  elsif tg_table_name = 'recipe_steps' then
    new.instruction := btrim(coalesce(new.instruction, ''));
  end if;
  return new;
end;
$$;
create trigger trg_recipe_ingredients_guard
  before insert or update on public.recipe_ingredients
  for each row execute function public.recipe_child_guard();
create trigger trg_recipe_steps_guard
  before insert or update on public.recipe_steps
  for each row execute function public.recipe_child_guard();
create trigger trg_recipe_cook_log_guard
  before insert or update on public.recipe_cook_log
  for each row execute function public.recipe_child_guard();

-- ---------------------------------------------------------------------------
-- RLS — qualquer membro do espaço (inclusive Visualizador: receita é "casa")
-- ---------------------------------------------------------------------------
alter table public.recipes enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.recipe_steps enable row level security;
alter table public.recipe_cook_log enable row level security;

create policy recipes_member on public.recipes
  for all using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy recipe_ingredients_member on public.recipe_ingredients
  for all using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy recipe_steps_member on public.recipe_steps
  for all using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy recipe_cook_log_member on public.recipe_cook_log
  for all using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));

-- ---------------------------------------------------------------------------
-- get_recipe: receita completa; p_servings escala as quantidades
-- ---------------------------------------------------------------------------
create or replace function public.get_recipe(p_recipe_id uuid, p_servings integer default null) returns jsonb
  language plpgsql stable
  security definer
  set search_path to 'public'
as $$
declare
  v public.recipes;
  v_factor numeric := 1;
begin
  select * into v from public.recipes where id = p_recipe_id;
  if v.id is null then raise exception 'Receita não encontrada'; end if;
  perform public.recipe_assert_access(v.workspace_id);
  if p_servings is not null then
    if p_servings < 1 or p_servings > 100 then raise exception 'Porções devem ser de 1 a 100'; end if;
    if v.servings is not null then v_factor := p_servings::numeric / v.servings; end if;
  end if;

  return jsonb_build_object(
    'id', v.id,
    'workspace_id', v.workspace_id,
    'title', v.title,
    'description', v.description,
    'servings', coalesce(p_servings, v.servings),
    'base_servings', v.servings,
    'scaled', v_factor <> 1,
    'total_minutes', v.total_minutes,
    'difficulty', v.difficulty,
    'protein', v.protein,
    'meal_type', v.meal_type,
    'cuisine', v.cuisine,
    'main_ingredients', to_jsonb(v.main_ingredients),
    'tags', to_jsonb(v.tags),
    'equipment', to_jsonb(v.equipment),
    'rating', v.rating,
    'notes', v.notes,
    'source', v.source,
    'source_url', v.source_url,
    'photo_path', v.photo_path,
    'cooked_count', v.cooked_count,
    'last_cooked_at', v.last_cooked_at,
    'created_at', v.created_at,
    'updated_at', v.updated_at,
    'ingredients', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'position', i.position,
        'qty', case when i.qty is null then null else round(i.qty * v_factor, 2) end,
        'unit', i.unit, 'name', i.name, 'note', i.note) order by i.position)
      from public.recipe_ingredients i where i.recipe_id = v.id), '[]'::jsonb),
    'steps', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'position', s.position, 'instruction', s.instruction, 'minutes', s.minutes)
        order by s.position)
      from public.recipe_steps s where s.recipe_id = v.id), '[]'::jsonb),
    'cook_log', coalesce((
      select jsonb_agg(jsonb_build_object('cooked_at', l.cooked_at, 'rating', l.rating, 'user_id', l.user_id) order by l.cooked_at desc)
      from (select cooked_at, rating, user_id from public.recipe_cook_log
            where recipe_id = v.id order by cooked_at desc limit 10) l), '[]'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- upsert_recipe_complete: cria (sem "id") ou edita (com "id") em uma
-- transação. Na edição só muda o que vier no JSON; "ingredients" e "steps",
-- quando vierem, substituem a lista inteira.
--
-- p_recipe: { id?, title, description?, servings?, total_minutes?,
--   difficulty?, protein?, meal_type?, cuisine?, main_ingredients?[],
--   tags?[], equipment?[], rating?, notes?, source?, source_url?, photo_path?,
--   ingredients?: [ "texto" | {qty?, unit?, name, note?} ],
--   steps?: [ "texto" | {instruction|text, minutes?} ] }
-- ---------------------------------------------------------------------------
create or replace function public.upsert_recipe_complete(
  p_workspace_id uuid,
  p_recipe jsonb,
  p_created_by uuid default null
) returns jsonb
  language plpgsql
  security definer
  set search_path to 'public'
as $$
declare
  p jsonb := coalesce(p_recipe, '{}'::jsonb);
  v_id uuid;
  v_old public.recipes;
  v_row public.recipes;
  v_created boolean := false;
  v_item jsonb;
  v_pos integer;
  v_name text;
  v_qty_txt text;
  v_qty numeric;
  v_text text;
  v_minutes integer;

  v_title text;
  v_description text;
  v_servings integer;
  v_total_minutes integer;
  v_difficulty text;
  v_protein text;
  v_meal_type text;
  v_cuisine text;
  v_main text[];
  v_tags text[];
  v_equipment text[];
  v_rating integer;
  v_notes text;
  v_source text;
  v_source_url text;
  v_photo text;
begin
  perform public.recipe_assert_access(p_workspace_id);
  if jsonb_typeof(p) <> 'object' then raise exception 'Receita inválida'; end if;
  if p ? 'ingredients' and jsonb_typeof(p->'ingredients') not in ('array', 'null') then
    raise exception 'ingredients precisa ser uma lista';
  end if;
  if p ? 'steps' and jsonb_typeof(p->'steps') not in ('array', 'null') then
    raise exception 'steps precisa ser uma lista';
  end if;
  if jsonb_array_length(coalesce(nullif(p->'ingredients', 'null'::jsonb), '[]'::jsonb)) > 80 then
    raise exception 'No máximo 80 ingredientes';
  end if;
  if jsonb_array_length(coalesce(nullif(p->'steps', 'null'::jsonb), '[]'::jsonb)) > 60 then
    raise exception 'No máximo 60 passos';
  end if;

  v_id := nullif(p->>'id', '')::uuid;
  if v_id is not null then
    select * into v_old from public.recipes where id = v_id and workspace_id = p_workspace_id for update;
    if v_old.id is null then raise exception 'Receita não encontrada'; end if;
  end if;

  v_title := case when p ? 'title' then btrim(coalesce(p->>'title', '')) else v_old.title end;
  if coalesce(v_title, '') = '' then raise exception 'Diga o título da receita'; end if;
  v_description := case when p ? 'description' then p->>'description' else v_old.description end;
  v_servings := case when p ? 'servings' then round(nullif(p->>'servings', '')::numeric)::integer else v_old.servings end;
  v_total_minutes := case when p ? 'total_minutes' then round(nullif(p->>'total_minutes', '')::numeric)::integer else v_old.total_minutes end;
  v_difficulty := case when p ? 'difficulty' then nullif(lower(btrim(coalesce(p->>'difficulty', ''))), '') else v_old.difficulty end;
  v_protein := case when p ? 'protein' then nullif(lower(btrim(coalesce(p->>'protein', ''))), '') else v_old.protein end;
  v_meal_type := case when p ? 'meal_type' then nullif(lower(btrim(coalesce(p->>'meal_type', ''))), '') else v_old.meal_type end;
  v_cuisine := case when p ? 'cuisine' then p->>'cuisine' else v_old.cuisine end;
  v_main := case when p ? 'main_ingredients' then public.recipe_jsonb_text_array(p->'main_ingredients') else coalesce(v_old.main_ingredients, '{}') end;
  v_tags := case when p ? 'tags' then public.recipe_jsonb_text_array(p->'tags') else coalesce(v_old.tags, '{}') end;
  v_equipment := case when p ? 'equipment' then public.recipe_jsonb_text_array(p->'equipment') else coalesce(v_old.equipment, '{}') end;
  v_rating := case when p ? 'rating' then round(nullif(p->>'rating', '')::numeric)::integer else v_old.rating end;
  v_notes := case when p ? 'notes' then p->>'notes' else v_old.notes end;
  v_source := case when p ? 'source' then lower(btrim(coalesce(p->>'source', ''))) else coalesce(v_old.source, 'manual') end;
  v_source_url := case when p ? 'source_url' then p->>'source_url' else v_old.source_url end;
  v_photo := case when p ? 'photo_path' then p->>'photo_path' else v_old.photo_path end;

  if v_difficulty is not null and v_difficulty not in ('facil', 'media', 'dificil') then
    raise exception 'Dificuldade inválida: %', v_difficulty;
  end if;
  if v_protein is not null and v_protein not in
     ('frango', 'carne', 'porco', 'peixe', 'frutos_do_mar', 'ovos', 'vegetariano', 'vegano', 'outro') then
    raise exception 'Proteína inválida: %', v_protein;
  end if;
  if v_meal_type is not null and v_meal_type not in
     ('cafe_da_manha', 'prato_principal', 'acompanhamento', 'lanche', 'sobremesa', 'bebida', 'molho') then
    raise exception 'Tipo de prato inválido: %', v_meal_type;
  end if;
  if v_source not in ('manual', 'cato', 'mcp', 'paste', 'link') then
    raise exception 'Origem inválida: %', v_source;
  end if;
  if v_rating is not null and (v_rating < 1 or v_rating > 5) then raise exception 'Nota deve ser de 1 a 5'; end if;
  if v_servings is not null and (v_servings < 1 or v_servings > 100) then raise exception 'Porções devem ser de 1 a 100'; end if;
  if v_total_minutes is not null and (v_total_minutes < 1 or v_total_minutes > 2880) then
    raise exception 'Tempo deve ser de 1 a 2880 minutos';
  end if;

  if v_id is null then
    insert into public.recipes (workspace_id, title, description, servings, total_minutes, difficulty, protein, meal_type,
      cuisine, main_ingredients, tags, equipment, rating, notes, source, source_url, photo_path, created_by)
    values (p_workspace_id, v_title, v_description, v_servings, v_total_minutes, v_difficulty, v_protein, v_meal_type,
      v_cuisine, v_main, v_tags, v_equipment, v_rating::smallint, v_notes, v_source, v_source_url, v_photo,
      coalesce(case when (select auth.role()) = 'service_role' then p_created_by end, auth.uid()))
    returning * into v_row;
    v_created := true;
  else
    update public.recipes set
      title = v_title, description = v_description, servings = v_servings, total_minutes = v_total_minutes,
      difficulty = v_difficulty, protein = v_protein, meal_type = v_meal_type, cuisine = v_cuisine,
      main_ingredients = v_main, tags = v_tags, equipment = v_equipment, rating = v_rating::smallint,
      notes = v_notes, source = v_source, source_url = v_source_url, photo_path = v_photo
    where id = v_id
    returning * into v_row;
  end if;

  if v_created or p ? 'ingredients' then
    delete from public.recipe_ingredients where recipe_id = v_row.id;
    v_pos := 0;
    for v_item in select value from jsonb_array_elements(coalesce(nullif(p->'ingredients', 'null'::jsonb), '[]'::jsonb)) loop
      v_qty := null;
      if jsonb_typeof(v_item) = 'string' then
        v_name := v_item #>> '{}';
        insert into public.recipe_ingredients (recipe_id, workspace_id, position, name)
        select v_row.id, v_row.workspace_id, v_pos + 1, v_name where btrim(coalesce(v_name, '')) <> '';
      elsif jsonb_typeof(v_item) = 'object' then
        v_name := v_item->>'name';
        v_qty_txt := btrim(coalesce(v_item->>'qty', ''));
        if v_qty_txt ~ '^\d+([.,]\d+)?$' then
          v_qty := replace(v_qty_txt, ',', '.')::numeric;
          if v_qty <= 0 then v_qty := null; end if;
        end if;
        insert into public.recipe_ingredients (recipe_id, workspace_id, position, qty, unit, name, note)
        select v_row.id, v_row.workspace_id, v_pos + 1, v_qty, left(v_item->>'unit', 20), v_name, left(v_item->>'note', 200)
        where btrim(coalesce(v_name, '')) <> '';
      else
        continue;
      end if;
      if found then v_pos := v_pos + 1; end if;
    end loop;
  end if;

  if v_created or p ? 'steps' then
    delete from public.recipe_steps where recipe_id = v_row.id;
    v_pos := 0;
    for v_item in select value from jsonb_array_elements(coalesce(nullif(p->'steps', 'null'::jsonb), '[]'::jsonb)) loop
      v_minutes := null;
      if jsonb_typeof(v_item) = 'string' then
        v_text := v_item #>> '{}';
      elsif jsonb_typeof(v_item) = 'object' then
        v_text := coalesce(v_item->>'instruction', v_item->>'text');
        if btrim(coalesce(v_item->>'minutes', '')) ~ '^\d+$' then
          v_minutes := least(greatest((v_item->>'minutes')::integer, 1), 1440);
        end if;
      else
        continue;
      end if;
      if btrim(coalesce(v_text, '')) = '' then continue; end if;
      v_pos := v_pos + 1;
      insert into public.recipe_steps (recipe_id, workspace_id, position, instruction, minutes)
      values (v_row.id, v_row.workspace_id, v_pos, left(v_text, 2000), v_minutes);
    end loop;
  end if;

  -- Recalcula search_text com os ingredientes novos (gatilho recipe_guard).
  update public.recipes set title = title where id = v_row.id;

  return jsonb_build_object('id', v_row.id, 'created', v_created, 'recipe', public.get_recipe(v_row.id, null));
end;
$$;

-- ---------------------------------------------------------------------------
-- search_recipes: texto (sem acento, título/catalogação/ingredientes) e
-- filtros; ingredientes e tags pedidos precisam TODOS bater.
-- p_sort: relevance (padrão com texto) | rating (padrão) | recent |
--         most_cooked | quickest
-- ---------------------------------------------------------------------------
create or replace function public.search_recipes(
  p_workspace_id uuid,
  p_query text default null,
  p_protein text default null,
  p_main_ingredients text[] default null,
  p_meal_type text default null,
  p_max_minutes integer default null,
  p_min_rating integer default null,
  p_tags text[] default null,
  p_never_cooked boolean default null,
  p_sort text default null,
  p_limit integer default 20,
  p_offset integer default 0
) returns jsonb
  language plpgsql stable
  security definer
  set search_path to 'public'
as $$
declare
  v_q text := nullif(public.normalize_rule_text(p_query), '');
  v_tsq tsquery;
  v_protein text := nullif(lower(btrim(coalesce(p_protein, ''))), '');
  v_meal text := nullif(lower(btrim(coalesce(p_meal_type, ''))), '');
  v_ing text[];
  v_tags text[];
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_sort text;
  v_total integer;
  v_items jsonb;
begin
  perform public.recipe_assert_access(p_workspace_id);
  v_sort := coalesce(nullif(lower(btrim(coalesce(p_sort, ''))), ''), case when v_q is not null then 'relevance' else 'rating' end);
  if v_sort not in ('relevance', 'rating', 'recent', 'most_cooked', 'quickest') then
    raise exception 'Ordenação inválida: %', v_sort;
  end if;
  if v_q is not null then v_tsq := websearch_to_tsquery('portuguese'::regconfig, v_q); end if;

  select coalesce(array_agg(t) filter (where t <> ''), '{}') into v_ing
  from (select public.normalize_rule_text(x) as t from unnest(coalesce(p_main_ingredients, '{}')) as x) s;
  select coalesce(array_agg(t) filter (where t <> ''), '{}') into v_tags
  from (select public.normalize_rule_text(x) as t from unnest(coalesce(p_tags, '{}')) as x) s;

  with f as (
    select r.id, r.title, r.protein, r.meal_type, r.cuisine, r.difficulty, r.total_minutes, r.servings, r.rating,
           r.cooked_count, r.last_cooked_at, r.tags, r.main_ingredients, r.photo_path, r.source, r.created_at,
           count(*) over () as total,
           row_number() over (order by
             case when v_sort = 'relevance' and v_tsq is not null then ts_rank(r.search_tsv, v_tsq) end desc nulls last,
             case when v_sort = 'rating' then r.rating end desc nulls last,
             case when v_sort = 'most_cooked' then r.cooked_count end desc nulls last,
             case when v_sort = 'quickest' then r.total_minutes end asc nulls last,
             case when v_sort = 'recent' then r.created_at end desc nulls last,
             r.rating desc nulls last, r.created_at desc, r.id) as ord
    from public.recipes r
    where r.workspace_id = p_workspace_id
      and (v_q is null or r.search_tsv @@ v_tsq or strpos(r.search_text, v_q) > 0)
      and (v_protein is null or r.protein = v_protein)
      and (v_meal is null or r.meal_type = v_meal)
      and (p_max_minutes is null or r.total_minutes <= p_max_minutes)
      and (p_min_rating is null or r.rating >= p_min_rating)
      and (p_never_cooked is null or p_never_cooked = (r.cooked_count = 0))
      and not exists (select 1 from unnest(v_ing) t where strpos(r.search_text, t) = 0)
      and not exists (
        select 1 from unnest(v_tags) t
        where not exists (select 1 from unnest(r.tags) rt where public.normalize_rule_text(rt) = t))
  )
  select coalesce(max(f.total), 0)::integer,
         coalesce(jsonb_agg(jsonb_build_object(
           'id', f.id, 'title', f.title, 'protein', f.protein, 'meal_type', f.meal_type, 'cuisine', f.cuisine,
           'difficulty', f.difficulty, 'total_minutes', f.total_minutes, 'servings', f.servings, 'rating', f.rating,
           'cooked_count', f.cooked_count, 'last_cooked_at', f.last_cooked_at, 'tags', to_jsonb(f.tags),
           'main_ingredients', to_jsonb(f.main_ingredients), 'photo_path', f.photo_path, 'source', f.source,
           'created_at', f.created_at) order by f.ord)
           filter (where f.ord > v_offset and f.ord <= v_offset + v_limit), '[]'::jsonb)
  into v_total, v_items
  from f;

  return jsonb_build_object('total', v_total, 'limit', v_limit, 'offset', v_offset, 'sort', v_sort, 'items', v_items);
end;
$$;

-- ---------------------------------------------------------------------------
-- log_recipe_cooked: "fiz hoje" (+ nota opcional, que vira a nota da receita)
-- ---------------------------------------------------------------------------
create or replace function public.log_recipe_cooked(
  p_recipe_id uuid,
  p_rating integer default null,
  p_cooked_at timestamptz default null,
  p_user_id uuid default null
) returns jsonb
  language plpgsql
  security definer
  set search_path to 'public'
as $$
declare
  v public.recipes;
  v_at timestamptz := coalesce(p_cooked_at, now());
  v_log uuid;
begin
  select * into v from public.recipes where id = p_recipe_id for update;
  if v.id is null then raise exception 'Receita não encontrada'; end if;
  perform public.recipe_assert_access(v.workspace_id);
  if p_rating is not null and (p_rating < 1 or p_rating > 5) then raise exception 'Nota deve ser de 1 a 5'; end if;
  if v_at > now() + interval '1 day' then raise exception 'Data no futuro'; end if;

  insert into public.recipe_cook_log (recipe_id, workspace_id, cooked_at, rating, user_id)
  values (v.id, v.workspace_id, v_at, p_rating::smallint,
          coalesce(case when (select auth.role()) = 'service_role' then p_user_id end, auth.uid()))
  returning id into v_log;

  update public.recipes set
    cooked_count = cooked_count + 1,
    last_cooked_at = greatest(coalesce(last_cooked_at, v_at), v_at),
    rating = coalesce(p_rating::smallint, rating)
  where id = v.id
  returning * into v;

  return jsonb_build_object('log_id', v_log, 'recipe_id', v.id, 'cooked_count', v.cooked_count,
    'last_cooked_at', v.last_cooked_at, 'rating', v.rating);
end;
$$;

-- ---------------------------------------------------------------------------
-- add_recipe_to_shopping: ingredientes escolhidos (ou todos, se
-- p_ingredient_ids for null) → lista ativa, via shopping_add_item (soma com
-- item igual não marcado). Observação "Receita: <título>".
-- ---------------------------------------------------------------------------
create or replace function public.add_recipe_to_shopping(
  p_recipe_id uuid,
  p_list_id uuid,
  p_ingredient_ids uuid[] default null,
  p_servings integer default null,
  p_source text default 'manual',
  p_created_by uuid default null
) returns jsonb
  language plpgsql
  security definer
  set search_path to 'public'
as $$
declare
  v public.recipes;
  v_list_ws uuid;
  v_factor numeric := 1;
  v_note text;
  v_source text := coalesce(nullif(lower(btrim(coalesce(p_source, ''))), ''), 'manual');
  v_added jsonb := '[]'::jsonb;
  v_res jsonb;
  i record;
begin
  select * into v from public.recipes where id = p_recipe_id;
  if v.id is null then raise exception 'Receita não encontrada'; end if;
  perform public.recipe_assert_access(v.workspace_id);

  select workspace_id into v_list_ws from public.shopping_lists where id = p_list_id;
  if v_list_ws is null or v_list_ws <> v.workspace_id then raise exception 'Lista não encontrada'; end if;
  if v_source not in ('manual', 'telegram', 'cato', 'mcp') then raise exception 'Origem inválida: %', v_source; end if;

  if p_servings is not null then
    if p_servings < 1 or p_servings > 100 then raise exception 'Porções devem ser de 1 a 100'; end if;
    if v.servings is not null then v_factor := p_servings::numeric / v.servings; end if;
  end if;

  if p_ingredient_ids is not null then
    if cardinality(p_ingredient_ids) = 0 then raise exception 'Escolha ao menos um ingrediente'; end if;
    if exists (
      select 1 from unnest(p_ingredient_ids) as x
      where not exists (select 1 from public.recipe_ingredients ri where ri.id = x and ri.recipe_id = v.id)
    ) then
      raise exception 'Ingrediente não pertence à receita';
    end if;
  end if;

  v_note := left('Receita: ' || v.title, 200);
  for i in
    select ri.id, ri.name, ri.qty, ri.unit
    from public.recipe_ingredients ri
    where ri.recipe_id = v.id and (p_ingredient_ids is null or ri.id = any(p_ingredient_ids))
    order by ri.position
  loop
    v_res := public.shopping_add_item(
      p_list_id, i.name, null,
      case when i.qty is null then null else round(i.qty * v_factor, 3) end,
      i.unit, v_note, null, v_source, p_created_by);
    v_added := v_added || jsonb_build_array(jsonb_build_object('ingredient_id', i.id, 'name', i.name, 'item', v_res));
  end loop;

  return jsonb_build_object('list_id', p_list_id, 'recipe_id', v.id, 'count', jsonb_array_length(v_added), 'items', v_added);
end;
$$;

-- ---------------------------------------------------------------------------
-- Storage: foto da receita. Path "<workspace_id>/<recipe_id>/<arquivo>".
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('recipe-photos', 'recipe-photos', false)
on conflict (id) do nothing;

create policy "Members can upload recipe photos in their workspace" on storage.objects
  for insert with check (
    bucket_id = 'recipe-photos'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );
create policy "Members can view recipe photos in their workspace" on storage.objects
  for select using (
    bucket_id = 'recipe-photos'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );
create policy "Members can update recipe photos in their workspace" on storage.objects
  for update using (
    bucket_id = 'recipe-photos'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );
create policy "Members can delete recipe photos in their workspace" on storage.objects
  for delete using (
    bucket_id = 'recipe-photos'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------
revoke all on function public.recipe_assert_access(uuid) from public, anon;
revoke all on function public.upsert_recipe_complete(uuid, jsonb, uuid) from public, anon;
revoke all on function public.get_recipe(uuid, integer) from public, anon;
revoke all on function public.search_recipes(uuid, text, text, text[], text, integer, integer, text[], boolean, text, integer, integer) from public, anon;
revoke all on function public.log_recipe_cooked(uuid, integer, timestamptz, uuid) from public, anon;
revoke all on function public.add_recipe_to_shopping(uuid, uuid, uuid[], integer, text, uuid) from public, anon;

grant execute on function public.recipe_assert_access(uuid) to authenticated, service_role;
grant execute on function public.upsert_recipe_complete(uuid, jsonb, uuid) to authenticated, service_role;
grant execute on function public.get_recipe(uuid, integer) to authenticated, service_role;
grant execute on function public.search_recipes(uuid, text, text, text[], text, integer, integer, text[], boolean, text, integer, integer) to authenticated, service_role;
grant execute on function public.log_recipe_cooked(uuid, integer, timestamptz, uuid) to authenticated, service_role;
grant execute on function public.add_recipe_to_shopping(uuid, uuid, uuid[], integer, text, uuid) to authenticated, service_role;
