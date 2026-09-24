-- =============================================================================
-- Simulação sequencial de saldo de contas
-- =============================================================================
-- Cria 2 contas de teste (__SIM__ Conta A / B) + 1 cartão, lança transações
-- uma a uma usando as mesmas RPCs/fluxos do app e, após CADA passo, compara o
-- saldo esperado (calculado à mão pelas regras abaixo) com todos os cálculos
-- de saldo que existem hoje no sistema.
--
-- Roda tudo dentro de BEGIN … ROLLBACK: nada fica gravado, pode rodar à vontade.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/account_balance_simulation.sql
--
-- Regras (definidas pelo dono do produto — são o "correto"):
--   1. Saldo ATUAL = só transações efetivadas (done = true).
--      PREVISTO    = atual + pendentes (done = false) até o fim do mês.
--   2. Pendente com vencimento <= hoje precisa virar efetivada
--      (cron effectuate_due_transactions).
--   3. Taxas sempre afetam o saldo: despesa debita valor + taxa, receita
--      credita valor − taxa (transferência: taxa debitada na origem).
--
-- Colunas comparadas:
--   A    = RPC get_balances_for_month(mês atual).saldo_atual
--          (tela Contas, Dashboard, Gráficos, AccountPicker, Metas)
--   B    = RPC get_balance_before_date(amanhã)
--   C    = réplica SQL do saldo do Extrato (Statement.vue: saldo anterior ao
--          mês via get_balance_before_date + efetivadas do mês com taxa)
--   D    = get_balances_for_month(mês atual).saldo_previsto (coluna/total
--          "Previsto" do Dashboard)
--   venc = qtde de transações pendentes já vencidas (esperado 0 — regra 2)
-- C é cópia da fórmula do front (balanceEffect em Statement.vue): se o front
-- mudar, atualizar aqui.
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;

-- Mesmo fuso das sessões do PostgREST (datas/meses são cortados em UTC).
set local timezone = 'UTC';

-- ─── Contexto ────────────────────────────────────────────────────────────────
create temp table sim_ctx (k text primary key, v uuid) on commit drop;
create temp table sim_model (conta text primary key, atual numeric not null default 0, pendente numeric not null default 0) on commit drop;
create temp table sim_result (
  id serial,
  passo int,
  acao text,
  conta text,
  esperado_atual numeric,
  a numeric,
  b numeric,
  c numeric,
  esperado_previsto numeric,
  d numeric,
  venc int,
  falhas text
) on commit drop;

create function pg_temp.ctx(p_k text) returns uuid language sql as $$ select v from sim_ctx where k = p_k $$;
create function pg_temp.set_ctx(p_k text, p_v uuid) returns void language sql as $$
  insert into sim_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v
$$;

-- Movimenta o modelo esperado (valores escritos à mão em cada passo).
create function pg_temp.expect(p_conta text, p_atual numeric, p_pendente numeric default 0) returns void language sql as $$
  insert into sim_model (conta, atual, pendente) values (p_conta, p_atual, p_pendente)
  on conflict (conta) do update set atual = sim_model.atual + excluded.atual, pendente = sim_model.pendente + excluded.pendente
$$;

-- Fim do mês atual (data) — pendentes "futuras" do cenário ficam dentro do mês.
create function pg_temp.eom() returns date language sql as $$
  select (date_trunc('month', current_date) + interval '1 month - 1 day')::date
$$;

-- Confere A/B/C/D/venc de uma conta contra o modelo e grava a linha.
create function pg_temp.check_account(p_passo int, p_acao text, p_conta text) returns void language plpgsql as $$
declare
  v_ws uuid := pg_temp.ctx('ws');
  v_acc uuid := pg_temp.ctx('acc_' || p_conta);
  v_month_start timestamptz := date_trunc('month', now());
  v_month_end timestamptz := date_trunc('month', now()) + interval '1 month' - interval '1 second';
  m sim_model;
  v_a numeric; v_b numeric; v_c numeric; v_d numeric; v_venc int;
  g record;
  v_falhas text[] := '{}';
begin
  select * into m from sim_model where conta = p_conta;

  select * into g from public.get_balances_for_month(v_month_start, v_ws) r where r.account_id = v_acc;
  v_a := coalesce(g.saldo_atual, 0);
  v_d := coalesce(g.saldo_previsto, 0);

  v_b := coalesce(public.get_balance_before_date(v_ws, now() + interval '1 day', v_acc), 0);

  -- Extrato: saldo anterior ao mês + efetivadas do mês (despesa −(valor+taxa),
  -- receita valor−taxa, transferência sinal gravado − taxa). Pendentes aparecem
  -- na lista mas não entram no saldo acumulado.
  v_c := coalesce(public.get_balance_before_date(v_ws, v_month_start, v_acc), 0)
       + coalesce((
           select sum(case
                        when t.type = 'expense' then -(abs(t.amount) + abs(coalesce(t.fees, 0)))
                        when t.type = 'transfer' then t.amount - abs(coalesce(t.fees, 0))
                        else abs(t.amount) - abs(coalesce(t.fees, 0))
                      end)
           from public.transactions t
           where t.account_id = v_acc and coalesce(t.done, false)
             and t.date >= v_month_start and t.date <= v_month_end
         ), 0);

  select count(*) into v_venc
  from public.transactions t
  where t.account_id = v_acc and t.done = false
    and coalesce(t.due_date, t.date::date) <= current_date;

  if round(v_a, 2) <> round(m.atual, 2) then v_falhas := array_append(v_falhas, 'A'); end if;
  if round(v_b, 2) <> round(m.atual, 2) then v_falhas := array_append(v_falhas, 'B'); end if;
  if round(v_c, 2) <> round(m.atual, 2) then v_falhas := array_append(v_falhas, 'C'); end if;
  if round(v_d, 2) <> round(m.atual + m.pendente, 2) then v_falhas := array_append(v_falhas, 'D'); end if;
  if v_venc > 0 then v_falhas := array_append(v_falhas, 'venc'); end if;

  insert into sim_result (passo, acao, conta, esperado_atual, a, b, c, esperado_previsto, d, venc, falhas)
  values (p_passo, p_acao, p_conta, m.atual, v_a, v_b, v_c, m.atual + m.pendente, v_d, v_venc,
          case when cardinality(v_falhas) = 0 then '✅' else '❌ ' || array_to_string(v_falhas, ',') end);
end;
$$;

create function pg_temp.check(p_passo int, p_acao text) returns void language plpgsql as $$
begin
  perform pg_temp.check_account(p_passo, p_acao, 'A');
  perform pg_temp.check_account(p_passo, p_acao, 'B');
end;
$$;

-- ─── Setup: workspace + usuário membro (auth.uid() para as RPCs) ─────────────
do $$
declare v_ws uuid; v_user uuid;
begin
  select workspace_id, user_id into v_ws, v_user from public.workspace_members order by workspace_id limit 1;
  if v_ws is null then raise exception 'Nenhum workspace local com membro — crie um usuário no app local primeiro.'; end if;
  if current_date = pg_temp.eom() then
    raise exception 'Hoje é o último dia do mês: o cenário precisa de datas futuras dentro do mês. Rode amanhã.';
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform pg_temp.set_ctx('ws', v_ws);
end $$;

-- ─── Cenário ─────────────────────────────────────────────────────────────────
-- 1–2. Contas com saldo inicial (fluxo real: upsert_account)
do $$
declare v_ws uuid := pg_temp.ctx('ws');
begin
  perform pg_temp.set_ctx('acc_A', public.upsert_account(null, '__SIM__ Conta A', 'checking', 1000, 0, false, false, null, null, v_ws));
  perform pg_temp.expect('A', 1000);
  perform pg_temp.set_ctx('acc_B', public.upsert_account(null, '__SIM__ Conta B', 'checking', 0, 0, false, false, null, null, v_ws));
  perform pg_temp.expect('B', 0);
  perform pg_temp.check(1, 'Contas criadas: A saldo inicial 1.000, B saldo inicial 0');
end $$;

-- 3. Receita efetivada
do $$
begin
  insert into public.transactions (workspace_id, account_id, amount, type, date, merchant_name, done)
  values (pg_temp.ctx('ws'), pg_temp.ctx('acc_A'), 3000, 'income', now(), 'Salário', true);
  perform pg_temp.expect('A', 3000);
  perform pg_temp.check(3, 'Receita 3.000 efetivada em A');
end $$;

-- 4. Despesa efetivada
do $$
declare v_id uuid;
begin
  insert into public.transactions (workspace_id, account_id, amount, type, date, merchant_name, done)
  values (pg_temp.ctx('ws'), pg_temp.ctx('acc_A'), 250.50, 'expense', now(), 'Mercado', true) returning id into v_id;
  perform pg_temp.set_ctx('tx_mercado', v_id);
  perform pg_temp.expect('A', -250.50);
  perform pg_temp.check(4, 'Despesa 250,50 efetivada em A');
end $$;

-- 5. Despesa com taxa
do $$
begin
  insert into public.transactions (workspace_id, account_id, amount, fees, type, date, merchant_name, done)
  values (pg_temp.ctx('ws'), pg_temp.ctx('acc_A'), 100, 2.50, 'expense', now(), 'Boleto', true);
  perform pg_temp.expect('A', -102.50);
  perform pg_temp.check(5, 'Despesa 100 + taxa 2,50 em A');
end $$;

-- 6. Receita com taxa
do $$
declare v_id uuid;
begin
  insert into public.transactions (workspace_id, account_id, amount, fees, type, date, merchant_name, done)
  values (pg_temp.ctx('ws'), pg_temp.ctx('acc_A'), 500, 5, 'income', now(), 'Venda', true) returning id into v_id;
  perform pg_temp.set_ctx('tx_venda', v_id);
  perform pg_temp.expect('A', 495);
  perform pg_temp.check(6, 'Receita 500 − taxa 5 em A');
end $$;

-- 7. Despesa pendente futura (dentro do mês)
do $$
begin
  insert into public.transactions (workspace_id, account_id, amount, type, date, due_date, merchant_name, done)
  values (pg_temp.ctx('ws'), pg_temp.ctx('acc_A'), 800, 'expense', pg_temp.eom(), pg_temp.eom(), 'Aluguel', false);
  perform pg_temp.expect('A', 0, -800);
  perform pg_temp.check(7, 'Despesa 800 PENDENTE vencendo no fim do mês');
end $$;

-- 8. Receita pendente futura
do $$
begin
  insert into public.transactions (workspace_id, account_id, amount, type, date, due_date, merchant_name, done)
  values (pg_temp.ctx('ws'), pg_temp.ctx('acc_A'), 200, 'income', pg_temp.eom(), pg_temp.eom(), 'Reembolso', false);
  perform pg_temp.expect('A', 0, 200);
  perform pg_temp.check(8, 'Receita 200 PENDENTE vencendo no fim do mês');
end $$;

-- 9. Despesa pendente já vencida + cron de efetivação
do $$
begin
  insert into public.transactions (workspace_id, account_id, amount, type, date, due_date, merchant_name, done)
  values (pg_temp.ctx('ws'), pg_temp.ctx('acc_A'), 60, 'expense', current_date - 2, current_date - 2, 'Conta de luz', false);
  perform public.effectuate_due_transactions();
  perform pg_temp.expect('A', -60);
  perform pg_temp.check(9, 'Despesa 60 pendente vencida há 2 dias + cron efetivar');
end $$;

-- 10. Transferência efetivada A → B
do $$
declare v_tr uuid;
begin
  v_tr := public.create_transfer(pg_temp.ctx('ws'), pg_temp.ctx('acc_A'), pg_temp.ctx('acc_B'), 1000, current_date, 'SIM transf 1000');
  perform pg_temp.set_ctx('tr_1000', v_tr);
  perform pg_temp.expect('A', -1000);
  perform pg_temp.expect('B', 1000);
  perform pg_temp.check(10, 'Transferência 1.000 A→B efetivada');
end $$;

-- 11. Transferência pendente futura
do $$
begin
  perform public.create_transfer(pg_temp.ctx('ws'), pg_temp.ctx('acc_A'), pg_temp.ctx('acc_B'), 300, pg_temp.eom(), 'SIM transf 300 pend', null, false);
  perform pg_temp.expect('A', 0, -300);
  perform pg_temp.expect('B', 0, 300);
  perform pg_temp.check(11, 'Transferência 300 A→B PENDENTE no fim do mês');
end $$;

-- 12. Transferência pendente com data passada + cron (deveria efetivar)
do $$
begin
  perform public.create_transfer(pg_temp.ctx('ws'), pg_temp.ctx('acc_A'), pg_temp.ctx('acc_B'), 50, current_date - 1, 'SIM transf 50 venc', null, false);
  perform public.effectuate_due_transactions();
  perform pg_temp.expect('A', -50);
  perform pg_temp.expect('B', 50);
  perform pg_temp.check(12, 'Transferência 50 pendente de ontem + cron efetivar');
end $$;

-- 13. Edição de valor (UPDATE)
do $$
begin
  update public.transactions set amount = 300 where id = pg_temp.ctx('tx_mercado');
  perform pg_temp.expect('A', -49.50);
  perform pg_temp.check(13, 'Edita despesa do passo 4: 250,50 → 300');
end $$;

-- 14. Exclusão (DELETE)
do $$
begin
  delete from public.transactions where id = pg_temp.ctx('tx_venda');
  perform pg_temp.expect('A', -495);
  perform pg_temp.check(14, 'Exclui receita do passo 6 (líquido 495)');
end $$;

-- 15. Edição de uma perna da transferência (trigger espelha a outra)
do $$
declare v_origin uuid;
begin
  select origin_transaction_id into v_origin from public.transfers where id = pg_temp.ctx('tr_1000');
  update public.transactions set amount = -1200 where id = v_origin;
  perform pg_temp.expect('A', -200);
  perform pg_temp.expect('B', 200);
  perform pg_temp.check(15, 'Edita transferência do passo 10: 1.000 → 1.200 (perna origem)');
end $$;

-- 16. Exclusão da transferência (trigger remove a outra perna)
do $$
declare v_origin uuid;
begin
  select origin_transaction_id into v_origin from public.transfers where id = pg_temp.ctx('tr_1000');
  delete from public.transactions where id = v_origin;
  perform pg_temp.expect('A', 1200);
  perform pg_temp.expect('B', -1200);
  perform pg_temp.check(16, 'Exclui transferência do passo 10 (apaga perna origem)');
end $$;

-- 17. Reajuste de saldo "auto" — igual Accounts.vue: diferença calculada sobre
-- o saldo que a TELA mostra (A), lançada como receita/despesa efetivada.
do $$
declare v_tela numeric; v_diff numeric;
begin
  select coalesce(g.saldo_atual, 0) into v_tela
  from public.get_balances_for_month(date_trunc('month', now()), pg_temp.ctx('ws')) g where g.account_id = pg_temp.ctx('acc_A');
  v_diff := 5000 - coalesce(v_tela, 0);
  insert into public.transactions (workspace_id, account_id, amount, type, date, merchant_name, done)
  values (pg_temp.ctx('ws'), pg_temp.ctx('acc_A'), abs(v_diff), case when v_diff >= 0 then 'income' else 'expense' end, now(), 'Ajuste de Saldo', true);
  perform pg_temp.expect('A', v_diff);
  perform pg_temp.check(17, format('Reajuste "auto" para 5.000 (tela mostrava %s → ajuste %s)', v_tela, v_diff));
end $$;

-- 18. Compra no cartão (não mexe na conta)
do $$
declare v_card uuid; v_inv uuid;
begin
  insert into public.credit_cards (workspace_id, name, closing_day, due_day, limit_amount)
  values (pg_temp.ctx('ws'), '__SIM__ Cartão', 1, 10, 5000) returning id into v_card;
  insert into public.invoices (workspace_id, credit_card_id, month, year, due_date, status)
  values (pg_temp.ctx('ws'), v_card, extract(month from now())::int, extract(year from now())::int, pg_temp.eom(), 'closed')
  returning id into v_inv;
  perform pg_temp.set_ctx('card', v_card);
  perform pg_temp.set_ctx('invoice', v_inv);
  insert into public.transactions (workspace_id, credit_card_id, invoice_id, amount, type, date, merchant_name, done)
  values (pg_temp.ctx('ws'), v_card, v_inv, 400, 'expense', now(), 'Compra cartão', true);
  update public.invoices set total_amount = total_amount + 400 where id = v_inv;
  perform pg_temp.check(18, 'Compra 400 no cartão (conta não muda)');
end $$;

-- 19. Pagamento de fatura com taxa — igual RegisterInvoicePaymentModal.vue
do $$
declare v_out uuid; v_in uuid;
begin
  insert into public.transactions (workspace_id, account_id, amount, fees, type, date, merchant_name, done)
  values (pg_temp.ctx('ws'), pg_temp.ctx('acc_A'), 400, 1.99, 'expense', now(), 'Pagamento de Fatura', true) returning id into v_out;
  insert into public.transactions (workspace_id, credit_card_id, invoice_id, amount, type, date, merchant_name, done)
  values (pg_temp.ctx('ws'), pg_temp.ctx('card'), pg_temp.ctx('invoice'), 400, 'income', now(), 'Pagamento de Fatura', true) returning id into v_in;
  insert into public.transfers (workspace_id, origin_transaction_id, destination_transaction_id, description)
  values (pg_temp.ctx('ws'), v_out, v_in, 'Pagamento de Fatura');
  perform pg_temp.expect('A', -401.99);
  perform pg_temp.check(19, 'Paga fatura 400 + taxa 1,99 com a conta A');
end $$;

-- 20. Parcelado com 1ª parcela vencida + cron
do $$
begin
  perform public.create_installment_transaction(pg_temp.ctx('ws'), pg_temp.ctx('acc_A'), null, 'SIM Parcelado', 300, 3, current_date - 1, null);
  perform public.effectuate_due_transactions();
  -- parcela 1 (ontem) deveria estar efetivada; 2 e 3 caem nos próximos meses (fora do previsto do mês)
  perform pg_temp.expect('A', -100);
  perform pg_temp.check(20, 'Parcelado 3×100, 1ª parcela ontem + cron efetivar');
end $$;

-- 21. Fuso: receita às 22h (Brasília) do último dia do mês anterior = 01h UTC
-- do dia 1º do mês atual. Pelo calendário do usuário pertence ao mês anterior,
-- mas o corte de mês é em UTC (datas sem hora são gravadas como meia-noite UTC;
-- cortar no fuso local recuaria todas elas um dia). Linha INFORMATIVA (ℹ️),
-- não conta como divergência — limitação conhecida.
do $$
declare
  v_when timestamptz := ((date_trunc('month', now()) - interval '1 day')::date + time '22:00') at time zone 'America/Sao_Paulo';
  v_income_prev numeric;
begin
  insert into public.transactions (workspace_id, account_id, amount, type, date, merchant_name, done)
  values (pg_temp.ctx('ws'), pg_temp.ctx('acc_A'), 100, 'income', v_when, 'Pix 22h último dia', true);
  perform pg_temp.expect('A', 100);
  perform pg_temp.check(21, 'Receita 100 às 22h (BRT) do último dia do mês anterior');

  select coalesce(sum(g.income), 0) into v_income_prev
  from public.get_balances_for_month(date_trunc('month', now()) - interval '1 month', pg_temp.ctx('ws')) g
  where g.account_id = pg_temp.ctx('acc_A') and date_trunc('month', g.month) = date_trunc('month', now()) - interval '1 month';
  insert into sim_result (passo, acao, conta, esperado_atual, a, falhas)
  values (21, 'Mesma receita: aparece nas receitas do MÊS ANTERIOR? (esperado 100)', 'A mês ant.', 100, v_income_prev,
          case when round(v_income_prev, 2) = 100 then '✅' else 'ℹ️ caiu no mês seguinte (corte UTC, limitação conhecida)' end);
end $$;

-- ─── Resultado ───────────────────────────────────────────────────────────────
\echo
\echo '=== Simulação de saldo — esperado × calculado (A=Contas/Dashboard, B=antes de data, C=Extrato, D=Previsto Dashboard, venc=pendentes vencidas) ==='
select passo as "#",
       acao as "ação",
       conta,
       to_char(esperado_atual, 'FM999G990D00') as "esperado atual",
       to_char(a, 'FM999G990D00') as "A",
       to_char(b, 'FM999G990D00') as "B",
       to_char(c, 'FM999G990D00') as "C",
       to_char(esperado_previsto, 'FM999G990D00') as "esperado previsto",
       to_char(d, 'FM999G990D00') as "D",
       venc,
       falhas as status
from sim_result order by id;

select count(*) as linhas,
       count(*) filter (where falhas like '❌%') as divergencias,
       count(*) filter (where falhas ~ '(❌ |,)A(,| |$)') as "falhas A",
       count(*) filter (where falhas ~ '(❌ |,)B(,|$)') as "falhas B",
       count(*) filter (where falhas ~ '(❌ |,)C(,|$)') as "falhas C",
       count(*) filter (where falhas ~ '(❌ |,)D(,|$)') as "falhas D",
       count(*) filter (where falhas like '%venc%') as "pendentes vencidas"
from sim_result;

-- Código de saída ≠ 0 quando há divergência (útil em CI). A tabela já foi
-- impressa acima; o erro aborta a transação e a conexão fecha → rollback.
do $$
declare v_div int;
begin
  select count(*) into v_div from sim_result where falhas like '❌%';
  if v_div > 0 then
    raise exception 'Simulação de saldo: % linha(s) divergente(s) — ver tabela acima', v_div;
  end if;
end $$;

rollback;
