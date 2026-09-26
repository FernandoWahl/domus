-- =============================================================================
-- Simulação: cartão de benefício / pré-pago
-- =============================================================================
-- Dia útil/feriado, data do crédito mensal, cron de crédito (idempotente),
-- trava de saldo (despesa, estorno, apagar crédito já gasto, mover despesa de
-- cartão), bloqueio de parcelado e cartão de crédito comum sem efeito.
--
-- Roda dentro de BEGIN … ROLLBACK: nada fica gravado.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/benefit_credit_cards_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table ben_ctx (k text primary key, v uuid) on commit drop;
create temp table ben_result (id serial, caso text, ok boolean, detalhe text) on commit drop;

create function pg_temp.set_ctx(p_k text, p_v uuid) returns void language sql as
$$ insert into ben_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.ctx(p_k text) returns uuid language sql as $$ select v from ben_ctx where k = p_k $$;
create function pg_temp.check(p_caso text, p_ok boolean, p_detalhe text default null) returns void language sql as
$$ insert into ben_result (caso, ok, detalhe) values (p_caso, coalesce(p_ok, false), p_detalhe) $$;

-- Executa um comando que DEVE falhar; devolve a mensagem de erro (null = não falhou).
create function pg_temp.fails(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end $$;

create function pg_temp.expense(p_card uuid, p_amount numeric, p_type text default 'expense') returns uuid language sql as $$
  insert into public.transactions (workspace_id, credit_card_id, invoice_id, merchant_name, amount, type, date, done)
  select c.workspace_id, c.id, public.get_or_create_invoice_for_card(c.id, public.local_today()),
         '__BEN__ ' || p_type, p_amount, p_type, public.local_today(), true
  from public.credit_cards c where c.id = p_card
  returning id $$;

-- ─── Dia útil / feriado ─────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.check('páscoa 2026 = 05/04', public.easter_sunday(2026) = '2026-04-05', public.easter_sunday(2026)::text);
  perform pg_temp.check('páscoa 2027 = 28/03', public.easter_sunday(2027) = '2027-03-28', public.easter_sunday(2027)::text);
  perform pg_temp.check('sábado não é útil', not public.is_business_day('2026-09-26'));
  perform pg_temp.check('20/11/2026 (sex, Consciência Negra) não é útil', not public.is_business_day('2026-11-20'));
  perform pg_temp.check('Corpus Christi 2026 (04/06) não é útil', not public.is_business_day('2026-06-04'));
  perform pg_temp.check('terça comum é útil', public.is_business_day('2026-10-20'));
  perform pg_temp.check('dia útil anterior de dom 20/12 = sex 18/12',
    public.previous_business_day('2026-12-20') = '2026-12-18', public.previous_business_day('2026-12-20')::text);
  perform pg_temp.check('Sexta Santa 03/04/2026 + fds → qui 02/04',
    public.previous_business_day('2026-04-05') = '2026-04-02', public.previous_business_day('2026-04-05')::text);
  perform pg_temp.check('crédito dia 20 nov/2026 ajustado → 19/11',
    public.benefit_credit_date(20, true, 2026, 11) = '2026-11-19', public.benefit_credit_date(20, true, 2026, 11)::text);
  perform pg_temp.check('crédito dia 20 nov/2026 sem ajuste → 20/11',
    public.benefit_credit_date(20, false, 2026, 11) = '2026-11-20');
  perform pg_temp.check('dia 31 em fev/2027 → 26/02 (28 é domingo)',
    public.benefit_credit_date(31, true, 2027, 2) = '2027-02-26', public.benefit_credit_date(31, true, 2027, 2)::text);
  perform pg_temp.check('dia 1 em ago/2026 (sábado) → 31/07',
    public.benefit_credit_date(1, true, 2026, 8) = '2026-07-31', public.benefit_credit_date(1, true, 2026, 8)::text);
  perform pg_temp.check('formato BRL', public.format_brl(1234.5) = 'R$ 1.234,50', public.format_brl(1234.5));
end $$;

-- ─── Setup: cartão de benefício via RPC + cartão comum ──────────────────────
do $$
declare v_ws uuid; v_user uuid; v_res json; v_std uuid;
begin
  select workspace_id, user_id into v_ws, v_user from public.workspace_members order by workspace_id limit 1;
  if v_ws is null then raise exception 'Nenhum workspace local com membro.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform pg_temp.set_ctx('ws', v_ws);

  v_res := public.create_benefit_credit_card(jsonb_build_object(
    'workspace_id', v_ws, 'name', '__BEN__ Alelo', 'closing_day', 13, 'due_day', 20,
    'benefit_amount', 1100, 'benefit_day', 20, 'benefit_adjust_to_business_day', true,
    'initial_balance', 100));
  perform pg_temp.set_ctx('ben', (v_res->>'id')::uuid);

  insert into public.credit_cards (workspace_id, name, limit_amount, closing_day, due_day)
  values (v_ws, '__BEN__ Crédito comum', 1000, 3, 10) returning id into v_std;
  perform pg_temp.set_ctx('std', v_std);
end $$;

do $$
begin
  perform pg_temp.check('saldo inicial vira crédito (100)', public.benefit_card_balance(pg_temp.ctx('ben')) = 100,
    public.benefit_card_balance(pg_temp.ctx('ben'))::text);
  perform pg_temp.check('saldo inicial fora de fatura',
    exists (select 1 from transactions where credit_card_id = pg_temp.ctx('ben') and type = 'income' and invoice_id is null
            and category_id = public.benefit_credit_category_id()));
  perform pg_temp.check('extrato: saldo inicial aparece na fatura do ciclo',
    (select count(*) from public.benefit_credits_for_invoice(
       public.get_or_create_invoice_for_card(pg_temp.ctx('ben'), public.local_today()))) = 1);
  perform pg_temp.check('benefício: fatura = mês do calendário (30/09 → set)',
    (select out_month from public.compute_invoice_period_for_card(pg_temp.ctx('ben'), '2026-09-30')) = 9);
  perform pg_temp.check('benefício: 01/10 → out',
    (select out_month from public.compute_invoice_period_for_card(pg_temp.ctx('ben'), '2026-10-01')) = 10);
  perform pg_temp.check('benefício ignora fechamento/vencimento enviados (1 e 31)',
    (select closing_day = 1 and due_day = 31 and not is_closing_date_dynamic from credit_cards where id = pg_temp.ctx('ben')));
  perform pg_temp.check('finais: "5678, 1234,5678" → {5678,1234}',
    public.parse_last_4_digits('5678, 1234,5678') = array['5678', '1234']);
  perform pg_temp.check('finais: legado ["1234"] → {1234}', public.parse_last_4_digits('["1234"]') = array['1234']);
  perform pg_temp.check('finais: final inválido é recusado',
    pg_temp.fails(format('update credit_cards set last_4_digits = %L where id = %L', '{12}', pg_temp.ctx('std'))) is not null);
  perform pg_temp.check('finais: vários no mesmo cartão',
    pg_temp.fails(format('update credit_cards set last_4_digits = %L where id = %L', '{1111,2222}', pg_temp.ctx('std'))) is null);
  perform pg_temp.check('tipo não muda depois de criado',
    pg_temp.fails(format('update credit_cards set card_type = %L where id = %L', 'standard', pg_temp.ctx('ben'))) like '%não pode ser alterado%');
end $$;

-- ─── Cron de crédito: não credita mês anterior à criação ────────────────────
do $$
declare v_n integer;
begin
  v_n := public.process_benefit_card_credits();
  perform pg_temp.check('cartão criado hoje: nenhum mês passado creditado',
    not exists (select 1 from benefit_card_credits where credit_card_id = pg_temp.ctx('ben')
                and credit_date < public.local_today()));
end $$;

-- Cartão "antigo" (criado há 2 meses): credita o mês cuja data já chegou, 1 vez só.
do $$
declare v_n1 integer; v_n2 integer; v_expected date; v_period date := date_trunc('month', public.local_today())::date;
begin
  update credit_cards set created_at = now() - interval '2 months' where id = pg_temp.ctx('ben');
  v_expected := public.benefit_credit_date(20, true, extract(year from v_period)::int, extract(month from v_period)::int);
  v_n1 := public.process_benefit_card_credits();
  v_n2 := public.process_benefit_card_credits();
  if v_expected <= public.local_today() then
    perform pg_temp.check('credita o mês atual na data ajustada',
      exists (select 1 from benefit_card_credits b join transactions t on t.id = b.transaction_id
              where b.credit_card_id = pg_temp.ctx('ben') and b.credit_date = v_expected
                and t.date::date = v_expected and t.amount = 1100 and t.invoice_id is null),
      v_expected::text);
  end if;
  perform pg_temp.check('rodar de novo não duplica', v_n2 = 0, v_n1 || ' / ' || v_n2);

  -- Crédito apagado pelo usuário não volta.
  delete from transactions where id in (select transaction_id from benefit_card_credits where credit_card_id = pg_temp.ctx('ben'));
  perform pg_temp.check('crédito apagado não é recriado', public.process_benefit_card_credits() = 0);
end $$;

-- ─── Trava de saldo ─────────────────────────────────────────────────────────
do $$
declare v_card uuid := pg_temp.ctx('ben'); v_err text; v_exp uuid; v_ref uuid;
begin
  -- saldo 100 (só o inicial, o crédito do mês foi apagado acima)
  perform pg_temp.check('saldo de partida 100', public.benefit_card_balance(v_card) = 100, public.benefit_card_balance(v_card)::text);

  v_err := pg_temp.fails(format('select pg_temp.expense(%L, 100.01)', v_card));
  perform pg_temp.check('despesa acima do saldo é recusada', v_err like 'Saldo insuficiente%', v_err);
  perform pg_temp.check('mensagem com disponível e faltam', v_err like '%disponível R$ 100,00, faltam R$ 0,01%', v_err);

  v_exp := pg_temp.expense(v_card, 60);
  perform pg_temp.check('despesa dentro do saldo passa', public.benefit_card_balance(v_card) = 40);

  v_ref := pg_temp.expense(v_card, 25, 'income');
  perform pg_temp.check('estorno devolve pro saldo', public.benefit_card_balance(v_card) = 65);

  perform pg_temp.expense(v_card, 65);
  perform pg_temp.check('gastar exatamente o saldo passa (0)', public.benefit_card_balance(v_card) = 0);

  v_err := pg_temp.fails(format('delete from transactions where id = %L', v_ref));
  perform pg_temp.check('apagar estorno já gasto é recusado', v_err like 'Saldo insuficiente%', v_err);

  v_err := pg_temp.fails(format('update transactions set amount = 61 where id = %L', v_exp));
  perform pg_temp.check('aumentar despesa acima do saldo é recusado', v_err like 'Saldo insuficiente%', v_err);

  v_err := pg_temp.fails(format('update transactions set fees = 1 where id = %L', v_exp));
  perform pg_temp.check('taxa conta no saldo', v_err like 'Saldo insuficiente%', v_err);

  update transactions set amount = 50 where id = v_exp;
  perform pg_temp.check('diminuir despesa libera saldo', public.benefit_card_balance(v_card) = 10);

  delete from transactions where id = v_exp;
  perform pg_temp.check('apagar despesa libera saldo', public.benefit_card_balance(v_card) = 60);
end $$;

-- Mover despesa do cartão comum pro benefício respeita o saldo do destino.
do $$
declare v_tx uuid; v_err text;
begin
  v_tx := pg_temp.expense(pg_temp.ctx('std'), 500);
  v_err := pg_temp.fails(format('update transactions set credit_card_id = %L, invoice_id = null where id = %L', pg_temp.ctx('ben'), v_tx));
  perform pg_temp.check('mover despesa grande pro benefício é recusado', v_err like 'Saldo insuficiente%', v_err);
  perform pg_temp.check('cartão comum pode ficar "negativo" (dívida normal)',
    pg_temp.fails(format('select pg_temp.expense(%L, 5000)', pg_temp.ctx('std'))) is null);
end $$;

-- ─── Sem parcelado ──────────────────────────────────────────────────────────
do $$
declare v_err text;
begin
  v_err := pg_temp.fails(format($f$select public.create_recurrence(jsonb_build_object(
    'workspace_id', %L, 'kind', 'installment', 'type', 'expense', 'credit_card_id', %L,
    'merchant_name', 'Parcelado', 'amount', 30, 'value_mode', 'total', 'period', 'monthly',
    'total_count', 3, 'first_date', public.local_today()))$f$, pg_temp.ctx('ws'), pg_temp.ctx('ben')));
  perform pg_temp.check('parcelado no benefício é recusado', v_err like '%não aceita compra parcelada%', v_err);
end $$;

-- ─── Fatura fechada de benefício vira paga ──────────────────────────────────
do $$
declare v_inv uuid;
begin
  select id into v_inv from invoices where credit_card_id = pg_temp.ctx('ben') limit 1;
  update invoices set status = 'closed' where id = v_inv;
  perform public.process_benefit_card_credits();
  perform pg_temp.check('fatura fechada → paga', (select status from invoices where id = v_inv) = 'paid');
end $$;

select id, case when ok then 'ok' else 'FALHOU' end as resultado, caso, detalhe from ben_result order by id;
select count(*) filter (where ok) as ok, count(*) filter (where not ok) as falhas from ben_result;

rollback;
