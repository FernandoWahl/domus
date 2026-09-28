-- =============================================================================
-- Simulação: Open Finance com registro intermediário (migration 20260928020000)
-- =============================================================================
-- Roda dentro de BEGIN … ROLLBACK.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/open_finance_inbox_simulation.sql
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
-- Entrada do banco como o webhook gravaria (service_role).
create function pg_temp.entry(p_key text, p_pa text, p_amount numeric, p_dir text, p_desc text, p_date timestamptz default now())
returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.bank_feed_entries (workspace_id, pluggy_account_row_id, pluggy_transaction_id, date, amount, direction, description, merchant_name, bank_status)
  values (pg_temp.ctx('ws')::uuid, pg_temp.ctx(p_pa)::uuid, '__sim_' || p_key || '_' || gen_random_uuid(), p_date, p_amount, p_dir, p_desc, p_desc, 'POSTED')
  returning id into v;
  perform pg_temp.set_ctx(p_key, v::text);
  return v;
end $$;

-- ─── Cenário base ────────────────────────────────────────────────────────────
do $$
declare v_ws uuid; v_user uuid; v_acc uuid; v_card uuid; v_item uuid; v_pa_bank uuid; v_pa_card uuid; v_cat uuid;
begin
  select a.workspace_id, m.user_id, a.id into v_ws, v_user, v_acc
  from public.accounts a join public.workspace_members m on m.workspace_id = a.workspace_id
  order by a.workspace_id limit 1;
  if v_ws is null then raise exception 'Nenhum workspace local com membro e conta.'; end if;

  insert into public.credit_cards (workspace_id, name, limit_amount, closing_day, due_day)
  values (v_ws, '__SIM__ Cartão', 5000, 3, 10) returning id into v_card;
  insert into public.pluggy_items (workspace_id, user_id, pluggy_item_id, connector_name, status)
  values (v_ws, v_user, '__sim_item_' || gen_random_uuid(), '__SIM__ Banco', 'UPDATED') returning id into v_item;
  insert into public.pluggy_accounts (workspace_id, pluggy_item_id, pluggy_account_id, kind, name, enabled)
  values (v_ws, v_item, '__sim_acc_bank_' || gen_random_uuid(), 'bank', 'Conta corrente', true) returning id into v_pa_bank;
  insert into public.pluggy_accounts (workspace_id, pluggy_item_id, pluggy_account_id, kind, name, enabled)
  values (v_ws, v_item, '__sim_acc_card_' || gen_random_uuid(), 'credit', 'Cartão', true) returning id into v_pa_card;

  select id into v_cat from public.categories_resolved where workspace_id = v_ws and type = 'expense' and system_key is null limit 1;
  insert into public.categorization_rules (workspace_id, terms, category_id, tx_type)
  values (v_ws, array['__sim mercado'], v_cat, 'expense');

  perform pg_temp.set_ctx('ws', v_ws::text);
  perform pg_temp.set_ctx('user', v_user::text);
  perform pg_temp.set_ctx('acc', v_acc::text);
  perform pg_temp.set_ctx('card', v_card::text);
  perform pg_temp.set_ctx('pa_bank', v_pa_bank::text);
  perform pg_temp.set_ctx('pa_card', v_pa_card::text);
  perform pg_temp.set_ctx('cat', v_cat::text);
  perform pg_temp.set_ctx('stranger', gen_random_uuid()::text);
end $$;

-- 1. Vínculo das contas: membro liga à própria conta; conta de fora é recusada
do $$
declare v_err text;
begin
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  update public.pluggy_accounts set account_id = pg_temp.ctx('acc')::uuid, import_from = current_date - 30
  where id = pg_temp.ctx('pa_bank')::uuid;
  update public.pluggy_accounts set credit_card_id = pg_temp.ctx('card')::uuid where id = pg_temp.ctx('pa_card')::uuid;
  begin
    update public.pluggy_accounts set account_id = gen_random_uuid() where id = pg_temp.ctx('pa_bank')::uuid;
    v_err := 'aceitou';
  exception when others then v_err := sqlerrm;
  end;
  reset role;
  perform pg_temp.check('Membro vincula conta e cartão',
    (select account_id = pg_temp.ctx('acc')::uuid from public.pluggy_accounts where id = pg_temp.ctx('pa_bank')::uuid)
    and (select credit_card_id = pg_temp.ctx('card')::uuid from public.pluggy_accounts where id = pg_temp.ctx('pa_card')::uuid),
    'account_id/credit_card_id');
  perform pg_temp.check('Vínculo com conta de fora é recusado', v_err like '%não encontrad%', v_err);
end $$;

-- 2. Entradas + sugestões (regra e possível duplicado)
do $$
declare v_manual uuid; v_n int;
begin
  insert into public.transactions (workspace_id, credit_card_id, amount, type, date, merchant_name, done, source)
  values (pg_temp.ctx('ws')::uuid, pg_temp.ctx('card')::uuid, 100, 'expense', now() - interval '1 day', '__SIM__ lançado à mão', true, 'manual')
  returning id into v_manual;
  perform pg_temp.set_ctx('manual', v_manual::text);

  perform pg_temp.entry('e_rule', 'pa_bank', 50, 'out', '__SIM MERCADO CENTRAL');
  perform pg_temp.entry('e_dup', 'pa_card', 100, 'out', '__SIM LOJA');
  perform pg_temp.entry('e_none', 'pa_bank', 20, 'in', '__SIM PIX RECEBIDO');
  perform pg_temp.entry('e_card', 'pa_card', 80, 'out', '__SIM MERCADO CARTAO');
  select public.refresh_bank_feed_suggestions(pg_temp.ctx('ws')::uuid, null) into v_n;

  perform pg_temp.check('Regra sugere categoria',
    (select suggested_category_id = pg_temp.ctx('cat')::uuid and suggested_rule_id is not null from public.bank_feed_entries where id = pg_temp.ctx('e_rule')::uuid),
    v_n || ' entradas');
  perform pg_temp.check('Possível duplicado encontrado',
    (select suggested_match_id = v_manual from public.bank_feed_entries where id = pg_temp.ctx('e_dup')::uuid), 'mesmo valor, ±3 dias');
  perform pg_temp.check('Sem regra: sem categoria sugerida',
    (select suggested_category_id is null from public.bank_feed_entries where id = pg_temp.ctx('e_none')::uuid), 'e_none');
end $$;

-- 3. Estranho não vê nada
do $$
declare v_n int;
begin
  perform pg_temp.as_user(pg_temp.ctx('stranger'));
  set local role authenticated;
  select count(*) into v_n from public.bank_feed_entries where workspace_id = pg_temp.ctx('ws')::uuid;
  reset role;
  perform pg_temp.check('Estranho não vê o registro intermediário', v_n = 0, v_n::text);
end $$;

-- 4. App não escreve direto no registro intermediário
do $$
declare v_err text;
begin
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  begin
    update public.bank_feed_entries set status = 'imported' where id = pg_temp.ctx('e_none')::uuid;
    v_err := 'atualizou';
  exception when insufficient_privilege then v_err := 'permission denied';
  end;
  reset role;
  perform pg_temp.check('Escrita direta bloqueada', v_err = 'permission denied', v_err);
end $$;

-- 5. Importar com sugestões (conta)
do $$
declare v_tx uuid; t record;
begin
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  v_tx := public.bank_feed_import(pg_temp.ctx('e_rule')::uuid, '{}'::jsonb);
  reset role;
  perform pg_temp.set_ctx('tx_rule', v_tx::text);
  select * into t from public.transactions where id = v_tx;
  perform pg_temp.check('Importa na conta vinculada com a categoria da regra',
    t.account_id = pg_temp.ctx('acc')::uuid and t.category_id = pg_temp.ctx('cat')::uuid and t.category_source = 'rule'
    and t.source = 'open_finance' and t.amount = 50 and t.type = 'expense'
    and t.pluggy_transaction_id = (select pluggy_transaction_id from public.bank_feed_entries where id = pg_temp.ctx('e_rule')::uuid),
    t.merchant_name);
  perform pg_temp.check('Entrada fica importada',
    (select status = 'imported' and transaction_id = v_tx and decided_by = pg_temp.ctx('user')::uuid from public.bank_feed_entries where id = pg_temp.ctx('e_rule')::uuid),
    'status');
end $$;

-- 6. Importar de novo é recusado
do $$
declare v_err text;
begin
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  begin
    perform public.bank_feed_import(pg_temp.ctx('e_rule')::uuid, '{}'::jsonb);
    v_err := 'importou 2x';
  exception when others then v_err := sqlerrm;
  end;
  reset role;
  perform pg_temp.check('Não importa duas vezes', v_err like '%já foi decidido%', v_err);
end $$;

-- 7. Cartão: escolhendo categoria e tipo, entra na fatura
do $$
declare v_tx uuid; v_inv uuid; v_before numeric; v_after numeric;
begin
  v_inv := public.get_or_create_invoice_for_card(pg_temp.ctx('card')::uuid, current_date);
  select total_amount into v_before from public.invoices where id = v_inv;
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  v_tx := public.bank_feed_import(pg_temp.ctx('e_card')::uuid,
    jsonb_build_object('merchant_name', '__SIM__ Mercado', 'category_id', pg_temp.ctx('cat')));
  reset role;
  perform pg_temp.set_ctx('tx_card', v_tx::text);
  select total_amount into v_after from public.invoices where id = (select invoice_id from public.transactions where id = v_tx);
  perform pg_temp.check('Cartão: fatura e categoria manual',
    (select credit_card_id = pg_temp.ctx('card')::uuid and invoice_id is not null and category_source = 'manual' and merchant_name = '__SIM__ Mercado' from public.transactions where id = v_tx)
    and v_after - coalesce(v_before, 0) = 80,
    'fatura +' || (v_after - coalesce(v_before, 0)));
end $$;

-- 8. Vincular ao lançamento que já existe
do $$
begin
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  perform public.bank_feed_link(pg_temp.ctx('e_dup')::uuid, pg_temp.ctx('manual')::uuid);
  reset role;
  perform pg_temp.check('Vincula sem criar outro',
    (select status = 'linked' and transaction_id = pg_temp.ctx('manual')::uuid from public.bank_feed_entries where id = pg_temp.ctx('e_dup')::uuid)
    and (select pluggy_transaction_id is not null from public.transactions where id = pg_temp.ctx('manual')::uuid)
    and (select count(*) from public.transactions where merchant_name like '__SIM LOJA%') = 0,
    'linked');
end $$;

-- 9. Ignorar e voltar
do $$
begin
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  perform public.bank_feed_set_status(pg_temp.ctx('e_none')::uuid, 'ignore');
  reset role;
  perform pg_temp.check('Ignora', (select status = 'ignored' from public.bank_feed_entries where id = pg_temp.ctx('e_none')::uuid), 'ignored');
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  perform public.bank_feed_set_status(pg_temp.ctx('e_none')::uuid, 'restore');
  reset role;
  perform pg_temp.check('Volta pra a conferir', (select status = 'pending' from public.bank_feed_entries where id = pg_temp.ctx('e_none')::uuid), 'pending');
end $$;

-- 10. Lote: importa quem tem sugestão completa, pula o resto
do $$
declare r record;
begin
  perform pg_temp.entry('e_bulk_ok', 'pa_bank', 33, 'out', '__SIM MERCADO BAIRRO');
  perform public.refresh_bank_feed_suggestions(pg_temp.ctx('ws')::uuid, array[pg_temp.ctx('e_bulk_ok')::uuid]);
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  select * into r from public.bank_feed_bulk(array[pg_temp.ctx('e_bulk_ok')::uuid, pg_temp.ctx('e_none')::uuid], 'import_suggested');
  reset role;
  perform pg_temp.check('Lote importa 1 e pula 1', r.done = 1 and r.skipped = 1, r.done || ' / ' || r.skipped);
end $$;

-- 11. Banco mudou valor de algo importado: marca e aplica
do $$
begin
  update public.bank_feed_entries set amount = 55, bank_change = 'updated', bank_change_at = now()
  where id = pg_temp.ctx('e_rule')::uuid;
  perform pg_temp.check('Contagem mostra mudança',
    (select changed >= 1 from public.get_bank_feed_counts(pg_temp.ctx('ws')::uuid)), 'changed');
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  perform public.bank_feed_set_status(pg_temp.ctx('e_rule')::uuid, 'apply_change');
  reset role;
  perform pg_temp.check('Aplica mudança do banco',
    (select amount = 55 from public.transactions where id = pg_temp.ctx('tx_rule')::uuid)
    and (select bank_change is null from public.bank_feed_entries where id = pg_temp.ctx('e_rule')::uuid),
    '50 → 55');
end $$;

-- 12. Pendente virou lançado: o banco apaga o id antigo e manda um novo
do $$
declare v_old_pid text; v_new_pid text;
begin
  select pluggy_transaction_id into v_old_pid from public.bank_feed_entries where id = pg_temp.ctx('e_card')::uuid;
  update public.bank_feed_entries set bank_change = 'deleted', bank_change_at = now() where id = pg_temp.ctx('e_card')::uuid;
  perform pg_temp.entry('e_posted', 'pa_card', 80, 'out', '__SIM MERCADO CARTAO');
  perform public.refresh_bank_feed_suggestions(pg_temp.ctx('ws')::uuid, array[pg_temp.ctx('e_posted')::uuid]);
  perform pg_temp.check('Sugere o lançamento do pendente',
    (select suggested_match_id = pg_temp.ctx('tx_card')::uuid from public.bank_feed_entries where id = pg_temp.ctx('e_posted')::uuid),
    'match');
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  perform public.bank_feed_link(pg_temp.ctx('e_posted')::uuid, pg_temp.ctx('tx_card')::uuid);
  reset role;
  select pluggy_transaction_id into v_new_pid from public.bank_feed_entries where id = pg_temp.ctx('e_posted')::uuid;
  perform pg_temp.check('Troca o vínculo e some com o pendente',
    (select pluggy_transaction_id = v_new_pid from public.transactions where id = pg_temp.ctx('tx_card')::uuid)
    and not exists (select 1 from public.bank_feed_entries where pluggy_transaction_id = v_old_pid),
    'pendente → lançado');
end $$;

-- 13. anon não executa nada
do $$
declare v_err text;
begin
  set local role anon;
  begin
    perform public.bank_feed_import(pg_temp.ctx('e_none')::uuid, '{}'::jsonb);
    v_err := 'executou';
  exception when insufficient_privilege then v_err := 'permission denied';
  end;
  reset role;
  perform pg_temp.check('anon sem acesso às funções', v_err = 'permission denied', v_err);
end $$;

select id, cenario, case when ok then '✅' else '❌' end as status, detalhe from sim_result order by id;

do $$
declare v_fail int;
begin
  select count(*) into v_fail from sim_result where not ok;
  if v_fail > 0 then raise exception 'Open Finance: % cenário(s) falharam — ver tabela acima', v_fail; end if;
end $$;

rollback;
