-- =============================================================================
-- Simulação: lista de compras (migration 20260929030000)
-- =============================================================================
-- Roda dentro de BEGIN … ROLLBACK.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/shopping_lists_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table sim_ctx (k text primary key, v text) on commit drop;
create temp table sim_result (id serial, cenario text, ok boolean, detalhe text) on commit drop;
grant all on sim_ctx, sim_result to public;
grant usage, select on sequence sim_result_id_seq to public;

create function pg_temp.ctx(p_k text) returns text language sql as $$ select v from sim_ctx where k = p_k $$;
create function pg_temp.set_ctx(p_k text, p_v text) returns void language sql as $$
  insert into sim_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v
$$;
create function pg_temp.check(p_cenario text, p_ok boolean, p_detalhe text) returns void language sql as $$
  insert into sim_result (cenario, ok, detalhe) values (p_cenario, coalesce(p_ok, false), p_detalhe)
$$;
create function pg_temp.as_user(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true)
$$;

-- Setup: estoque com item acabando, item vencendo e item comprado 3× a cada ~10 dias
do $$
declare v_ws uuid; v_user uuid; v_cat uuid; v_milk uuid; v_yog uuid; v_coffee uuid;
begin
  select m.workspace_id, m.user_id into v_ws, v_user from public.workspace_members m order by m.workspace_id limit 1;
  if v_ws is null then raise exception 'Nenhum workspace local com membro.'; end if;
  perform pg_temp.set_ctx('ws', v_ws::text);
  perform pg_temp.set_ctx('user', v_user::text);
  perform pg_temp.set_ctx('stranger', gen_random_uuid()::text);

  select id into v_cat from public.categories where type = 'estoque' and (workspace_id is null or workspace_id = v_ws) order by name limit 1;
  perform pg_temp.set_ctx('cat', v_cat::text);

  insert into public.estoque_items (workspace_id, name, unit, category_id, source, min_quantity)
  values (v_ws, '__SIM__ Leite integral', 'un', v_cat, 'manual', 4) returning id into v_milk;
  insert into public.estoque_lotes (item_id, workspace_id, quantity, unit_price) values (v_milk, v_ws, 1, 4.79);

  insert into public.estoque_items (workspace_id, name, unit, source, min_quantity)
  values (v_ws, '__SIM__ Iogurte', 'un', 'manual', 0) returning id into v_yog;
  insert into public.estoque_lotes (item_id, workspace_id, quantity, expiration_date) values (v_yog, v_ws, 2, public.local_today() + 1);

  insert into public.estoque_items (workspace_id, name, unit, source, min_quantity)
  values (v_ws, '__SIM__ Café', 'un', 'manual', 0) returning id into v_coffee;
  insert into public.estoque_lotes (item_id, workspace_id, quantity, purchased_at) values
    (v_coffee, v_ws, 1, public.local_today() - 32), (v_coffee, v_ws, 1, public.local_today() - 22), (v_coffee, v_ws, 1, public.local_today() - 12);

  perform pg_temp.set_ctx('milk', v_milk::text);
  perform pg_temp.set_ctx('yog', v_yog::text);
  perform pg_temp.set_ctx('coffee', v_coffee::text);

  insert into public.calendar_events (workspace_id, calendar_id, title, starts_on)
  select v_ws, c.id, '__SIM__ Churrasco da família', public.local_today() + 3
  from public.calendars c where c.workspace_id = v_ws and c.source = 'local' limit 1;
end $$;

-- 1. Criar lista como membro, com loja nova pelo nome
do $$
declare v_list uuid;
begin
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  v_list := public.shopping_create_list(pg_temp.ctx('ws')::uuid, '__SIM__ Mercado', null, '__SIM__ Atacadão');
  reset role;
  perform pg_temp.set_ctx('list', v_list::text);
  perform pg_temp.check('Cria lista e loja',
    (select s.name = '__SIM__ Atacadão' and l.created_by::text = pg_temp.ctx('user') from public.shopping_lists l join public.shopping_stores s on s.id = l.store_id where l.id = v_list),
    'loja pelo nome');
end $$;

-- 2. Itens: livre, vinculado pelo nome, soma de duplicata, unidade diferente
do $$
declare r jsonb; r2 jsonb; r3 jsonb; r4 jsonb;
begin
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  r := public.shopping_add_item(pg_temp.ctx('list')::uuid, '  __SIM__   Banana  ', null, 1, 'dúzia', 'bem madura');
  r2 := public.shopping_add_item(pg_temp.ctx('list')::uuid, '__sim__ leite integral', null, 2, 'un');
  r3 := public.shopping_add_item(pg_temp.ctx('list')::uuid, '__SIM__ Leite integral', null, 2, 'un');
  r4 := public.shopping_add_item(pg_temp.ctx('list')::uuid, '__SIM__ Banana', null, 1, 'kg');
  reset role;
  perform pg_temp.set_ctx('banana', r->>'id');
  perform pg_temp.set_ctx('milk_item', r2->>'id');
  perform pg_temp.check('Item livre normalizado', (select name = '__SIM__ Banana' and estoque_item_id is null and note = 'bem madura' from public.shopping_list_items where id = (r->>'id')::uuid), r->>'id');
  perform pg_temp.check('Vincula ao estoque pelo nome', (select estoque_item_id::text = pg_temp.ctx('milk') and category_id::text = pg_temp.ctx('cat') and name = '__SIM__ Leite integral' from public.shopping_list_items where id = (r2->>'id')::uuid), 'categoria do estoque vira seção');
  perform pg_temp.check('Duplicata soma', (r3->>'merged')::boolean and (r3->>'quantity')::numeric = 4 and (select count(*) from public.shopping_list_items where list_id = pg_temp.ctx('list')::uuid) = 2, r3::text);
  perform pg_temp.check('Unidade diferente não soma', (r4->>'merged')::boolean and not (r4->>'summed')::boolean
    and (select quantity from public.shopping_list_items where id = (r->>'id')::uuid) = 1, r4::text);
end $$;

-- 3. Sugestões: acabando, vencendo, frequência, agenda (e não repete o que já está na lista)
do $$
declare v_kinds text; v_low int;
begin
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  select string_agg(distinct kind, ',' order by kind) into v_kinds
  from public.shopping_suggestions(pg_temp.ctx('ws')::uuid, pg_temp.ctx('list')::uuid) where name like '__SIM__%';
  select count(*) into v_low from public.shopping_suggestions(pg_temp.ctx('ws')::uuid, pg_temp.ctx('list')::uuid) where estoque_item_id::text = pg_temp.ctx('milk');
  reset role;
  perform pg_temp.check('Sugestões: vencendo, frequência e agenda', v_kinds = 'agenda,expiring,frequency', v_kinds);
  perform pg_temp.check('Leite (já na lista) não é sugerido', v_low = 0, v_low::text);
end $$;
do $$
declare v_low int;
begin
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  select count(*) into v_low from public.shopping_suggestions(pg_temp.ctx('ws')::uuid, null) where kind = 'low_stock' and estoque_item_id::text = pg_temp.ctx('milk') and quantity = 3;
  reset role;
  perform pg_temp.check('Acabando sugere o que falta pro mínimo', v_low = 1, 'tem 1, mínimo 4 → 3');
end $$;

-- 4. Preço previsto pelo histórico do estoque
do $$
declare v_price numeric;
begin
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  select unit_price into v_price from public.shopping_price_estimates(pg_temp.ctx('list')::uuid) where item_id = pg_temp.ctx('milk_item')::uuid;
  reset role;
  perform pg_temp.check('Preço previsto', v_price = 4.79, coalesce(v_price::text, 'null'));
end $$;

-- 5. Marcar: quem e quando
do $$
begin
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  update public.shopping_list_items set checked = true, unit_price = 4.59 where id = pg_temp.ctx('milk_item')::uuid;
  update public.shopping_list_items set checked = true, unit_price = 8.40 where id = pg_temp.ctx('banana')::uuid;
  reset role;
  perform pg_temp.check('Marcar grava quem e quando',
    (select checked_by::text = pg_temp.ctx('user') and checked_at is not null from public.shopping_list_items where id = pg_temp.ctx('milk_item')::uuid), 'checked_by');
end $$;

-- 6. Um item não comprado + concluir: estoque, item novo, sobras, modelo
do $$
declare r jsonb; v_lotes int; v_new uuid;
begin
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  perform public.shopping_add_item(pg_temp.ctx('list')::uuid, '__SIM__ Azeite', null, null, null, null);
  r := public.shopping_complete(pg_temp.ctx('list')::uuid, jsonb_build_array(
    jsonb_build_object('item_id', pg_temp.ctx('milk_item'), 'add_to_stock', true, 'quantity', 4, 'unit_price', 4.59, 'expiration_date', '2026-12-12'),
    jsonb_build_object('item_id', pg_temp.ctx('banana'), 'add_to_stock', true, 'create_item', true)
  ), 'next', null, true, '__SIM__ Modelo semanal');
  reset role;
  select count(*) into v_lotes from public.estoque_lotes where item_id = pg_temp.ctx('milk')::uuid and quantity = 4 and unit_price = 4.59 and expiration_date = '2026-12-12';
  select estoque_item_id into v_new from public.shopping_list_items where id = pg_temp.ctx('banana')::uuid;
  perform pg_temp.set_ctx('template', r->>'template_id');
  perform pg_temp.check('Entrada no estoque com preço e validade', v_lotes = 1
    and exists (select 1 from public.estoque_price_history where item_id = pg_temp.ctx('milk')::uuid and unit_price = 4.59), r::text);
  perform pg_temp.check('Item livre vira item de estoque', v_new is not null and exists (select 1 from public.estoque_items where id = v_new and name = '__SIM__ Banana'), coalesce(v_new::text, 'null'));
  perform pg_temp.check('Lista concluída com total pago',
    (select status = 'completed' and total_paid = round(4 * 4.59 + 1 * 8.40, 2) from public.shopping_lists where id = pg_temp.ctx('list')::uuid),
    (select total_paid::text from public.shopping_lists where id = pg_temp.ctx('list')::uuid));
  perform pg_temp.check('Não comprado fica pra próxima', (select carry_pending from public.shopping_list_items where list_id = pg_temp.ctx('list')::uuid and name = '__SIM__ Azeite'), 'carry_pending');
  perform pg_temp.check('Modelo salvo com os 3 itens', (select is_template and status = 'active' from public.shopping_lists where id = (r->>'template_id')::uuid)
    and (select count(*) from public.shopping_list_items where list_id = (r->>'template_id')::uuid and not checked) = 3, 'is_template');
end $$;

-- 7. Lista concluída não aceita item novo
do $$
begin
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  perform public.shopping_add_item(pg_temp.ctx('list')::uuid, '__SIM__ X');
  reset role;
  perform pg_temp.check('Concluída é só leitura', false, 'aceitou');
exception when others then
  reset role;
  perform pg_temp.check('Concluída é só leitura', sqlerrm = 'Lista já concluída', sqlerrm);
end $$;

-- 8. Próxima lista da mesma loja traz as sobras; modelo copia
do $$
declare v_next uuid; v_copy uuid;
begin
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  v_next := public.shopping_create_list(pg_temp.ctx('ws')::uuid, '__SIM__ Mercado 2', null, '__sim__ atacadão', 'carryover');
  v_copy := public.shopping_create_list(pg_temp.ctx('ws')::uuid, '__SIM__ Do modelo', null, null, 'copy', pg_temp.ctx('template')::uuid, true);
  reset role;
  perform pg_temp.check('Sobra da loja entra na próxima',
    (select count(*) = 1 from public.shopping_list_items where list_id = v_next and name = '__SIM__ Azeite' and source = 'carryover')
    and not exists (select 1 from public.shopping_list_items where carry_pending and name = '__SIM__ Azeite'),
    'mesma loja pelo nome, sem diferenciar maiúsculas');
  perform pg_temp.check('Copia modelo + sugestões',
    (select count(*) from public.shopping_list_items where list_id = v_copy and source = 'template') = 3
    and exists (select 1 from public.shopping_list_items where list_id = v_copy and source = 'suggestion' and estoque_item_id::text = pg_temp.ctx('yog')),
    (select string_agg(name || ':' || source, ', ') from public.shopping_list_items where list_id = v_copy));
end $$;

-- 9. Isolamento: não-membro e anon
do $$
declare v_seen int; v_err text;
begin
  perform pg_temp.as_user(pg_temp.ctx('stranger'));
  set local role authenticated;
  select count(*) into v_seen from public.shopping_list_items where list_id = pg_temp.ctx('list')::uuid;
  begin
    perform public.shopping_create_list(pg_temp.ctx('ws')::uuid, '__SIM__ intruso');
  exception when others then v_err := sqlerrm;
  end;
  reset role;
  perform pg_temp.check('Não-membro não vê nem cria', v_seen = 0 and v_err = 'Access denied', format('viu=%s erro=%s', v_seen, v_err));
end $$;
do $$
begin
  set local role anon;
  perform public.shopping_suggestions(pg_temp.ctx('ws')::uuid, null);
  reset role;
  perform pg_temp.check('anon bloqueado', false, 'executou');
exception when insufficient_privilege then
  reset role;
  perform pg_temp.check('anon bloqueado', true, sqlerrm);
end $$;

-- 10. Item de estoque de outro espaço é recusado
do $$
begin
  insert into public.shopping_list_items (list_id, workspace_id, name, estoque_item_id)
  select l.id, l.workspace_id, '__SIM__ intruso', ei.id
  from public.shopping_lists l, public.estoque_items ei
  where l.id = (select id from public.shopping_lists where name = '__SIM__ Mercado 2') and ei.workspace_id <> l.workspace_id
  limit 1;
  perform pg_temp.check('Vínculo de outro espaço recusado', not found, 'sem item de outro espaço pra testar');
exception when others then
  perform pg_temp.check('Vínculo de outro espaço recusado', sqlerrm = 'Item de estoque de outro espaço', sqlerrm);
end $$;

select id, cenario, case when ok then '✅' else '❌' end as status, detalhe from sim_result order by id;

do $$
declare v_fail int;
begin
  select count(*) into v_fail from sim_result where not ok;
  if v_fail > 0 then raise exception 'Lista de compras: % cenário(s) falharam — ver tabela acima', v_fail; end if;
end $$;

rollback;
