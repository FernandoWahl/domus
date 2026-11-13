-- Anexos do A pagar e do A receber (fase 1 do reembolso de saúde): nota
-- fiscal da psicóloga no A pagar, protocolo/demonstrativo do plano no A
-- receber. Vários arquivos por registro, por isso tabela e não coluna.
--
-- Bucket próprio ("finance-documents"), separado do "receipts": comprovante
-- de lançamento (e OCR do Cato) tem outra vida útil que contrato/NF de dívida.
-- Já nasce com limite de tamanho e tipos aceitos (os buckets antigos não têm).
-- Path client-side: "<workspace_id>/<payable_id | receivable_id>/<uuid>-<nome>".
--
-- Ler: qualquer membro do espaço. Gravar/apagar: quem pode mexer no
-- financeiro (can_write_finance), igual às tabelas de A pagar/receber.
--
-- Arquivo no bucket NÃO some sozinho quando a linha some (o Storage bloqueia
-- delete direto em storage.objects). Quem apaga a linha (front) remove o
-- arquivo antes, via Storage API.

-- ─── Storage ────────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'finance-documents', 'finance-documents', false, 10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
on conflict (id) do nothing;

create policy "Members can view finance documents in their workspace" on storage.objects
  for select using (
    bucket_id = 'finance-documents'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );

create policy "Finance writers can upload finance documents" on storage.objects
  for insert with check (
    bucket_id = 'finance-documents'
    and public.can_write_finance(((storage.foldername(name))[1])::uuid)
  );

create policy "Finance writers can delete finance documents" on storage.objects
  for delete using (
    bucket_id = 'finance-documents'
    and public.can_write_finance(((storage.foldername(name))[1])::uuid)
  );

-- ─── Tabela ─────────────────────────────────────────────────────────────────
create table public.finance_attachments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  payable_id uuid references public.payables(id) on delete cascade,
  -- Item (sessão/parcela) é opcional; apagar o item mantém o anexo na dívida.
  payable_item_id uuid references public.payable_items(id) on delete set null,
  receivable_id uuid references public.receivables(id) on delete cascade,
  kind text not null default 'other' check (kind in ('invoice', 'receipt', 'protocol', 'statement', 'other')),
  storage_path text not null unique,
  file_name text not null check (length(btrim(file_name)) > 0),
  mime_type text,
  size_bytes bigint check (size_bytes is null or size_bytes >= 0),
  notes text,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  -- Pertence a exatamente um dono: a dívida ou o a receber.
  constraint finance_attachments_one_owner check (num_nonnulls(payable_id, receivable_id) = 1),
  constraint finance_attachments_item_needs_payable check (payable_item_id is null or payable_id is not null),
  constraint finance_attachments_path_in_workspace check (storage_path like workspace_id::text || '/%')
);

create index finance_attachments_payable_idx on public.finance_attachments (payable_id) where payable_id is not null;
create index finance_attachments_item_idx on public.finance_attachments (payable_item_id) where payable_item_id is not null;
create index finance_attachments_receivable_idx on public.finance_attachments (receivable_id) where receivable_id is not null;
create index finance_attachments_workspace_idx on public.finance_attachments (workspace_id);

-- Dono e item precisam ser do mesmo espaço do anexo (e o item, da mesma
-- dívida) — sem isso dava pra pendurar arquivo na dívida de outra família
-- passando o id dela.
create or replace function public.finance_attachments_check_owner()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ws uuid;
  v_item_payable uuid;
begin
  -- Sem dono ou com dois: deixa o CHECK finance_attachments_one_owner recusar
  -- (o trigger BEFORE roda antes dos CHECKs).
  if num_nonnulls(new.payable_id, new.receivable_id) <> 1 then
    return new;
  end if;

  if new.payable_id is not null then
    select workspace_id into v_ws from public.payables where id = new.payable_id;
  else
    select workspace_id into v_ws from public.receivables where id = new.receivable_id;
  end if;
  if v_ws is null or v_ws <> new.workspace_id then
    raise exception 'Anexo não pertence a este espaço';
  end if;

  if new.payable_item_id is not null then
    select payable_id into v_item_payable from public.payable_items where id = new.payable_item_id;
    if v_item_payable is null or v_item_payable <> new.payable_id then
      raise exception 'Item não pertence a esta dívida';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.finance_attachments_check_owner() from public, anon, authenticated;

create trigger finance_attachments_check_owner
  before insert or update on public.finance_attachments
  for each row execute function public.finance_attachments_check_owner();

alter table public.finance_attachments enable row level security;

create policy finance_attachments_member_read on public.finance_attachments
  for select using (public.is_workspace_member(workspace_id));
create policy finance_attachments_finance_insert on public.finance_attachments
  for insert with check (public.can_write_finance(workspace_id));
create policy finance_attachments_finance_update on public.finance_attachments
  for update using (public.can_write_finance(workspace_id)) with check (public.can_write_finance(workspace_id));
create policy finance_attachments_finance_delete on public.finance_attachments
  for delete using (public.can_write_finance(workspace_id));

grant select, insert, update, delete on public.finance_attachments to authenticated;
