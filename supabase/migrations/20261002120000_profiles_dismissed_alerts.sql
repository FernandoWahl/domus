-- Avisos que o usuário dispensou na tela ("até amanhã"), guardados no perfil
-- para valerem em todos os dispositivos. Mapa chave -> dia (YYYY-MM-DD), ex.:
-- {"cashflow_negative:<workspace_id>": "2026-10-02"}. A chave inclui a casa
-- porque o mesmo usuário pode ter várias e cada uma tem o seu alerta.
alter table "public"."profiles" add column "dismissed_alerts" jsonb not null default '{}'::jsonb;

-- Grava uma dispensa sem sobrescrever as outras chaves (merge atômico no
-- servidor, em vez de ler o mapa inteiro no cliente e devolvê-lo). Security
-- invoker: a política "editar seu próprio perfil" já limita à linha do usuário.
create or replace function "public"."dismiss_profile_alert"(p_key text, p_day date)
returns void
language sql
set search_path to 'public'
as $$
  update public.profiles
     set dismissed_alerts = dismissed_alerts || jsonb_build_object(p_key, to_char(p_day, 'YYYY-MM-DD'))
   where id = (select auth.uid());
$$;

revoke all on function public.dismiss_profile_alert(text, date) from public, anon;
grant execute on function public.dismiss_profile_alert(text, date) to authenticated;
