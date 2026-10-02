import { computed, ref } from 'vue';
import * as pinLock from '@/lib/pinLock';
import type { LockConfig } from '@/lib/pinLock';

// Estado do bloqueio por PIN (web: desktop e PWA). Singleton: o host
// (AppLockHost.vue) liga os listeners; a tela de perfil e o overlay só leem e
// chamam as ações. Regras:
// - parado por `timeoutMin` → bloqueia; sem PIN criado, abre o convite pra criar um;
// - 30 s antes de bloquear (só com PIN) aparece o aviso "Você ainda está aí?";
// - o estado "bloqueado" sobrevive a recarregar a página e vale pra todas as abas.

const WARN_MS = 30_000;
const SESSION_OPENED_KEY = 'domus_lock_opened';

const userId = ref<string | null>(null);
const config = ref<LockConfig>({ ...pinLock.DEFAULT_CONFIG });
const hasPin = ref(false);
const pinCreatedAt = ref<number | null>(null);
const locked = ref(false);
/** Convite pra criar o PIN (inatividade venceu e ainda não existe PIN). */
const createPrompt = ref(false);
/** Segundos até bloquear, enquanto o aviso está na tela; null = sem aviso. */
const warningSecondsLeft = ref<number | null>(null);
/** Segundos até liberar novas tentativas de PIN (0 = pode tentar). */
const lockoutSeconds = ref(0);
const attemptsLeft = ref(5);

let lastActivity = Date.now();
let lastPersist = 0;
const embedded = ref(false);

export interface VerifyResult {
  ok: boolean;
  /** 'wait' = travado por tentativas demais; 'wrong' = PIN errado. */
  reason?: 'wait' | 'wrong';
  lockoutMs?: number;
  attemptsLeft?: number;
}

const refreshDerived = () => {
  const uid = userId.value;
  hasPin.value = uid ? pinLock.hasStoredPin(uid) : false;
  pinCreatedAt.value = uid ? pinLock.pinCreatedAt(uid) : null;
  lockoutSeconds.value = uid ? Math.ceil(pinLock.lockoutRemainingMs(uid) / 1000) : 0;
  attemptsLeft.value = uid ? pinLock.attemptsLeft(uid) : 5;
};

const persistLocked = (value: boolean) => {
  locked.value = value;
  if (userId.value) pinLock.writeLocked(userId.value, value);
};

/** Marca atividade do usuário (mouse, teclado, toque). Ignorada com tela bloqueada ou aviso aberto. */
const recordActivity = () => {
  if (locked.value || createPrompt.value || warningSecondsLeft.value !== null) return;
  const now = Date.now();
  lastActivity = now;
  if (userId.value && now - lastPersist > 5000) {
    lastPersist = now;
    pinLock.writeLastActivity(userId.value, now);
  }
};

const touchActivity = () => {
  const now = Date.now();
  lastActivity = now;
  lastPersist = now;
  if (userId.value) pinLock.writeLastActivity(userId.value, now);
};

const lock = () => {
  if (!userId.value) return;
  warningSecondsLeft.value = null;
  if (!hasPin.value) {
    createPrompt.value = true;
    return;
  }
  persistLocked(true);
};

const unlock = () => {
  persistLocked(false);
  createPrompt.value = false;
  warningSecondsLeft.value = null;
  touchActivity();
};

/** Roda a cada segundo (e ao voltar pra aba): decide aviso, bloqueio e contagem de tentativas. */
const tick = () => {
  const uid = userId.value;
  if (!uid || embedded.value) {
    warningSecondsLeft.value = null;
    return;
  }
  lockoutSeconds.value = Math.ceil(pinLock.lockoutRemainingMs(uid) / 1000);
  if (locked.value || createPrompt.value || !config.value.enabled) {
    warningSecondsLeft.value = null;
    return;
  }
  const limit = config.value.timeoutMin * 60_000;
  const idle = Date.now() - lastActivity;
  if (idle >= limit) {
    lock();
    return;
  }
  warningSecondsLeft.value = hasPin.value && idle >= limit - WARN_MS ? Math.ceil((limit - idle) / 1000) : null;
};

/** Carrega (ou zera, com null) o estado do usuário atual. Chamado pelo host quando o login muda. */
const setUser = (uid: string | null, isEmbedded: boolean) => {
  embedded.value = isEmbedded;
  userId.value = uid;
  warningSecondsLeft.value = null;
  createPrompt.value = false;
  if (!uid) {
    locked.value = false;
    hasPin.value = false;
    pinCreatedAt.value = null;
    config.value = { ...pinLock.DEFAULT_CONFIG };
    return;
  }
  config.value = pinLock.readConfig(uid);
  refreshDerived();
  // Última atividade vem do storage: abrir/recarregar a página depois de muito
  // tempo parado já cai no bloqueio, e atividade em outra aba conta.
  lastActivity = pinLock.readLastActivity(uid) || Date.now();
  locked.value = hasPin.value && pinLock.readLocked(uid);
  if (config.value.lockOnOpen && hasPin.value && !locked.value) {
    try {
      if (!sessionStorage.getItem(SESSION_OPENED_KEY)) persistLocked(true);
    } catch {
      // sem sessionStorage: não dá pra saber se é aba nova, então não força
    }
  }
  try {
    sessionStorage.setItem(SESSION_OPENED_KEY, '1');
  } catch {
    // ignorado
  }
  tick();
};

/** Reage a mudanças feitas em OUTRA aba (evento `storage`). */
const onStorage = (event: StorageEvent) => {
  const uid = userId.value;
  if (!uid || !event.key) return;
  if (event.key === pinLock.storageKeyFor('lock_state', uid)) {
    locked.value = hasPin.value && pinLock.readLocked(uid);
    if (!locked.value) warningSecondsLeft.value = null;
  } else if (event.key === pinLock.storageKeyFor('last_activity', uid)) {
    lastActivity = Math.max(lastActivity, pinLock.readLastActivity(uid));
  } else if (event.key === pinLock.storageKeyFor('pin', uid)) {
    refreshDerived();
    if (!hasPin.value) locked.value = false;
  } else if (event.key === pinLock.storageKeyFor('lock_cfg', uid)) {
    config.value = pinLock.readConfig(uid);
  } else if (event.key === pinLock.storageKeyFor('pin_fail', uid)) {
    refreshDerived();
  }
};

// ─── Ações ───────────────────────────────────────────────────────────────────

/** Confere o PIN respeitando o travamento por tentativas erradas. */
const verify = async (value: string): Promise<VerifyResult> => {
  const uid = userId.value;
  if (!uid) return { ok: false, reason: 'wrong' };
  const remaining = pinLock.lockoutRemainingMs(uid);
  if (remaining > 0) {
    refreshDerived();
    return { ok: false, reason: 'wait', lockoutMs: remaining, attemptsLeft: 0 };
  }
  if (await pinLock.checkPin(uid, value)) {
    pinLock.clearFailures(uid);
    refreshDerived();
    return { ok: true };
  }
  const state = pinLock.registerFailure(uid);
  refreshDerived();
  const wait = Math.max(0, state.until - Date.now());
  return { ok: false, reason: wait > 0 ? 'wait' : 'wrong', lockoutMs: wait, attemptsLeft: pinLock.attemptsLeft(uid) };
};

const tryUnlock = async (value: string): Promise<VerifyResult> => {
  const result = await verify(value);
  if (result.ok) unlock();
  return result;
};

const requireUser = (): string => {
  if (!userId.value) throw new Error('Entre na sua conta para configurar o PIN.');
  return userId.value;
};

/** Cria o PIN (primeira vez). */
const createPin = async (pin: string): Promise<void> => {
  const uid = requireUser();
  const weak = pinLock.weakPinReason(pin);
  if (weak) throw new Error(weak);
  await pinLock.savePin(uid, pin);
  refreshDerived();
  createPrompt.value = false;
  touchActivity();
};

/** Troca o PIN: exige o atual. */
const changePin = async (current: string, next: string): Promise<VerifyResult> => {
  const uid = requireUser();
  const result = await verify(current);
  if (!result.ok) return result;
  const weak = pinLock.weakPinReason(next);
  if (weak) throw new Error(weak);
  await pinLock.savePin(uid, next);
  refreshDerived();
  return { ok: true };
};

/** Remove o PIN: exige o atual. */
const deletePin = async (current: string): Promise<VerifyResult> => {
  const uid = requireUser();
  const result = await verify(current);
  if (!result.ok) return result;
  pinLock.removePin(uid);
  persistLocked(false);
  refreshDerived();
  return { ok: true };
};

const updateConfig = (patch: Partial<LockConfig>) => {
  const uid = requireUser();
  config.value = { ...config.value, ...patch };
  pinLock.writeConfig(uid, config.value);
  if (patch.enabled === false) {
    createPrompt.value = false;
    warningSecondsLeft.value = null;
  }
  touchActivity();
};

/** "Continuar usando" no aviso, ou "Agora não" no convite de criar PIN. */
const keepAlive = () => {
  warningSecondsLeft.value = null;
  createPrompt.value = false;
  touchActivity();
};

/** Apaga o estado em memória e no storage deste usuário (ao sair da conta). */
const wipeCurrentUser = () => {
  const uid = userId.value;
  if (uid) pinLock.wipeUser(uid);
  setUser(null, embedded.value);
};

export const useAppLock = () => ({
  userId,
  config,
  hasPin,
  pinCreatedAt,
  locked,
  createPrompt,
  warningSecondsLeft,
  lockoutSeconds,
  attemptsLeft,
  active: computed(() => !!userId.value && !embedded.value),
  // host
  setUser,
  tick,
  recordActivity,
  onStorage,
  // ações
  lock,
  unlock,
  tryUnlock,
  verify,
  createPin,
  changePin,
  deletePin,
  updateConfig,
  keepAlive,
  wipeCurrentUser,
});
