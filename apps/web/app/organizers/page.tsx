'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { OrganizerAvatar } from '@/components/OrganizerAvatar';
import { Badge, ErrorMsg, Field } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Organizer, OrganizerRequest } from '@/lib/types';

const TONE = { PENDIENTE: 'orange', APROBADA: 'green', RECHAZADA: 'red' } as const;

export default function OrganizersPage() {
  const { user } = useAuth();
  const [all, setAll] = useState<Organizer[]>([]);
  const [requests, setRequests] = useState<OrganizerRequest[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = () => {
    api<Organizer[]>('/organizers').then(setAll).catch((e) => setError(e instanceof ApiError ? e.message : 'Error de conexión'));
    if (user) api<OrganizerRequest[]>('/organizers/requests/mine').then(setRequests).catch(() => undefined);
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  async function onRequest(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setBusy(true);
    setError(null);
    setSent(false);
    try {
      await api('/organizers/requests', {
        method: 'POST',
        body: {
          name: f.get('name'),
          description: f.get('description') || undefined,
          coordinatedWithAdmin: f.get('coordinated') === 'on',
        },
      });
      form.reset();
      setSent(true);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Error de conexión');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-bold">Organizadores</h1>
      <ul className="grid gap-3 sm:grid-cols-2">
        {all.map((o) => (
          <li key={o.id}>
            <Link href={`/organizers/${o.id}`} className="card block hover:border-brand-500">
              <div className="flex items-center gap-3">
                <OrganizerAvatar id={o.id} name={o.name} logoVersion={o.logoVersion} size={48} />
                <h2 className="font-semibold">{o.name}</h2>
              </div>
              {o.description && <p className="mt-2 text-sm text-stone-600">{o.description}</p>}
            </Link>
          </li>
        ))}
      </ul>
      {all.length === 0 && <p className="text-sm text-stone-500">Aún no hay organizadores.</p>}

      {user ? (
        <>
          <details className="card">
            <summary className="cursor-pointer font-semibold">Solicitar ser organizador</summary>
            <form onSubmit={onRequest} className="mt-3 space-y-3">
              <p className="text-sm text-stone-600">
                Los organizadores (ej.: Proplay, Chifafest) los aprueba el administrador. Habla primero con él y luego envía tu
                solicitud para que la apruebe.
              </p>
              <ErrorMsg error={error} />
              {sent && (
                <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
                  Solicitud enviada. El administrador la revisará.
                </p>
              )}
              <Field label="Nombre del organizador" id="name">
                <input id="name" name="name" required minLength={2} maxLength={60} className="input" />
              </Field>
              <Field label="Descripción (opcional)" id="description">
                <textarea id="description" name="description" maxLength={500} rows={2} className="input" />
              </Field>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="coordinated" required className="mt-1 h-4 w-4" />
                <span>Coordiné con el administrador la creación de este organizador</span>
              </label>
              <button disabled={busy} className="btn-primary">
                {busy ? 'Enviando…' : 'Enviar solicitud'}
              </button>
            </form>
          </details>

          {requests.length > 0 && (
            <section className="card" aria-labelledby="mis-sol">
              <h2 id="mis-sol" className="mb-2 font-semibold">
                Mis solicitudes
              </h2>
              <ul className="space-y-1 text-sm">
                {requests.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{r.name}</span>
                    <Badge tone={TONE[r.status]}>{r.status}</Badge>
                    {r.decisionNote && <span className="text-stone-500">· {r.decisionNote}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : (
        <p className="text-sm">
          <Link href="/login" className="font-semibold text-brand-700 underline">
            Ingresa
          </Link>{' '}
          para solicitar ser organizador.
        </p>
      )}
    </div>
  );
}
