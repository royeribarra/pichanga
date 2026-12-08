'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ErrorMsg, Field } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { POSITIONS } from '@/lib/types';

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
        position: f.get('position'),
        level: Number(f.get('level')),
      });
      router.push('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Error de conexión');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="card mx-auto max-w-sm space-y-4">
      <h1 className="text-3xl font-bold">Únete a la pichanga</h1>
      <ErrorMsg error={error} />
      <Field label="Nombre completo (solo lo ve el organizador)" id="name">
        <input id="name" name="name" required minLength={2} maxLength={60} autoComplete="name" className="input" />
      </Field>
      <Field label="Alias (cómo te verán en cancha)" id="alias">
        <input id="alias" name="alias" required minLength={3} maxLength={20} pattern="[\p{L}\p{N}._\-]{3,20}" title="3 a 20 caracteres: letras, números, punto, guion o guion bajo" autoComplete="nickname" className="input" />
      </Field>
      <Field label="Email" id="email">
        <input id="email" name="email" type="email" required autoComplete="email" className="input" />
      </Field>
      <Field label="Contraseña (mín. 8 caracteres)" id="password">
        <input id="password" name="password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" className="input" />
      </Field>
      <Field label="Posición principal (básquetbol)" id="position">
        <select id="position" name="position" defaultValue="SF" className="input">
          {POSITIONS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Tu nivel (1.0 a 5.0, autoevaluado)" id="level">
        <input id="level" name="level" type="number" min={1} max={5} step={0.5} defaultValue={3} required className="input" />
      </Field>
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
  );
}
