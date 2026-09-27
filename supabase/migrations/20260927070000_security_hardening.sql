-- Endurecimento de segurança apontado pelo linter do Supabase (27/09/2026).
--
-- 1. Funções SECURITY DEFINER chamáveis sem login (anon) — 34 funções.
--    Por padrão o Postgres dá EXECUTE a PUBLIC (e o Supabase ainda dá a anon
--    explicitamente), então toda função nova nascia aberta. Três grupos:
--
--    A. Só edge functions (service_role) chamam e a função NÃO confere se
--       quem chama é membro do workspace — qualquer usuário logado lia
--       lançamentos (get/count_transactions_without_tags) ou mudava o total
--       de fatura (increment_invoice_total) de outro workspace. Fecha pra
--       anon E authenticated; fica só service_role.
--    B. Funções de trigger: ninguém chama pela API. O Postgres só confere
--       EXECUTE ao criar o trigger, não a cada disparo — os triggers
--       continuam funcionando.
--    C. O resto: o app chama logado e a função confere membro do workspace.
--       Sai anon/PUBLIC, fica authenticated + service_role.
--
--    Por nome/categoria (não por assinatura fixa) pra valer igual em local
--    e produção mesmo se alguma assinatura divergir.
--
-- 2. (Sem mudança de default privileges: o Postgres dá EXECUTE a PUBLIC num
--    default global, que um "alter default privileges ... in schema public"
--    não anula — e revogar o global afetaria funções de extensões futuras.
--    Toda função SECURITY DEFINER nova precisa do revoke explícito na
--    própria migration, como em 20260927060000.)
--
-- 3. search_path fixo nas 10 funções utilitárias que não tinham.
--
-- 4. pg_net registrada no schema extensions em vez de public. Os objetos da
--    extensão ficam no schema net (net.http_post etc.) nos dois casos — os
--    triggers/cron que chamam net.http_post não mudam. Não suporta
--    ALTER EXTENSION ... SET SCHEMA: precisa drop + create. Requisições
--    ainda na fila no instante da migration se perdem (fila é efêmera).
--
-- 5. monthly_category_spending (materialized view) fora da API: o app lê
--    via RPC get_monthly_category_spending (SECURITY DEFINER, confere membro).

-- ---------------------------------------------------------------------------
-- 1A. Só service_role
-- ---------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('increment_invoice_total', 'get_transactions_without_tags', 'count_transactions_without_tags')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 1B. Funções de trigger SECURITY DEFINER
-- ---------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prosecdef
      and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 1C. Demais SECURITY DEFINER ainda abertas pra anon
-- ---------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prosecdef
      and p.prorettype <> 'trigger'::regtype
      and has_function_privilege('anon', p.oid, 'EXECUTE')
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 3. search_path fixo
-- ---------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in (
        'budget_period_start', 'budget_period_end', 'local_today', 'format_brl',
        'recurrence_occurrence_date', 'calendar_occurrence_day', 'calendar_first_index',
        'calendar_money', 'easter_sunday', 'parse_last_4_digits'
      )
  loop
    execute format('alter function %s set search_path to ''public''', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 4. pg_net em extensions (só se ainda estiver em public)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_net' and extnamespace = 'public'::regnamespace) then
    drop extension pg_net;
    create extension pg_net with schema extensions;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Materialized view fora da API
-- ---------------------------------------------------------------------------
revoke select on public.monthly_category_spending from public, anon, authenticated;
grant select on public.monthly_category_spending to service_role;
