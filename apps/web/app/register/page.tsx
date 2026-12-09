'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { GoogleAuthFlow } from '@/components/GoogleAuthFlow';
import { AliasField, LevelField, PrivacyConsent } from '@/components/SignupBits';
import { SportsPicker } from '@/components/SportsPicker';
import { ErrorMsg, Field } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { SportProfile } from '@/lib/types';

export default function RegisterPage() {
  const { register } = useAuth();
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
      await register({
        name: f.get('name'),
        alias: f.get('alias'),
        email: f.get('email'),
        password: f.get('password'),
        phone: f.get('phone') || undefined,
        acceptPrivacy: f.get('acceptPrivacy') === 'on',
        sports,
        // El nivel es de básquetbol: solo se pide y envía si lo juega. La posición (opcional) va dentro de cada deporte.
        ...(basket && { level: Number(f.get('level')) }),
      });
      router.push('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Error de conexión');
    } finally {
      setBusy(false);
    }
  }

  return (
    <GoogleAuthFlow title="Únete a la pichanga" context="signup">
      <form onSubmit={onSubmit} className="space-y-4">
        <ErrorMsg error={error} />
        <Field label="Nombre completo (solo lo ve el organizador)" id="name">
          <input id="name" name="name" required minLength={2} maxLength={60} autoComplete="name" className="input" />
        </Field>
        <AliasField />
        <Field label="Email" id="email">
          <input id="email" name="email" type="email" required autoComplete="email" className="input" />
        </Field>
        <Field label="Celular (opcional)" id="phone">
          <input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} placeholder="987 654 321" className="input" />
          <p className="mt-1 text-xs text-stone-600">
            Solo lo ven los organizadores de los eventos en los que te inscribas, por si necesitan llamarte. Nunca aparece en listas públicas. Si no eres de Perú,
            empieza con tu código de país (+54…).
          </p>
        </Field>
        <Field label="Contraseña (mín. 8 caracteres)" id="password">
          <input id="password" name="password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" className="input" />
        </Field>
        <SportsPicker value={sports} onChange={setSports} />
        {basket && <LevelField />}
        <PrivacyConsent />
        <button disabled={busy} className="btn-primary w-full">
          {busy ? 'Creando…' : 'Crear cuenta'}
        </button>
        <p className="text-center text-sm text-stone-600">
          ¿Ya tienes cuenta?{' '}
          <Link href="/login" className="font-semibold text-brand-700 underline">
            Ingresa
          </Link>
        </p>
      </form>
    </GoogleAuthFlow>
  );
}
