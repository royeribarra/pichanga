'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { formatPhone } from '@/lib/phone';
import { OrganizerAvatar } from '@/components/OrganizerAvatar';
import { Badge, ErrorMsg } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { SPORT_OPTIONS, type AdminOrganizer, type AdminUser } from '@/lib/types';

const fmt = (iso: string) => new Date(iso).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' });

export function OrganizersList() {
  const [rows, setRows] = useState<AdminOrganizer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [target, setTarget] = useState<AdminOrganizer | null>(null);
  const [alsoCancel, setAlsoCancel] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = () =>
    api<AdminOrganizer[]>('/admin/organizers')
      .then(setRows)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Error de conexión'));
  useEffect(() => {
    load();
  }, []);

  async function run(fn: () => Promise<unknown>, ok: (r: any) => string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setNotice(ok(await fn()));
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error de conexión');
    } finally {
      setBusy(false);
      setTarget(null);
      setAlsoCancel(false);
    }
  }

  return (
    <section className="card overflow-x-auto" aria-labelledby="lista-org">
      <h2 id="lista-org" className="mb-2 font-semibold">
        Organizadores {rows && `(${rows.length})`}
      </h2>
      <ErrorMsg error={error} />
      {notice && (
        <p role="status" className="mb-2 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
          {notice}
        </p>
      )}
      {!rows && !error && <p className="text-sm text-stone-500">Cargando…</p>}
      {rows?.length === 0 && <p className="text-sm text-stone-500">Aún no hay organizadores.</p>}
      {rows && rows.length > 0 && (
        <table className="w-full text-left text-sm">
          <thead className="text-stone-500">
            <tr>
              <th scope="col" className="py-1">Organizador</th>
              <th scope="col">Dueño</th>
              <th scope="col">Hosts</th>
              <th scope="col">Pichangas</th>
              <th scope="col">Creado</th>
              <th scope="col">Estado</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.id} className="border-t border-stone-100 align-top">
                <th scope="row" className={`py-2 font-medium ${o.active ? '' : 'text-stone-500'}`}>
                  <span className="flex items-center gap-2">
                    <OrganizerAvatar id={o.id} name={o.name} logoVersion={o.logoVersion} size={28} />
                    <Link href={`/organizers/${o.id}`} className="underline">
                      {o.name}
                    </Link>
                  </span>
                </th>
                <td>
                  {o.owner ? (
                    <>
                      {o.owner.alias}
                      <span className="block text-xs text-stone-500">{o.owner.name} · {o.owner.email}</span>
                    </>
                  ) : (
                    '—'
                  )}
                </td>
                <td>{o.hosts}</td>
                <td>
                  {o.events}
                  {o.activeEvents > 0 && <span className="text-xs text-green-700"> ({o.activeEvents} activas)</span>}
                </td>
                <td className="whitespace-nowrap">{fmt(o.createdAt)}</td>
                <td>
                  {o.active ? <Badge tone="green">Activo</Badge> : <Badge tone="red">Desactivado</Badge>}
                  {!o.active && o.deactivationReason && <span className="block text-xs text-stone-500">{o.deactivationReason}</span>}
                  <button
                    disabled={busy}
                    className="btn-ghost mt-1 px-2 py-1 text-xs"
                    onClick={() => (o.active ? setTarget(o) : run(() => api(`/organizers/${o.id}/activate`, { method: 'POST' }), () => `Reactivado: ${o.name}`))}
                  >
                    {o.active ? 'Desactivar' : 'Reactivar'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {target && (
        <ConfirmDialog
          title={`¿Desactivar a ${target.name}?`}
          confirmLabel="Sí, desactivar"
          reasonLabel="Motivo (opcional, lo ven sus hosts)"
          busy={busy}
          onCancel={() => {
            setTarget(null);
            setAlsoCancel(false);
          }}
          onConfirm={(reason) =>
            run(
              () => api(`/organizers/${target.id}/deactivate`, { method: 'POST', body: { reason, cancelActiveEvents: alsoCancel } }),
              (res) => `Desactivado: ${target.name}${res.cancelledEvents ? ` · ${res.cancelledEvents} pichanga(s) cancelada(s)` : ''}`,
            )
          }
        >
          <p>Esto es lo que va a pasar:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>No podrá crear pichangas nuevas</strong> y dejará de aparecer en el listado público de organizadores.
            </li>
            <li>
              Sus {target.activeEvents} pichanga(s) activa(s) <strong>siguen funcionando</strong> salvo que marques la opción de abajo.
            </li>
            <li>Sus hosts conservan acceso a su panel y a sus pichangas existentes.</li>
            <li>Puedes reactivarlo cuando quieras.</li>
          </ul>
          <label className="flex items-start gap-2 rounded-lg bg-red-50 p-2 text-red-900">
            <input type="checkbox" className="mt-1 h-4 w-4" checked={alsoCancel} onChange={(e) => setAlsoCancel(e.target.checked)} />
            <span>
              Cancelar también sus {target.activeEvents} pichanga(s) abierta(s) o en curso. Los jugadores verán el aviso de cancelación y los
              pagos ya recibidos los devuelve el organizador.
            </span>
          </label>
        </ConfirmDialog>
      )}
    </section>
  );
}

export function PlayersList() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: AdminUser[]; total: number; pageSize: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [action, setAction] = useState<{ kind: 'suspend' | 'delete'; user: AdminUser } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const { user: me } = useAuth();
  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(ok);
      setReload((n) => n + 1);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error de conexión');
    } finally {
      setBusy(false);
      setAction(null);
    }
  }
  // Una búsqueda nueva vuelve a la primera página.
  useEffect(() => setPage(1), [q]);
  useEffect(() => {
    const t = setTimeout(() => {
      api<{ items: AdminUser[]; total: number; pageSize: number }>(`/admin/users?q=${encodeURIComponent(q.trim())}&page=${page}`)
        .then((r) => {
          setData(r);
          setError(null);
        })
        .catch((e) => setError(e instanceof ApiError ? e.message : 'Error de conexión'));
    }, 250);
    return () => clearTimeout(t);
  }, [q, page, reload]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section className="card space-y-3" aria-labelledby="lista-jug">
      <h2 id="lista-jug" className="font-semibold">
        Jugadores {data && `(${data.total})`}
      </h2>
      <div>
        <label htmlFor="q" className="label">
          Buscar por alias, nombre o email
        </label>
        <input id="q" className="input" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
      </div>
      <ErrorMsg error={error} />
      {notice && (
        <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
          {notice}
        </p>
      )}
      {!data && !error && <p className="text-sm text-stone-500">Cargando…</p>}
      {data?.items.length === 0 && <p className="text-sm text-stone-500">Sin resultados.</p>}
      {data && data.items.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-stone-500">
              <tr>
                <th scope="col" className="py-1">Alias</th>
                <th scope="col">Nombre y email</th>
                <th scope="col">Deportes</th>
                <th scope="col">Nivel</th>
                <th scope="col">Organizador</th>
                <th scope="col">Alta</th>
                <th scope="col">Estado</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((u) => (
                <tr key={u.id} className="border-t border-stone-100 align-top">
                  <th scope="row" className="py-2 font-medium">
                    {u.alias} {u.role === 'ADMIN' && <Badge tone="red">Admin</Badge>}
                  </th>
                  <td>
                    {u.name}
                    <span className="block text-xs text-stone-500">{u.email}</span>
                    {u.phone && <span className="block text-xs text-stone-500">{formatPhone(u.phone)}</span>}
                  </td>
                  <td>
                    {u.sports.length === 0 ? (
                      <span className="text-stone-400">—</span>
                    ) : (
                      u.sports.map((s) => (s.position ? `${SPORT_OPTIONS.find((o) => o.value === s.sport)?.label ?? s.sport} (${s.position})` : (SPORT_OPTIONS.find((o) => o.value === s.sport)?.label ?? s.sport))).join(', ')
                    )}
                  </td>
                  <td>{u.level.toFixed(2)}</td>
                  <td>
                    {u.organizers.length === 0 ? (
                      <span className="text-stone-400">—</span>
                    ) : (
                      <ul className="space-y-0.5">
                        {u.organizers.map((o) => (
                          <li key={o.id}>
                            <Link href={`/organizers/${o.id}`} className="underline">
                              {o.name}
                            </Link>{' '}
                            <span className="text-xs text-stone-500">{o.role === 'OWNER' ? 'dueño' : 'host'}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td className="whitespace-nowrap">{fmt(u.createdAt)}</td>
                  <td>
                    {u.deletedAt ? (
                      <Badge tone="stone">Eliminada</Badge>
                    ) : u.active ? (
                      <Badge tone="green">Activa</Badge>
                    ) : (
                      <>
                        <Badge tone="red">Suspendida</Badge>
                        {u.suspensionReason && <span className="block text-xs text-stone-500">{u.suspensionReason}</span>}
                      </>
                    )}
                    {!u.deletedAt && u.role !== 'ADMIN' && u.id !== me?.id && (
                      <span className="mt-1 flex flex-col items-start gap-1">
                        {u.active ? (
                          <button disabled={busy} className="btn-ghost px-2 py-1 text-xs" onClick={() => setAction({ kind: 'suspend', user: u })}>
                            Suspender
                          </button>
                        ) : (
                          <button
                            disabled={busy}
                            className="btn-ghost px-2 py-1 text-xs"
                            onClick={() => run(() => api(`/admin/users/${u.id}/reactivate`, { method: 'POST' }), `Reactivada: ${u.alias}`)}
                          >
                            Reactivar
                          </button>
                        )}
                        <button
                          disabled={busy}
                          className="px-2 py-1 text-xs font-semibold text-red-700 underline"
                          onClick={() => setAction({ kind: 'delete', user: u })}
                        >
                          Eliminar
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {action?.kind === 'suspend' && (
        <ConfirmDialog
          title={`¿Suspender a ${action.user.alias}?`}
          confirmLabel="Sí, suspender"
          reasonLabel="Motivo (opcional, solo lo ves tú)"
          busy={busy}
          onCancel={() => setAction(null)}
          onConfirm={(reason) =>
            run(() => api(`/admin/users/${action.user.id}/suspend`, { method: 'POST', body: { reason } }), `Suspendida: ${action.user.alias}`)
          }
        >
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>No podrá entrar</strong> y sus sesiones abiertas se cierran al instante.
            </li>
            <li>Sus inscripciones y datos se conservan. Si tiene cupo en una pichanga, el organizador puede quitarlo.</li>
            <li>Puedes reactivarla cuando quieras.</li>
          </ul>
        </ConfirmDialog>
      )}
      {action?.kind === 'delete' && (
        <ConfirmDialog
          title={`¿Eliminar la cuenta de ${action.user.alias}?`}
          confirmLabel="Sí, eliminar para siempre"
          busy={busy}
          onCancel={() => setAction(null)}
          onConfirm={() =>
            run(() => api(`/admin/users/${action.user.id}`, { method: 'DELETE' }), `Cuenta eliminada: ${action.user.alias}`)
          }
        >
          <p>
            <strong>No se puede deshacer.</strong> Úsalo cuando la persona pida borrar sus datos o para cuentas de prueba.
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Se borran su nombre, correo, celular, alias, deportes, vínculo con Google, notificaciones y comprobantes de pago.</li>
            <li>Sale de los organizadores donde es host. Si es dueño de alguno, no se puede eliminar hasta pasarlo a otro dueño.</li>
            <li>Se cancelan sus inscripciones en pichangas que aún no empiezan y el cupo pasa a la lista de espera.</li>
            <li>Los partidos ya jugados se conservan como «Usuario eliminado».</li>
          </ul>
        </ConfirmDialog>
      )}
      {pages > 1 && (
        <nav aria-label="Paginación" className="flex items-center justify-between text-sm">
          <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Anterior
          </button>
          <span>
            Página {page} de {pages}
          </span>
          <button className="btn-ghost" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
            Siguiente
          </button>
        </nav>
      )}
    </section>
  );
}
