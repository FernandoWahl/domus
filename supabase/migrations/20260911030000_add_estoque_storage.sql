-- Módulo Estoque — fatia 3: bucket de storage pra foto do item.
-- Já nasce com o modelo correto (workspace no path, membership check via
-- is_workspace_member) — o bucket "receipts" nasceu errado (insert liberado
-- a qualquer autenticado, select só pro owner) e precisou de um fix depois
-- (20260905020000_fix_receipts_storage_rls.sql); não repete o erro aqui.
-- Path client-side: "<workspace_id>/<item_id>/<filename>".
insert into storage.buckets (id, name, public)
values ('estoque-items', 'estoque-items', false)
on conflict (id) do nothing;

create policy "Members can upload estoque item photos in their workspace" on storage.objects
  for insert with check (
    bucket_id = 'estoque-items'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );

create policy "Members can view estoque item photos in their workspace" on storage.objects
  for select using (
    bucket_id = 'estoque-items'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );

create policy "Members can delete estoque item photos in their workspace" on storage.objects
  for delete using (
    bucket_id = 'estoque-items'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );
