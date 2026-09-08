create table "public"."goals" (
    "id" uuid default gen_random_uuid() not null primary key,
    "workspace_id" uuid not null references public.workspaces(id) on delete cascade,
    "name" text not null,
    "description" text,
    "color" text,
    "icon_slug" text,
    "mode" text not null default 'deposits' check (mode = any (array['account', 'deposits'])),
    "account_id" uuid references public.accounts(id) on delete set null,
    "initial_balance" numeric default 0,
    "target_amount" numeric not null,
    "motivation" text,
    "target_date" date,
    "created_at" timestamptz default now()
);

-- ledger manual de depósitos/retiradas — só usado por objetivos com
-- mode='deposits' (mode='account' calcula progresso via get_balances_for_month,
-- sem precisar de linhas aqui).
create table "public"."goal_deposits" (
    "id" uuid default gen_random_uuid() not null primary key,
    "goal_id" uuid not null references public.goals(id) on delete cascade,
    "workspace_id" uuid not null references public.workspaces(id) on delete cascade,
    "amount" numeric not null,
    "is_withdrawal" boolean not null default false,
    "date" date not null default current_date,
    "notes" text,
    "created_at" timestamptz default now()
);

alter table "public"."goals" enable row level security;
alter table "public"."goal_deposits" enable row level security;

create policy "goals_workspace_access" on "public"."goals" for all
  using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));

create policy "goal_deposits_workspace_access" on "public"."goal_deposits" for all
  using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
