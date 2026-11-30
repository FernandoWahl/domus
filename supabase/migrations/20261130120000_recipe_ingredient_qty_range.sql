-- Ingrediente com faixa de quantidade ("6 a 8 dentes de alho"): qty é a
-- ponta menor, qty_max a maior. get_recipe escala as duas; Compras leva a
-- maior. A unidade "a gosto" (sem quantidade) não vai pra lista de compras.
-- Parser: src/utils/recipes.ts (parseIngredientLine / parseQuantityRange).

alter table public.recipe_ingredients
  add column qty_max numeric(12, 3),
  add constraint recipe_ingredients_qty_max_check
    check (qty_max is null or (qty is not null and qty_max > qty));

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
        'qty_max', case when i.qty_max is null then null else round(i.qty_max * v_factor, 2) end,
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
  v_qty_max numeric;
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
      v_qty_max := null;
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
        v_qty_txt := btrim(coalesce(v_item->>'qty_max', ''));
        if v_qty is not null and v_qty_txt ~ '^\d+([.,]\d+)?$' then
          v_qty_max := replace(v_qty_txt, ',', '.')::numeric;
          if v_qty_max <= v_qty then v_qty_max := null; end if;
        end if;
        insert into public.recipe_ingredients (recipe_id, workspace_id, position, qty, qty_max, unit, name, note)
        select v_row.id, v_row.workspace_id, v_pos + 1, v_qty, v_qty_max, left(v_item->>'unit', 20), v_name, left(v_item->>'note', 200)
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
    select ri.id, ri.name, coalesce(ri.qty_max, ri.qty) as qty,
      case when ri.unit = 'a gosto' then null else ri.unit end as unit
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
