<template>
  <Teleport to="body">
    <!-- Aviso: faltam 30 s pro bloqueio por inatividade -->
    <div
      v-if="lock.warningSecondsLeft.value !== null && !showLockScreen"
      class="fixed inset-0 z-[2147483000] flex items-center justify-center bg-gray-950/70 p-4"
    >
      <div
        role="alertdialog"
        aria-labelledby="lock-warn-title"
        aria-describedby="lock-warn-desc"
        class="w-full max-w-sm rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-2xl dark:border-gray-800 dark:bg-gray-900"
      >
        <div class="mx-auto flex h-13 w-13 items-center justify-center rounded-full bg-brand-500/15">
          <svg class="h-6 w-6 text-brand-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
          </svg>
        </div>
        <h2 id="lock-warn-title" class="mt-4 text-xl font-semibold text-gray-800 dark:text-white/90">Você ainda está aí?</h2>
        <p id="lock-warn-desc" class="mt-1.5 text-sm leading-relaxed text-gray-500 dark:text-gray-400">
          Faz um tempo que você não mexe no Domus. Vamos bloquear com o PIN em
        </p>
        <div role="timer" :aria-label="`${lock.warningSecondsLeft.value} segundos para bloquear`" class="mt-3 text-4xl font-medium tabular-nums text-gray-800 dark:text-white/90">
          {{ formatClock(lock.warningSecondsLeft.value) }}
        </div>
        <div class="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800" aria-hidden="true">
          <div class="h-full rounded-full bg-brand-500 transition-[width] duration-1000 ease-linear" :style="{ width: `${warningProgress}%` }"></div>
        </div>
        <button
          ref="keepAliveRef"
          type="button"
          class="mt-6 h-12 w-full rounded-xl bg-brand-500 text-sm font-semibold text-gray-900 hover:bg-brand-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-300"
          @click="lock.keepAlive()"
        >
          Continuar usando
        </button>
        <button
          type="button"
          class="mt-2.5 h-11 w-full rounded-xl border border-gray-200 text-sm text-gray-700 hover:bg-gray-50 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 dark:border-gray-800 dark:text-white/90 dark:hover:bg-gray-800"
          @click="lock.lock()"
        >
          Bloquear agora
        </button>
      </div>
    </div>

    <!-- Tela cheia: bloqueado, ou convite pra criar o PIN -->
    <div
      v-if="showLockScreen"
      ref="screenRef"
      tabindex="-1"
      class="fixed inset-0 z-[2147483000] flex items-center justify-center overflow-y-auto bg-gray-950/85 p-4 backdrop-blur-xl focus:outline-hidden"
    >
      <!-- Convite pra criar o PIN (inatividade venceu e ainda não existe PIN) -->
      <section
        v-if="lock.createPrompt.value"
        aria-labelledby="lock-create-title"
        class="my-auto w-full max-w-md rounded-3xl border border-gray-200 bg-white p-8 shadow-2xl dark:border-gray-800 dark:bg-gray-900"
      >
        <div class="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-500/15">
          <svg class="h-6.5 w-6.5 text-brand-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="4" y="11" width="16" height="10" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
        </div>
        <h1 id="lock-create-title" class="mt-4 text-center text-2xl font-semibold text-gray-800 dark:text-white/90">Proteja seu Domus</h1>
        <p class="mt-1.5 mb-6 text-center text-sm leading-relaxed text-gray-500 dark:text-gray-400">
          Você ficou um tempo sem usar. Crie um PIN para bloquear a tela quando isso acontecer.
        </p>
        <PinSetupFlow mode="create" :large="isMobile" cancel-label="Agora não" @done="onCreated" @cancel="lock.keepAlive()" />
        <div class="mt-1 text-center">
          <button
            type="button"
            class="rounded-lg px-3 py-2 text-sm text-gray-500 hover:text-gray-700 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 dark:text-gray-400 dark:hover:text-gray-200"
            @click="disableLock"
          >
            Não perguntar mais
          </button>
        </div>
      </section>

      <!-- Esqueci o PIN: o caminho é sair e entrar de novo -->
      <section
        v-else-if="forgotOpen"
        aria-labelledby="lock-forgot-title"
        class="my-auto w-full max-w-md rounded-3xl border border-gray-200 bg-white p-8 text-center shadow-2xl dark:border-gray-800 dark:bg-gray-900"
      >
        <h1 id="lock-forgot-title" class="text-2xl font-semibold text-gray-800 dark:text-white/90">Esqueceu o PIN?</h1>
        <p class="mt-3 text-sm leading-relaxed text-gray-500 dark:text-gray-400">
          Sem problema. Vamos sair da sua conta. Entre de novo com a sua senha e, nos 15 minutos seguintes, crie um
          PIN novo em <span class="font-medium text-gray-700 dark:text-gray-200">Perfil › Bloqueio por PIN › Esqueci o PIN</span>.
        </p>
        <button
          type="button"
          :disabled="signingOut"
          class="mt-6 h-12 w-full rounded-xl bg-brand-500 text-sm font-semibold text-gray-900 hover:bg-brand-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-300 disabled:opacity-60"
          @click="leave"
        >
          {{ signingOut ? 'Saindo...' : 'Sair da conta' }}
        </button>
        <button
          type="button"
          :disabled="signingOut"
          class="mt-2.5 h-11 w-full rounded-xl border border-gray-200 text-sm text-gray-700 hover:bg-gray-50 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 dark:border-gray-800 dark:text-white/90 dark:hover:bg-gray-800"
          @click="forgotOpen = false"
        >
          Voltar
        </button>
      </section>

      <!-- Bloqueado: digitar o PIN -->
      <section
        v-else
        aria-labelledby="lock-title"
        class="my-auto w-full max-w-md rounded-3xl border bg-white p-8 shadow-2xl dark:bg-gray-900"
        :class="waiting ? 'border-gray-200 dark:border-gray-800' : error ? 'border-rose-300 dark:border-rose-900/60' : 'border-gray-200 dark:border-gray-800'"
      >
        <div class="flex flex-col items-center text-center">
          <div class="flex h-14 w-14 items-center justify-center rounded-full" :class="error && !waiting ? 'bg-rose-400/15' : 'bg-brand-500/15'">
            <svg v-if="!waiting" class="h-6.5 w-6.5" :class="error ? 'text-rose-400' : 'text-brand-500'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="4" y="11" width="16" height="10" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
            </svg>
            <svg v-else class="h-6.5 w-6.5 text-brand-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2M9 2.5h6" />
            </svg>
          </div>
          <h1 id="lock-title" class="mt-4 text-2xl font-semibold text-gray-800 dark:text-white/90">
            {{ waiting ? 'Muitas tentativas' : 'Domus bloqueado' }}
          </h1>
          <p class="mt-1.5 text-sm leading-relaxed text-gray-500 dark:text-gray-400">
            {{ waiting ? 'Por segurança, o PIN fica indisponível por alguns instantes.' : 'Digite seu PIN para continuar.' }}
          </p>

          <div class="mt-5 flex items-center gap-3 rounded-full border border-gray-200 bg-gray-50 py-2 pr-4 pl-2 dark:border-gray-800 dark:bg-gray-800/50">
            <span class="flex h-9 w-9 items-center justify-center rounded-full bg-gray-200 text-sm font-semibold text-brand-600 dark:bg-gray-800 dark:text-brand-400">{{ initial }}</span>
            <span class="flex flex-col text-left leading-tight">
              <span class="text-sm font-medium text-gray-800 dark:text-white/90">{{ displayName }}</span>
              <span v-if="workspaceName" class="text-xs text-gray-500 dark:text-gray-400">{{ workspaceName }}</span>
            </span>
          </div>
        </div>

        <div v-if="waiting" class="mt-7 text-center">
          <div role="timer" :aria-label="`Tente de novo em ${lock.lockoutSeconds.value} segundos`" class="text-5xl font-medium tabular-nums text-gray-800 dark:text-white/90">
            {{ formatClock(lock.lockoutSeconds.value) }}
          </div>
          <button
            type="button"
            :disabled="signingOut"
            class="mt-7 h-12 w-full rounded-xl bg-brand-500 text-sm font-semibold text-gray-900 hover:bg-brand-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-300 disabled:opacity-60"
            @click="leave"
          >
            Entrar com a senha da conta
          </button>
        </div>

        <div v-else class="mt-7">
          <PinPad v-model="pin" :error="error" :disabled="checking" :large="isMobile" @complete="onComplete" />
          <p role="alert" class="mt-3 min-h-5 text-center text-sm font-medium text-rose-400">{{ message }}</p>
          <div class="mt-3 flex items-center justify-center gap-4 text-sm">
            <button type="button" class="rounded-lg px-2 py-2.5 font-medium text-brand-600 hover:underline focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 dark:text-brand-400" @click="forgotOpen = true">
              Esqueci meu PIN
            </button>
            <span class="h-1 w-1 rounded-full bg-gray-300 dark:bg-gray-700" aria-hidden="true"></span>
            <button type="button" class="rounded-lg px-2 py-2.5 text-gray-500 hover:underline focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 dark:text-gray-400" @click="leave">
              Sair da conta
            </button>
          </div>
        </div>
      </section>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import PinPad from './PinPad.vue';
import PinSetupFlow from './PinSetupFlow.vue';
import { useAppLock } from '@/composables/useAppLock';
import { useAuth } from '@/composables/useAuth';
import { useEmbedded } from '@/composables/useEmbedded';
import { useScrollLock } from '@/composables/useScrollLock';
import { useToast } from '@/composables/useToast';
import { useWorkspaceStore } from '@/stores/workspace';

const lock = useAppLock();
const { user, signOut } = useAuth();
const { isEmbedded } = useEmbedded();
const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const router = useRouter();
const { success, error: toastError } = useToast();

// Atividade que conta como "estou usando".
const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;

const showLockScreen = computed(() => lock.active.value && (lock.locked.value || lock.createPrompt.value));
useScrollLock(showLockScreen);

const pin = ref('');
const error = ref(false);
const message = ref('');
const checking = ref(false);
const forgotOpen = ref(false);
const signingOut = ref(false);
const isMobile = ref(false);
const screenRef = ref<HTMLElement>();
const keepAliveRef = ref<HTMLButtonElement>();

const waiting = computed(() => lock.lockoutSeconds.value > 0);
const displayName = computed(
  () => (user.value?.user_metadata?.full_name as string | undefined) || user.value?.email || 'Usuário',
);
const initial = computed(() => displayName.value.trim().charAt(0).toUpperCase());
const workspaceName = computed(() => currentWorkspace.value?.name ?? '');
const warningProgress = computed(() => Math.max(0, Math.min(100, ((lock.warningSecondsLeft.value ?? 0) / 30) * 100)));

const formatClock = (seconds: number | null): string => {
  const total = Math.max(0, seconds ?? 0);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

const resetPad = () => {
  pin.value = '';
  error.value = false;
  message.value = '';
  forgotOpen.value = false;
};

const onComplete = async (value: string) => {
  checking.value = true;
  try {
    const result = await lock.tryUnlock(value);
    if (result.ok) return;
    error.value = true;
    message.value =
      result.reason === 'wait'
        ? 'Muitas tentativas. Aguarde para tentar de novo.'
        : result.reason === 'offline'
          ? 'Sem conexão para conferir o PIN. Tente de novo.'
          : `PIN incorreto. ${result.attemptsLeft === 1 ? 'Resta 1 tentativa' : `Restam ${result.attemptsLeft} tentativas`}.`;
    // Deixa o PIN errado (em vermelho) visível um instante antes de limpar.
    setTimeout(() => {
      pin.value = '';
      error.value = false;
    }, 700);
  } finally {
    checking.value = false;
  }
};

// A mensagem de erro sai assim que o usuário começa a digitar de novo.
watch(pin, (value) => {
  if (value.length === 1) message.value = '';
});

const onCreated = () => {
  success('PIN criado. Agora o Domus bloqueia sozinho quando ficar parado.');
};

const disableLock = async () => {
  try {
    await lock.updateConfig({ enabled: false });
    success('Bloqueio por PIN desligado. Dá para ligar de novo no seu Perfil.');
  } catch (err) {
    toastError(err instanceof Error ? err.message : 'Não foi possível desligar o bloqueio.');
  }
};

// Esqueceu o PIN (ou travou por tentativas): sair e entrar de novo com a senha;
// nos 15 min seguintes o Perfil deixa criar outro PIN sem o atual.
const leave = async () => {
  signingOut.value = true;
  try {
    await signOut();
    await router.push('/signin');
  } catch (err) {
    console.error('Erro ao sair da conta:', err);
  } finally {
    signingOut.value = false;
  }
};

// ─── Ciclo de vida ───────────────────────────────────────────────────────────

let timer: ReturnType<typeof setInterval> | undefined;

const onVisible = () => {
  if (document.visibilityState === 'visible') lock.tick();
};
const updateMobile = () => {
  isMobile.value = window.innerWidth < 640;
};

onMounted(() => {
  updateMobile();
  window.addEventListener('resize', updateMobile);
  for (const name of ACTIVITY_EVENTS) window.addEventListener(name, lock.recordActivity, { passive: true, capture: true });
  window.addEventListener('storage', lock.onStorage);
  window.addEventListener('focus', onVisible);
  document.addEventListener('visibilitychange', onVisible);
  timer = setInterval(lock.tick, 1000);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', updateMobile);
  for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, lock.recordActivity, { capture: true });
  window.removeEventListener('storage', lock.onStorage);
  window.removeEventListener('focus', onVisible);
  document.removeEventListener('visibilitychange', onVisible);
  if (timer) clearInterval(timer);
  document.getElementById('app')?.removeAttribute('inert');
});

// Login/logout/troca de conta: recarrega o estado do usuário.
watch(
  [() => user.value?.id ?? null, isEmbedded],
  ([uid, embedded]) => lock.setUser(uid, embedded),
  { immediate: true },
);

watch(showLockScreen, async (open) => {
  resetPad();
  // O app por trás fica inerte: sem foco e sem teclado pra ele enquanto bloqueado.
  const app = document.getElementById('app');
  if (open) app?.setAttribute('inert', '');
  else app?.removeAttribute('inert');
  if (open) {
    await nextTick();
    screenRef.value?.focus();
  }
});

watch(
  () => lock.warningSecondsLeft.value !== null,
  async (visible) => {
    if (!visible) return;
    await nextTick();
    keepAliveRef.value?.focus();
  },
);
</script>
