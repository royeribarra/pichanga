'use client';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import { GOOGLE_CLIENT_ID, GoogleSignIn } from '@/components/GoogleSignIn';
import { AliasField, LevelField, OrDivider, PrivacyConsent } from '@/components/SignupBits';
import { SportsPicker } from '@/components/SportsPicker';
import { ErrorMsg } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useAuth, type GoogleSignup } from '@/lib/auth';
import type { SportProfile } from '@/lib/types';
/**
 * Pantalla de acceso: botón de Google arriba y, debajo, el formulario con correo (children).
 * Si la cuenta de Google es nueva, se reemplaza todo por el paso corto para completar el registro.
 */
export function GoogleAuthFlow({ title, context, children }: { title: string; context: 'signin' | 'signup'; children: ReactNode }) {
  const { googleLogin } = useAuth();
  const router = useRouter();
  const [pending, setPending] = useState<{ credential: string; info: GoogleSignup } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function onCredential(credential: string) {
    setBusy(true);
    setError(null);
    try {
      const info = await googleLogin(credential);
      if (info) setPending({ credential, info });
      else router.push('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Error de conexión');
    } finally {
      setBusy(false);
    }
  }
  if (pending) return <CompleteGoogleSignup credential={pending.credential} info={pending.info} onCancel={() => setPending(null)} />;
  return (
    <div className="card mx-auto max-w-sm space-y-4">
      <h1 className="text-3xl font-bold">{title}</h1>
      {GOOGLE_CLIENT_ID && (
        <>
          <ErrorMsg error={error} />
          <GoogleSignIn onCredential={onCredential} context={context} />
          {busy && <p className="text-center text-sm text-stone-600">Conectando con Google…</p>}
          <OrDivider text="o con tu correo" />
        </>
      )}
      {children}
    </div>
  );
}
function CompleteGoogleSignup({ credential, info, onCancel }: { credential: string; info: GoogleSignup; onCancel: () => void }) {
  const { googleRegister } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sports, setSports] = useState<SportProfile[]>([{ sport: 'BASQUETBOL', position: null }]);
  const basket = sports.some((s) => s.sport === 'BASQUETBOL');
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await googleRegister({
        credential,
        alias: f.get('alias'),
        acceptPrivacy: f.get('acceptPrivacy') === 'on',
        sports,
        ...(basket && { level: Number(f.get('level')) }),
      });
      router.push('/');
    } catch (err) {
      // El ID token de Google vence en 1 hora: si pasó, hay que volver a tocar el botón.
      if (err instanceof ApiError && err.status === 401) {
        setError('Tu sesión de Google venció. Vuelve a tocar «Continuar con Google».');
      } else setError(err instanceof ApiError ? err.message : 'Error de conexión');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={onSubmit} className="card mx-auto max-w-sm space-y-4">
      <h1 className="text-3xl font-bold">Último paso</h1>
      <p className="text-sm text-stone-600">
        Entrarás con <strong>{info.email}</strong>
        {info.name && (
          <>
            {' '}
            como <strong>{info.name}</strong> (tu nombre solo lo ve el organizador)
          </>
        )}
        .
      </p>
      <ErrorMsg error={error} />
      <AliasField defaultValue={info.suggestedAlias ?? undefined} />
      <SportsPicker value={sports} onChange={setSports} />
      {basket && <LevelField />}
      <PrivacyConsent />
      <button disabled={busy} className="btn-primary w-full">
        {busy ? 'Creando…' : 'Crear cuenta'}
      </button>
      <button type="button" onClick={onCancel} className="btn-ghost w-full">
        Usar otra cuenta
      </button>
      <p className="text-center text-xs text-stone-600">Tu celular lo puedes agregar después en tu perfil.</p>
    </form>
  );
}
