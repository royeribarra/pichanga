'use client';
import { useEffect, useRef, useState } from 'react';
/** Mínimo de la API de Google Identity Services que usamos. */
interface GoogleId {
  initialize(opts: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: 'popup'; context?: 'signin' | 'signup' | 'use' }): void;
  renderButton(el: HTMLElement, opts: Record<string, string | number>): void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}
export const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
const SCRIPT = 'https://accounts.google.com/gsi/client';
let loading: Promise<void> | null = null;
function loadScript() {
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loading = null;
      reject(new Error('No se pudo cargar Google'));
    };
    document.head.appendChild(s);
  });
  return loading;
}
/** Botón oficial "Continuar con Google". No se muestra si falta NEXT_PUBLIC_GOOGLE_CLIENT_ID. */
export function GoogleSignIn({ onCredential, context = 'signin' }: { onCredential: (credential: string) => void; context?: 'signin' | 'signup' }) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onCredential);
  cb.current = onCredential;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    let cancelled = false;
    loadScript()
      .then(() => {
        const g = window.google?.accounts.id;
        if (cancelled || !g || !ref.current) return;
        g.initialize({ client_id: GOOGLE_CLIENT_ID!, callback: (r) => cb.current(r.credential), ux_mode: 'popup', context });
        g.renderButton(ref.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text: context === 'signup' ? 'signup_with' : 'continue_with',
          locale: 'es',
          width: Math.min(ref.current.offsetWidth || 320, 400),
        });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [context]);
  if (!GOOGLE_CLIENT_ID) return null;
  return (
    <div>
      <div ref={ref} className="flex min-h-[44px] justify-center" />
      {failed && <p className="text-center text-sm text-stone-600">No se pudo cargar el botón de Google. Revisa tu conexión o usa tu correo.</p>}
    </div>
  );
}
