-- Notificações do celular (Android) viram lançamentos pendentes.
--
-- O app Android lê as notificações do aparelho (NotificationListenerService) e
-- manda o texto de quem tiver valor em R$ para a edge function
-- bank-notification-intake, que interpreta (regras + IA), grava aqui como
-- 'pending' com a hora em que a notificação chegou (posted_at) e sugere
-- conta/cartão. A pessoa decide em Lançamentos › A conferir; nada vira
-- lançamento sozinho.
--
-- - ingest_devices: um token por aparelho (só o hash fica no banco). Autentica a
--   edge function sem depender do JWT do usuário.
-- - bank_notifications: uma linha por notificação aproveitada. Texto cru é dado
--   sensível: some 90 dias depois da decisão.
-- - blocked_notification_apps: apps que a pessoa mandou ignorar.

-- ─── Aparelhos ───────────────────────────────────────────────────────────────

create table public.ingest_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  token_hash text not null unique,
  label text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at timestamptz
);
create index idx_ingest_devices_user on public.ingest_devices (user_id);

alter table public.ingest_devices enable row level security;
create policy "ingest_devices_own_select" on public.ingest_devices for select
  using (user_id = (select auth.uid()));
create policy "ingest_devices_own_insert" on public.ingest_devices for insert
  with check (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id));
create policy "ingest_devices_own_update" on public.ingest_devices for update
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id));
create policy "ingest_devices_own_delete" on public.ingest_devices for delete
  using (user_id = (select auth.uid()));
revoke all on public.ingest_devices from public, anon, authenticated;
grant select, delete on public.ingest_devices to authenticated;
grant insert (user_id, workspace_id, token_hash, label) on public.ingest_devices to authenticated;
grant update (workspace_id, revoked_at) on public.ingest_devices to authenticated;
grant all on public.ingest_devices to service_role;

-- ─── Notificações pendentes ──────────────────────────────────────────────────

create table public.bank_notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid references public.ingest_devices(id) on delete set null,
  package_name text not null,
  app_label text,
  raw_title text,
  raw_text text,
  amount numeric(14,2) not null check (amount > 0),
  direction text check (direction in ('in', 'out')),
  kind text check (kind in ('card_purchase', 'pix_in', 'pix_out', 'boleto', 'other')),
  merchant text,
  card_last4 text,
  -- Hora em que a notificação chegou ao aparelho: base das datas do lançamento.
  posted_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'imported', 'ignored')),
  transaction_id uuid references public.transactions(id) on delete set null,
  suggested_account_id uuid references public.accounts(id) on delete set null,
  suggested_credit_card_id uuid references public.credit_cards(id) on delete set null,
  parsed_by text not null default 'rules' check (parsed_by in ('rules', 'ai')),
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (user_id, dedupe_key)
);
create index idx_bank_notifications_workspace_status
  on public.bank_notifications (workspace_id, status, posted_at desc);
create index idx_bank_notifications_device_created
  on public.bank_notifications (device_id, created_at desc);

-- Conta/cartão sugeridos só do mesmo espaço (o service_role grava, mas o
-- vínculo também pode ser editado pela pessoa no futuro).
create or replace function public.validate_bank_notification_links()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if NEW.suggested_account_id is not null and not exists (
    select 1 from accounts a where a.id = NEW.suggested_account_id and a.workspace_id = NEW.workspace_id
  ) then
    raise exception 'Conta não encontrada neste espaço';
  end if;
  if NEW.suggested_credit_card_id is not null and not exists (
    select 1 from credit_cards c where c.id = NEW.suggested_credit_card_id and c.workspace_id = NEW.workspace_id
  ) then
    raise exception 'Cartão não encontrado neste espaço';
  end if;
  return NEW;
end;
$$;

create trigger trg_validate_bank_notification_links
  before insert or update of suggested_account_id, suggested_credit_card_id, workspace_id on public.bank_notifications
  for each row execute function public.validate_bank_notification_links();

alter table public.bank_notifications enable row level security;
create policy "bank_notifications_member_select" on public.bank_notifications for select
  using (public.is_workspace_member(workspace_id));
create policy "bank_notifications_member_update" on public.bank_notifications for update
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
revoke all on public.bank_notifications from public, anon, authenticated;
grant select on public.bank_notifications to authenticated;
-- A pessoa só decide (status/lançamento criado); o conteúdo vem do servidor.
grant update (status, transaction_id, decided_at) on public.bank_notifications to authenticated;
grant all on public.bank_notifications to service_role;

-- ─── Apps ignorados ──────────────────────────────────────────────────────────

create table public.blocked_notification_apps (
  user_id uuid not null references auth.users(id) on delete cascade,
  package_name text not null,
  app_label text,
  created_at timestamptz not null default now(),
  primary key (user_id, package_name)
);

alter table public.blocked_notification_apps enable row level security;
create policy "blocked_notification_apps_own" on public.blocked_notification_apps for all
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.blocked_notification_apps from public, anon, authenticated;
grant select, insert, delete on public.blocked_notification_apps to authenticated;
grant all on public.blocked_notification_apps to service_role;

-- ─── Expurgo ─────────────────────────────────────────────────────────────────

-- Texto cru de notificação é sensível: o que já foi decidido some em 90 dias.
select cron.schedule(
  'bank-notifications-purge',
  '30 6 * * *',
  $$delete from public.bank_notifications where status <> 'pending' and decided_at < now() - interval '90 days'$$
);
