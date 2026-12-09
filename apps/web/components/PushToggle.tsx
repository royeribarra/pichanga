'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { sendSubscription } from '@/lib/push';
type State =
  | { kind: 'loading' }
  | { kind: 'off-server' } // el servidor no tiene claves VAPID
  | { kind: 'unsupported'; ios: boolean }
  | { kind: 'denied' }
  | { kind: 'ready'; on: boolean };
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
function keyToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
async function currentSubscription() {
  const reg = await navigator.serviceWorker.getRegistration('/');
  return reg ? reg.pushManager.getSubscription() : null;
}
/** Activa o desactiva los avisos push en este dispositivo. */
export function PushToggle() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    if (!supported) return setState({ kind: 'unsupported', ios: isIos() && !isStandalone() });
    const cfg = await api<{ enabled: boolean }>('/push/config').catch(() => ({ enabled: false }));
    if (!cfg.enabled) return setState({ kind: 'off-server' });
    if (Notification.permission === 'denied') return setState({ kind: 'denied' });
    setState({ kind: 'ready', on: !!(await currentSubscription()) && Notification.permission === 'granted' });
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  async function enable() {
    const cfg = await api<{ publicKey: string | null }>('/push/config');
    if (!cfg.publicKey) throw new Error('Las notificaciones no están disponibles por ahora');
    if ((await Notification.requestPermission()) !== 'granted') return;
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(cfg.publicKey) }));
    await sendSubscription(sub);
  }
  async function disable() {
    const sub = await currentSubscription();
    if (!sub) return;
    await api('/push/subscribe', { method: 'DELETE', body: { endpoint: sub.endpoint } }).catch(() => undefined);
    await sub.unsubscribe();
  }
  async function toggle() {
    if (state.kind !== 'ready') return;
    setBusy(true);
    setError('');
    try {
      if (state.on) await disable();
      else await enable();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cambiar la configuración');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card" aria-labelledby="push">
      <h2 id="push" className="mb-1 font-semibold">
        Notificaciones
      </h2>
      <p className="mb-3 text-sm text-stone-600">
        Te avisamos cuando se libera un cupo, validan o rechazan tu pago, o se cancela una pichanga. Si organizas, también cuando suben un comprobante.
      </p>
      {state.kind === 'loading' && <p className="text-sm text-stone-600">Comprobando…</p>}
      {state.kind === 'off-server' && <p className="text-sm text-stone-600">Las notificaciones aún no están habilitadas en este servidor.</p>}
      {state.kind === 'unsupported' && (
        <p className="text-sm text-stone-600">
          {state.ios
            ? 'En iPhone/iPad (iOS 16.4 o más) primero instala la app: abre esta página en Safari, toca Compartir y elige «Agregar a pantalla de inicio». Luego ábrela desde el ícono y vuelve aquí.'
            : 'Este navegador no admite notificaciones.'}
        </p>
      )}
      {state.kind === 'denied' && (
        <p className="text-sm text-stone-600">Bloqueaste las notificaciones para este sitio. Permítelas desde la configuración del navegador y vuelve a intentarlo.</p>
      )}
      {state.kind === 'ready' && (
        <button type="button" onClick={toggle} disabled={busy} className={state.on ? 'btn-ghost' : 'btn-primary'}>
          {busy ? 'Un momento…' : state.on ? 'Desactivar en este dispositivo' : 'Activar en este dispositivo'}
        </button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </section>
  );
}
