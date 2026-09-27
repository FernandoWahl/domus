-- =============================================================================
-- Simulação da detecção automática de assinaturas
-- =============================================================================
-- Lança cobranças __SIM__ num workspace local e confere
-- detect_subscription_candidates / accept_subscription_candidate.
-- Roda dentro de BEGIN … ROLLBACK.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/subscription_detection_simulation.sql
--
-- Cenários:
--   Streamflix  39,90 mensal x5 (código muda a cada cobrança) → detectada, mensal
--   Variável    100/140/60/120/90 mensal                      → fora (valor instável)
--   Parou       mensal x4, última há 100 dias                  → fora (inativa)
--   Feira       25 semanal x5                                  → detectada, semanal
--   Antivírus   2 cobranças com 1 ano de intervalo             → detectada, anual
--   Musicfy     mensal, mas já existe assinatura "Musicfy"     → fora
--   Academia    mensal, dispensada pelo usuário                → fora
--   Parcela     parcelamento 10x                               → fora
--   Aceitar Streamflix → assinatura com próxima cobrança futura, 5 transações
--   vinculadas, process_subscriptions não lança nada retroativo, some da detecção.
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table sim_ctx (k text primary key, v uuid) on commit drop;
create temp table sim_result (id serial, cenario text, ok boolean, detalhe text) on commit drop;

create function pg_temp.ctx(p_k text) returns uuid language sql as $$ select v from sim_ctx where k = p_k $$;
create function pg_temp.set_ctx(p_k text, p_v uuid) returns void language sql as $$
  insert into sim_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v
$$;
create function pg_temp.check(p_cenario text, p_ok boolean, p_detalhe text) returns void language sql as $$
  insert into sim_result (cenario, ok, detalhe) values (p_cenario, coalesce(p_ok, false), p_detalhe)
$$;
create function pg_temp.tx(p_name text, p_amount numeric, p_date date, p_installments int default null) returns uuid language sql as $$
  insert into public.transactions (workspace_id, account_id, amount, type, date, merchant_name, done, installment_number, installment_total)
  values (pg_temp.ctx('ws'), pg_temp.ctx('acc'), p_amount, 'expense', p_date, p_name, true,
          case when p_installments is not null then 1 end, p_installments)
  returning id
$$;

do $$
declare v_ws uuid; v_user uuid;
begin
  select workspace_id, user_id into v_ws, v_user from public.workspace_members order by workspace_id limit 1;
  if v_ws is null then raise exception 'Nenhum workspace local com membro — crie um usuário no app local primeiro.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform pg_temp.set_ctx('ws', v_ws);
  perform pg_temp.set_ctx('acc', public.upsert_account(null, '__SIM__ Conta Assin', 'checking', 0, 0, false, false, null, null, v_ws));
end $$;

do $$
declare
  k int;
  v_last date := current_date - 10;
begin
  for k in 0..4 loop
    perform pg_temp.tx('SIM STREAMFLIX.COM ' || (1000 + k), 39.90, (v_last - make_interval(months => k))::date);
    perform pg_temp.tx('SIM VARIAVEL', (array[100, 140, 60, 120, 90])[k + 1], (v_last - make_interval(months => k))::date);
    perform pg_temp.tx('SIM FEIRA', 25, current_date - 3 - 7 * k);
    perform pg_temp.tx('SIM PARCELA LOJA', 150, (v_last - make_interval(months => k))::date, 10);
  end loop;
  for k in 0..3 loop
    perform pg_temp.tx('SIM PAROU', 59.90, (current_date - 100 - make_interval(months => k))::date);
    perform pg_temp.tx('SIM MUSICFY', 21.90, (v_last - make_interval(months => k))::date);
    perform pg_temp.tx('SIM ACADEMIA', 120, (v_last - make_interval(months => k))::date);
  end loop;
  perform pg_temp.tx('SIM ANTIVIRUS', 199, current_date - 30);
  perform pg_temp.tx('SIM ANTIVIRUS', 199, (current_date - 30 - interval '1 year')::date);

  insert into public.subscriptions (workspace_id, name, amount, account_id, frequency, next_due_date)
  values (pg_temp.ctx('ws'), 'Sim Musicfy', 21.90, pg_temp.ctx('acc'), 'monthly', current_date + 20);
  insert into public.subscription_candidate_dismissals (workspace_id, merchant_key) values (pg_temp.ctx('ws'), 'sim academia');
end $$;

create temp table sim_cand on commit drop as
  select * from public.detect_subscription_candidates(pg_temp.ctx('ws')) where merchant_key like 'sim %';

do $$
declare r record; v_sub uuid; v_linked int; v_launched int;
begin
  select * into r from sim_cand where merchant_key = 'sim streamflix com';
  perform pg_temp.check('Streamflix detectada', r.frequency = 'monthly' and r.occurrences = 5 and r.amount = 39.90
      and r.next_due_date >= current_date and r.next_due_date = ((current_date - 10) + interval '1 month')::date
      and cardinality(r.transaction_ids) = 5,
    format('%s, %s cobranças, próxima %s, %s ids', r.frequency, r.occurrences, r.next_due_date, cardinality(r.transaction_ids)));

  select * into r from sim_cand where merchant_key = 'sim feira';
  perform pg_temp.check('Feira semanal', r.frequency = 'weekly' and r.next_due_date = current_date + 4, format('%s, próxima %s', r.frequency, r.next_due_date));

  select * into r from sim_cand where merchant_key = 'sim antivirus';
  perform pg_temp.check('Antivírus anual', r.frequency = 'yearly' and r.next_due_date = (current_date - 30 + interval '1 year')::date,
    format('%s, próxima %s', r.frequency, r.next_due_date));

  perform pg_temp.check('Variável fora', not exists (select 1 from sim_cand where merchant_key = 'sim variavel'), 'valor instável');
  perform pg_temp.check('Parou fora', not exists (select 1 from sim_cand where merchant_key = 'sim parou'), 'última há 100 dias');
  perform pg_temp.check('Já é assinatura', not exists (select 1 from sim_cand where merchant_key = 'sim musicfy'), 'assinatura existente');
  perform pg_temp.check('Dispensada fora', not exists (select 1 from sim_cand where merchant_key = 'sim academia'), 'dismissal');
  perform pg_temp.check('Parcelamento fora', not exists (select 1 from sim_cand where merchant_key = 'sim parcela loja'), 'installment_total 10');

  -- Aceitar
  select * into r from sim_cand where merchant_key = 'sim streamflix com';
  v_sub := public.accept_subscription_candidate(pg_temp.ctx('ws'), 'Streamflix', r.amount, r.frequency, r.next_due_date,
    null, r.account_id, r.credit_card_id, r.transaction_ids);
  select count(*) into v_linked from public.transactions where subscription_id = v_sub;
  perform pg_temp.check('Aceite vincula passadas', v_linked = 5, format('%s vinculadas', v_linked));
  perform pg_temp.check('Origem preservada', not exists (select 1 from public.transactions where subscription_id = v_sub and source <> 'manual'), 'source');

  perform public.process_subscriptions();
  select count(*) into v_launched from public.transactions where subscription_id = v_sub;
  perform pg_temp.check('Cron não lança retroativo', v_launched = 5, format('%s depois do cron', v_launched));

  perform pg_temp.check('Some da detecção', not exists (
    select 1 from public.detect_subscription_candidates(pg_temp.ctx('ws')) where merchant_key = 'sim streamflix com'), 'após aceitar');

  begin
    perform public.accept_subscription_candidate(pg_temp.ctx('ws'), 'Feira', 25, 'weekly', current_date - 1, null, pg_temp.ctx('acc'), null, '{}');
    perform pg_temp.check('Recusa data passada', false, 'aceitou próxima cobrança no passado');
  exception when others then
    perform pg_temp.check('Recusa data passada', sqlerrm like 'Próxima cobrança%', sqlerrm);
  end;
end $$;

select id, cenario, case when ok then '✅' else '❌' end as status, detalhe from sim_result order by id;

do $$
declare v_fail int;
begin
  select count(*) into v_fail from sim_result where not ok;
  if v_fail > 0 then raise exception 'Detecção de assinaturas: % cenário(s) falharam — ver tabela acima', v_fail; end if;
end $$;

rollback;
