-- Financiamento: correção monetária pelos índices do Banco Central.
--
-- Índices (SGS/BCB, API pública, sem chave):
--   tr   — série 226, TR diária: uma taxa (% no período) por dia de início de
--          período de 30 dias. Contrato com aniversário no dia 10 usa a do dia 10.
--   ipca — série 433, IPCA mensal (% no mês).
-- Busca sem edge function nem segredo: request_index_rates() dispara
-- net.http_get (pg_net) e process_index_rates() lê as respostas em
-- net._http_response, grava em index_rates e recalcula os financiamentos
-- indexados. Cron: pede 1x/dia, processa a cada 10 min (não faz nada se não
-- há resposta pendente).
--
-- Regra da parcela (conferida no contrato habitacional CAIXA/SFH, Price + TR):
-- a parcela do mês M é corrigida pelo índice do período iniciado no dia do
-- vencimento de M−2 (ex.: 10/10 usa a TR de 10/08; bate com a subida real
-- 1.781,05 → 1.784,06). O saldo é corrigido, os juros incidem sobre o saldo
-- corrigido e a Price recalcula a parcela sobre o saldo corrigido e o prazo
-- restante. Mês sem índice publicado ainda usa a média dos últimos 12 meses.
-- IPCA segue a mesma defasagem (mês M usa o IPCA de M−2) — aproximação.
--
-- payable_items.correction guarda a correção do mês; o saldo devedor soma as
-- correções das parcelas já pagas.

-- ─── Índices ────────────────────────────────────────────────────────────────
create table public.index_rates (
  index text not null check (index in ('tr', 'ipca')),
  ref_date date not null,
  value numeric(10, 6) not null,
  period_end date,
  fetched_at timestamptz not null default now(),
  primary key (index, ref_date)
);
alter table public.index_rates enable row level security;
create policy index_rates_read on public.index_rates for select using (auth.role() in ('authenticated', 'service_role'));
grant select on public.index_rates to authenticated;

create table public.index_rate_requests (
  request_id bigint primary key,
  index text not null check (index in ('tr', 'ipca')),
  requested_at timestamptz not null default now()
);
alter table public.index_rate_requests enable row level security;
revoke all on public.index_rate_requests from public, anon, authenticated;

alter table public.payable_items add column correction numeric(12, 2);

-- Pede TR (últimos 400 dias, pra ter a média de 12 meses) e IPCA (2 anos).
-- IPCA por intervalo de datas: o atalho /ultimos/N da API oscila (400/502).
create or replace function public.request_index_rates()
returns void
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $$
declare
  v_from text := to_char(current_date - 400, 'DD/MM/YYYY');
  v_to text := to_char(current_date + 40, 'DD/MM/YYYY');
begin
  insert into public.index_rate_requests (request_id, index)
  values (net.http_get('https://api.bcb.gov.br/dados/serie/bcdata.sgs.226/dados?formato=json&dataInicial=' || v_from || '&dataFinal=' || v_to,
                       timeout_milliseconds := 30000), 'tr');
  insert into public.index_rate_requests (request_id, index)
  values (net.http_get('https://api.bcb.gov.br/dados/serie/bcdata.sgs.433/dados?formato=json&dataInicial='
                       || to_char(current_date - 730, 'DD/MM/YYYY') || '&dataFinal=' || v_to,
                       timeout_milliseconds := 30000), 'ipca');
end;
$$;
revoke execute on function public.request_index_rates() from public, anon, authenticated;

-- Grava as respostas que chegaram; resposta com erro ou pedido com mais de 1
-- dia é descartado (o próximo pedido diário tenta de novo). Recalcula os
-- financiamentos indexados quando entrou índice.
create or replace function public.process_index_rates()
returns integer
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $$
declare
  rq record;
  v_rows integer;
  v_total integer := 0;
begin
  for rq in
    select r.request_id, r.index, r.requested_at, h.id as response_id, h.status_code, h.content, h.error_msg
    from public.index_rate_requests r
    left join net._http_response h on h.id = r.request_id
  loop
    -- Sem resposta ainda: espera (até 1 dia).
    if rq.response_id is null then
      if rq.requested_at < now() - interval '1 day' then
        delete from public.index_rate_requests where request_id = rq.request_id;
      end if;
      continue;
    end if;
    if rq.status_code = 200 then
      begin
        -- TR: o dia 1 aparece repetido (também inicia os períodos dos
        -- aniversários 29–31); fica o período de um mês cheio (maior dataFim).
        insert into public.index_rates (index, ref_date, value, period_end, fetched_at)
        select distinct on (ref_date) rq.index, ref_date, value, period_end, now()
        from (
          select to_date(e ->> 'data', 'DD/MM/YYYY') as ref_date,
                 replace(e ->> 'valor', ',', '.')::numeric as value,
                 case when e ? 'dataFim' then to_date(e ->> 'dataFim', 'DD/MM/YYYY') end as period_end
          from jsonb_array_elements(rq.content::jsonb) e
          where coalesce(e ->> 'valor', '') <> ''
        ) x
        order by ref_date, period_end desc nulls last
        on conflict (index, ref_date) do update set value = excluded.value, period_end = excluded.period_end, fetched_at = now();
        get diagnostics v_rows = row_count;
        v_total := v_total + v_rows;
      exception when others then
        raise warning 'Índice %: resposta inválida (%)', rq.index, sqlerrm;
      end;
    else
      -- Erro HTTP ou de rede (timeout): descarta; o pedido do dia seguinte tenta de novo.
      raise warning 'Índice %: HTTP % %', rq.index, rq.status_code, coalesce(rq.error_msg, '');
    end if;
    delete from public.index_rate_requests where request_id = rq.request_id;
  end loop;

  if v_total > 0 then
    perform public.refresh_indexed_financings();
  end if;
  return v_total;
end;
$$;
revoke execute on function public.process_index_rates() from public, anon, authenticated;

-- Índice (% no período) que corrige a parcela com vencimento p_due.
-- null = ainda não publicado.
create or replace function public.index_rate_for(p_index text, p_due date, p_due_day integer)
returns numeric
language sql
stable
set search_path to 'public'
as $$
  select case p_index
    when 'tr' then (
      -- Período iniciado no dia do vencimento de 2 meses antes (fim de semana
      -- sem série: o dia publicado mais próximo antes).
      select r.value from public.index_rates r
      where r.index = 'tr'
        and r.ref_date <= public.month_day(extract(year from p_due - interval '2 months')::int,
                                           extract(month from p_due - interval '2 months')::int, p_due_day)
        and r.ref_date > public.month_day(extract(year from p_due - interval '2 months')::int,
                                          extract(month from p_due - interval '2 months')::int, p_due_day) - 5
      order by r.ref_date desc limit 1)
    when 'ipca' then (
      select r.value from public.index_rates r
      where r.index = 'ipca' and r.ref_date = date_trunc('month', p_due - interval '2 months')::date)
  end
$$;

-- Média dos últimos 12 meses (pra meses ainda sem índice).
create or replace function public.index_rate_average(p_index text)
returns numeric
language sql
stable
set search_path to 'public'
as $$
  select case p_index
    when 'tr' then (select avg(value) from public.index_rates
                    where index = 'tr' and extract(day from ref_date) = 1
                      and ref_date > (select max(ref_date) from public.index_rates where index = 'tr') - 365)
    when 'ipca' then (select avg(value) from (select value from public.index_rates where index = 'ipca' order by ref_date desc limit 12) t)
  end
$$;
grant execute on function public.index_rate_for(text, date, integer) to authenticated;
grant execute on function public.index_rate_average(text) to authenticated;

-- ─── Saldo devedor com correção ─────────────────────────────────────────────
create or replace function public.payable_financing_balance(p_payable_id uuid)
returns numeric
language sql
stable
security definer
set search_path to 'public'
as $$
  select greatest(0, round(f.reference_balance
    + coalesce((select sum(coalesce(i.correction, 0))
                from public.payable_items i
                where i.payable_id = f.payable_id and i.due_date > f.reference_date
                  and exists (select 1 from public.payable_payments pp where pp.payable_item_id = i.id)), 0)
    - coalesce((select sum(coalesce(pp.amortization, 0))
                from public.payable_payments pp
                join public.payable_items i on i.id = pp.payable_item_id
                where i.payable_id = f.payable_id and i.due_date > f.reference_date), 0)
    - coalesce((select sum(a.amount) from public.payable_amortizations a
                where a.payable_id = f.payable_id and a.date >= f.reference_date), 0), 2))
  from public.payable_financing f
  where f.payable_id = p_payable_id
$$;

-- ─── Geração das parcelas com correção ──────────────────────────────────────
-- Mesma da 20260930090000 + correção do saldo pelo índice e parcela
-- recalculada sobre o saldo corrigido e o prazo restante.
create or replace function public._regenerate_financing(p_payable_id uuid)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  f public.payable_financing;
  v_saldo numeric;
  v_i numeric;
  v_kept integer;
  v_n integer;
  v_last_number integer;
  v_last_due date;
  v_base date;
  v_avg numeric;
  v_rate numeric;
  v_corr numeric;
  v_rem integer;
  v_pmt numeric;
  v_interest numeric;
  v_amort numeric;
  v_due date;
  k integer;
begin
  select * into f from public.payable_financing where payable_id = p_payable_id;
  if f.payable_id is null then
    return 0;
  end if;

  delete from public.payable_items i
  where i.payable_id = p_payable_id
    and not exists (select 1 from public.payable_payments pp where pp.payable_item_id = i.id);

  select count(*), max(installment_number), max(due_date)
    into v_kept, v_last_number, v_last_due
    from public.payable_items
    where payable_id = p_payable_id and due_date > f.reference_date;

  v_saldo := public.payable_financing_balance(p_payable_id);
  v_n := f.remaining_months - v_kept;
  if v_saldo <= 0.005 or v_n <= 0 then
    return 0;
  end if;

  v_i := f.annual_rate / 100 / 12;
  v_avg := case when f.indexer = 'none' then 0 else coalesce(public.index_rate_average(f.indexer), 0) end;
  v_base := coalesce(greatest(v_last_due, f.reference_date), f.reference_date);

  for k in 1..v_n loop
    v_due := public.month_day(
      extract(year from (date_trunc('month', v_base) + make_interval(months => k)))::int,
      extract(month from (date_trunc('month', v_base) + make_interval(months => k)))::int,
      f.due_day);

    v_rate := case when f.indexer = 'none' then 0 else coalesce(public.index_rate_for(f.indexer, v_due, f.due_day), v_avg) end;
    v_corr := round(v_saldo * v_rate / 100, 2);
    v_saldo := v_saldo + v_corr;
    v_interest := round(v_saldo * v_i, 2);
    v_rem := v_n - k + 1;

    if k = v_n then
      v_amort := v_saldo;
    elsif f.system = 'price' then
      v_pmt := round(case when v_i = 0 then v_saldo / v_rem else v_saldo * v_i / (1 - power(1 + v_i, -v_rem)) end, 2);
      v_amort := least(v_saldo, v_pmt - v_interest);
    else
      v_amort := least(v_saldo, round(v_saldo / v_rem, 2));
    end if;

    insert into public.payable_items (workspace_id, payable_id, description, amount, due_date, position,
                                      installment_number, amortization, interest, insurance, admin_fee, correction)
    values (f.workspace_id, p_payable_id,
            'Parcela ' || (coalesce(v_last_number, 0) + k),
            v_amort + v_interest + f.insurance_monthly + f.admin_fee_monthly,
            v_due, coalesce(v_last_number, 0) + k,
            coalesce(v_last_number, 0) + k, v_amort, v_interest, f.insurance_monthly, f.admin_fee_monthly,
            nullif(v_corr, 0));

    v_saldo := v_saldo - v_amort;
    exit when v_saldo <= 0.005;
  end loop;

  return v_n;
end;
$$;
revoke execute on function public._regenerate_financing(uuid) from public, anon, authenticated;

-- Parcelas já pagas sem correção (geradas antes da indexação, ou com índice
-- que ainda não existia): calcula em sequência a partir do saldo de
-- referência — correção do mês sobre o saldo, depois tira a amortização paga.
create or replace function public._backfill_financing_corrections(p_payable_id uuid)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  f public.payable_financing;
  it record;
  v_saldo numeric;
  v_avg numeric;
  v_rate numeric;
  v_corr numeric;
  v_count integer := 0;
begin
  select * into f from public.payable_financing where payable_id = p_payable_id;
  if f.payable_id is null or f.indexer = 'none' then
    return 0;
  end if;
  v_avg := coalesce(public.index_rate_average(f.indexer), 0);
  v_saldo := f.reference_balance;
  for it in
    select i.id, i.due_date, i.correction,
           (select coalesce(sum(pp.amortization), 0) from public.payable_payments pp where pp.payable_item_id = i.id) as amort
    from public.payable_items i
    where i.payable_id = p_payable_id and i.due_date > f.reference_date
      and exists (select 1 from public.payable_payments pp where pp.payable_item_id = i.id)
    order by i.due_date
  loop
    v_corr := it.correction;
    if v_corr is null then
      v_rate := coalesce(public.index_rate_for(f.indexer, it.due_date, f.due_day), v_avg);
      v_corr := round(v_saldo * v_rate / 100, 2);
      update public.payable_items set correction = nullif(v_corr, 0) where id = it.id;
      v_count := v_count + 1;
    end if;
    v_saldo := v_saldo + v_corr - it.amort;
  end loop;
  return v_count;
end;
$$;
revoke execute on function public._backfill_financing_corrections(uuid) from public, anon, authenticated;

-- Recalcula todo financiamento indexado em aberto (depois de chegar índice).
create or replace function public.refresh_indexed_financings()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  f record;
  v_count integer := 0;
begin
  for f in select pf.payable_id from public.payable_financing pf
           join public.payables pb on pb.id = pf.payable_id
           where pf.indexer <> 'none' and pb.closed_at is null
  loop
    perform public._backfill_financing_corrections(f.payable_id);
    perform public._regenerate_financing(f.payable_id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke execute on function public.refresh_indexed_financings() from public, anon, authenticated;

-- ─── Resumo anual: saldo em 31/12 com correção + correção do ano ──────────
create or replace function public.get_payable_annual_summary(p_payable_id uuid, p_year integer)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  pb public.payables;
  f public.payable_financing;
  v_from date := make_date(p_year, 1, 1);
  v_to date := make_date(p_year, 12, 31);
  r record;
  v_extra numeric;
  v_balance numeric;
begin
  select * into pb from public.payables where id = p_payable_id;
  if pb.id is null or not public.is_workspace_member(pb.workspace_id) then
    raise exception 'Access denied';
  end if;
  select * into f from public.payable_financing where payable_id = pb.id;

  select coalesce(sum(pp.amount), 0) as principal,
         coalesce(sum(pp.amortization), 0) as amortization,
         coalesce(sum(pp.interest), 0) as interest,
         coalesce(sum(pp.insurance), 0) as insurance,
         coalesce(sum(pp.admin_fee), 0) as admin_fee,
         coalesce(sum(pp.fine_amount), 0) as fine,
         coalesce(sum(pp.interest_amount), 0) as late_interest,
         count(*) as payments
    into r
    from public.payable_payments pp
    join public.payable_items i on i.id = pp.payable_item_id
    where i.payable_id = pb.id and pp.paid_at between v_from and v_to;

  select coalesce(sum(amount), 0) into v_extra from public.payable_amortizations
    where payable_id = pb.id and date between v_from and v_to;

  if f.payable_id is not null then
    -- Só dá pra saber o saldo em 31/12 a partir da data de referência.
    if v_to >= f.reference_date then
      v_balance := greatest(0, round(f.reference_balance
        + coalesce((select sum(coalesce(i.correction, 0)) from public.payable_items i
                    where i.payable_id = pb.id and i.due_date > f.reference_date
                      and exists (select 1 from public.payable_payments pp where pp.payable_item_id = i.id and pp.paid_at <= v_to)), 0)
        - coalesce((select sum(coalesce(pp.amortization, 0)) from public.payable_payments pp
                    join public.payable_items i on i.id = pp.payable_item_id
                    where i.payable_id = pb.id and i.due_date > f.reference_date and pp.paid_at <= v_to), 0)
        - coalesce((select sum(a.amount) from public.payable_amortizations a
                    where a.payable_id = pb.id and a.date >= f.reference_date and a.date <= v_to), 0), 2));
    end if;
  else
    v_balance := greatest(0, round(
      coalesce((select sum(amount) from public.payable_items where payable_id = pb.id), 0)
      - coalesce((select sum(pp.amount) from public.payable_payments pp join public.payable_items i on i.id = pp.payable_item_id
                  where i.payable_id = pb.id and pp.paid_at <= v_to), 0), 2));
  end if;

  return jsonb_build_object(
    'year', p_year,
    'payments', r.payments,
    'amortization', r.amortization,
    'interest', r.interest,
    'insurance', r.insurance,
    'admin_fee', r.admin_fee,
    'late_fine', r.fine,
    'late_interest', r.late_interest,
    'extra_amortization', v_extra,
    'correction', coalesce((select sum(coalesce(i.correction, 0)) from public.payable_items i
      where i.payable_id = pb.id and exists (select 1 from public.payable_payments pp where pp.payable_item_id = i.id and pp.paid_at between v_from and v_to)), 0),
    'total_paid', round(r.principal + r.fine + r.late_interest + v_extra, 2),
    'balance_end', v_balance
  );
end;
$$;

-- ─── Agendamento ────────────────────────────────────────────────────────────
do $$
begin
  if exists (select 1 from cron.job where jobname = 'index-rates-request') then
    perform cron.unschedule('index-rates-request');
  end if;
  if exists (select 1 from cron.job where jobname = 'index-rates-process') then
    perform cron.unschedule('index-rates-process');
  end if;
  -- 12:00 UTC = 09:00 de Brasília (BCB publica a TR do dia de manhã).
  perform cron.schedule('index-rates-request', '0 12 * * *', 'select public.request_index_rates()');
  perform cron.schedule('index-rates-process', '*/10 * * * *', 'select public.process_index_rates()');
end $$;

-- Primeira carga já na aplicação da migration (processada no próximo ciclo).
select public.request_index_rates();

