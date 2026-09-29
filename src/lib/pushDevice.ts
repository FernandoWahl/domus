import { supabase } from '@/lib/supabase';

// Inscrição de Web Push do aparelho atual × conta logada. Separado do
// composable (usePushNotifications) porque o useAuth também usa ao
// entrar/sair, e o composable depende do useAuth.

export const pushSupported = () =>
  typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof window !== 'undefined' && 'PushManager' in window;

async function currentBrowserSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return registration ? registration.pushManager.getSubscription() : null;
}

export function subscriptionRow(userId: string, subscription: PushSubscription) {
  const json = subscription.toJSON();
  return {
    user_id: userId,
    endpoint: json.endpoint,
    p256dh: json.keys?.p256dh,
    auth: json.keys?.auth,
    user_agent: navigator.userAgent,
  };
}

// Garante que a inscrição de push DESTE aparelho está gravada pra pessoa
// logada. Roda ao entrar/abrir o app e quando o SW avisa que o navegador
// trocou a inscrição (pushsubscriptionchange). Se a inscrição pertence a
// outra conta (alguém usou o aparelho antes e não saiu direito), a RLS
// recusa o upsert: cancela a inscrição pra essa pessoa não receber avisos
// da outra — quem quiser push reativa em Configurações › Notificações.
export async function syncPushSubscription(userId: string): Promise<void> {
  try {
    const subscription = await currentBrowserSubscription();
    if (!subscription) return;
    const { error } = await supabase
      .from('push_subscriptions')
      .upsert(subscriptionRow(userId, subscription), { onConflict: 'endpoint' });
    if (error) {
      console.warn('Inscrição de push é de outra conta; cancelando neste aparelho.', error.message);
      await subscription.unsubscribe();
    }
  } catch (err) {
    console.error('Erro ao sincronizar push:', err);
  }
}

// Ao sair da conta: apaga a linha (ainda com sessão) e cancela a inscrição
// do navegador, senão o próximo a entrar no aparelho receberia os avisos.
export async function releaseDevicePush(): Promise<void> {
  try {
    const subscription = await currentBrowserSubscription();
    if (!subscription) return;
    const { error } = await supabase.from('push_subscriptions').delete().eq('endpoint', subscription.endpoint);
    if (error) console.warn('Não consegui apagar a inscrição de push no banco:', error.message);
    await subscription.unsubscribe();
  } catch (err) {
    console.error('Erro ao cancelar push ao sair:', err);
  }
}

// Sessão encerrada sem passar pelo signOut do app (expirou, saiu em outra
// aba): sem sessão não dá pra apagar a linha, mas cancelar a inscrição já
// corta os avisos — o web-push-notify apaga a linha no próximo 410.
export async function dropBrowserSubscription(): Promise<void> {
  try {
    await (await currentBrowserSubscription())?.unsubscribe();
  } catch (err) {
    console.error('Erro ao cancelar a inscrição de push:', err);
  }
}
