import { api } from './api';
async function deviceSubscription() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  const reg = await navigator.serviceWorker.getRegistration('/');
  return (await reg?.pushManager.getSubscription()) ?? null;
}
/** Registra (o reasigna) en el servidor la suscripción del navegador a nombre de la sesión actual. */
export async function sendSubscription(sub: PushSubscription) {
  const j = sub.toJSON();
  if (!j.endpoint || !j.keys?.p256dh || !j.keys.auth) throw new Error('El navegador no entregó los datos de suscripción');
  await api('/push/subscribe', { method: 'POST', body: { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth } });
}
/**
 * Al iniciar sesión: si este dispositivo ya tenía los avisos activados, pasan a la cuenta actual. Evita que siga
 * recibiendo los de otra cuenta que no cerró sesión (por ejemplo, porque venció su sesión).
 */
export async function syncPushSubscription() {
  try {
    const sub = await deviceSubscription();
    if (sub && Notification.permission === 'granted') await sendSubscription(sub);
  } catch {
    /* sin push no se rompe nada */
  }
}
/** Al cerrar sesión: quita la suscripción push de este dispositivo para que no reciba avisos de la cuenta anterior. */
export async function dropPushSubscription() {
  try {
    const sub = await deviceSubscription();
    if (!sub) return;
    await api('/push/subscribe', { method: 'DELETE', body: { endpoint: sub.endpoint } }).catch(() => undefined);
    await sub.unsubscribe();
  } catch {
    /* no bloquea el cierre de sesión */
  }
}
