-- =============================================================================
-- Simulação de Receitas (20261108224456_recipes) — v1 sem Estoque
-- =============================================================================
-- upsert_recipe_complete (criar, normalizar, validar, edição parcial, trocar
-- ingredientes), search_recipes (texto sem acento, ingrediente, filtros,
-- ordenação, paginação), get_recipe (porções), log_recipe_cooked,
-- add_recipe_to_shopping, acesso (Visualizador pode, fora do espaço não) e
-- nenhuma linha nova em estoque_*.
--
-- Roda dentro de BEGIN … ROLLBACK: nada fica gravado.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/recipes_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table rc_ctx (k text primary key, v text) on commit drop;
create temp table rc_result (id serial, caso text, ok boolean, detalhe text) on commit drop;
grant all on rc_ctx, rc_result to authenticated;
grant usage, select on sequence rc_result_id_seq to authenticated;

create function pg_temp.set_ctx(p_k text, p_v text) returns void language sql as
$$ insert into rc_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.ctx(p_k text) returns text language sql as $$ select v from rc_ctx where k = p_k $$;
create function pg_temp.uid(p_k text) returns uuid language sql as $$ select v::uuid from rc_ctx where k = p_k $$;
create function pg_temp.check(p_caso text, p_ok boolean, p_detalhe text default null) returns void language sql as
$$ insert into rc_result (caso, ok, detalhe) values (p_caso, coalesce(p_ok, false), p_detalhe) $$;
create function pg_temp.as_user(p_who text) returns void language sql as
$$ select set_config('request.jwt.claims', json_build_object('sub', pg_temp.ctx(p_who), 'role', 'authenticated')::text, true) $$;
-- Espera erro com a mensagem; registra o caso.
create function pg_temp.expect_error(p_caso text, p_sql text, p_msg text) returns void language plpgsql as $$
begin
  execute p_sql;
  perform pg_temp.check(p_caso, false, 'não deu erro');
exception when others then
  perform pg_temp.check(p_caso, sqlerrm like p_msg, sqlerrm);
end $$;

-- ─── Setup (superusuário) ────────────────────────────────────────────────────
do $$
declare v_ws uuid; v_ws_b uuid; r text; v_list uuid; v_list_b uuid;
begin
  foreach r in array array['owner', 'viewer', 'outsider'] loop
    perform pg_temp.set_ctx(r, gen_random_uuid()::text);
    insert into auth.users (id, email, aud, role, raw_user_meta_data)
    values (pg_temp.uid(r), format('__rc_%s_%s@example.test', r, left(pg_temp.ctx(r), 8)), 'authenticated', 'authenticated',
            jsonb_build_object('full_name', '__RC ' || r));
  end loop;

  insert into public.workspaces (name, owner_id) values ('__RC__ Casa', pg_temp.uid('owner')) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, pg_temp.uid('owner'), 'owner') on conflict do nothing;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, pg_temp.uid('viewer'), 'viewer') on conflict do nothing;
  insert into public.workspaces (name, owner_id) values ('__RC__ Outra', pg_temp.uid('outsider')) returning id into v_ws_b;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws_b, pg_temp.uid('outsider'), 'owner') on conflict do nothing;

  insert into public.shopping_lists (workspace_id, name) values (v_ws, '__RC__ Mercado') returning id into v_list;
  insert into public.shopping_lists (workspace_id, name) values (v_ws_b, '__RC__ Outra lista') returning id into v_list_b;

  perform pg_temp.set_ctx('ws', v_ws::text);
  perform pg_temp.set_ctx('ws_b', v_ws_b::text);
  perform pg_temp.set_ctx('list', v_list::text);
  perform pg_temp.set_ctx('list_b', v_list_b::text);
  perform pg_temp.set_ctx('estoque_before', (
    (select count(*) from public.estoque_items) + (select count(*) from public.estoque_lotes)
    + (select count(*) from public.estoque_movements))::text);
end $$;

-- ─── Criar e normalizar (como dono) ──────────────────────────────────────────
select pg_temp.as_user('owner');
set local role authenticated;

do $$
declare v_ws uuid := pg_temp.uid('ws'); v jsonb; v_id uuid;
begin
  v := public.upsert_recipe_complete(v_ws, jsonb_build_object(
    'title', '  Frango   xadrez ',
    'servings', 4, 'total_minutes', 35, 'difficulty', 'Facil',
    'protein', 'Frango', 'meal_type', 'prato_principal', 'cuisine', 'Chinesa',
    'main_ingredients', jsonb_build_array('Frango', 'frango ', 'Pimentão'),
    'tags', jsonb_build_array('Chinesa', 'chinesa', ' '),
    'ingredients', jsonb_build_array(
      jsonb_build_object('qty', '600', 'unit', 'g', 'name', 'peito de frango'),
      jsonb_build_object('qty', '1,5', 'unit', 'xícara', 'name', 'amendoim torrado'),
      'sal a gosto',
      jsonb_build_object('name', '   ')),
    'steps', jsonb_build_array('Tempere o frango', '  ', jsonb_build_object('instruction', 'Doure em fogo alto', 'minutes', 10))));
  v_id := (v->>'id')::uuid;
  perform pg_temp.set_ctx('xadrez', v_id::text);

  perform pg_temp.check('cria receita', (v->>'created')::boolean and v->'recipe'->>'title' = 'Frango xadrez', v->'recipe'->>'title');
  perform pg_temp.check('ignora ingrediente vazio', jsonb_array_length(v->'recipe'->'ingredients') = 3,
    jsonb_array_length(v->'recipe'->'ingredients')::text);
  perform pg_temp.check('qtd com vírgula', (v->'recipe'->'ingredients'->1->>'qty')::numeric = 1.5, v->'recipe'->'ingredients'->1->>'qty');
  perform pg_temp.check('ingrediente em texto sem qtd', v->'recipe'->'ingredients'->2->>'qty' is null
    and v->'recipe'->'ingredients'->2->>'name' = 'sal a gosto');
  perform pg_temp.check('ingredientes principais sem repetir', v->'recipe'->'main_ingredients' = '["frango", "pimentão"]'::jsonb,
    (v->'recipe'->'main_ingredients')::text);
  perform pg_temp.check('tags sem repetir', v->'recipe'->'tags' = '["Chinesa"]'::jsonb, (v->'recipe'->'tags')::text);
  perform pg_temp.check('passos ignoram vazio, guardam minutos', jsonb_array_length(v->'recipe'->'steps') = 2
    and (v->'recipe'->'steps'->1->>'minutes')::integer = 10);
  perform pg_temp.check('proteína e dificuldade em minúsculas', v->'recipe'->>'protein' = 'frango' and v->'recipe'->>'difficulty' = 'facil');
  perform pg_temp.check('origem padrão manual, autor = dono',
    (select source = 'manual' and created_by = pg_temp.uid('owner') from public.recipes where id = v_id));
  perform pg_temp.check('search_text sem acento com ingredientes',
    (select strpos(search_text, 'pimentao') > 0 and strpos(search_text, 'amendoim torrado') > 0 from public.recipes where id = v_id));

  v := public.upsert_recipe_complete(v_ws, jsonb_build_object(
    'title', 'Bobó de camarão', 'servings', 4, 'total_minutes', 50, 'rating', 5,
    'protein', 'frutos_do_mar', 'meal_type', 'prato_principal', 'cuisine', 'Baiana', 'source', 'mcp',
    'main_ingredients', jsonb_build_array('camarão', 'mandioca'), 'tags', jsonb_build_array('Do Gemini'),
    'ingredients', jsonb_build_array('500 g de camarão', '500 g de mandioca', '200 ml de leite de coco'),
    'steps', jsonb_build_array('Cozinhe a mandioca', 'Refogue o camarão')));
  perform pg_temp.set_ctx('bobo', v->>'id');

  v := public.upsert_recipe_complete(v_ws, jsonb_build_object(
    'title', 'Panqueca de banana', 'servings', 2, 'total_minutes', 15, 'rating', 3,
    'protein', 'ovos', 'meal_type', 'cafe_da_manha',
    'ingredients', jsonb_build_array('1 banana', '2 ovos')));
  perform pg_temp.set_ctx('panqueca', v->>'id');
  perform pg_temp.check('receita sem passos', jsonb_array_length(v->'recipe'->'steps') = 0);
end $$;

-- ─── Validação ───────────────────────────────────────────────────────────────
select pg_temp.expect_error('proteína inválida',
  format($q$select public.upsert_recipe_complete(%L, '{"title":"X","protein":"tofu"}')$q$, pg_temp.ctx('ws')), 'Proteína inválida: tofu');
select pg_temp.expect_error('título vazio',
  format($q$select public.upsert_recipe_complete(%L, '{"title":"   "}')$q$, pg_temp.ctx('ws')), 'Diga o título da receita');
select pg_temp.expect_error('nota 6',
  format($q$select public.upsert_recipe_complete(%L, '{"title":"X","rating":6}')$q$, pg_temp.ctx('ws')), 'Nota deve ser de 1 a 5');
select pg_temp.expect_error('origem inválida',
  format($q$select public.upsert_recipe_complete(%L, '{"title":"X","source":"gemini"}')$q$, pg_temp.ctx('ws')), 'Origem inválida: gemini');
select pg_temp.expect_error('ingredients não é lista',
  format($q$select public.upsert_recipe_complete(%L, '{"title":"X","ingredients":"ovo"}')$q$, pg_temp.ctx('ws')), 'ingredients precisa ser uma lista');
select pg_temp.expect_error('foto de outro espaço',
  format($q$select public.upsert_recipe_complete(%L, '{"title":"X","photo_path":"%s/a.jpg"}')$q$, pg_temp.ctx('ws'), pg_temp.ctx('ws_b')),
  'Foto de outro espaço');
select pg_temp.expect_error('editar receita de outro espaço',
  format($q$select public.upsert_recipe_complete(%L, '{"id":"%s","rating":2}')$q$, pg_temp.ctx('ws_b'), pg_temp.ctx('xadrez')),
  'Access denied');

-- ─── Edição parcial e troca de ingredientes ──────────────────────────────────
do $$
declare v_ws uuid := pg_temp.uid('ws'); v jsonb;
begin
  v := public.upsert_recipe_complete(v_ws, jsonb_build_object('id', pg_temp.ctx('xadrez'), 'rating', 4));
  perform pg_temp.check('edição parcial muda só a nota', not (v->>'created')::boolean and (v->'recipe'->>'rating')::integer = 4
    and v->'recipe'->>'title' = 'Frango xadrez' and jsonb_array_length(v->'recipe'->'ingredients') = 3
    and jsonb_array_length(v->'recipe'->'steps') = 2);

  v := public.upsert_recipe_complete(v_ws, jsonb_build_object('id', pg_temp.ctx('panqueca'),
    'ingredients', jsonb_build_array('1 banana', '2 ovos', 'canela')));
  perform pg_temp.check('troca a lista de ingredientes', jsonb_array_length(v->'recipe'->'ingredients') = 3
    and v->'recipe'->'ingredients'->2->>'name' = 'canela');
  perform pg_temp.check('busca acha ingrediente novo',
    (public.search_recipes(v_ws, 'canela')->>'total')::integer = 1);
end $$;

-- ─── Busca ───────────────────────────────────────────────────────────────────
do $$
declare v_ws uuid := pg_temp.uid('ws'); v jsonb;
begin
  v := public.search_recipes(v_ws, 'camarao');
  perform pg_temp.check('texto sem acento acha "camarão"', (v->>'total')::integer = 1 and v->'items'->0->>'title' = 'Bobó de camarão', v::text);
  v := public.search_recipes(v_ws, 'amendoim');
  perform pg_temp.check('acha por ingrediente', (v->>'total')::integer = 1 and v->'items'->0->>'title' = 'Frango xadrez');
  v := public.search_recipes(v_ws, 'frangos');
  perform pg_temp.check('plural pelo radical', (v->>'total')::integer = 1, v->>'total');
  v := public.search_recipes(v_ws, p_protein => 'FRANGO');
  perform pg_temp.check('filtro proteína', (v->>'total')::integer = 1);
  v := public.search_recipes(v_ws, p_main_ingredients => array['Frango', 'pimentao']);
  perform pg_temp.check('ingredientes: todos precisam bater (1)', (v->>'total')::integer = 1);
  v := public.search_recipes(v_ws, p_main_ingredients => array['frango', 'camarão']);
  perform pg_temp.check('ingredientes: todos precisam bater (0)', (v->>'total')::integer = 0);
  v := public.search_recipes(v_ws, p_max_minutes => 20);
  perform pg_temp.check('filtro tempo', (v->>'total')::integer = 1 and v->'items'->0->>'title' = 'Panqueca de banana');
  v := public.search_recipes(v_ws, p_min_rating => 4);
  perform pg_temp.check('filtro nota mínima', (v->>'total')::integer = 2);
  v := public.search_recipes(v_ws, p_tags => array['do gemini']);
  perform pg_temp.check('filtro tag sem caixa', (v->>'total')::integer = 1);
  v := public.search_recipes(v_ws, p_meal_type => 'cafe_da_manha');
  perform pg_temp.check('filtro tipo', (v->>'total')::integer = 1);
  v := public.search_recipes(v_ws, p_sort => 'quickest');
  perform pg_temp.check('ordena mais rápida', v->'items'->0->>'title' = 'Panqueca de banana');
  v := public.search_recipes(v_ws);
  perform pg_temp.check('padrão ordena por nota', v->>'sort' = 'rating' and v->'items'->0->>'title' = 'Bobó de camarão');
  v := public.search_recipes(v_ws, p_limit => 1, p_offset => 1);
  perform pg_temp.check('paginação', (v->>'total')::integer = 3 and jsonb_array_length(v->'items') = 1
    and v->'items'->0->>'title' = 'Frango xadrez');
  v := public.search_recipes(v_ws, 'xyzabc');
  perform pg_temp.check('sem resultado', (v->>'total')::integer = 0 and v->'items' = '[]'::jsonb);
end $$;
select pg_temp.expect_error('ordenação inválida',
  format($q$select public.search_recipes(%L, p_sort => 'preco')$q$, pg_temp.ctx('ws')), 'Ordenação inválida: preco');

-- ─── Porções ─────────────────────────────────────────────────────────────────
do $$
declare v jsonb;
begin
  v := public.get_recipe(pg_temp.uid('xadrez'), 2);
  perform pg_temp.check('escala 4 → 2 porções', (v->'ingredients'->0->>'qty')::numeric = 300
    and (v->'ingredients'->1->>'qty')::numeric = 0.75 and (v->>'servings')::integer = 2 and (v->>'scaled')::boolean,
    (v->'ingredients')::text);
  perform pg_temp.check('ingrediente sem qtd continua sem', v->'ingredients'->2->>'qty' is null);
end $$;
select pg_temp.expect_error('porções 0',
  format($q$select public.get_recipe(%L, 0)$q$, pg_temp.ctx('xadrez')), 'Porções devem ser de 1 a 100');

-- ─── Fiz hoje ────────────────────────────────────────────────────────────────
do $$
declare v_ws uuid := pg_temp.uid('ws'); v jsonb;
begin
  v := public.log_recipe_cooked(pg_temp.uid('panqueca'), 5);
  perform pg_temp.check('fiz hoje conta e atualiza nota', (v->>'cooked_count')::integer = 1 and (v->>'rating')::integer = 5);
  v := public.log_recipe_cooked(pg_temp.uid('panqueca'));
  perform pg_temp.check('fiz hoje sem nota mantém nota', (v->>'cooked_count')::integer = 2 and (v->>'rating')::integer = 5);
  perform pg_temp.check('histórico no get_recipe', jsonb_array_length(public.get_recipe(pg_temp.uid('panqueca'))->'cook_log') = 2);
  v := public.search_recipes(v_ws, p_never_cooked => true);
  perform pg_temp.check('filtro nunca fiz', (v->>'total')::integer = 2);
  v := public.search_recipes(v_ws, p_sort => 'most_cooked');
  perform pg_temp.check('ordena mais feitas', v->'items'->0->>'title' = 'Panqueca de banana');
end $$;
select pg_temp.expect_error('fiz hoje nota 0',
  format($q$select public.log_recipe_cooked(%L, 0)$q$, pg_temp.ctx('panqueca')), 'Nota deve ser de 1 a 5');

-- ─── Lista de compras ────────────────────────────────────────────────────────
do $$
declare v jsonb; v_ing uuid; v_list uuid := pg_temp.uid('list');
begin
  select id into v_ing from public.recipe_ingredients where recipe_id = pg_temp.uid('xadrez') and name = 'amendoim torrado';
  v := public.add_recipe_to_shopping(pg_temp.uid('xadrez'), v_list, array[v_ing]);
  perform pg_temp.check('manda ingrediente escolhido', (v->>'count')::integer = 1
    and exists (select 1 from public.shopping_list_items where list_id = v_list and name = 'amendoim torrado'
                and quantity = 1.5 and note = 'Receita: Frango xadrez'), v::text);

  v := public.add_recipe_to_shopping(pg_temp.uid('bobo'), v_list, null, 8, 'mcp');
  perform pg_temp.check('manda todos, com origem', (v->>'count')::integer = 3
    and (select count(*) from public.shopping_list_items where list_id = v_list and source = 'mcp') = 3);

  v := public.add_recipe_to_shopping(pg_temp.uid('xadrez'), v_list, null, 2);
  perform pg_temp.check('escala porções na lista',
    exists (select 1 from public.shopping_list_items where list_id = v_list and name = 'peito de frango' and quantity = 300)
    and exists (select 1 from public.shopping_list_items where list_id = v_list and name = 'amendoim torrado' and quantity = 2.25));
  perform pg_temp.set_ctx('ing_bobo', (select id::text from public.recipe_ingredients where recipe_id = pg_temp.uid('bobo') limit 1));
end $$;
select pg_temp.expect_error('ingrediente de outra receita',
  format($q$select public.add_recipe_to_shopping(%L, %L, array[%L]::uuid[])$q$, pg_temp.ctx('xadrez'), pg_temp.ctx('list'), pg_temp.ctx('ing_bobo')),
  'Ingrediente não pertence à receita');
select pg_temp.expect_error('lista de outro espaço',
  format($q$select public.add_recipe_to_shopping(%L, %L)$q$, pg_temp.ctx('xadrez'), pg_temp.ctx('list_b')), 'Lista não encontrada');
select pg_temp.expect_error('lista vazia de ingredientes',
  format($q$select public.add_recipe_to_shopping(%L, %L, array[]::uuid[])$q$, pg_temp.ctx('xadrez'), pg_temp.ctx('list')),
  'Escolha ao menos um ingrediente');

-- ─── Visualizador (receita é "casa") ─────────────────────────────────────────
select pg_temp.as_user('viewer');
do $$
declare v_ws uuid := pg_temp.uid('ws'); v jsonb;
begin
  v := public.search_recipes(v_ws);
  perform pg_temp.check('visualizador busca', (v->>'total')::integer = 3);
  v := public.upsert_recipe_complete(v_ws, '{"title":"Arroz de forno"}'::jsonb);
  perform pg_temp.check('visualizador salva', (v->>'created')::boolean
    and (select created_by = pg_temp.uid('viewer') from public.recipes where id = (v->>'id')::uuid));
  v := public.log_recipe_cooked(pg_temp.uid('xadrez'), 5);
  perform pg_temp.check('visualizador dá nota', (v->>'rating')::integer = 5);
  v := public.upsert_recipe_complete(v_ws, '{"title":"Fingindo ser outro"}'::jsonb, pg_temp.uid('owner'));
  perform pg_temp.check('p_created_by ignorado fora do service_role',
    (select created_by = pg_temp.uid('viewer') from public.recipes where id = (v->>'id')::uuid));
end $$;

-- ─── Fora do espaço ──────────────────────────────────────────────────────────
select pg_temp.as_user('outsider');
select pg_temp.check('fora do espaço não vê receitas',
  (select count(*) = 0 from public.recipes where workspace_id = pg_temp.uid('ws')));
select pg_temp.expect_error('fora do espaço não busca',
  format($q$select public.search_recipes(%L)$q$, pg_temp.ctx('ws')), 'Access denied');
select pg_temp.expect_error('fora do espaço não abre receita',
  format($q$select public.get_recipe(%L)$q$, pg_temp.ctx('xadrez')), 'Access denied');
select pg_temp.expect_error('fora do espaço não insere direto',
  format($q$insert into public.recipes (workspace_id, title) values (%L, 'Invasora')$q$, pg_temp.ctx('ws')), '%row-level security%');
select pg_temp.expect_error('fora do espaço não insere ingrediente',
  format($q$insert into public.recipe_ingredients (recipe_id, workspace_id, name) values (%L, %L, 'veneno')$q$,
         pg_temp.ctx('xadrez'), pg_temp.ctx('ws_b')), '%row-level security%');
select pg_temp.expect_error('fora do espaço não marca fiz hoje',
  format($q$select public.log_recipe_cooked(%L)$q$, pg_temp.ctx('xadrez')), 'Access denied');

-- ─── Estoque intocado ────────────────────────────────────────────────────────
reset role;
select pg_temp.check('nenhuma linha nova em estoque_*',
  ((select count(*) from public.estoque_items) + (select count(*) from public.estoque_lotes)
   + (select count(*) from public.estoque_movements))::text = pg_temp.ctx('estoque_before'));

-- ─── Resultado ───────────────────────────────────────────────────────────────
select caso, case when ok then 'ok' else 'FALHOU' end as resultado, detalhe from rc_result order by id;

do $$
declare v_fail integer;
begin
  select count(*) into v_fail from rc_result where not ok;
  if v_fail > 0 then
    raise exception 'Simulação Receitas: % caso(s) falharam — ver tabela acima', v_fail;
  end if;
end $$;

rollback;
