-- Limpeza do banco (análise de 29/09/2026):
-- 1. Funções sem nenhum chamador (app, edge functions, outras funções,
--    gatilhos, cron).
-- 2. mcp_tokens: auth.uid() avaliado uma vez por consulta, não por linha
--    (aviso auth_rls_initplan do Supabase).
-- 3. calendar_events: a regra de escrita era "for all" e também liberava
--    SELECT, somando-se à regra de leitura (aviso multiple_permissive_policies).
--    Vira uma regra por comando, com a mesma condição — quem pode ver/editar
--    não muda.

-- 1 ---------------------------------------------------------------------------
-- Parcelamento em conta antigo: o app usa create_installment_transaction_card.
drop function if exists public.create_installment_transaction(uuid, uuid, uuid, text, numeric, integer, date, text);
-- Substituída por is_workspace_member nas regras; ninguém chama.
drop function if exists public.get_my_workspace_ids();

-- 2 ---------------------------------------------------------------------------
drop policy if exists mcp_tokens_own_select on public.mcp_tokens;
create policy mcp_tokens_own_select on public.mcp_tokens
  for select
  using (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id));

-- 3 ---------------------------------------------------------------------------
-- Leitura: calendar_events_member_read (inalterada). Escrita: só em agenda local.
drop policy if exists calendar_events_member_write_local on public.calendar_events;

create policy calendar_events_member_insert_local on public.calendar_events
  for insert
  with check (
    public.is_workspace_member(workspace_id)
    and exists (select 1 from public.calendars c where c.id = calendar_events.calendar_id and c.source = 'local')
  );

create policy calendar_events_member_update_local on public.calendar_events
  for update
  using (
    public.is_workspace_member(workspace_id)
    and exists (select 1 from public.calendars c where c.id = calendar_events.calendar_id and c.source = 'local')
  )
  with check (
    public.is_workspace_member(workspace_id)
    and exists (select 1 from public.calendars c where c.id = calendar_events.calendar_id and c.source = 'local')
  );

create policy calendar_events_member_delete_local on public.calendar_events
  for delete
  using (
    public.is_workspace_member(workspace_id)
    and exists (select 1 from public.calendars c where c.id = calendar_events.calendar_id and c.source = 'local')
  );
