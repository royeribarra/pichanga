'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { GoogleAuthFlow } from '@/components/GoogleAuthFlow';
import { ErrorMsg, Field } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await login(String(f.get('email')), String(f.get('password')));
      router.push('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Error de conexión');
    } finally {
      setBusy(false);
    }
  }

  return (
    <GoogleAuthFlow title="¡Qué bueno verte!" context="signin">
      <form onSubmit={onSubmit} className="space-y-4">
        <ErrorMsg error={error} />
        <Field label="Email" id="email">
          <input id="email" name="email" type="email" required autoComplete="email" className="input" />
        </Field>
        <Field label="Contraseña" id="password">
          <input id="password" name="password" type="password" required autoComplete="current-password" className="input" />
        </Field>
        <button disabled={busy} className="btn-primary w-full">
          {busy ? 'Ingresando…' : 'Ingresar'}
        </button>
        <p className="text-center text-sm text-stone-600">
          ¿Sin cuenta?{' '}
          <Link href="/register" className="font-semibold text-brand-700 underline">
            Regístrate
          </Link>
        </p>
      </form>
    </GoogleAuthFlow>
  );
}
