-- Instituições do seed (created_by null) continuam globais/compartilhadas.
-- Instituições custom (criadas por usuário) passam a ser visíveis só pro
-- workspace onde foram criadas, não mais pra qualquer usuário autenticado.
alter table "public"."institutions" add column "workspace_id" uuid references "public"."workspaces"("id") on delete cascade;

create index "idx_institutions_workspace_id" on "public"."institutions" using btree ("workspace_id");

drop policy "policy_institutions_select" on "public"."institutions";
drop policy "policy_institutions_insert" on "public"."institutions";

create policy "policy_institutions_select" on "public"."institutions"
    for select using (
        workspace_id is null
        or public.is_workspace_member(workspace_id)
    );

create policy "policy_institutions_insert" on "public"."institutions"
    for insert with check (
        created_by = (select auth.uid())
        and workspace_id is not null
        and public.is_workspace_member(workspace_id)
    );
