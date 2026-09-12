-- Encaminha toda notificação nova (fatura, orçamento, assinatura, estoque
-- etc — mesma tabela public.notifications já usada pelo sino do app) pro(s)
-- chat_id do Telegram vinculado ao workspace, via trigger + edge function
-- nova (telegram-notify). Mesmo padrão de segurança/arquitetura de
-- trigger_embed_data() (20260909010000_fix_embed_pipeline.sql): segredo e
-- URL da function ficam no Supabase Vault (nunca em texto puro em
-- migration), configurados à parte, fora de migration:
--   select vault.create_secret('<valor-do-TELEGRAM_NOTIFY_WEBHOOK_SECRET>', 'telegram_notify_webhook_secret');
--   select vault.create_secret('<url-da-function-telegram-notify>', 'telegram_notify_url');

alter table "public"."channel_links" add column "notify_enabled" boolean not null default true;

create or replace function public.trigger_notify_telegram() returns trigger
  language plpgsql
  security definer
  set search_path to 'public'
as $$
declare
  v_secret text;
  v_url text;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'telegram_notify_webhook_secret';
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'telegram_notify_url';

  -- Sem secret/URL configurados (ambiente local, ou antes do setup manual em
  -- produção), não derruba o insert da notificação — só não encaminha.
  if v_secret is null or v_url is null then
    return new;
  end if;

  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || v_secret,
      'Content-Type', 'application/json'
    ),
    body := jsonb_build_object('type', tg_op, 'table', tg_table_name, 'record', row_to_json(new))
  );

  return new;
end;
$$;

drop trigger if exists notify_telegram_on_notification on public.notifications;
create trigger notify_telegram_on_notification
  after insert on public.notifications
  for each row execute function public.trigger_notify_telegram();
