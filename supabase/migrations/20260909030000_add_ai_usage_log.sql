-- Ledger de uso de IA por workspace — alimentado pelo Usage Accounting da
-- OpenRouter (usage:{include:true} no request, custo real por chamada).
-- Base do relatório "custo desde que a chave foi cadastrada, com gráficos"
-- na tela de Configurações.

create table "public"."ai_usage_log" (
    "id" uuid primary key default gen_random_uuid(),
    "workspace_id" uuid not null references public.workspaces(id) on delete cascade,
    "source" text not null,
    "model" text,
    "prompt_tokens" integer,
    "completion_tokens" integer,
    "cost_usd" numeric(12,6) not null default 0,
    "created_at" timestamptz not null default now()
);

alter table "public"."ai_usage_log" enable row level security;
create index "ai_usage_log_workspace_created_idx" on "public"."ai_usage_log" using btree ("workspace_id", "created_at");

-- Diferente de openrouter_credentials: essa PRECISA ser lida direto pelo
-- client (pros gráficos), então tem policy de select por membership. Sem
-- policy de insert/update/delete — só service_role (dentro das edge
-- functions) grava.
create policy "Users view usage log of their workspace" on "public"."ai_usage_log" for select using (
  exists (
    select 1 from public.workspace_members
    where workspace_members.workspace_id = ai_usage_log.workspace_id
      and workspace_members.user_id = (select auth.uid())
  )
);
