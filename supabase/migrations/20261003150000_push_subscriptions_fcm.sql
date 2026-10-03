-- Push nativo do Android (FCM): a mesma tabela passa a guardar o token do
-- aparelho. Para kind='fcm', `endpoint` é o token do FCM (único por aparelho) e
-- p256dh/auth não existem; para kind='web' continuam obrigatórios.
alter table public.push_subscriptions
  add column if not exists kind text not null default 'web';

alter table public.push_subscriptions
  alter column p256dh drop not null,
  alter column auth drop not null;

alter table public.push_subscriptions
  add constraint push_subscriptions_kind_check check (kind in ('web', 'fcm')),
  add constraint push_subscriptions_web_keys_check
    check (kind <> 'web' or (p256dh is not null and auth is not null));
