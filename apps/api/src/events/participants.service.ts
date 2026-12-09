import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Reservation } from '../domain/entities';
import { CourtStatus, EventStatus, ReservationStatus } from '../domain/enums';
import { RealtimeService } from '../realtime/realtime';
import { EventsService } from './events.service';

/** Limpia un nombre escrito a mano: sin caracteres de control, espacios colapsados y largo acotado. */
export function cleanName(raw: string): string {
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

const key = (name: string) => name.toLocaleLowerCase('es');

/**
 * Lista de participantes armada por el organizador (fútbol y otros deportes sin dinámica de juego).
 * Los participantes pueden ser personas sin cuenta, identificadas solo por un nombre. El organizador cobra
 * por fuera y marca quién pagó (🪙). La lista es pública: solo muestra nombre y marca de pago.
 */
@Injectable()
export class ParticipantsService {
  constructor(
    @InjectRepository(Reservation) private reservations: Repository<Reservation>,
    private eventsSvc: EventsService,
    private rt: RealtimeService,
  ) {}

  private displayName(r: Reservation) {
    return r.user ? r.user.alias : (r.guestName ?? 'Participante');
  }

  /** Evento editable por el host: lista del organizador y todavía abierto. */
  private async editableEvent(eventId: string, hostId: string) {
    const ev = await this.eventsSvc.assertHost(eventId, hostId);
    if (!ev.hostManaged) throw new BadRequestException('Este evento no usa lista armada por el organizador');
    if (ev.status !== EventStatus.ABIERTO) throw new BadRequestException('Solo se puede editar la lista mientras el evento está abierto');
    return ev;
  }

  /** Vista pública: nombre y marca de pago. Nunca expone datos de contacto ni nombres reales. */
  async publicList(eventId: string) {
    const ev = await this.eventsSvc.getEvent(eventId);
    const statuses = ev.hostManaged
      ? [ReservationStatus.CONFIRMADO, ReservationStatus.LISTA_ESPERA]
      : [ReservationStatus.CONFIRMADO];
    const rows = (await this.reservations.find({ where: { eventId }, order: { queuedAt: 'ASC' } })).filter((r) =>
      statuses.includes(r.status),
    );
    const confirmed = rows.filter((r) => r.status === ReservationStatus.CONFIRMADO);
    const substitutes = rows.filter((r) => r.status === ReservationStatus.LISTA_ESPERA);
    const item = (r: Reservation, n: number, substitute: boolean) => ({
      n,
      name: this.displayName(r),
      // Solo tiene sentido donde el organizador cobra por fuera.
      paid: ev.hostManaged ? r.paid : false,
      substitute,
    });
    return {
      hostManaged: ev.hostManaged,
      capacity: ev.maxCapacity,
      confirmedCount: confirmed.length,
      paidCount: ev.hostManaged ? confirmed.filter((r) => r.paid).length : 0,
      items: [...confirmed.map((r, i) => item(r, i + 1, false)), ...substitutes.map((r, i) => item(r, i + 1, true))],
    };
  }

  /** Nombres ya presentes en el evento (de cuentas o escritos a mano), para no duplicar. */
  private async presentNames(eventId: string) {
    const rows = await this.reservations.find({ where: { eventId } });
    return new Set(
      rows
        .filter((r) => [ReservationStatus.CONFIRMADO, ReservationStatus.LISTA_ESPERA].includes(r.status))
        .map((r) => key(this.displayName(r))),
    );
  }

  async addGuests(eventId: string, hostId: string, rawNames: string[], paid = false) {
    await this.editableEvent(eventId, hostId);
    const clean: string[] = [];
    const seen = new Set<string>();
    const skipped: string[] = [];
    for (const raw of rawNames) {
      const name = cleanName(raw);
      if (name.length < 2) continue;
      if (seen.has(key(name))) {
        skipped.push(name);
        continue;
      }
      seen.add(key(name));
      clean.push(name);
    }
    if (clean.length === 0) throw new BadRequestException('No hay nombres válidos para agregar');

    const added = await this.eventsSvc.withEventLock(eventId, async (m, ev) => {
      const repo = m.getRepository(Reservation);
      const present = await this.presentNames(eventId);
      let count = await this.eventsSvc.activeCount(m, eventId);
      let n = 0;
      // Marcas estrictamente crecientes: así la lista conserva el orden en que se escribieron los nombres
      // (con la misma marca en milisegundos la base de datos los devolvería en cualquier orden).
      const t0 = Date.now();
      for (const name of clean) {
        if (present.has(key(name))) {
          skipped.push(name);
          continue;
        }
        // Pasado el cupo, queda como suplente y sube solo cuando alguien sale.
        const full = count >= ev.maxCapacity;
        await repo.save(
          repo.create({
            eventId,
            userId: null,
            guestName: name,
            status: full ? ReservationStatus.LISTA_ESPERA : ReservationStatus.CONFIRMADO,
            expiresAt: null,
            addedByHost: true,
            paid,
            queuedAt: new Date(t0 + n),
          }),
        );
        if (!full) count++;
        n++;
      }
      return n;
    });
    this.rt.emit(eventId, 'reservations');
    return { added, skipped };
  }

  private async reservationOf(id: string) {
    const r = await this.reservations.findOne({ where: { id } });
    if (!r) throw new NotFoundException('Participante no encontrado');
    return r;
  }

  async update(id: string, hostId: string, patch: { paid?: boolean; guestName?: string }) {
    const r = await this.reservationOf(id);
    await this.editableEvent(r.eventId, hostId);
    if (patch.paid !== undefined) r.paid = patch.paid;
    if (patch.guestName !== undefined) {
      if (r.userId) throw new BadRequestException('Solo se puede renombrar a participantes sin cuenta');
      const name = cleanName(patch.guestName);
      if (name.length < 2) throw new BadRequestException('Nombre inválido');
      const others = await this.presentNames(r.eventId);
      others.delete(key(r.guestName ?? ''));
      if (others.has(key(name))) throw new ConflictException('Ya hay alguien con ese nombre en la lista');
      r.guestName = name;
    }
    await this.reservations.save(r);
    this.rt.emit(r.eventId, 'reservations');
    return { ok: true };
  }

  /** Quita a alguien de la lista; si había suplentes, el primero sube. */
  async remove(id: string, hostId: string) {
    const r = await this.reservationOf(id);
    await this.editableEvent(r.eventId, hostId);
    if (r.userId) {
      // Con cuenta: se conserva la fila como cancelada (respeta la restricción única evento-usuario).
      r.status = ReservationStatus.CANCELADO;
      r.paid = false;
      await this.reservations.save(r);
    } else {
      await this.reservations.delete(r.id);
    }
    await this.eventsSvc.promoteWaitlist(r.eventId);
    this.rt.emit(r.eventId, 'reservations');
    return { ok: true };
  }

  /** Parte de la lista de otro horario del mismo organizador (p. ej. la de ayer). El pago no se copia. */
  async copyFrom(eventId: string, hostId: string, fromEventId: string) {
    if (eventId === fromEventId) throw new BadRequestException('Elige otro horario como origen');
    const target = await this.editableEvent(eventId, hostId);
    const source = await this.eventsSvc.assertHost(fromEventId, hostId);
    if (source.organizerId !== target.organizerId) throw new BadRequestException('Solo puedes copiar entre horarios del mismo organizador');

    const from = (await this.reservations.find({ where: { eventId: fromEventId }, order: { queuedAt: 'ASC' } })).filter((r) =>
      [ReservationStatus.CONFIRMADO, ReservationStatus.LISTA_ESPERA].includes(r.status),
    );
    const added = await this.eventsSvc.withEventLock(eventId, async (m, ev) => {
      const repo = m.getRepository(Reservation);
      const present = await this.presentNames(eventId);
      const existingUsers = new Set((await repo.find({ where: { eventId } })).map((r) => r.userId).filter(Boolean));
      let count = await this.eventsSvc.activeCount(m, eventId);
      let n = 0;
      const t0 = Date.now();
      for (const r of from) {
        if (present.has(key(this.displayName(r))) || (r.userId && existingUsers.has(r.userId))) continue;
        const full = count >= ev.maxCapacity;
        await repo.save(
          repo.create({
            eventId,
            userId: r.userId,
            guestName: r.guestName,
            status: full ? ReservationStatus.LISTA_ESPERA : ReservationStatus.CONFIRMADO,
            expiresAt: null,
            addedByHost: true,
            paid: false,
            courtStatus: CourtStatus.NONE,
            queuedAt: new Date(t0 + n),
          }),
        );
        if (!full) count++;
        n++;
      }
      return n;
    });
    this.rt.emit(eventId, 'reservations');
    return { added, alreadyPresent: from.length - added };
  }
}
