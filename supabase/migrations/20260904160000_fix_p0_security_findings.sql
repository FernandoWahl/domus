-- Fix P0 completo (ver tests/PLANO_RLS_SEGURANCA.md): fecha as vulnerabilidades
-- da mesma classe (SECURITY DEFINER sem checar membership, RLS sem validar FK
-- cross-table, catálogo global sem dono, perfil público sem escopo).

-- 1) profiles: SELECT era `using (true)` — qualquer autenticado lia nome/e-mail
--    de QUALQUER usuário, mesmo sem compartilhar workspace algum. Restringe a
--    "próprio perfil OU compartilha pelo menos 1 workspace com o dono do perfil"
--    (mantém telas que mostram nome de membros do mesmo workspace funcionando).
--
--    A checagem de overlap PRECISA ser feita numa função SECURITY DEFINER —
--    workspace_members tem RLS (workspace_members_select: só enxerga a PRÓPRIA
--    linha, exceto service_role). Um EXISTS inline dentro da policy de profiles
--    rodaria como o usuário chamador e teria sua PRÓPRIA subquery filtrada pela
--    RLS de workspace_members, escondendo a linha do OUTRO usuário e sempre
--    retornando falso — mesmo bug de "RLS referenciando tabela com RLS" que
--    is_workspace_member/is_member_of já existem pra evitar.
create or replace function "public"."shares_workspace_with"("_other_user_id" uuid) returns boolean
    language sql security definer stable
    set search_path to 'public'
    as $$
  select exists (
    select 1
    from public.workspace_members wm_self
    join public.workspace_members wm_other on wm_other.workspace_id = wm_self.workspace_id
    where wm_self.user_id = auth.uid()
      and wm_other.user_id = _other_user_id
  );
$$;

drop policy "Perfis são públicos para leitura" on "public"."profiles";

create policy "Perfis visíveis para quem compartilha workspace" on "public"."profiles"
    for select using (
        id = (select auth.uid())
        or public.shares_workspace_with(profiles.id)
    );

-- 2) upsert_account: SECURITY DEFINER sem checar is_workspace_member — usuário
--    A criava conta DENTRO do workspace de B só passando o p_workspace_id dele.
--    Achado extra ao corrigir: o branch de UPDATE (`where id = p_id`) também não
--    validava que a conta pertence ao p_workspace_id declarado — um p_id de
--    OUTRO workspace seria editado mesmo com p_workspace_id sendo o do próprio
--    atacante (bypass adicional independente do check de membership).
create or replace function "public"."upsert_account"(
    "p_id" uuid,
    "p_name" text,
    "p_type" text,
    "p_initial_balance" numeric,
    "p_overdraft_limit" numeric,
    "p_is_default" boolean,
    "p_exclude_from_totals" boolean,
    "p_institution_id" uuid,
    "p_additional_info" text,
    "p_workspace_id" uuid
) returns uuid
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
    v_account_id uuid;
    v_tx_id uuid;
    v_tx_type text;
    v_current_tx_id uuid;
begin
    if not public.is_workspace_member(p_workspace_id) then
        raise exception 'Access denied';
    end if;

    if p_id is null then
        insert into accounts (
            workspace_id, name, type, overdraft_limit, is_default, exclude_from_totals, institution_id, additional_info, created_by
        ) values (
            p_workspace_id, p_name, p_type, p_overdraft_limit, p_is_default, p_exclude_from_totals, p_institution_id, p_additional_info, auth.uid()
        ) returning id into v_account_id;
    else
        update accounts set
            name = p_name,
            type = p_type,
            overdraft_limit = p_overdraft_limit,
            is_default = p_is_default,
            exclude_from_totals = p_exclude_from_totals,
            institution_id = p_institution_id,
            additional_info = p_additional_info
        where id = p_id
          and workspace_id = p_workspace_id
        returning id into v_account_id;

        if v_account_id is null then
            raise exception 'Access denied';
        end if;
    end if;

    if p_initial_balance >= 0 then
        v_tx_type := 'income';
    else
        v_tx_type := 'expense';
    end if;

    select initial_balance_transaction_id into v_current_tx_id from accounts where id = v_account_id;

    if v_current_tx_id is not null then
        update transactions set
            amount = abs(p_initial_balance),
            type = v_tx_type,
            merchant_name = 'Saldo Inicial'
        where id = v_current_tx_id;
    else
        insert into transactions (
            workspace_id, account_id, amount, type, date, merchant_name, category_id
        ) values (
            p_workspace_id, v_account_id, abs(p_initial_balance), v_tx_type,
            (select created_at from accounts where id = v_account_id),
            'Saldo Inicial', null
        ) returning id into v_tx_id;

        update accounts set initial_balance_transaction_id = v_tx_id where id = v_account_id;
    end if;

    return v_account_id;
end;
$$;

-- 3) create_credit_card_complete: mesma classe, sem check de membership.
create or replace function "public"."create_credit_card_complete"(
    "p_name" text,
    "p_workspace_id" uuid,
    "p_institution_id" uuid,
    "p_limit_amount" numeric,
    "p_closing_day" integer,
    "p_due_day" integer,
    "p_default_payment_account_id" uuid,
    "p_color" text,
    "p_brand" text,
    "p_initial_balance" numeric,
    "p_adjust_due_date_to_business_day" boolean,
    "p_is_closing_date_dynamic" boolean,
    "p_closing_days_buffer" integer,
    "p_is_main" boolean,
    "p_last_4_digits" text
) returns json
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
  v_card_id uuid;
  v_invoice_id uuid;
  v_today date := current_date;
begin
  if not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  insert into public.credit_cards (
    workspace_id, name, institution_id, limit_amount, closing_day, due_day,
    default_payment_account_id, color, brand,
    adjust_due_date_to_business_day, is_closing_date_dynamic, closing_days_buffer,
    is_main, last_4_digits
  ) values (
    p_workspace_id, p_name, p_institution_id, p_limit_amount, p_closing_day, p_due_day,
    p_default_payment_account_id, p_color, p_brand,
    p_adjust_due_date_to_business_day, p_is_closing_date_dynamic, p_closing_days_buffer,
    p_is_main, p_last_4_digits
  )
  returning id into v_card_id;

  v_invoice_id := public.get_or_create_invoice_for_card(v_card_id, v_today);

  if p_initial_balance > 0 then
    insert into public.transactions (
      workspace_id, merchant_name, amount, date, type, invoice_id, credit_card_id, category_id
    ) values (
      p_workspace_id, 'Saldo Inicial da Fatura', p_initial_balance, v_today, 'expense', v_invoice_id, v_card_id, null
    );

    update public.invoices
    set total_amount = total_amount + p_initial_balance
    where id = v_invoice_id;
  end if;

  return json_build_object('id', v_card_id, 'invoice_id', v_invoice_id);
end;
$$;

-- 4) get_balance_before_date: mesma classe, sem check de membership. Único
--    caller é Statement.vue (sessão normal do usuário) — sem risco de quebrar
--    algo rodando via service_role.
create or replace function "public"."get_balance_before_date"("p_workspace_id" uuid, "p_date" timestamptz, "p_account_id" uuid default null) returns numeric
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
  v_balance numeric;
begin
  if not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  select coalesce(sum(
    case
      when type = 'expense' then -abs(amount)
      else amount
    end
  ), 0)
  into v_balance
  from transactions
  where workspace_id = p_workspace_id
    and date < p_date
    and (p_account_id is null or account_id = p_account_id);

  return v_balance;
end;
$$;

-- 5) transactions INSERT: só checava que workspace_id é do usuário — não
--    validava que account_id/credit_card_id/category_id pertencem a esse MESMO
--    workspace. Usuário A conseguia gravar transação com account_id de outro
--    workspace usando o próprio workspace_id válido.
drop policy "Users can insert transactions in their workspaces" on "public"."transactions";

create policy "Users can insert transactions in their workspaces" on "public"."transactions"
    for insert with check (
        workspace_id in (select workspace_members.workspace_id from public.workspace_members where workspace_members.user_id = (select auth.uid()))
        and (account_id is null or exists (
            select 1 from public.accounts a where a.id = transactions.account_id and a.workspace_id = transactions.workspace_id
        ))
        and (credit_card_id is null or exists (
            select 1 from public.credit_cards cc where cc.id = transactions.credit_card_id and cc.workspace_id = transactions.workspace_id
        ))
        and (category_id is null or exists (
            select 1 from public.categories c where c.id = transactions.category_id
              and (c.workspace_id = transactions.workspace_id or c.workspace_id is null)
        ))
    );

-- 6) institutions: catálogo 100% global (sem workspace_id — cada instituição é
--    compartilhada por todos). Policy antiga só exigia "autenticado" pra
--    INSERT/UPDATE/DELETE — qualquer usuário vandalizava/apagava QUALQUER
--    instituição, incluindo as do seed original (Itaú, Nubank etc). Adiciona
--    dono (created_by): quem cria uma instituição custom só pode editar/apagar
--    a própria; instituições do seed (created_by NULL) ficam congeladas — não
--    editáveis por ninguém via client. Leitura continua livre (catálogo
--    compartilhado de propósito).
alter table "public"."institutions" add column "created_by" uuid references auth.users(id) on delete set null;

drop policy "policy_institutions_insert" on "public"."institutions";
drop policy "policy_institutions_update" on "public"."institutions";
drop policy "policy_institutions_delete" on "public"."institutions";

create policy "policy_institutions_insert" on "public"."institutions"
    for insert with check ((select auth.role()) = 'authenticated' and created_by = (select auth.uid()));

create policy "policy_institutions_update" on "public"."institutions"
    for update using (created_by = (select auth.uid()));

create policy "policy_institutions_delete" on "public"."institutions"
    for delete using (created_by = (select auth.uid()));
