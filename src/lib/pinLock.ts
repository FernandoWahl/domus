// Bloqueio por PIN (web): lógica pura + persistência local. Sem UI, sem Vue.
//
// Modelo: o PIN é uma trava de tela deste navegador, não uma credencial da
// conta. Fica só no aparelho (nunca vai pro servidor), guardado como hash
// PBKDF2 com sal, separado por usuário. Sair da conta apaga tudo — é assim que
// se "recupera" um PIN esquecido: sair, entrar com a senha e criar outro.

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

interface StoredPin {
  v: 1;
  salt: string;
  hash: string;
  iterations: number;
  createdAt: number;
}

export interface FailState {
  count: number;
  /** Timestamp (ms) até quando o PIN fica indisponível; 0 = liberado. */
  until: number;
}

const PBKDF2_ITERATIONS = 150_000;
const MAX_FREE_ATTEMPTS = 5;
const BASE_LOCKOUT_MS = 30_000;
const MAX_LOCKOUT_MS = 5 * 60_000;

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
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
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

// ─── PIN guardado ────────────────────────────────────────────────────────────

export const hasStoredPin = (userId: string): boolean => read<StoredPin>('pin', userId) !== null;

export const pinCreatedAt = (userId: string): number | null => read<StoredPin>('pin', userId)?.createdAt ?? null;

export const savePin = async (userId: string, pin: string): Promise<void> => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(pin, salt, PBKDF2_ITERATIONS);
  const stored: StoredPin = { v: 1, salt: toHex(salt), hash, iterations: PBKDF2_ITERATIONS, createdAt: Date.now() };
  write('pin', userId, stored);
  clearFailures(userId);
};

export const checkPin = async (userId: string, pin: string): Promise<boolean> => {
  const stored = read<StoredPin>('pin', userId);
  if (!stored || !isPinFormat(pin)) return false;
  const hash = await derive(pin, fromHex(stored.salt), stored.iterations);
  return safeEqual(hash, stored.hash);
};

export const removePin = (userId: string): void => {
  remove('pin', userId);
  clearFailures(userId);
};

// ─── Tentativas erradas ──────────────────────────────────────────────────────

export const readFailures = (userId: string): FailState => read<FailState>('pin_fail', userId) ?? { count: 0, until: 0 };

export const clearFailures = (userId: string): void => remove('pin_fail', userId);

/** Quanto falta (ms) pra liberar novas tentativas; 0 se já pode tentar. */
export const lockoutRemainingMs = (userId: string, now = Date.now()): number =>
  Math.max(0, readFailures(userId).until - now);

/**
 * Registra uma tentativa errada. A cada 5 erros seguidos o PIN trava por 30 s,
 * e o tempo dobra a cada nova rodada (até 5 min). Devolve o estado novo.
 */
export const registerFailure = (userId: string, now = Date.now()): FailState => {
  const current = readFailures(userId);
  const count = current.count + 1;
  let until = 0;
  if (count % MAX_FREE_ATTEMPTS === 0) {
    const round = count / MAX_FREE_ATTEMPTS - 1;
    until = now + Math.min(BASE_LOCKOUT_MS * 2 ** round, MAX_LOCKOUT_MS);
  }
  const next = { count, until };
  write('pin_fail', userId, next);
  return next;
};

/** Tentativas que sobram antes do próximo travamento. */
export const attemptsLeft = (userId: string): number => {
  const { count } = readFailures(userId);
  return MAX_FREE_ATTEMPTS - (count % MAX_FREE_ATTEMPTS);
};

// ─── Configuração, estado de bloqueio e atividade ───────────────────────────

export const readConfig = (userId: string): LockConfig => {
  const stored = read<Partial<LockConfig>>('lock_cfg', userId);
  const timeout = Number(stored?.timeoutMin);
  return {
    enabled: stored?.enabled ?? DEFAULT_CONFIG.enabled,
    timeoutMin: (TIMEOUT_OPTIONS_MIN as readonly number[]).includes(timeout) ? timeout : DEFAULT_CONFIG.timeoutMin,
    lockOnOpen: stored?.lockOnOpen ?? DEFAULT_CONFIG.lockOnOpen,
  };
};

export const writeConfig = (userId: string, config: LockConfig): void => write('lock_cfg', userId, config);

export const readLocked = (userId: string): boolean => read<{ locked: boolean }>('lock_state', userId)?.locked === true;

export const writeLocked = (userId: string, locked: boolean): void => write('lock_state', userId, { locked, at: Date.now() });

export const readLastActivity = (userId: string): number => read<number>('last_activity', userId) ?? 0;

export const writeLastActivity = (userId: string, at: number): void => write('last_activity', userId, at);

export const storageKeyFor = key;

/** Apaga tudo do usuário neste navegador — chamado ao sair da conta. */
export const wipeUser = (userId: string): void => {
  for (const name of ['pin', 'pin_fail', 'lock_cfg', 'lock_state', 'last_activity']) remove(name, userId);
};
