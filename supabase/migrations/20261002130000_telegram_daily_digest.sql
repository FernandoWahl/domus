-- Resumo diário do Telegram: em vez de 1 mensagem por notificação (trigger
-- notify_telegram_on_notification -> telegram-notify), a function
-- telegram-digest junta tudo que apareceu desde o último resumo, passa por IA e
-- manda UMA mensagem por chat vinculado, 1x por dia.

-- Até onde cada chat já recebeu. Começa em "agora": o histórico antigo não
-- vira um resumo gigante no primeiro dia.
alter table "public"."channel_links" add column "last_digest_at" timestamptz not null default now();

-- Fim do envio avulso. A function trigger_notify_telegram() e a telegram-notify
-- ficam no lugar (sem uso) caso se queira voltar atrás; o sino e o Web Push não
-- dependem deste trigger.
drop trigger if exists notify_telegram_on_notification on public.notifications;

-- Dispara a function telegram-digest via pg_net. Mesmo padrão e mesmos
-- segredos do trigger_notify_telegram() (Vault): o endereço da digest é o da
-- telegram-notify trocando o nome da function, então não há segredo novo a
-- cadastrar. Sem os segredos (ambiente local), não faz nada.
create or replace function public.trigger_telegram_digest() returns void
  language plpgsql
  security definer
  set search_path to 'public'
as $$
declare
  v_secret text;
  v_notify_url text;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'telegram_notify_webhook_secret';
  select decrypted_secret into v_notify_url from vault.decrypted_secrets where name = 'telegram_notify_url';

  if v_secret is null or v_notify_url is null then
    return;
  end if;
  if position('telegram-notify' in v_notify_url) = 0 then
    raise warning 'telegram_notify_url não termina em telegram-notify; resumo diário não enviado';
    return;
  end if;

  perform net.http_post(
    url := replace(v_notify_url, 'telegram-notify', 'telegram-digest'),
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || v_secret,
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb
  );
end;
$$;
revoke execute on function public.trigger_telegram_digest() from public, anon, authenticated;

-- 11:15 UTC = 08:15 de Brasília: depois de generate-notifications (06:10),
-- generate-cashflow-alerts (06:20) e generate-review-alerts (11:00), pra o
-- resumo já pegar tudo do dia.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'telegram-daily-digest') then
    perform cron.unschedule('telegram-daily-digest');
  end if;
  perform cron.schedule('telegram-daily-digest', '15 11 * * *', 'select public.trigger_telegram_digest()');
end;
$$;
