import { ref } from 'vue';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/composables/useAuth';

// Web Push subscription flow — pedir permissão, inscrever no push service do
// browser e persistir endpoint+keys em public.push_subscriptions. Consumido
// pelo trigger_notify_web_push()/web-push-notify (fan-out de public.notifications,
// mesmo padrão do Telegram). NÃO confundir com useUserNotifications (sino
// in-app) nem useNotification (toast) — este composable só cuida da
// inscrição de push do device atual.

// applicationServerKey exige Uint8Array, mas a VAPID pública vem em
// base64url — conversão padrão recomendada pela spec Push API.
function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}

export function usePushNotifications() {
  const { user } = useAuth();
  const supported = 'serviceWorker' in navigator && 'PushManager' in window;
  const subscribing = ref(false);
  const subscribed = ref(false);

  const checkSubscription = async () => {
    if (!supported) return false;
    const registration = await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    subscribed.value = !!existing;
    return subscribed.value;
  };

  const subscribe = async () => {
    if (!supported || !user.value) return false;
    const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY;
    if (!vapidPublicKey) {
      console.error('VITE_VAPID_PUBLIC_KEY não configurada.');
      return false;
    }

    subscribing.value = true;
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') return false;

      const registration = await navigator.serviceWorker.ready;
      const pushSubscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      });

      const json = pushSubscription.toJSON();
      const { error } = await supabase.from('push_subscriptions').upsert({
        user_id: user.value.id,
        endpoint: json.endpoint,
        p256dh: json.keys?.p256dh,
        auth: json.keys?.auth,
        user_agent: navigator.userAgent,
      }, { onConflict: 'endpoint' });
      if (error) throw error;

      subscribed.value = true;
      return true;
    } catch (err) {
      console.error('Erro ao inscrever push:', err);
      return false;
    } finally {
      subscribing.value = false;
    }
  };

  const unsubscribe = async () => {
    if (!supported) return;
    const registration = await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    if (!existing) return;
    await supabase.from('push_subscriptions').delete().eq('endpoint', existing.endpoint);
    await existing.unsubscribe();
    subscribed.value = false;
  };

  return { supported, subscribing, subscribed, checkSubscription, subscribe, unsubscribe };
}
