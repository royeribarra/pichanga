'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { EventCard } from '@/components/EventCard';
import { OrganizerAvatar } from '@/components/OrganizerAvatar';
import { PhoneLinks } from '@/components/PhoneLinks';
import { Badge, ErrorMsg, Field } from '@/components/ui';
import { api, ApiError, uploadOrganizerLogo } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { OrganizerDetail, PichangaEvent } from '@/lib/types';

export default function OrganizerPage() {
  const { id } = useParams<{ id: string }>();
  const { user, loading } = useAuth();
  const [org, setOrg] = useState<OrganizerDetail | null>(null);
  const [events, setEvents] = useState<PichangaEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [memberError, setMemberError] = useState<string | null>(null);
  const [logoMsg, setLogoMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [logoBusy, setLogoBusy] = useState(false);
  const [contactMsg, setContactMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = () => {
    api<OrganizerDetail>(`/organizers/${id}`)
      .then(setOrg)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Error de conexión'));
    api<PichangaEvent[]>(`/events?organizerId=${id}`).then(setEvents).catch(() => undefined);
  };
  useEffect(() => {
    if (!loading) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, loading, user?.id]);

  async function saveContact(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setContactMsg(null);
    try {
      const phone = String(new FormData(e.currentTarget).get('contactPhone') ?? '');
      await api(`/organizers/${id}/contact`, { method: 'PATCH', body: { contactPhone: phone } });
      setContactMsg({ ok: true, text: phone.trim() ? 'Número de contacto guardado.' : 'Número de contacto eliminado.' });
      load();
    } catch (err) {
      setContactMsg({ ok: false, text: err instanceof ApiError ? err.message : 'Error de conexión' });
    }
  }

  async function changeLogo(file: File | undefined, remove = false) {
    if (!file && !remove) return;
    setLogoBusy(true);
    setLogoMsg(null);
    try {
      if (remove) await api(`/organizers/${id}/logo`, { method: 'DELETE' });
      else if (file) await uploadOrganizerLogo(id, file);
      setLogoMsg({ ok: true, text: remove ? 'Logo eliminado.' : 'Logo actualizado.' });
      load();
    } catch (err) {
      setLogoMsg({ ok: false, text: err instanceof ApiError ? err.message : 'Error de conexión' });
    } finally {
      setLogoBusy(false);
    }
  }

  async function addMember(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setMemberError(null);
    try {
      setOrg(await api<OrganizerDetail>(`/organizers/${id}/members`, { method: 'POST', body: { email: new FormData(form).get('email') } }));
      form.reset();
    } catch (err) {
      setMemberError(err instanceof ApiError ? err.message : 'Error de conexión');
    }
  }

  if (error) return <ErrorMsg error={error} />;
  if (!org) return <p className="text-stone-500">Cargando…</p>;

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="flex items-center gap-4">
          <OrganizerAvatar id={org.id} name={org.name} logoVersion={org.logoVersion} size={72} />
          <h1 className="text-3xl font-bold">{org.name}</h1>
        </div>
        {org.description && <p className="mt-1 text-sm text-stone-600">{org.description}</p>}
        {org.contactPhone && (
          <div className="mt-3 space-y-1">
            <p className="text-sm font-semibold">Contacto</p>
            <PhoneLinks phone={org.contactPhone} />
          </div>
        )}
        {org.active === false && (
          <p role="status" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
            <strong>Organizador desactivado.</strong> No puede crear pichangas nuevas.
            {org.deactivationReason && ` Motivo: ${org.deactivationReason}`}
          </p>
        )}
        {org.myRole && <p className="mt-2"><Badge tone="blue">{org.myRole === 'OWNER' ? 'Dueño' : 'Host'}</Badge></p>}
        {org.myRole && org.active !== false && (
          <Link href="/events/new" className="btn-primary mt-3">Crear pichanga como {org.name}</Link>
        )}
        {org.canManageMembers && (
          <form onSubmit={saveContact} className="mt-4 space-y-2 border-t border-stone-200 pt-3">
            <label htmlFor="contactPhone" className="label">
              Número de contacto (WhatsApp o llamadas)
            </label>
            <input
              id="contactPhone"
              name="contactPhone"
              type="tel"
              inputMode="tel"
              maxLength={20}
              defaultValue={org.contactPhone ?? ''}
              key={org.contactPhone ?? 'vacio'}
              placeholder="987 654 321"
              className="input"
            />
            <p className="text-xs text-stone-600">
              Lo verán los usuarios con sesión en cada evento, para hacerte consultas. Es un número que tú decides publicar; déjalo vacío para quitarlo.
            </p>
            <button className="btn-ghost">Guardar contacto</button>
            {contactMsg && (
              <p role={contactMsg.ok ? 'status' : 'alert'} className={`rounded-lg px-3 py-2 text-sm ${contactMsg.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>
                {contactMsg.text}
              </p>
            )}
          </form>
        )}
        {org.canManageMembers && (
          <div className="mt-4 space-y-2 border-t border-stone-200 pt-3">
            <label htmlFor="logo" className="label">
              Logo del organizador (JPG, PNG o WEBP, máx. 1 MB)
            </label>
            <input
              id="logo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={logoBusy}
              className="input"
              onChange={(e) => {
                void changeLogo(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            {org.logoVersion && (
              <button type="button" className="btn-ghost" disabled={logoBusy} onClick={() => void changeLogo(undefined, true)}>
                Quitar logo
              </button>
            )}
            {logoMsg && (
              <p role={logoMsg.ok ? 'status' : 'alert'} className={`rounded-lg px-3 py-2 text-sm ${logoMsg.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>
                {logoMsg.text}
              </p>
            )}
          </div>
        )}
      </div>

      <section className="space-y-3" aria-labelledby="evs">
        <h2 id="evs" className="font-semibold">Pichangas de {org.name}</h2>
        {events.length === 0 && <p className="text-sm text-stone-500">Sin pichangas todavía.</p>}
        {events.map((e) => (
          <EventCard key={e.id} e={e} showOrganizer={false} />
        ))}
      </section>

      {org.members && (
        <section className="card space-y-3" aria-labelledby="team">
          <h2 id="team" className="font-semibold">Hosts del organizador</h2>
          <ul className="text-sm">
            {org.members.map((m) => (
              <li key={m.userId}>
                {m.alias} <span className="text-stone-500">· {m.name} · {m.email} · {m.role === 'OWNER' ? 'Dueño' : 'Host'}</span>
              </li>
            ))}
          </ul>
          {org.canManageMembers && (
            <form onSubmit={addMember} className="space-y-2">
              <ErrorMsg error={memberError} />
              <Field label="Agregar host por email (debe tener cuenta)" id="email">
                <input id="email" name="email" type="email" required className="input" />
              </Field>
              <button className="btn-ghost">Agregar host</button>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
