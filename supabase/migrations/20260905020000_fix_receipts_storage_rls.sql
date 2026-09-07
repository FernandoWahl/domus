-- Bucket "receipts" (criado na migration inicial) tinha RLS que não serve
-- pro modelo de workspace compartilhado: insert liberado pra qualquer
-- autenticado sem checar workspace, e select restrito só ao owner (quem fez
-- upload) — outro membro do MESMO workspace não conseguia ver um recibo
-- anexado por outra pessoa da família. Mesma classe de achado já corrigida
-- em upsert_account/create_credit_card_complete (migration 20260904160000).
--
-- Novo modelo: path do arquivo é sempre "<workspace_id>/<transaction_id>/<nome>"
-- (montado pelo client no upload) — storage.foldername(name) devolve os
-- segmentos do path; [1] é o workspace_id, checado via is_workspace_member().
drop policy "Authenticated users can upload receipts" on storage.objects;
drop policy "Users can view own receipts" on storage.objects;

create policy "Members can upload receipts in their workspace" on storage.objects
  for insert with check (
    bucket_id = 'receipts'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );

create policy "Members can view receipts in their workspace" on storage.objects
  for select using (
    bucket_id = 'receipts'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );

create policy "Members can delete receipts in their workspace" on storage.objects
  for delete using (
    bucket_id = 'receipts'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );
