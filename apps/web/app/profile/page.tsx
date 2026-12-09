'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { PushToggle } from '@/components/PushToggle';
import { OrganizerAvatar } from '@/components/OrganizerAvatar';
import { SportsPicker } from '@/components/SportsPicker';
import { Badge, ErrorMsg, Field } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { PlayerStats, SportProfile } from '@/lib/types';

export default function ProfilePage() {
  const { user, organizers, loading, updateProfile } = useAuth();
  const router = useRouter();
  const [stats, setStats] = useState<PlayerStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  // null = sin tocar: se muestran los deportes guardados en la cuenta
  const [pickedSports, setPickedSports] = useState<SportProfile[] | null>(null);
  const sports: SportProfile[] = pickedSports ?? user?.sports ?? [];
  const basket = sports.some((s) => s.sport === 'BASQUETBOL');

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);

  useEffect(() => {
    if (user) api<PlayerStats>(`/users/${user.id}/stats`).then(setStats).catch(() => setStats(null));
  }, [user]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await updateProfile({
        alias: String(f.get('alias')),
        name: String(f.get('name')),
        phone: String(f.get('phone') ?? ''),
        // El administrador no juega: sin deportes no se envía el campo (la API exige al menos uno si se envía).
        ...(sports.length > 0 && { sports }),
      });
      setPickedSports(null);
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Error de conexión');
    } finally {
      setBusy(false);
    }
  }

  if (!user) return <p className="text-stone-500">Cargando…</p>;

  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-bold">Mi perfil</h1>

      <form onSubmit={onSubmit} className="card space-y-4" aria-labelledby="datos">
        <h2 id="datos" className="font-semibold">
          Mis datos
        </h2>
        <ErrorMsg error={error} />
        {saved && (
          <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
            Perfil actualizado.
          </p>
        )}
        <Field label="Alias (cómo te ven los demás)" id="alias">
          <input
            id="alias"
            name="alias"
            defaultValue={user.alias}
            required
            minLength={3}
            maxLength={20}
            pattern="[\p{L}\p{N}._\-]{3,20}"
            title="3 a 20 caracteres: letras, números, punto, guion o guion bajo"
            className="input"
          />
        </Field>
        <Field label="Nombre completo (solo lo ve el organizador)" id="name">
          <input id="name" name="name" defaultValue={user.name} required minLength={2} maxLength={60} className="input" />
        </Field>
        <Field label="Celular (opcional)" id="phone">
          <input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} defaultValue={user.phone ?? ''} placeholder="987 654 321" className="input" />
          <p className="mt-1 text-xs text-stone-600">
            Solo lo ven los organizadores de los eventos en los que estés inscrito. Déjalo vacío para borrarlo.
          </p>
        </Field>
        <SportsPicker value={sports} onChange={setPickedSports} legend="Mis deportes" />
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="label">Email</p>
            <p className="rounded-lg bg-stone-100 px-3 py-2 text-sm">{user.email}</p>
          </div>
          {basket && (
            <div>
              <p className="label">Nivel de básquetbol</p>
              <p className="rounded-lg bg-stone-100 px-3 py-2 text-sm">
                {user.level.toFixed(2)} <span className="text-stone-500">· se ajusta con los votos de la comunidad</span>
              </p>
            </div>
          )}
        </div>
        <button disabled={busy} className="btn-primary">
          {busy ? 'Guardando…' : 'Guardar cambios'}
        </button>
      </form>

      <PushToggle />
      <section className="card" aria-labelledby="stats">
        <h2 id="stats" className="mb-2 font-semibold">
          Mis estadísticas
        </h2>
        {stats && stats.pj > 0 ? (
          <dl className="grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
            {[
              ['Partidos', stats.pj],
              ['Ganados', stats.pg],
              ['Win rate', `${stats.winRate}%`],
              ['+/-', stats.plusMinus > 0 ? `+${stats.plusMinus}` : stats.plusMinus],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-lg bg-stone-100 p-3">
                <dt className="text-xs text-stone-500">{label}</dt>
                <dd className="text-2xl font-extrabold">{value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-stone-500">Aún no has jugado partidos finalizados.</p>
        )}
      </section>

      {user.role === 'ADMIN' && (
        <p className="card text-sm">
          Eres administrador. <Link href="/admin" className="font-semibold text-brand-700 underline">Ir al panel</Link>
        </p>
      )}

      {organizers && organizers.length > 0 && (
        <section className="card" aria-labelledby="orgs">
          <h2 id="orgs" className="mb-2 font-semibold">
            Mis organizadores
          </h2>
          <p className="mb-2 text-sm">
            <Link href="/events/mine" className="font-semibold text-brand-700 underline">
              Ver mis pichangas
            </Link>
          </p>
          <ul className="space-y-1 text-sm">
            {organizers.map((o) => (
              <li key={o.id} className="flex items-center gap-2">
                <OrganizerAvatar id={o.id} name={o.name} logoVersion={o.logoVersion} size={28} />
                <Link href={`/organizers/${o.id}`} className="font-medium underline">
                  {o.name}
                </Link>
                <Badge tone="blue">{o.role === 'OWNER' ? 'Dueño' : 'Host'}</Badge>
                {o.active === false && <Badge tone="red">Desactivado</Badge>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
