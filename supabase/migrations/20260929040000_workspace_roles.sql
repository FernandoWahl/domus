-- Papéis do espaço aplicados no banco (docs/13-papeis-e-permissoes.md).
--
-- Faixas:
--   finanças  → leitura: todos os membros; escrita: owner, admin, member
--   casa      → todos (estoque, compras, agenda local) — sem mudança
--   config    → admin/owner (workspaces update já era assim)
--   owner     → Open Finance (itens/contas do Pluggy), excluir espaço,
--               transferir propriedade
-- O visualizador (viewer) passa a ser só leitura nas finanças.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.workspace_role(_workspace_id uuid) returns text
  language sql stable security definer set search_path to 'public'
as $$
  select role from public.workspace_members where workspace_id = _workspace_id and user_id = auth.uid();
$$;

create or replace function public.can_write_finance(_workspace_id uuid) returns boolean
  language sql stable security definer set search_path to 'public'
as $$
  select exists (
    select 1 from public.workspace_members
    where workspace_id = _workspace_id and user_id = auth.uid() and role in ('owner', 'admin', 'member')
  );
$$;

create or replace function public.is_workspace_admin(_workspace_id uuid) returns boolean
  language sql stable security definer set search_path to 'public'
as $$
  select exists (
    select 1 from public.workspace_members
    where workspace_id = _workspace_id and user_id = auth.uid() and role in ('owner', 'admin')
  );
$$;

create or replace function public.is_workspace_owner(_workspace_id uuid) returns boolean
  language sql stable security definer set search_path to 'public'
as $$
  select exists (
    select 1 from public.workspace_members
    where workspace_id = _workspace_id and user_id = auth.uid() and role = 'owner'
  );
$$;

revoke all on function public.workspace_role(uuid) from public, anon;
revoke all on function public.can_write_finance(uuid) from public, anon;
revoke all on function public.is_workspace_admin(uuid) from public, anon;
revoke all on function public.is_workspace_owner(uuid) from public, anon;
grant execute on function public.workspace_role(uuid) to authenticated, service_role;
grant execute on function public.can_write_finance(uuid) to authenticated, service_role;
grant execute on function public.is_workspace_admin(uuid) to authenticated, service_role;
grant execute on function public.is_workspace_owner(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Finanças: leitura pra membros, escrita pra owner/admin/member
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
  p record;
  -- tabela → comandos de escrita permitidos (os que existiam antes)
  finance constant jsonb := jsonb_build_object(
    'accounts', '["insert","update","delete"]'::jsonb,
    'budgets', '["insert","update","delete"]'::jsonb,
    'categorization_rules', '["insert","update","delete"]'::jsonb,
    'category_overrides', '["insert","update","delete"]'::jsonb,
    'credit_cards', '["insert","update","delete"]'::jsonb,
    'goal_deposits', '["insert","update","delete"]'::jsonb,
    'goals', '["insert","update","delete"]'::jsonb,
    'invoices', '["insert","update"]'::jsonb,
    'recurrences', '["insert","update","delete"]'::jsonb,
    'subscription_candidate_dismissals', '["insert","update","delete"]'::jsonb,
    'subscriptions', '["insert","update","delete"]'::jsonb,
    'transactions', '["insert","update","delete"]'::jsonb,
    'transfers', '["insert","update","delete"]'::jsonb,
    'insights', '["update"]'::jsonb,
    'memories', '["insert","update","delete"]'::jsonb
  );
  cmd text;
begin
  for t in select jsonb_object_keys(finance) loop
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('create policy %I on public.%I for select using (public.is_workspace_member(workspace_id))', t || '_member_read', t);
    for cmd in select jsonb_array_elements_text(finance -> t) loop
      if cmd = 'insert' then
        execute format('create policy %I on public.%I for insert with check (public.can_write_finance(workspace_id))', t || '_finance_insert', t);
      elsif cmd = 'update' then
        execute format('create policy %I on public.%I for update using (public.can_write_finance(workspace_id)) with check (public.can_write_finance(workspace_id))', t || '_finance_update', t);
      else
        execute format('create policy %I on public.%I for delete using (public.can_write_finance(workspace_id))', t || '_finance_delete', t);
      end if;
    end loop;
  end loop;
end $$;

-- Tabelas de ligação (sem workspace_id próprio)
drop policy if exists "Users manage budget_credit_cards in their workspace" on public.budget_credit_cards;
create policy budget_credit_cards_member_read on public.budget_credit_cards for select
  using (exists (select 1 from public.budgets b where b.id = budget_credit_cards.budget_id and public.is_workspace_member(b.workspace_id)));
create policy budget_credit_cards_finance_write on public.budget_credit_cards for all
  using (exists (select 1 from public.budgets b where b.id = budget_credit_cards.budget_id and public.can_write_finance(b.workspace_id)))
  with check (exists (select 1 from public.budgets b where b.id = budget_credit_cards.budget_id and public.can_write_finance(b.workspace_id)));

drop policy if exists "Users manage transaction tags" on public.transaction_tags;
create policy transaction_tags_member_read on public.transaction_tags for select
  using (exists (select 1 from public.transactions tx where tx.id = transaction_tags.transaction_id and public.is_workspace_member(tx.workspace_id)));
create policy transaction_tags_finance_write on public.transaction_tags for all
  using (exists (select 1 from public.transactions tx where tx.id = transaction_tags.transaction_id and public.can_write_finance(tx.workspace_id)))
  with check (exists (select 1 from public.transactions tx where tx.id = transaction_tags.transaction_id and public.can_write_finance(tx.workspace_id)));

-- Tags: cadastro financeiro, mas o estoque também usa (estoque_item_tags) —
-- criar tag fica livre pra todos; renomear/apagar é finanças.
drop policy if exists "Users manage tags in their workspace" on public.tags;
create policy tags_member_read on public.tags for select using (public.is_workspace_member(workspace_id));
create policy tags_member_insert on public.tags for insert with check (public.is_workspace_member(workspace_id));
create policy tags_finance_update on public.tags for update using (public.can_write_finance(workspace_id)) with check (public.can_write_finance(workspace_id));
create policy tags_finance_delete on public.tags for delete using (public.can_write_finance(workspace_id));

-- Categorias: as de estoque (seções da casa/lista de compras) são da casa.
drop policy if exists "Users can insert categories" on public.categories;
drop policy if exists "Users can update categories" on public.categories;
drop policy if exists "Users can delete categories" on public.categories;
create policy categories_write_insert on public.categories for insert with check (
  workspace_id is not null and (public.can_write_finance(workspace_id) or (type = 'estoque' and public.is_workspace_member(workspace_id))));
create policy categories_write_update on public.categories for update
  using (workspace_id is not null and (public.can_write_finance(workspace_id) or (type = 'estoque' and public.is_workspace_member(workspace_id))))
  with check (workspace_id is not null and (public.can_write_finance(workspace_id) or (type = 'estoque' and public.is_workspace_member(workspace_id))));
create policy categories_write_delete on public.categories for delete using (
  workspace_id is not null and (public.can_write_finance(workspace_id) or (type = 'estoque' and public.is_workspace_member(workspace_id))));

-- Instituições do espaço: cadastro financeiro.
drop policy if exists policy_institutions_insert on public.institutions;
drop policy if exists policy_institutions_update on public.institutions;
drop policy if exists policy_institutions_delete on public.institutions;
create policy institutions_finance_insert on public.institutions for insert
  with check (created_by = (select auth.uid()) and workspace_id is not null and public.can_write_finance(workspace_id));
create policy institutions_finance_update on public.institutions for update
  using (created_by = (select auth.uid()) and workspace_id is not null and public.can_write_finance(workspace_id));
create policy institutions_finance_delete on public.institutions for delete
  using (created_by = (select auth.uid()) and workspace_id is not null and public.can_write_finance(workspace_id));

-- ---------------------------------------------------------------------------
-- Open Finance: conectar/desconectar banco e vincular contas = proprietário
-- ---------------------------------------------------------------------------
do $$
declare p record;
begin
  for p in select policyname, tablename from pg_policies where schemaname = 'public' and tablename in ('pluggy_items', 'pluggy_accounts') loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;
create policy pluggy_items_member_read on public.pluggy_items for select using (public.is_workspace_member(workspace_id));
create policy pluggy_items_owner_insert on public.pluggy_items for insert with check (public.is_workspace_owner(workspace_id));
create policy pluggy_items_owner_update on public.pluggy_items for update using (public.is_workspace_owner(workspace_id));
create policy pluggy_items_owner_delete on public.pluggy_items for delete using (public.is_workspace_owner(workspace_id));
create policy pluggy_accounts_member_read on public.pluggy_accounts for select using (public.is_workspace_member(workspace_id));
create policy pluggy_accounts_owner_update on public.pluggy_accounts for update
  using (public.is_workspace_owner(workspace_id)) with check (public.is_workspace_owner(workspace_id));

-- ---------------------------------------------------------------------------
-- Espaço: editar = admin/owner (já era); excluir = owner (também por papel)
-- ---------------------------------------------------------------------------
drop policy if exists "Editar workspaces (Admin)" on public.workspaces;
create policy workspaces_admin_update on public.workspaces for update
  using (public.is_workspace_admin(id)) with check (public.is_workspace_admin(id));
drop policy if exists policy_workspaces_delete on public.workspaces;
create policy workspaces_owner_delete on public.workspaces for delete
  using (owner_id = (select auth.uid()) and public.is_workspace_owner(id));

-- ---------------------------------------------------------------------------
-- RPCs SECURITY DEFINER que gravam finanças: membro → can_write_finance.
-- Troca a checagem dentro do corpo atual de cada função (mantém o resto).
-- ---------------------------------------------------------------------------
do $$
declare
  f record;
  def text;
begin
  for f in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef and p.proname in (
      'apply_categorization_rules', 'force_apply_categorization_rule', 'reorder_categorization_rules',
      'bank_feed_import', 'bank_feed_link', 'bank_feed_set_status', 'bank_feed_bulk', 'refresh_bank_feed_suggestions',
      'create_benefit_credit_card', 'create_credit_card_complete', 'upsert_account'
    )
  loop
    def := pg_get_functiondef(f.oid);
    if def !~ 'is_workspace_member\(' then
      raise exception 'Função % sem checagem de membro pra trocar', f.oid::regprocedure;
    end if;
    execute replace(def, 'is_workspace_member(', 'can_write_finance(');
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Transferir a propriedade (owner → um admin; o antigo dono vira admin)
-- ---------------------------------------------------------------------------
create or replace function public.transfer_workspace_ownership(p_workspace_id uuid, p_new_owner uuid) returns void
  language plpgsql security definer set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null or not public.is_workspace_owner(p_workspace_id) then
    raise exception 'Só o proprietário pode transferir o espaço';
  end if;
  if p_new_owner = v_me then
    raise exception 'Você já é o proprietário';
  end if;
  if not exists (select 1 from public.workspace_members where workspace_id = p_workspace_id and user_id = p_new_owner and role = 'admin') then
    raise exception 'O novo proprietário precisa ser administrador do espaço';
  end if;
  update public.workspace_members set role = 'admin' where workspace_id = p_workspace_id and user_id = v_me;
  update public.workspace_members set role = 'owner' where workspace_id = p_workspace_id and user_id = p_new_owner;
  update public.workspaces set owner_id = p_new_owner where id = p_workspace_id;
end;
$$;
revoke all on function public.transfer_workspace_ownership(uuid, uuid) from public, anon;
grant execute on function public.transfer_workspace_ownership(uuid, uuid) to authenticated;
