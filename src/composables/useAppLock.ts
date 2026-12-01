import { computed, ref } from 'vue';
import { supabase } from '@/lib/supabase';
import * as pinLock from '@/lib/pinLock';
import type { LockConfig } from '@/lib/pinLock';

// Estado do bloqueio por PIN (web: desktop e PWA). Singleton: o host
// (AppLockHost.vue) liga os listeners; a tela de perfil e o overlay só leem e
// chamam as ações. Regras:
// - o PIN e as opções ficam no servidor (user_app_lock), iguais em todos os
//   navegadores; o PIN é conferido lá, com a contagem de tentativas;
// - parado por `timeoutMin` → bloqueia; sem PIN criado, abre o convite pra criar um;
// - 30 s antes de bloquear (só com PIN) aparece o aviso "Você ainda está aí?";
// - o estado "bloqueado" é deste navegador: sobrevive a recarregar a página e
//   vale pra todas as abas.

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
/** Estado do servidor já carregado para o usuário atual. */
const loaded = ref(false);

let lastActivity = Date.now();
let lastPersist = 0;
/** Até quando (ms) o servidor recusa tentativas. */
let lockoutUntil = 0;
const embedded = ref(false);

export interface VerifyResult {
  ok: boolean;
  /**
   * 'wait' = travado por tentativas demais; 'wrong' = PIN errado;
   * 'offline' = não deu pra falar com o servidor.
   */
  reason?: 'wait' | 'wrong' | 'offline';
  lockoutMs?: number;
  attemptsLeft?: number;
}

/** Resposta das funções do banco (get_app_lock e afins). */
interface ServerState {
  has_pin: boolean;
  pin_set_at: string | null;
  enabled: boolean;
  timeout_min: number;
  lock_on_open: boolean;
  lockout_ms: number;
  attempts_left: number;
}

interface ServerResult {
  ok: boolean;
  reason?: 'wait' | 'wrong' | 'no_pin' | 'weak' | 'reauth';
  message?: string;
  lockout_ms?: number;
  attempts_left?: number;
  state?: ServerState;
}

const rpc = async <T>(name: string, args?: Record<string, unknown>): Promise<T> => {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data as T;
};

const setLockout = (ms: number | undefined, left: number | undefined) => {
  lockoutUntil = ms && ms > 0 ? Date.now() + ms : 0;
  lockoutSeconds.value = Math.ceil(Math.max(0, lockoutUntil - Date.now()) / 1000);
  if (typeof left === 'number') attemptsLeft.value = left;
};

const applyServerState = (state: ServerState) => {
  hasPin.value = state.has_pin;
  pinCreatedAt.value = state.pin_set_at ? new Date(state.pin_set_at).getTime() : null;
  config.value = pinLock.normalizeConfig({
    enabled: state.enabled,
    timeoutMin: state.timeout_min,
    lockOnOpen: state.lock_on_open,
  });
  if (userId.value) pinLock.writeConfig(userId.value, config.value);
  setLockout(state.lockout_ms, state.attempts_left);
  loaded.value = true;
};

const toVerifyResult = (result: ServerResult): VerifyResult => {
  setLockout(result.lockout_ms, result.attempts_left);
  if (result.ok) return { ok: true };
  return {
    ok: false,
    reason: result.reason === 'wait' ? 'wait' : 'wrong',
    lockoutMs: result.lockout_ms ?? 0,
    attemptsLeft: result.attempts_left ?? 0,
  };
};

const persistLocked = (value: boolean) => {
  locked.value = value;
  if (userId.value) pinLock.writeLocked(userId.value, value);
};

/** Avisa as outras abas que algo mudou no servidor (elas recarregam). */
const notifyTabs = () => {
  if (userId.value) pinLock.writeSync(userId.value);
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
    // PIN antigo ainda não migrado também bloqueia (é conferido localmente).
    if (pinLock.hasStoredPin(userId.value)) {
      persistLocked(true);
      return;
    }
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
  lockoutSeconds.value = Math.ceil(Math.max(0, lockoutUntil - Date.now()) / 1000);
  // Sem o estado do servidor não decide nada (evita convidar a criar PIN que já existe).
  if (!loaded.value || locked.value || createPrompt.value || !config.value.enabled) {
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

/** Busca o PIN e as opções no servidor. Sem rede, segue com a cópia local. */
const refresh = async (): Promise<void> => {
  const uid = userId.value;
  if (!uid) return;
  try {
    const state = await rpc<ServerState>('get_app_lock');
    if (userId.value !== uid) return; // trocou de conta no meio
    applyServerState(state);
    if (!hasPin.value && !pinLock.hasStoredPin(uid) && locked.value) persistLocked(false);
  } catch (err) {
    console.error('Erro ao carregar o bloqueio por PIN:', err);
  }
};

/** Carrega (ou zera, com null) o estado do usuário atual. Chamado pelo host quando o login muda. */
const setUser = (uid: string | null, isEmbedded: boolean) => {
  embedded.value = isEmbedded;
  userId.value = uid;
  warningSecondsLeft.value = null;
  createPrompt.value = false;
  loaded.value = false;
  setLockout(0, 5);
  if (!uid) {
    locked.value = false;
    hasPin.value = false;
    pinCreatedAt.value = null;
    config.value = { ...pinLock.DEFAULT_CONFIG };
    return;
  }
  // Cópia local primeiro: a tela bloqueada continua bloqueada enquanto o
  // servidor responde (recarregar a página não destrava).
  config.value = pinLock.readConfig(uid);
  // Última atividade vem do storage: abrir/recarregar a página depois de muito
  // tempo parado já cai no bloqueio, e atividade em outra aba conta.
  lastActivity = pinLock.readLastActivity(uid) || Date.now();
  locked.value = pinLock.readLocked(uid);
  let newWindow = false;
  try {
    newWindow = !sessionStorage.getItem(SESSION_OPENED_KEY);
    sessionStorage.setItem(SESSION_OPENED_KEY, '1');
  } catch {
    // sem sessionStorage: não dá pra saber se é aba nova, então não força
  }
  void refresh().then(() => {
    if (userId.value !== uid) return;
    if (newWindow && config.value.lockOnOpen && hasPin.value && !locked.value) persistLocked(true);
    tick();
  });
};

/** Reage a mudanças feitas em OUTRA aba (evento `storage`). */
const onStorage = (event: StorageEvent) => {
  const uid = userId.value;
  if (!uid || !event.key) return;
  if (event.key === pinLock.storageKeyFor('lock_state', uid)) {
    locked.value = pinLock.readLocked(uid);
    if (!locked.value) warningSecondsLeft.value = null;
  } else if (event.key === pinLock.storageKeyFor('last_activity', uid)) {
    lastActivity = Math.max(lastActivity, pinLock.readLastActivity(uid));
  } else if (event.key === pinLock.storageKeyFor('lock_sync', uid)) {
    void refresh();
  }
};

// ─── Ações ───────────────────────────────────────────────────────────────────

/**
 * PIN antigo (só neste navegador) e nada no servidor: confere localmente e,
 * se bater, leva o PIN para o servidor e apaga a cópia local.
 */
const verifyLegacy = async (uid: string, value: string): Promise<VerifyResult> => {
  if (!(await pinLock.checkPin(uid, value))) return { ok: false, reason: 'wrong', attemptsLeft: 5 };
  try {
    const result = await rpc<ServerResult>('set_app_pin', { p_new: value });
    if (result.ok && result.state) {
      pinLock.removePin(uid);
      applyServerState(result.state);
      notifyTabs();
    }
  } catch (err) {
    // Fica o PIN local; a migração tenta de novo no próximo desbloqueio.
    console.error('Erro ao levar o PIN para o servidor:', err);
  }
  return { ok: true };
};

/** Confere o PIN no servidor (com o travamento por tentativas erradas). */
const verify = async (value: string): Promise<VerifyResult> => {
  const uid = userId.value;
  if (!uid) return { ok: false, reason: 'wrong' };
  if (!hasPin.value && pinLock.hasStoredPin(uid)) return verifyLegacy(uid, value);
  try {
    return toVerifyResult(await rpc<ServerResult>('verify_app_pin', { p_pin: value }));
  } catch (err) {
    console.error('Erro ao conferir o PIN:', err);
    return { ok: false, reason: 'offline' };
  }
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

/** Grava no servidor e aplica o estado devolvido; erro de PIN fraco vira exceção com a mensagem. */
const savePinOnServer = async (name: string, args: Record<string, unknown>): Promise<VerifyResult> => {
  const uid = requireUser();
  const result = await rpc<ServerResult>(name, args);
  if (result.reason === 'weak') throw new Error(result.message || 'Escolha outro PIN.');
  if (result.reason === 'reauth') {
    throw new Error('Por segurança, saia e entre de novo com a sua senha. Nos 15 minutos seguintes dá para criar um PIN novo sem o atual.');
  }
  if (!result.ok) return toVerifyResult(result);
  pinLock.removePin(uid);
  if (result.state) applyServerState(result.state);
  notifyTabs();
  return { ok: true };
};

/** Cria o PIN (primeira vez). */
const createPin = async (pin: string): Promise<void> => {
  const weak = pinLock.weakPinReason(pin);
  if (weak) throw new Error(weak);
  const result = await savePinOnServer('set_app_pin', { p_new: pin });
  if (!result.ok) throw new Error('Você já tem um PIN. Use "Alterar PIN".');
  createPrompt.value = false;
  touchActivity();
};

/** Troca o PIN: exige o atual (conferido no servidor). */
const changePin = async (current: string, next: string): Promise<VerifyResult> => {
  const weak = pinLock.weakPinReason(next);
  if (weak) throw new Error(weak);
  return savePinOnServer('set_app_pin', { p_new: next, p_current: current });
};

/** Esqueceu o PIN: cria outro sem o atual, só logo depois de entrar com a senha. */
const resetPin = async (next: string): Promise<void> => {
  const weak = pinLock.weakPinReason(next);
  if (weak) throw new Error(weak);
  await savePinOnServer('reset_app_pin', { p_new: next });
  touchActivity();
};

/** Remove o PIN: exige o atual. */
const deletePin = async (current: string): Promise<VerifyResult> => {
  requireUser();
  const result = await rpc<ServerResult>('remove_app_pin', { p_current: current });
  if (!result.ok) return toVerifyResult(result);
  if (result.state) applyServerState(result.state);
  persistLocked(false);
  notifyTabs();
  return { ok: true };
};

/** Muda as opções no servidor; a tela já reflete na hora e volta atrás se falhar. */
const updateConfig = async (patch: Partial<LockConfig>): Promise<void> => {
  const uid = requireUser();
  const previous = config.value;
  config.value = { ...config.value, ...patch };
  pinLock.writeConfig(uid, config.value);
  if (patch.enabled === false) {
    createPrompt.value = false;
    warningSecondsLeft.value = null;
  }
  touchActivity();
  try {
    const state = await rpc<ServerState>('update_app_lock_config', {
      p_enabled: patch.enabled ?? null,
      p_timeout_min: patch.timeoutMin ?? null,
      p_lock_on_open: patch.lockOnOpen ?? null,
    });
    applyServerState(state);
    notifyTabs();
  } catch (err) {
    console.error('Erro ao salvar as opções do bloqueio:', err);
    config.value = previous;
    pinLock.writeConfig(uid, previous);
    throw new Error('Não foi possível salvar. Confira a conexão e tente de novo.');
  }
};

/** "Continuar usando" no aviso, ou "Agora não" no convite de criar PIN. */
const keepAlive = () => {
  warningSecondsLeft.value = null;
  createPrompt.value = false;
  touchActivity();
};

/** Apaga o estado deste navegador (ao sair da conta). O PIN continua no servidor. */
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
  loaded,
  active: computed(() => !!userId.value && !embedded.value),
  // host
  setUser,
  tick,
  recordActivity,
  onStorage,
  refresh,
  // ações
  lock,
  unlock,
  tryUnlock,
  verify,
  createPin,
  changePin,
  resetPin,
  deletePin,
  updateConfig,
  keepAlive,
  wipeCurrentUser,
});
