-- Dados bancários e chaves Pix das contas: pra consultar depois ("qual a
-- agência do C6?", "me passa a chave Pix da conta do Mercado Pago") na tela
-- de Contas e pelo Cato/MCP (get_account_bank_details).
--
-- Tabelas próprias (1:1 e 1:N) em vez de colunas em accounts: não mexe no
-- upsert_account nem nas dezenas de selects de accounts, e o dado sensível
-- (documento do titular) só sai quando alguém pede.
--
-- Não é credencial (não tem senha, token nem cartão): é o que você passaria
-- pra alguém te pagar. Ler: membro do espaço. Gravar: quem mexe em finanças.

create table public.account_bank_details (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  bank_code text check (bank_code is null or bank_code ~ '^[0-9]{3}$'),
  bank_name text check (bank_name is null or length(bank_name) <= 80),
  branch text check (branch is null or branch ~ '^[0-9]{1,5}(-[0-9xX])?$'),
  account_number text check (account_number is null or account_number ~ '^[0-9]{1,20}(-[0-9xX])?$'),
  account_kind text check (account_kind is null or account_kind in ('checking', 'savings', 'payment', 'salary')),
  holder_name text check (holder_name is null or length(holder_name) <= 120),
  -- Só dígitos: CPF (11) ou CNPJ (14).
  holder_document text check (holder_document is null or holder_document ~ '^([0-9]{11}|[0-9]{14})$'),
  notes text check (notes is null or length(notes) <= 500),
  updated_at timestamptz not null default now()
);

create index account_bank_details_workspace_idx on public.account_bank_details (workspace_id);

create table public.account_pix_keys (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  key_type text not null check (key_type in ('cpf', 'cnpj', 'email', 'phone', 'random')),
  -- Normalizado pelo front: CPF/CNPJ só dígitos, e-mail minúsculo, telefone
  -- +55DDDNÚMERO, aleatória UUID minúsculo.
  key_value text not null check (
    (key_type = 'cpf' and key_value ~ '^[0-9]{11}$') or
    (key_type = 'cnpj' and key_value ~ '^[0-9]{14}$') or
    (key_type = 'email' and key_value ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(key_value) <= 77) or
    (key_type = 'phone' and key_value ~ '^\+55[0-9]{10,11}$') or
    (key_type = 'random' and key_value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
  ),
  label text check (label is null or length(label) <= 60),
  created_at timestamptz not null default now(),
  constraint account_pix_keys_unique unique (account_id, key_type, key_value)
);

create index account_pix_keys_account_idx on public.account_pix_keys (account_id);
create index account_pix_keys_workspace_idx on public.account_pix_keys (workspace_id);

-- workspace_id sempre o da conta (sem isso dava pra pendurar dado na conta
-- de outra família passando o id dela).
create or replace function public.account_bank_data_check_workspace()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ws uuid;
begin
  select workspace_id into v_ws from public.accounts where id = new.account_id;
  if v_ws is null or v_ws <> new.workspace_id then
    raise exception 'Conta não pertence a este espaço';
  end if;
  return new;
end;
$$;

revoke all on function public.account_bank_data_check_workspace() from public, anon, authenticated;

create trigger account_bank_details_check_workspace
  before insert or update on public.account_bank_details
  for each row execute function public.account_bank_data_check_workspace();

create trigger account_pix_keys_check_workspace
  before insert or update on public.account_pix_keys
  for each row execute function public.account_bank_data_check_workspace();

create or replace function public.account_bank_details_touch()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger account_bank_details_touch
  before update on public.account_bank_details
  for each row execute function public.account_bank_details_touch();

alter table public.account_bank_details enable row level security;
alter table public.account_pix_keys enable row level security;

create policy account_bank_details_member_read on public.account_bank_details
  for select using (public.is_workspace_member(workspace_id));
create policy account_bank_details_finance_insert on public.account_bank_details
  for insert with check (public.can_write_finance(workspace_id));
create policy account_bank_details_finance_update on public.account_bank_details
  for update using (public.can_write_finance(workspace_id)) with check (public.can_write_finance(workspace_id));
create policy account_bank_details_finance_delete on public.account_bank_details
  for delete using (public.can_write_finance(workspace_id));

create policy account_pix_keys_member_read on public.account_pix_keys
  for select using (public.is_workspace_member(workspace_id));
create policy account_pix_keys_finance_insert on public.account_pix_keys
  for insert with check (public.can_write_finance(workspace_id));
create policy account_pix_keys_finance_update on public.account_pix_keys
  for update using (public.can_write_finance(workspace_id)) with check (public.can_write_finance(workspace_id));
create policy account_pix_keys_finance_delete on public.account_pix_keys
  for delete using (public.can_write_finance(workspace_id));

grant select, insert, update, delete on public.account_bank_details, public.account_pix_keys to authenticated;
