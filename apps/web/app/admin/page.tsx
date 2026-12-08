'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { OrganizersList, PlayersList } from '@/components/AdminLists';
import { ErrorMsg, Field } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { OrganizerRequest } from '@/lib/types';

export default function AdminPage() {
  const { user, loading } = useAuth();
  const [pending, setPending] = useState<OrganizerRequest[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'solicitudes' | 'organizadores' | 'jugadores'>('solicitudes');
  const isAdmin = user?.role === 'ADMIN';

  const load = () =>
    api<OrganizerRequest[]>('/organizers/requests').then(setPending).catch((e) => setError(e instanceof ApiError ? e.message : 'Error'));
  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin]);

  async function act(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(ok);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error de conexión');
    } finally {
      setBusy(false);
    }
  }

  async function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    await act(
      () => api('/organizers', { method: 'POST', body: { name: f.get('name'), description: f.get('description') || undefined, ownerEmail: f.get('ownerEmail') } }),
      'Organizador creado.',
    );
    form.reset();
  }

  if (loading) return <p className="text-stone-500">Cargando…</p>;
  if (!isAdmin) return <ErrorMsg error="Solo el administrador puede ver esta página." />;

  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-bold">Administración</h1>
      <div role="tablist" aria-label="Secciones de administración" className="flex gap-1 border-b border-stone-200">
        {(
          [
            ['solicitudes', `Solicitudes (${pending.length})`],
            ['organizadores', 'Organizadores'],
            ['jugadores', 'Jugadores'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            id={`tab-${key}`}
            aria-selected={tab === key}
            aria-controls={`panel-${key}`}
            onClick={() => setTab(key)}
            className={`-mb-px rounded-t-lg border border-b-0 px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-brand-600 ${
              tab === key ? 'border-stone-200 bg-white text-brand-700' : 'border-transparent text-stone-600 hover:text-stone-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'organizadores' && (
        <div role="tabpanel" id="panel-organizadores" aria-labelledby="tab-organizadores">
          <OrganizersList />
        </div>
      )}
      {tab === 'jugadores' && (
        <div role="tabpanel" id="panel-jugadores" aria-labelledby="tab-jugadores">
          <PlayersList />
        </div>
      )}

      {tab === 'solicitudes' && (
      <div role="tabpanel" id="panel-solicitudes" aria-labelledby="tab-solicitudes" className="space-y-4">
      <ErrorMsg error={error} />
      {notice && (
        <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
          {notice}
        </p>
      )}

      <section className="card space-y-3" aria-labelledby="sol">
        <h2 id="sol" className="font-semibold">
          Solicitudes de organizador pendientes ({pending.length})
        </h2>
        {pending.length === 0 && <p className="text-sm text-stone-500">No hay solicitudes pendientes.</p>}
        {pending.map((r) => (
          <div key={r.id} className="rounded-lg border border-stone-200 p-3">
            <p className="font-medium">{r.name}</p>
            {r.description && <p className="text-sm text-stone-600">{r.description}</p>}
            <p className="mt-1 text-xs text-stone-500">
              Solicita: {r.requester?.name} · {r.requester?.email}
            </p>
            <div className="mt-2 flex gap-2">
              <button
                disabled={busy}
                className="btn-primary"
                onClick={() => act(() => api(`/organizers/requests/${r.id}/approve`, { method: 'POST' }), `Aprobado: ${r.name}`)}
              >
                Aprobar
              </button>
              <button
                disabled={busy}
                className="btn-danger"
                onClick={() => {
                  const note = prompt('Motivo del rechazo (opcional)') ?? undefined;
                  act(() => api(`/organizers/requests/${r.id}/reject`, { method: 'POST', body: { note } }), `Rechazado: ${r.name}`);
                }}
              >
                Rechazar
              </button>
            </div>
          </div>
        ))}
      </section>

      <form onSubmit={onCreate} className="card space-y-3">
        <h2 className="font-semibold">Crear organizador directamente</h2>
        <Field label="Nombre" id="name">
          <input id="name" name="name" required minLength={2} maxLength={60} className="input" />
        </Field>
        <Field label="Descripción (opcional)" id="description">
          <textarea id="description" name="description" maxLength={500} rows={2} className="input" />
        </Field>
        <Field label="Email del dueño (debe tener cuenta)" id="ownerEmail">
          <input id="ownerEmail" name="ownerEmail" type="email" required className="input" />
        </Field>
        <button disabled={busy} className="btn-primary">
          Crear organizador
        </button>
      </form>
      </div>
      )}
    </div>
  );
}
