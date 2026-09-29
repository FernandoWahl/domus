// Utilitários do PWA usados pelo app (o service worker é src/sw.ts). Os
// nomes de cache abaixo precisam bater com os de lá.

const SHARE_CACHE = 'domus-share';
const SHARE_FILE_KEY = '/share-target/file';
const SHARE_TEXT_KEY = '/share-target/text';

// Caches com dados da pessoa logada — apagados ao sair da conta.
export const PRIVATE_CACHES = ['domus-supabase', SHARE_CACHE];

export async function clearPrivateCaches(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    await Promise.all(PRIVATE_CACHES.map((name) => caches.delete(name)));
  } catch (err) {
    console.error('Não consegui limpar o cache do aparelho:', err);
  }
}

export interface SharedPayload {
  file: File | null;
  text: string;
}

// Lê (e apaga) o que chegou pelo "Compartilhar → Domus" do Android.
export async function takeSharedPayload(): Promise<SharedPayload | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(SHARE_CACHE);
    const [fileRes, textRes] = await Promise.all([cache.match(SHARE_FILE_KEY), cache.match(SHARE_TEXT_KEY)]);
    if (!fileRes && !textRes) return null;

    let file: File | null = null;
    if (fileRes) {
      const blob = await fileRes.blob();
      const type = blob.type || fileRes.headers.get('Content-Type') || '';
      const name = withExtension(decodeURIComponent(fileRes.headers.get('X-File-Name') || 'compartilhado'), type);
      file = new File([blob], name, { type });
    }
    const text = textRes ? (await textRes.text()).trim() : '';
    await Promise.all([cache.delete(SHARE_FILE_KEY), cache.delete(SHARE_TEXT_KEY)]);
    return { file, text };
  } catch (err) {
    console.error('Não consegui ler o conteúdo compartilhado:', err);
    return null;
  }
}

// O chat decide se manda o anexo pro modelo pela extensão do nome
// (getAttachmentKind em supabase/functions/chat) — arquivo compartilhado às
// vezes chega sem extensão.
const EXTENSION_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

export function withExtension(name: string, type: string): string {
  const ext = EXTENSION_BY_TYPE[type];
  if (!ext || /\.[a-z0-9]{2,5}$/i.test(name)) return name;
  return `${name}.${ext}`;
}

// Depois de um deploy, a aba com a versão antiga pede um chunk (tela ainda
// não visitada) que não existe mais no servidor. Recarrega uma vez pra
// pegar a versão nova; se falhar de novo em menos de 10s, deixa o erro
// aparecer (evita loop de reload quando o problema é outro, ex.: offline).
const CHUNK_RELOAD_KEY = 'domus:chunk-reload-at';
const CHUNK_RELOAD_WINDOW_MS = 10_000;

export const CHUNK_ERROR_PATTERN =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i;

export function isChunkLoadError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? '');
  return CHUNK_ERROR_PATTERN.test(message);
}

export function shouldReloadForChunkError(now = Date.now(), storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeSessionStorage()): boolean {
  if ((globalThis.navigator as { onLine?: boolean } | undefined)?.onLine === false) return false;
  try {
    const last = Number(storage?.getItem(CHUNK_RELOAD_KEY) || 0);
    if (now - last < CHUNK_RELOAD_WINDOW_MS) return false;
    storage?.setItem(CHUNK_RELOAD_KEY, String(now));
  } catch {
    // sessionStorage bloqueado: recarrega mesmo assim (uma vez por evento)
  }
  return true;
}

function safeSessionStorage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}
