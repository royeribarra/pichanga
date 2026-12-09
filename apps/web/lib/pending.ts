'use client';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from './api';
/** Evento de ventana para pedir que se recuente (después de confirmar o rechazar un comprobante). */
export const PENDING_CHANGED = 'pichanga:pending-changed';
export const notifyPendingChanged = () => window.dispatchEvent(new Event(PENDING_CHANGED));
/**
 * Cuántos comprobantes esperan revisión en mis organizadores. Se actualiza al navegar, cada minuto, al volver a la
 * pestaña y cuando alguna pantalla avisa que cambió. `null` si no aplica (no es organizador).
 */
export function usePendingCount(enabled: boolean) {
  const [count, setCount] = useState<number | null>(null);
  const pathname = usePathname();
  useEffect(() => {
    if (!enabled) return setCount(null);
    let alive = true;
    const load = () =>
      api<{ count: number }>('/reservations/pending/count')
        .then((r) => alive && setCount(r.count))
        .catch(() => undefined);
    void load();
    const timer = setInterval(load, 60_000);
    const onVisible = () => document.visibilityState === 'visible' && void load();
    window.addEventListener(PENDING_CHANGED, load);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener(PENDING_CHANGED, load);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, pathname]);
  return count;
}
