import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { unlink } from 'fs/promises';
import { In, DataSource, EntityManager, LessThan, Repository } from 'typeorm';
import { Match, OrganizerMember, PichangaEvent, Reservation, User } from '../domain/entities';
import { ACTIVE_RESERVATION_STATUSES, CourtStatus, EventStatus, MatchStatus, ReservationStatus, Sport } from '../domain/enums';
import { SPORTS, profilesView } from '../domain/sports';
import { PushService } from '../push/push.service';
import { RealtimeService } from '../realtime/realtime';
import { sniffFile } from '../common/image';
import { CreateEventDto, SeriesDto } from './events.dto';

const LIVE_STATUSES = [...ACTIVE_RESERVATION_STATUSES, ReservationStatus.LISTA_ESPERA];

/** Lima no tiene horario de verano: siempre UTC-5. */
const LIMA_OFFSET_H = 5;
/**
 * Pichanga "próxima": abierta o cancelada cuyo horario aún no termina (inicio + duración), o en curso hasta 12 h
 * después de empezar (por si el partido se alarga). Las finalizadas siempre son pasadas. El resto es "pasada".
 * Usa los parámetros :ongoing, :open y :cancelled.
 */
const UPCOMING_SQL = `(
  (e.status = :ongoing AND e.startsAt > now() - interval '12 hours')
  OR (e.status IN (:open, :cancelled) AND e.startsAt + (e.durationMin * interval '1 minute') > now())
)`;
/** Lo mínimo de la inscripción propia que necesita una tarjeta de pichanga. */
const mineView = (r: Reservation) => ({ id: r.id, status: r.status, paid: r.paid, feeWaived: r.feeWaived, addedByHost: r.addedByHost });
/** Medianoche de Lima del día `ymd` (YYYY-MM-DD), más `plusDays` días. */
function limaDayStart(ymd: string, plusDays = 0) {
  const d = new Date(`${ymd}T00:00:00-05:00`);
  d.setUTCDate(d.getUTCDate() + plusDays);
  return d;
}

@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);

  constructor(
    @InjectRepository(PichangaEvent) private events: Repository<PichangaEvent>,
    @InjectRepository(Reservation) private reservations: Repository<Reservation>,
    @InjectRepository(OrganizerMember) private members: Repository<OrganizerMember>,
    private ds: DataSource,
    private rt: RealtimeService,
    private push: PushService,
  ) {}

  // ---------- Notificaciones push ----------

  private limaTime(d: Date) {
    return d.toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hour12: false });
  }

  /** Avisa a los hosts del organizador del evento. Por omisión, el aviso abre el panel de esa pichanga. */
  private async notifyHosts(ev: Pick<PichangaEvent, 'id' | 'organizerId'>, title: string, body: string, url = `/events/${ev.id}/host`) {
    const hosts = await this.members.find({ where: { organizerId: ev.organizerId } });
    this.push.notify(hosts.map((h) => h.userId), { title, body, url });
  }

  // ---------- Eventos ----------

  /** Capacidad, modo de lista y datos de pago: reglas comunes a crear un evento o una serie. */
  private normalizeSetup(input: {
    sport: Sport;
    baseCapacity?: number;
    maxCapacity?: number;
    hostManaged?: boolean;
    paymentInfo?: string;
  }) {
    const baseCapacity = input.baseCapacity ?? 15;
    const maxCapacity = input.maxCapacity ?? Math.max(20, baseCapacity);
    if (maxCapacity < baseCapacity) throw new BadRequestException('El cupo máximo debe ser mayor o igual al base');
    const engine = SPORTS[input.sport].engineEnabled;
    if (engine && (baseCapacity < 10 || maxCapacity > 20)) {
      throw new BadRequestException('En básquetbol el cupo debe estar entre 10 y 20 jugadores');
    }
    const hostManaged = input.hostManaged ?? false;
    if (hostManaged && engine) {
      throw new BadRequestException('La lista armada por el organizador solo está disponible en deportes sin dinámica de juego (fútbol, otro)');
    }
    // También en las listas del organizador: los jugadores con cuenta pueden apuntarse y pagar por la plataforma.
    if (!input.paymentInfo) throw new BadRequestException('Indica los medios de pago (Yape, Plin, transferencia…)');
    return {
      baseCapacity,
      maxCapacity,
      hostManaged,
      paymentInfo: input.paymentInfo ?? 'Pago coordinado directamente con el organizador.',
    };
  }

  async create(hostId: string, dto: CreateEventDto) {
    if (dto.startsAt.getTime() < Date.now()) throw new BadRequestException('La fecha debe ser futura');
    const setup = this.normalizeSetup(dto);
    const organizerId = await this.resolveOrganizer(hostId, dto.organizerId);
    const ev = await this.events.save(
      this.events.create({ ...dto, ...setup, organizerId, hostId, paymentWindowMin: dto.paymentWindowMin ?? 15 }),
    );
    return this.findOne(ev.id, hostId);
  }

  /**
   * Crea varios eventos a la vez a partir de una plantilla: horas de inicio (hora de Lima) x días de la semana
   * x los próximos N días. No duplica eventos ya creados (mismo organizador, título y hora) ni crea horarios pasados.
   */
  async createSeries(hostId: string, dto: SeriesDto) {
    const setup = this.normalizeSetup(dto);
    const organizerId = await this.resolveOrganizer(hostId, dto.organizerId);
    const today = new Date(Date.now() - LIMA_OFFSET_H * 3_600_000).toISOString().slice(0, 10);
    const start = dto.startDate ?? today;
    if (Number.isNaN(Date.parse(`${start}T00:00:00Z`))) throw new BadRequestException('Fecha de inicio inválida');
    const slots = [...new Set(dto.slots)].sort();
    const days = new Set(dto.days);

    const candidates: Date[] = [];
    for (let i = 0; i < dto.daysAhead; i++) {
      const date = new Date(Date.parse(`${start}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10);
      if (!days.has(new Date(`${date}T12:00:00Z`).getUTCDay())) continue;
      for (const slot of slots) candidates.push(new Date(`${date}T${slot}:00-05:00`));
    }
    if (candidates.length > 100) throw new BadRequestException('Son demasiados horarios (máx. 100). Reduce los días o los horarios');

    const now = Date.now();
    const future = candidates.filter((d) => d.getTime() > now);
    const existing = future.length
      ? await this.events.find({ where: { organizerId, title: dto.title, startsAt: In(future) }, select: { startsAt: true } })
      : [];
    const taken = new Set(existing.map((e) => e.startsAt.getTime()));
    const toCreate = future.filter((d) => !taken.has(d.getTime()));

    const created = await this.events.save(
      toCreate.map((startsAt) =>
        this.events.create({
          organizerId,
          hostId,
          sport: dto.sport,
          title: dto.title,
          startsAt,
          durationMin: dto.durationMin,
          locationName: dto.locationName,
          locationUrl: dto.locationUrl,
          fee: dto.fee,
          ...setup,
          paymentWindowMin: 15,
        }),
      ),
    );
    return {
      created: created.map((e) => ({ id: e.id, startsAt: e.startsAt })),
      createdCount: created.length,
      alreadyExisted: future.length - toCreate.length,
      skippedPast: candidates.length - future.length,
    };
  }

  /**
   * Listado público. `upcoming` (por omisión): lo que aún no terminó o está en juego. `past`: lo ya jugado,
   * cancelado o que se pasó de hora sin finalizar, lo más reciente primero. Evita que los horarios diarios
   * repetidos llenen la portada con partidos viejos.
   */
  /**
   * Listado público. `from`/`to` son días de Lima (YYYY-MM-DD, ambos incluidos) sobre la hora de inicio.
   * Sin `page` devuelve un arreglo (máx. 100); con `page` devuelve `{ items, total, page, pageSize }`.
   */
  async list(
    filter: {
      sport?: Sport;
      organizerId?: string;
      when?: 'upcoming' | 'past' | 'all';
      from?: string;
      to?: string;
      page?: number;
      pageSize?: number;
      /** Con sesión: cada pichanga trae `myReservation` (resumen de mi inscripción) o null. */
      userId?: string;
    } = {},
  ) {
    const when = filter.when ?? 'upcoming';
    const upcoming = UPCOMING_SQL;
    const qb = this.events
      .createQueryBuilder('e')
      .leftJoinAndSelect('e.organizer', 'organizer')
      .leftJoinAndSelect('e.host', 'host')
      .setParameters({ ongoing: EventStatus.EN_CURSO, open: EventStatus.ABIERTO, cancelled: EventStatus.CANCELADO });
    if (filter.sport) qb.andWhere('e.sport = :sport', { sport: filter.sport });
    if (filter.organizerId) qb.andWhere('e.organizerId = :org', { org: filter.organizerId });
    if (when === 'upcoming') qb.andWhere(upcoming).orderBy('e.startsAt', 'ASC');
    else if (when === 'past') qb.andWhere(`NOT ${upcoming}`).orderBy('e.startsAt', 'DESC');
    else qb.orderBy('e.startsAt', 'ASC');
    // Desempate estable para que la paginación no repita ni salte eventos con la misma hora.
    qb.addOrderBy('e.id', 'ASC');
    if (filter.from) qb.andWhere('e.startsAt >= :from', { from: limaDayStart(filter.from) });
    if (filter.to) qb.andWhere('e.startsAt < :to', { to: limaDayStart(filter.to, 1) });
    const withMine = async (events: PichangaEvent[]) => {
      if (!filter.userId) return Promise.all(events.map((e) => this.view(e)));
      const mine = await this.myReservationsBy(filter.userId, events.map((e) => e.id));
      return Promise.all(events.map(async (e) => ({ ...(await this.view(e)), myReservation: mine.get(e.id) ?? null })));
    };
    if (filter.page === undefined) return withMine(await qb.take(100).getMany());
    const pageSize = filter.pageSize ?? 10;
    const [events, total] = await qb
      .skip((filter.page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { items: await withMine(events), total, page: filter.page, pageSize };
  }

  /** El evento se publica bajo el organizador del usuario; solo se pide elegir si pertenece a varios. */
  private async resolveOrganizer(userId: string, requested?: string) {
    const mine = await this.members.find({ where: { userId }, relations: { organizer: true } });
    if (requested) {
      const m = mine.find((x) => x.organizerId === requested);
      if (!m) throw new ForbiddenException('No perteneces a ese organizador');
      if (!m.organizer.active) throw new ForbiddenException('Ese organizador está desactivado y no puede crear pichangas');
      return requested;
    }
    if (mine.length === 0) throw new ForbiddenException('Necesitas ser organizador para crear pichangas');
    const active = mine.filter((x) => x.organizer.active);
    const [first, second] = active;
    if (!first) throw new ForbiddenException('Tu organizador está desactivado y no puede crear pichangas');
    if (second) throw new BadRequestException('Perteneces a varios organizadores: indica cuál (organizerId)');
    return first.organizerId;
  }

  async isAnyOrganizerMember(userId: string) {
    return this.members.exists({ where: { userId } });
  }

  /** Busca jugadores por alias (solo para organizadores; no expone email ni nombre real). */
  async searchPlayers(userId: string, q: string) {
    if (!(await this.isAnyOrganizerMember(userId))) throw new ForbiddenException('Solo organizadores pueden buscar jugadores');
    const term = q.trim().toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`);
    if (term.length < 2) return [];
    const users = await this.ds
      .getRepository(User)
      .createQueryBuilder('u')
      .leftJoinAndSelect('u.sportProfiles', 'sp')
      .where("lower(u.alias) LIKE :q ESCAPE '\\'", { q: `%${term}%` })
      .andWhere('u.active = true')
      .orderBy('u.alias', 'ASC')
      .take(10)
      .getMany();
    return users.map((u) => ({ id: u.id, alias: u.alias, sports: profilesView(u), level: u.level }));
  }

  /** Organizadores en los que el usuario es dueño o host. */
  private async myOrganizerIds(userId: string) {
    return (await this.members.find({ where: { userId } })).map((m) => m.organizerId);
  }

  private pendingQuery(orgIds: string[]) {
    return this.reservations
      .createQueryBuilder('r')
      .innerJoinAndSelect('r.event', 'e')
      .leftJoinAndSelect('e.organizer', 'o')
      .leftJoinAndSelect('r.user', 'u')
      .leftJoinAndSelect('u.sportProfiles', 'sp')
      .where('e.organizerId IN (:...orgIds)', { orgIds })
      .andWhere('r.status = :st', { st: ReservationStatus.COMPROBANTE_ENVIADO });
  }

  /**
   * Comprobantes por revisar de todas las pichangas de mis organizadores. Primero las que aún no terminan (de la más
   * próxima a la más lejana) y al final las que ya pasaron; dentro de cada una, por orden de llegada.
   */
  async pendingReview(userId: string) {
    const orgIds = await this.myOrganizerIds(userId);
    if (orgIds.length === 0) return [];
    const rows = await this.pendingQuery(orgIds)
      .addSelect(`(e.startsAt + e.durationMin * interval '1 minute' < now())`, 'ended')
      .orderBy('ended', 'ASC')
      .addOrderBy('e.startsAt', 'ASC')
      .addOrderBy('r.queuedAt', 'ASC')
      .take(200)
      .getMany();
    return rows.map((r) => ({
      ...this.reservationView(r, false, true),
      event: {
        id: r.event.id,
        title: r.event.title,
        sport: r.event.sport,
        startsAt: r.event.startsAt,
        durationMin: r.event.durationMin,
        status: r.event.status,
        fee: r.event.fee,
        organizerName: r.event.organizer.name,
      },
    }));
  }

  async pendingReviewCount(userId: string) {
    const orgIds = await this.myOrganizerIds(userId);
    return { count: orgIds.length ? await this.pendingQuery(orgIds).getCount() : 0 };
  }

  /** Resumen de la inscripción del usuario en cada evento (para tarjetas de listados). */
  private async myReservationsBy(userId: string | undefined, eventIds: string[]) {
    if (!userId || eventIds.length === 0) return new Map<string, ReturnType<typeof mineView>>();
    const rows = await this.reservations.find({ where: { userId, eventId: In(eventIds) } });
    return new Map(rows.map((r) => [r.eventId, mineView(r)]));
  }

  /**
   * "Mis partidos": pichangas donde el usuario tiene (o tuvo) una inscripción, se haya anotado él o lo haya agregado
   * el organizador. Próximas en orden de fecha; pasadas de la más reciente a la más antigua. Paginado.
   */
  async listJoined(userId: string, when: 'upcoming' | 'past', page: number, pageSize = 10) {
    const qb = this.events
      .createQueryBuilder('e')
      .innerJoin(Reservation, 'r', 'r.eventId = e.id AND r.userId = :uid', { uid: userId })
      .leftJoinAndSelect('e.organizer', 'organizer')
      .leftJoinAndSelect('e.host', 'host')
      .setParameters({ ongoing: EventStatus.EN_CURSO, open: EventStatus.ABIERTO, cancelled: EventStatus.CANCELADO })
      .andWhere(when === 'upcoming' ? UPCOMING_SQL : `NOT ${UPCOMING_SQL}`)
      .orderBy('e.startsAt', when === 'upcoming' ? 'ASC' : 'DESC')
      .addOrderBy('e.id', 'ASC');
    const [events, total] = await qb
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    const mine = await this.myReservationsBy(userId, events.map((e) => e.id));
    const items = await Promise.all(events.map(async (e) => ({ ...(await this.view(e)), myReservation: mine.get(e.id) ?? null })));
    return { items, total, page, pageSize };
  }

  /**
   * Pichangas de todos los organizadores a los que pertenece el usuario (más recientes primero).
   * `createdByMe` distingue las que creó él de las de sus co-hosts.
   */
  async listMine(userId: string) {
    const memberships = await this.members.find({ where: { userId } });
    if (memberships.length === 0) return [];
    const events = await this.events.find({
      where: { organizerId: In(memberships.map((m) => m.organizerId)) },
      order: { startsAt: 'DESC' },
      take: 200,
    });
    if (events.length === 0) return [];
    const pending: { eventId: string; n: string }[] = await this.reservations
      .createQueryBuilder('r')
      .select('r.eventId', 'eventId')
      .addSelect('count(*)', 'n')
      .where('r.eventId IN (:...ids)', { ids: events.map((e) => e.id) })
      .andWhere('r.status = :st', { st: ReservationStatus.COMPROBANTE_ENVIADO })
      .groupBy('r.eventId')
      .getRawMany();
    const pendingBy = new Map(pending.map((p) => [p.eventId, +p.n]));
    return Promise.all(
      events.map(async (e) => ({
        ...(await this.view(e)),
        createdByMe: e.hostId === userId,
        pendingProofs: pendingBy.get(e.id) ?? 0,
      })),
    );
  }

  /** ¿El usuario puede gestionar eventos de este organizador? */
  async isMember(organizerId: string, userId: string) {
    return this.members.exists({ where: { organizerId, userId } });
  }

  async findOne(id: string, userId?: string) {
    const ev = await this.getEvent(id);
    const view = await this.view(ev);
    const mine = userId ? await this.reservations.findOne({ where: { eventId: id, userId } }) : null;
    const canManage = userId ? await this.isMember(ev.organizerId, userId) : false;
    // El contacto del organizador es solo para usuarios con sesión.
    const contact = userId ? { contactPhone: ev.organizer.contactPhone } : {};
    return {
      ...view,
      organizer: { ...view.organizer, ...contact },
      canManage,
      myReservation: mine ? this.reservationView(mine, true) : null,
    };
  }

  async getEvent(id: string) {
    const ev = await this.events.findOne({ where: { id } });
    if (!ev) throw new NotFoundException('Evento no encontrado');
    return ev;
  }

  async assertHost(eventId: string, userId: string) {
    const ev = await this.getEvent(eventId);
    if (!(await this.isMember(ev.organizerId, userId))) {
      throw new ForbiddenException('Solo los hosts del organizador pueden hacer esto');
    }
    return ev;
  }

  private async view(ev: PichangaEvent) {
    const rows: { status: ReservationStatus; n: string }[] = await this.reservations
      .createQueryBuilder('r')
      .select('r.status', 'status')
      .addSelect('count(*)', 'n')
      .where('r.eventId = :id', { id: ev.id })
      .groupBy('r.status')
      .getRawMany();
    const count = (s: ReservationStatus[]) => rows.filter((r) => s.includes(r.status)).reduce((a, r) => a + +r.n, 0);
    return {
      id: ev.id,
      title: ev.title,
      sport: ev.sport,
      sportLabel: SPORTS[ev.sport].label,
      engineEnabled: SPORTS[ev.sport].engineEnabled,
      organizer: {
        id: ev.organizer.id,
        name: ev.organizer.name,
        logoVersion: ev.organizer.logoUpdatedAt?.getTime() ?? null,
        // Solo avisa de que hay contacto (sin revelar el número) para invitar a iniciar sesión.
        hasContact: !!ev.organizer.contactPhone,
      },
      createdBy: { id: ev.host.id, alias: ev.host.alias },
      startsAt: ev.startsAt,
      durationMin: ev.durationMin,
      locationName: ev.locationName,
      locationUrl: ev.locationUrl,
      baseCapacity: ev.baseCapacity,
      maxCapacity: ev.maxCapacity,
      fee: ev.fee,
      paymentInfo: ev.paymentInfo,
      paymentWindowMin: ev.paymentWindowMin,
      tieBreak: ev.tieBreak,
      status: ev.status,
      hostManaged: ev.hostManaged,
      streamUrl: ev.streamUrl,
      cancellationReason: ev.cancellationReason,
      statusBeforeCancel: ev.statusBeforeCancel,
      taken: count(ACTIVE_RESERVATION_STATUSES),
      confirmed: count([ReservationStatus.CONFIRMADO]),
      waitlist: count([ReservationStatus.LISTA_ESPERA]),
    };
  }

  async setStatus(eventId: string, userId: string, status: EventStatus) {
    const ev = await this.assertHost(eventId, userId);
    if (status === EventStatus.CANCELADO) throw new BadRequestException('Para cancelar usa la acción de cancelar con motivo');
    if (ev.status === EventStatus.CANCELADO) throw new BadRequestException('El evento está cancelado');
    await this.events.update(eventId, { status });
    this.rt.emit(eventId, 'event');
    return this.findOne(eventId, userId);
  }

  /** Cancela la pichanga completa. Los pagos ya hechos los devuelve el organizador (fuera de la app). */
  async cancelEvent(eventId: string, userId: string, reason?: string) {
    const ev = await this.assertHost(eventId, userId);
    if (ev.status === EventStatus.CANCELADO) throw new BadRequestException('El evento ya está cancelado');
    if (ev.status === EventStatus.FINALIZADO) throw new BadRequestException('El evento ya finalizó');
    await this.applyCancel(ev, reason);
    return this.findOne(eventId, userId);
  }

  /** Cancela las pichangas abiertas o en curso de un organizador (al desactivarlo). Devuelve cuántas. */
  async cancelActiveOfOrganizer(organizerId: string, reason: string) {
    const active = await this.events.find({
      where: { organizerId, status: In([EventStatus.ABIERTO, EventStatus.EN_CURSO]) },
    });
    for (const ev of active) await this.applyCancel(ev, reason);
    return active.length;
  }

  private async applyCancel(ev: PichangaEvent, reason?: string) {
    const eventId = ev.id;
    await this.ds.transaction(async (m) => {
      await m.update(PichangaEvent, eventId, {
        status: EventStatus.CANCELADO,
        statusBeforeCancel: ev.status,
        cancellationReason: reason?.trim() || null,
      });
      // Los partidos sin terminar se anulan, conservando marcador y tiempo (incluido el tramo que corría)
      // para poder recuperarlos si se reabre la pichanga.
      const open = await m.find(Match, {
        where: { eventId, status: In([MatchStatus.PENDIENTE, MatchStatus.EN_CURSO, MatchStatus.PAUSADO]) },
      });
      for (const x of open) {
        x.elapsedMs += x.runningSince ? Date.now() - x.runningSince.getTime() : 0;
        x.runningSince = null;
        x.status = MatchStatus.ANULADO;
        x.annulledByEventCancel = true;
        await m.save(Match, x);
      }
    });
    this.rt.emit(eventId, 'event');
    this.rt.emit(eventId, 'match');
    const live = await this.reservations.find({ where: { eventId, status: In(LIVE_STATUSES) } });
    const why = reason?.trim() ? ` Motivo: ${reason.trim()}` : '';
    this.push.notify(live.map((x) => x.userId), { title: 'Pichanga cancelada', body: `«${ev.title}» fue cancelada.${why}`.slice(0, 200), url: `/events/${eventId}` });
  }

  /** Reabre una pichanga cancelada en el estado en que estaba y recupera sus partidos anulados por la cancelación. */
  async reopenEvent(eventId: string, userId: string) {
    const ev = await this.assertHost(eventId, userId);
    if (ev.status !== EventStatus.CANCELADO) throw new BadRequestException('El evento no está cancelado');
    const target = ev.statusBeforeCancel ?? EventStatus.ABIERTO;
    await this.ds.transaction(async (m) => {
      const annulled = await m.find(Match, { where: { eventId, annulledByEventCancel: true } });
      for (const x of annulled) {
        x.status = x.scoreA > 0 || x.scoreB > 0 || x.elapsedMs > 0 ? MatchStatus.PAUSADO : MatchStatus.PENDIENTE;
        x.runningSince = null;
        x.annulledByEventCancel = false;
        await m.save(Match, x);
      }
      await m.update(PichangaEvent, eventId, { status: target, cancellationReason: null, statusBeforeCancel: null });
    });
    // Mientras estuvo cancelado pudieron vencer pagos; se reparte el cupo libre a la lista de espera.
    if (target === EventStatus.ABIERTO) await this.promoteWaitlist(eventId);
    this.rt.emit(eventId, 'event');
    this.rt.emit(eventId, 'match');
    this.rt.emit(eventId, 'reservations');
    return this.findOne(eventId, userId);
  }

  async setLocation(eventId: string, userId: string, locationName: string, locationUrl: string) {
    await this.assertHost(eventId, userId);
    await this.events.update(eventId, { locationName: locationName.trim(), locationUrl });
    this.rt.emit(eventId, 'event');
    return this.findOne(eventId, userId);
  }

  async setStream(eventId: string, userId: string, streamUrl: string | null) {
    await this.assertHost(eventId, userId);
    await this.events.update(eventId, { streamUrl: streamUrl?.trim() || null });
    this.rt.emit(eventId, 'event');
    return this.findOne(eventId, userId);
  }

  // ---------- Reservas ----------

  reservationView(r: Reservation, includeExpiry = false, forHost = false) {
    return {
      id: r.id,
      eventId: r.eventId,
      status: r.status,
      courtStatus: r.courtStatus,
      hasProof: !!r.proofPath,
      expiresAt: includeExpiry || r.status === ReservationStatus.PENDIENTE_PAGO ? r.expiresAt : null,
      createdAt: r.createdAt,
      addedByHost: r.addedByHost,
      feeWaived: r.feeWaived,
      paid: r.paid,
      /** Nombre a mostrar: alias de la cuenta o nombre libre del participante anotado por el organizador. */
      displayName: r.user ? r.user.alias : (r.guestName ?? 'Participante'),
      isGuest: !r.userId,
      user: r.user
        ? {
            id: r.user.id,
            alias: r.user.alias,
            sports: profilesView(r.user),
            level: r.user.level,
            // El nombre real y el celular solo los ve el organizador, y el celular solo de quien tiene una reserva viva
            // (no de quien canceló, venció o fue rechazado).
            ...(forHost && { fullName: r.user.name }),
            ...(forHost && r.user.phone && LIVE_STATUSES.includes(r.status) && { phone: r.user.phone }),
          }
        : undefined,
    };
  }

  /** Serializa operaciones de cupo por evento con un lock de fila. */
  async withEventLock<T>(eventId: string, fn: (m: EntityManager, ev: PichangaEvent) => Promise<T>) {
    return this.ds.transaction(async (m) => {
      const ev = await m
        .getRepository(PichangaEvent)
        .createQueryBuilder('e')
        .setLock('pessimistic_write')
        .where('e.id = :id', { id: eventId })
        .getOne();
      if (!ev) throw new NotFoundException('Evento no encontrado');
      return fn(m, ev);
    });
  }

  async activeCount(m: EntityManager, eventId: string) {
    return m.getRepository(Reservation).count({ where: { eventId, status: In(ACTIVE_RESERVATION_STATUSES) } });
  }

  private expiry(ev: PichangaEvent) {
    return new Date(Date.now() + ev.paymentWindowMin * 60_000);
  }

  async join(eventId: string, userId: string) {
    const result = await this.withEventLock(eventId, async (m, ev) => {
      if (ev.status !== EventStatus.ABIERTO) throw new BadRequestException('El evento ya no admite inscripciones');
      const repo = m.getRepository(Reservation);
      const existing = await repo.findOne({ where: { eventId, userId } });
      if (
        existing &&
        [...ACTIVE_RESERVATION_STATUSES, ReservationStatus.LISTA_ESPERA].includes(existing.status)
      ) {
        throw new ConflictException('Ya tienes una reserva en este evento');
      }
      if (existing?.status === ReservationStatus.RECHAZADO) {
        throw new ForbiddenException('El host rechazó tu comprobante. Contáctalo para volver a intentarlo.');
      }
      const full = (await this.activeCount(m, eventId)) >= ev.maxCapacity;
      const r = existing ?? repo.create({ eventId, userId });
      r.status = full ? ReservationStatus.LISTA_ESPERA : ReservationStatus.PENDIENTE_PAGO;
      r.expiresAt = full ? null : this.expiry(ev);
      r.proofPath = null;
      r.courtStatus = CourtStatus.NONE;
      r.queuedAt = new Date();
      return repo.save(r);
    });
    this.rt.emit(eventId, 'reservations');
    return this.reservationView(await this.reservations.findOneOrFail({ where: { id: result.id } }), true);
  }

  async attachProof(reservationId: string, userId: string, path: string) {
    const r = await this.reservations.findOne({ where: { id: reservationId } });
    if (!r || r.userId !== userId) {
      await unlink(path).catch(() => undefined);
      throw new NotFoundException('Reserva no encontrada');
    }
    if (r.status !== ReservationStatus.PENDIENTE_PAGO || (r.expiresAt && r.expiresAt.getTime() < Date.now())) {
      await unlink(path).catch(() => undefined);
      throw new BadRequestException('La ventana de pago expiró o la reserva no admite comprobante');
    }
    if (!(await sniffFile(path))) {
      await unlink(path).catch(() => undefined);
      throw new BadRequestException('El archivo no es una imagen JPG, PNG o WEBP válida');
    }
    const old = r.proofPath;
    r.proofPath = path;
    r.status = ReservationStatus.COMPROBANTE_ENVIADO;
    r.expiresAt = null;
    await this.reservations.save(r);
    if (old) await unlink(old).catch(() => undefined);
    this.rt.emit(r.eventId, 'reservations');
    const evt = await this.getEvent(r.eventId);
    await this.notifyHosts(evt, 'Comprobante por revisar', `Un jugador subió su comprobante en «${evt.title}».`, '/events/review');
    return this.reservationView(r, true);
  }

  async getProofPath(reservationId: string, userId: string) {
    const r = await this.reservations.findOne({ where: { id: reservationId } });
    if (!r?.proofPath) throw new NotFoundException('Sin comprobante');
    const ev = await this.getEvent(r.eventId);
    if (r.userId !== userId && !(await this.isMember(ev.organizerId, userId))) throw new ForbiddenException();
    return r.proofPath;
  }

  async listForEvent(eventId: string, userId: string) {
    const ev = await this.getEvent(eventId);
    const all = await this.reservations.find({ where: { eventId }, order: { queuedAt: 'ASC' } });
    const isHost = await this.isMember(ev.organizerId, userId);
    // Los no-host solo ven jugadores confirmados (sin datos de pago).
    return all
      .filter((r) => isHost || r.status === ReservationStatus.CONFIRMADO)
      .map((r) => this.reservationView(r, false, isHost));
  }

  /** Organizador: suma a un jugador directamente como CONFIRMADO, con o sin cuota. */
  async addPlayer(eventId: string, hostId: string, userId: string, feeWaived: boolean) {
    await this.assertHost(eventId, hostId);
    const saved = await this.withEventLock(eventId, async (m, ev) => {
      if (ev.status !== EventStatus.ABIERTO) {
        throw new BadRequestException('Solo se puede agregar jugadores antes de armar los equipos');
      }
      if (!(await m.exists(User, { where: { id: userId, active: true } }))) throw new NotFoundException('Jugador no encontrado');
      const repo = m.getRepository(Reservation);
      const existing = await repo.findOne({ where: { eventId, userId } });
      if (existing?.status === ReservationStatus.CONFIRMADO) throw new ConflictException('Ya está confirmado en este evento');
      const holdsSpot = !!existing && ACTIVE_RESERVATION_STATUSES.includes(existing.status);
      if (!holdsSpot && (await this.activeCount(m, eventId)) >= ev.maxCapacity) {
        throw new BadRequestException('El evento está lleno');
      }
      const r = existing ?? repo.create({ eventId, userId });
      r.status = ReservationStatus.CONFIRMADO;
      r.expiresAt = null;
      r.addedByHost = true;
      r.feeWaived = feeWaived;
      r.courtStatus = CourtStatus.NONE;
      if (!existing) r.queuedAt = new Date();
      return repo.save(r);
    });
    this.rt.emit(eventId, 'reservations');
    const evt = await this.getEvent(eventId);
    this.push.notify([userId], { title: 'Te anotaron en una pichanga', body: `El organizador te agregó a «${evt.title}».`, url: `/events/${eventId}` });
    return this.reservationView(await this.reservations.findOneOrFail({ where: { id: saved.id } }), false, true);
  }

  /** Host: CONFIRMAR o RECHAZAR el comprobante. */
  async decide(reservationId: string, hostId: string, action: 'CONFIRMAR' | 'RECHAZAR') {
    const r = await this.reservations.findOne({ where: { id: reservationId } });
    if (!r) throw new NotFoundException('Reserva no encontrada');
    await this.assertHost(r.eventId, hostId);
    if (r.status !== ReservationStatus.COMPROBANTE_ENVIADO) {
      throw new BadRequestException('Solo se pueden validar reservas con comprobante enviado');
    }
    r.status = action === 'CONFIRMAR' ? ReservationStatus.CONFIRMADO : ReservationStatus.RECHAZADO;
    // En la lista del organizador, el pago validado se ve como 🪙.
    if (action === 'CONFIRMAR' && (await this.getEvent(r.eventId)).hostManaged) r.paid = true;
    await this.reservations.save(r);
    if (action === 'RECHAZAR') await this.promoteWaitlist(r.eventId);
    this.rt.emit(r.eventId, 'reservations');
    const evt = await this.getEvent(r.eventId);
    this.push.notify([r.userId], {
      title: action === 'CONFIRMAR' ? 'Cupo confirmado' : 'Comprobante rechazado',
      body:
        action === 'CONFIRMAR'
          ? `Tu pago fue validado en «${evt.title}». ¡Nos vemos en la cancha!`
          : `El organizador rechazó tu comprobante de «${evt.title}». Contáctalo para aclararlo.`,
      url: `/events/${r.eventId}`,
    });
    return this.reservationView(r);
  }

  async cancel(reservationId: string, userId: string) {
    const r = await this.reservations.findOne({ where: { id: reservationId } });
    if (!r || r.userId !== userId) throw new NotFoundException('Reserva no encontrada');
    if (![...ACTIVE_RESERVATION_STATUSES, ReservationStatus.LISTA_ESPERA].includes(r.status)) {
      throw new BadRequestException('La reserva ya no está activa');
    }
    const freed = ACTIVE_RESERVATION_STATUSES.includes(r.status);
    r.status = ReservationStatus.CANCELADO;
    r.expiresAt = null;
    await this.reservations.save(r);
    if (freed) await this.promoteWaitlist(r.eventId);
    this.rt.emit(r.eventId, 'reservations');
    return this.reservationView(r);
  }

  async checkin(reservationId: string, hostId: string, courtStatus: CourtStatus) {
    const r = await this.reservations.findOne({ where: { id: reservationId } });
    if (!r) throw new NotFoundException('Reserva no encontrada');
    await this.assertHost(r.eventId, hostId);
    if (r.status !== ReservationStatus.CONFIRMADO) throw new BadRequestException('Solo jugadores confirmados');
    r.courtStatus = courtStatus;
    await this.reservations.save(r);
    this.rt.emit(r.eventId, 'reservations');
    return this.reservationView(r);
  }

  /** Promueve a la lista de espera (en orden de llegada) mientras haya cupo. */
  async promoteWaitlist(eventId: string) {
    const promoted = await this.withEventLock(eventId, async (m, ev) => {
      const done: { userId: string | null; title: string; direct: boolean; expiresAt: Date | null }[] = [];
      if (ev.status !== EventStatus.ABIERTO) return done;
      const repo = m.getRepository(Reservation);
      let free = ev.maxCapacity - (await this.activeCount(m, eventId));
      if (free <= 0) return done;
      const queue = await repo.find({
        where: { eventId, status: ReservationStatus.LISTA_ESPERA },
        order: { queuedAt: 'ASC' },
        take: free,
      });
      for (const r of queue) {
        // Participantes sin cuenta y jugadores que anotó el organizador: no pagan por la plataforma, entran directo.
        // Quien se apuntó solo (también en listas del organizador) recibe una ventana para pagar.
        const direct = !r.userId || r.addedByHost;
        r.status = direct ? ReservationStatus.CONFIRMADO : ReservationStatus.PENDIENTE_PAGO;
        r.expiresAt = direct ? null : this.expiry(ev);
        await repo.save(r);
        done.push({ userId: r.userId, title: ev.title, direct, expiresAt: r.expiresAt });
        free--;
      }
      return done;
    });
    // Fuera de la transacción: un fallo al avisar nunca revierte la promoción.
    for (const p of promoted) {
      this.push.notify([p.userId], {
        title: p.direct ? 'Ya estás dentro' : '¡Se liberó un cupo!',
        body: p.direct
          ? `Quedaste confirmado en «${p.title}».`
          : `Sube tu comprobante en «${p.title}»${p.expiresAt ? ` antes de las ${this.limaTime(p.expiresAt)}` : ''} o perderás el cupo.`,
        url: `/events/${eventId}`,
      });
    }
  }

  /** Libera cupos cuya ventana de pago venció sin comprobante. */
  @Cron(CronExpression.EVERY_30_SECONDS)
  async expirePending() {
    try {
      const expired = await this.reservations.find({
        where: { status: ReservationStatus.PENDIENTE_PAGO, expiresAt: LessThan(new Date()) },
      });
      const touched = new Set<string>();
      for (const r of expired) {
        // update condicional: evita pisar un comprobante recién subido
        const res = await this.reservations.update(
          { id: r.id, status: ReservationStatus.PENDIENTE_PAGO },
          { status: ReservationStatus.CANCELADO_EXPIRADO, expiresAt: null },
        );
        if (res.affected) {
          touched.add(r.eventId);
          this.push.notify([r.userId], {
            title: 'Tu reserva venció',
            body: 'No subiste el comprobante a tiempo y el cupo se liberó. Puedes volver a inscribirte si hay lugar.',
            url: `/events/${r.eventId}`,
          });
        }
      }
      for (const eventId of touched) {
        await this.promoteWaitlist(eventId);
        this.rt.emit(eventId, 'reservations');
      }
    } catch (e) {
      this.logger.error('Error expirando reservas', e as Error);
    }
  }
}
