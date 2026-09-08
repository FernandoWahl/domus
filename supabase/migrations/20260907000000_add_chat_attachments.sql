-- Anexo no chat do Cato — por enquanto só upload/exibição (o modelo NÃO
-- recebe o conteúdo do arquivo, decisão explícita de escopo pra depois).
-- Bucket dedicado (não reaproveita "receipts", que é semântica de
-- comprovante de transação) com o mesmo padrão de RLS por pasta=workspace_id
-- já corrigido em 20260905020000_fix_receipts_storage_rls.sql.

alter table "public"."chat_messages"
  add column "attachment_url" text,
  add column "attachment_name" text;

insert into storage.buckets (id, name, public)
values ('chat-attachments', 'chat-attachments', false)
on conflict (id) do nothing;

create policy "Members can upload chat attachments in their workspace" on storage.objects
for insert with check (
    bucket_id = 'chat-attachments'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
);

create policy "Members can view chat attachments in their workspace" on storage.objects
for select using (
    bucket_id = 'chat-attachments'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
);

create policy "Members can delete chat attachments in their workspace" on storage.objects
for delete using (
    bucket_id = 'chat-attachments'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
);
