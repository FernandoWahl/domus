// Bloqueio por PIN (web): validação e estado local de cada navegador. Sem UI, sem Vue.
//
// O PIN e as opções do bloqueio ficam no banco (tabela user_app_lock,
// migration 20261201130000), conferidos no servidor — ver useAppLock. Aqui
// ficam só:
// - a validação do formato (o servidor repete a mesma regra);
// - o que é deste navegador: tela bloqueada, última atividade e uma cópia das
//   opções para abrir sem esperar a rede;
// - o PIN antigo, que ficava só no localStorage como hash PBKDF2: é conferido
//   uma última vez e levado para o servidor (migração), depois apagado.

export const PIN_LENGTH = 6;

/** Tempo parado até bloquear, em minutos (as opções da tela de perfil). */
export const TIMEOUT_OPTIONS_MIN = [1, 5, 15, 30, 60] as const;

export interface LockConfig {
  /** Bloqueio por inatividade ligado. Ligado por padrão: sem PIN, o que abre é o convite pra criar um. */
  enabled: boolean;
  timeoutMin: number;
  /** Pedir o PIN ao abrir o Domus numa janela/aba nova. */
  lockOnOpen: boolean;
}

export const DEFAULT_CONFIG: LockConfig = { enabled: true, timeoutMin: 5, lockOnOpen: false };

/** PIN antigo (antes do servidor), guardado neste navegador. */
interface StoredPin {
  v: 1;
  salt: string;
  hash: string;
  iterations: number;
  createdAt: number;
}

const PBKDF2_ITERATIONS = 150_000;

const key = (name: string, userId: string) => `domus_${name}_${userId}`;

const read = <T>(name: string, userId: string): T | null => {
  try {
    const raw = localStorage.getItem(key(name, userId));
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};

const write = (name: string, userId: string, value: unknown) => {
  try {
    localStorage.setItem(key(name, userId), JSON.stringify(value));
  } catch {
    // storage cheio/bloqueado: o estado só vale nesta sessão
  }
};

const remove = (name: string, userId: string) => {
  try {
    localStorage.removeItem(key(name, userId));
  } catch {
    // sem storage, nada a limpar
  }
};

// ─── Validação ───────────────────────────────────────────────────────────────

export const isPinFormat = (pin: string): boolean => new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin);

const ascending = '0123456789';
const descending = '9876543210';

/** Mensagem de erro se o PIN é fraco demais (repetido ou sequência), senão null. */
export const weakPinReason = (pin: string): string | null => {
  if (!isPinFormat(pin)) return `O PIN precisa ter ${PIN_LENGTH} números.`;
  if (/^(\d)\1+$/.test(pin)) return 'Evite repetir o mesmo número.';
  if (ascending.includes(pin) || descending.includes(pin)) return 'Evite sequências como 123456.';
  return null;
};

// ─── Hash ────────────────────────────────────────────────────────────────────

const toHex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

const fromHex = (hex: string): Uint8Array => {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
};

const derive = async (pin: string, salt: Uint8Array, iterations: number): Promise<string> => {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    material,
    256,
  );
  return toHex(new Uint8Array(bits));
};

// Comparação sem sair no primeiro caractere diferente.
const safeEqual = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

// ─── PIN antigo (só neste navegador) ─────────────────────────────────────────

export const hasStoredPin = (userId: string): boolean => read<StoredPin>('pin', userId) !== null;

/** Grava um PIN no formato antigo. Só os testes usam (o app grava no servidor). */
export const savePin = async (userId: string, pin: string): Promise<void> => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(pin, salt, PBKDF2_ITERATIONS);
  const stored: StoredPin = { v: 1, salt: toHex(salt), hash, iterations: PBKDF2_ITERATIONS, createdAt: Date.now() };
  write('pin', userId, stored);
};

export const checkPin = async (userId: string, pin: string): Promise<boolean> => {
  const stored = read<StoredPin>('pin', userId);
  if (!stored || !isPinFormat(pin)) return false;
  const hash = await derive(pin, fromHex(stored.salt), stored.iterations);
  return safeEqual(hash, stored.hash);
};

export const removePin = (userId: string): void => {
  remove('pin', userId);
  remove('pin_fail', userId);
};

// ─── Configuração, estado de bloqueio e atividade ───────────────────────────

/** Opções vindas do servidor (ou da cópia local), com valores inválidos no padrão. */
export const normalizeConfig = (stored: Partial<LockConfig> | null | undefined): LockConfig => {
  const timeout = Number(stored?.timeoutMin);
  return {
    enabled: stored?.enabled ?? DEFAULT_CONFIG.enabled,
    timeoutMin: (TIMEOUT_OPTIONS_MIN as readonly number[]).includes(timeout) ? timeout : DEFAULT_CONFIG.timeoutMin,
    lockOnOpen: stored?.lockOnOpen ?? DEFAULT_CONFIG.lockOnOpen,
  };
};

/** Cópia local das opções (para abrir sem esperar o servidor). */
export const readConfig = (userId: string): LockConfig => normalizeConfig(read<Partial<LockConfig>>('lock_cfg', userId));

export const writeConfig = (userId: string, config: LockConfig): void => write('lock_cfg', userId, config);

export const readLocked = (userId: string): boolean => read<{ locked: boolean }>('lock_state', userId)?.locked === true;

export const writeLocked = (userId: string, locked: boolean): void => write('lock_state', userId, { locked, at: Date.now() });

export const readLastActivity = (userId: string): number => read<number>('last_activity', userId) ?? 0;

export const writeLastActivity = (userId: string, at: number): void => write('last_activity', userId, at);

/** Avisa as outras abas que o PIN ou as opções mudaram no servidor. */
export const writeSync = (userId: string): void => write('lock_sync', userId, Date.now());

export const storageKeyFor = key;

/**
 * Apaga o estado deste navegador ao sair da conta. O PIN e as opções
 * continuam no servidor; só o PIN antigo local (se ainda houver) vai embora.
 */
export const wipeUser = (userId: string): void => {
  for (const name of ['pin', 'pin_fail', 'lock_cfg', 'lock_state', 'last_activity', 'lock_sync']) remove(name, userId);
};
