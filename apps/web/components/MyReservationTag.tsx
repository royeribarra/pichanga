import { Badge } from '@/components/ui';
import { STATUS_LABEL, type Reservation, type ReservationStatus } from '@/lib/types';
/** Lo que trae cada tarjeta de un listado sobre la inscripción propia. */
export type MineSummary = Pick<Reservation, 'status' | 'paid' | 'feeWaived' | 'addedByHost'>;
const TONE: Record<ReservationStatus, 'green' | 'orange' | 'red' | 'stone' | 'blue'> = {
  CONFIRMADO: 'green',
  PENDIENTE_PAGO: 'orange',
  COMPROBANTE_ENVIADO: 'orange',
  LISTA_ESPERA: 'blue',
  RECHAZADO: 'red',
  CANCELADO: 'stone',
  CANCELADO_EXPIRADO: 'stone',
};
/**
 * Marco de la tarjeta cuando sigo inscrito: verde si estoy confirmado, naranja si falta pagar o confirmar, azul en
 * espera. Inscripciones canceladas, vencidas o rechazadas no se marcan. Clases literales para que Tailwind las genere.
 */
export function mineFrame(status: ReservationStatus): string {
  switch (status) {
    case 'CONFIRMADO':
      return 'ring-2 ring-green-600';
    case 'PENDIENTE_PAGO':
    case 'COMPROBANTE_ENVIADO':
      return 'ring-2 ring-brand-500';
    case 'LISTA_ESPERA':
      return 'ring-2 ring-blue-500';
    default:
      return '';
  }
}
export function mineLabel(r: MineSummary, hostManaged: boolean) {
  return r.status === 'LISTA_ESPERA' && hostManaged ? 'Suplente' : STATUS_LABEL[r.status];
}
/** "Tu inscripción: Esperando confirmación · 🪙 Pagado…". */
export function MyReservationTag({ r, hostManaged }: { r: MineSummary; hostManaged: boolean }) {
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-stone-600">Tu inscripción:</span>
      <Badge tone={TONE[r.status]}>{mineLabel(r, hostManaged)}</Badge>
      {r.status === 'PENDIENTE_PAGO' && <span className="text-stone-600">sube tu comprobante</span>}
      {r.paid && <span>🪙 Pagado</span>}
      {r.feeWaived && <span className="text-stone-600">Sin cuota</span>}
      {r.addedByHost && <span className="text-stone-600">Te anotó el organizador</span>}
    </p>
  );
}
