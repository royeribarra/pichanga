import Link from 'next/link';
import { PhoneLinks } from '@/components/PhoneLinks';

/**
 * Contacto del organizador para consultas. El número solo llega a usuarios con sesión; a los visitantes se les
 * invita a iniciar sesión (si el organizador publicó uno).
 */
export function OrganizerContact({
  organizerName,
  phone,
  hasContact,
  loggedIn,
}: {
  organizerName: string;
  phone?: string | null;
  hasContact: boolean;
  loggedIn: boolean;
}) {
  if (!hasContact) return null;
  return (
    <section className="card space-y-2" aria-labelledby="contacto">
      <h2 id="contacto" className="font-semibold">
        ¿Tienes una consulta?
      </h2>
      {loggedIn && phone ? (
        <>
          <p className="text-sm text-stone-600">Escríbele directamente a {organizerName}:</p>
          <PhoneLinks phone={phone} />
        </>
      ) : (
        <p className="text-sm text-stone-600">
          <Link href="/login" className="font-semibold text-brand-700 underline">
            Ingresa
          </Link>{' '}
          para ver el contacto de {organizerName} y escribirle directamente.
        </p>
      )}
    </section>
  );
}
