// Regras puras dos anexos do A pagar / A receber (bucket "finance-documents").
// Banco: supabase/migrations/20261113190000_finance_attachments.sql — o
// bucket repete o limite de tamanho e os tipos aceitos; aqui é só pra
// avisar antes do upload, com mensagem em português.
import { trimChars } from '../../supabase/functions/_shared/text-utils.ts';

export const FINANCE_DOCUMENTS_BUCKET = 'finance-documents';
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_ACCEPTED_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
] as const;
export const ATTACHMENT_ACCEPT_ATTR = ATTACHMENT_ACCEPTED_TYPES.join(',');

export type AttachmentKind = 'invoice' | 'receipt' | 'protocol' | 'statement' | 'other';

export const ATTACHMENT_KINDS: { value: AttachmentKind; label: string }[] = [
  { value: 'invoice', label: 'Nota fiscal' },
  { value: 'receipt', label: 'Recibo / comprovante' },
  { value: 'protocol', label: 'Protocolo de reembolso' },
  { value: 'statement', label: 'Demonstrativo do plano' },
  { value: 'other', label: 'Outro' },
];

export const attachmentKindLabel = (kind: string): string =>
  ATTACHMENT_KINDS.find((k) => k.value === kind)?.label ?? 'Outro';

/** Dono do anexo: a dívida (opcionalmente um item dela) ou o a receber. */
export type AttachmentOwner =
  | { payableId: string; payableItemId?: string | null; receivableId?: never }
  | { receivableId: string; payableId?: never; payableItemId?: never };

export const ownerId = (owner: AttachmentOwner): string => (owner.payableId ?? owner.receivableId) as string;

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
};

/**
 * Tipo do arquivo pro upload: o do navegador ou, quando vem vazio (foto HEIC
 * no iPhone/Android às vezes chega sem type), deduzido pela extensão.
 */
export const resolveAttachmentMime = (file: { name: string; type: string }): string => {
  const type = (file.type || '').toLowerCase();
  if (type) return type === 'image/jpg' ? 'image/jpeg' : type;
  const ext = (file.name || '').toLowerCase().split('.').pop() ?? '';
  return MIME_BY_EXTENSION[ext] ?? '';
};

/** Erro de validação em português, ou null se o arquivo pode subir. */
export const validateAttachmentFile = (file: { name: string; size: number; type: string }): string | null => {
  if (!file.size) return 'Arquivo vazio.';
  if (file.size > ATTACHMENT_MAX_BYTES) return 'Arquivo maior que 10 MB.';
  if (!(ATTACHMENT_ACCEPTED_TYPES as readonly string[]).includes(resolveAttachmentMime(file))) {
    return 'Envie PDF ou imagem (JPG, PNG, WEBP, HEIC).';
  }
  return null;
};

/**
 * Nome seguro pro path do Storage: sem acento, sem barra e sem caractere que
 * a chave do bucket recusa; mantém a extensão e corta nomes enormes.
 */
export const sanitizeFileName = (name: string): string => {
  // Só o último segmento: "../../x.pdf" ou "C:\\pasta\\x.pdf" viram "x.pdf".
  const trimmed = ((name || '').split(/[\\/]/).pop() ?? '').trim();
  const dot = trimmed.lastIndexOf('.');
  const base = dot > 0 ? trimmed.slice(0, dot) : trimmed;
  const ext = dot > 0 ? trimmed.slice(dot + 1) : '';
  const clean = (s: string) => trimChars(s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-'), '-.');
  const safeBase = clean(base).slice(0, 80) || 'arquivo';
  const safeExt = clean(ext).toLowerCase().slice(0, 10);
  return safeExt ? `${safeBase}.${safeExt}` : safeBase;
};

/** "<workspace>/<dono>/<uuid>-<nome>" — o 1º segmento é o que a RLS do bucket checa. */
export const buildAttachmentPath = (workspaceId: string, owner: AttachmentOwner, fileName: string, uuid: string): string =>
  `${workspaceId}/${ownerId(owner)}/${uuid}-${sanitizeFileName(fileName)}`;

export const formatFileSize = (bytes: number | null | undefined): string => {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
};

export const isPdfAttachment = (mime: string | null | undefined, name: string): boolean =>
  (mime ?? '').toLowerCase() === 'application/pdf' || name.toLowerCase().endsWith('.pdf');

/** Sugere o tipo pelo lado: no A pagar, NF; no A receber, protocolo. */
export const defaultAttachmentKind = (owner: AttachmentOwner): AttachmentKind =>
  owner.receivableId ? 'protocol' : 'invoice';
