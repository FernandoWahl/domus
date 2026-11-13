// Anexos do A pagar / A receber: lista, sobe, abre e apaga arquivos do bucket
// "finance-documents" e as linhas de public.finance_attachments.
// Banco: supabase/migrations/20261113190000_finance_attachments.sql.
//
// Ordem das operações pensada pra não deixar lixo:
//  - upload: sobe o arquivo e depois grava a linha; se a linha falhar, apaga
//    o arquivo recém-subido.
//  - remover: apaga a linha (é ela que a RLS confere) e depois o arquivo; se
//    o arquivo não sair, fica órfão no bucket (só loga — não aparece na tela).
import { ref, type Ref } from 'vue';
import { supabase } from '@/lib/supabase';
import {
  FINANCE_DOCUMENTS_BUCKET, buildAttachmentPath, resolveAttachmentMime, validateAttachmentFile,
  type AttachmentKind, type AttachmentOwner,
} from '@/utils/financeAttachments';

export interface FinanceAttachment {
  id: string;
  payable_id: string | null;
  payable_item_id: string | null;
  receivable_id: string | null;
  kind: AttachmentKind;
  storage_path: string;
  file_name: string;
  mime_type: string | null;
  size_bytes: number | null;
  notes: string | null;
  created_at: string;
}

const COLUMNS = 'id, payable_id, payable_item_id, receivable_id, kind, storage_path, file_name, mime_type, size_bytes, notes, created_at';
const SIGNED_URL_TTL_SECONDS = 300;

/** Erro com mensagem já pronta pra mostrar (validação do arquivo). */
export class AttachmentValidationError extends Error {}

const ownerFilter = (owner: AttachmentOwner) =>
  owner.payableId ? { column: 'payable_id', value: owner.payableId } : { column: 'receivable_id', value: owner.receivableId as string };

export async function listAttachments(owner: AttachmentOwner): Promise<FinanceAttachment[]> {
  const { column, value } = ownerFilter(owner);
  const { data, error } = await supabase
    .from('finance_attachments')
    .select(COLUMNS)
    .eq(column, value)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as FinanceAttachment[];
}

export async function uploadAttachment(params: {
  workspaceId: string;
  owner: AttachmentOwner;
  file: File;
  kind: AttachmentKind;
  notes?: string | null;
}): Promise<FinanceAttachment> {
  const { workspaceId, owner, file, kind } = params;
  const invalid = validateAttachmentFile(file);
  if (invalid) throw new AttachmentValidationError(invalid);

  const contentType = resolveAttachmentMime(file);
  const path = buildAttachmentPath(workspaceId, owner, file.name, crypto.randomUUID());
  const { error: uploadError } = await supabase.storage
    .from(FINANCE_DOCUMENTS_BUCKET)
    .upload(path, file, { contentType, upsert: false });
  if (uploadError) throw uploadError;

  const { data, error } = await supabase
    .from('finance_attachments')
    .insert({
      workspace_id: workspaceId,
      payable_id: owner.payableId ?? null,
      payable_item_id: owner.payableItemId ?? null,
      receivable_id: owner.receivableId ?? null,
      kind,
      storage_path: path,
      file_name: file.name.trim() || 'arquivo',
      mime_type: contentType || null,
      size_bytes: file.size,
      notes: params.notes?.trim() || null,
    })
    .select(COLUMNS)
    .single();
  if (error) {
    const { error: cleanupError } = await supabase.storage.from(FINANCE_DOCUMENTS_BUCKET).remove([path]);
    if (cleanupError) console.error('Anexo: arquivo órfão após falha ao gravar a linha:', path, cleanupError.message);
    throw error;
  }
  return data as FinanceAttachment;
}

export async function removeAttachment(attachment: Pick<FinanceAttachment, 'id' | 'storage_path'>): Promise<void> {
  const { error } = await supabase.from('finance_attachments').delete().eq('id', attachment.id);
  if (error) throw error;
  const { error: storageError } = await supabase.storage.from(FINANCE_DOCUMENTS_BUCKET).remove([attachment.storage_path]);
  if (storageError) console.error('Anexo: linha apagada mas o arquivo ficou no bucket:', attachment.storage_path, storageError.message);
}

export async function attachmentSignedUrl(path: string, download?: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from(FINANCE_DOCUMENTS_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS, download ? { download } : undefined);
  if (error || !data) throw error ?? new Error('URL assinada vazia');
  return data.signedUrl;
}

/** Paths dos arquivos de um dono — pegar ANTES de apagar a dívida/a receber (a cascata leva as linhas). */
export async function attachmentPathsOf(owner: AttachmentOwner): Promise<string[]> {
  const { column, value } = ownerFilter(owner);
  const { data, error } = await supabase.from('finance_attachments').select('storage_path').eq(column, value);
  if (error) throw error;
  return (data ?? []).map((r) => (r as { storage_path: string }).storage_path);
}

/** Remove arquivos cujo registro já sumiu (depois de apagar o dono). Falha só loga. */
export async function removeAttachmentFiles(paths: string[]): Promise<void> {
  if (!paths.length) return;
  const { error } = await supabase.storage.from(FINANCE_DOCUMENTS_BUCKET).remove(paths);
  if (error) console.error('Anexo: arquivos ficaram no bucket após apagar o dono:', paths.length, error.message);
}

/** Estado reativo dos anexos de um dono, pro componente de lista. */
export function useFinanceAttachments(owner: Ref<AttachmentOwner | null>) {
  const attachments = ref<FinanceAttachment[]>([]);
  const loading = ref(false);

  const load = async () => {
    if (!owner.value) {
      attachments.value = [];
      return;
    }
    loading.value = true;
    try {
      attachments.value = await listAttachments(owner.value);
    } finally {
      loading.value = false;
    }
  };

  return { attachments, loading, load };
}
