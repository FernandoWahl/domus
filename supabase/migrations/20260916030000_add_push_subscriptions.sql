-- Web Push (PWA) — guarda a subscription (endpoint + chaves) que o browser
-- devolve depois de `pushManager.subscribe()`. Uma linha por device/browser
-- (mesmo usuário pode ter várias — celular, desktop etc); endpoint é único
-- porque é ele mesmo que identifica o par device+browser junto ao push
-- service (FCM/Mozilla/etc), não o usuário.

create table "public"."push_subscriptions" (
    "id" uuid default gen_random_uuid() not null primary key,
    "user_id" uuid not null references auth.users(id) on delete cascade,
    "endpoint" text not null,
    "p256dh" text not null,
    "auth" text not null,
    "user_agent" text,
    "created_at" timestamptz not null default now(),
    unique ("endpoint")
);

alter table "public"."push_subscriptions" enable row level security;

create policy "push_subscriptions_own_access" on "public"."push_subscriptions" for all
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
