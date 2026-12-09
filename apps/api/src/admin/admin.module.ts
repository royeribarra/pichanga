import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { unlink } from 'fs/promises';
import { DataSource, In, Repository } from 'typeorm';
import { AuthUser, CurrentUser, JwtAuthGuard } from '../auth/auth';
import { Organizer, OrganizerMember, PichangaEvent, PushSubscription, Reservation, User, UserSport } from '../domain/entities';
import { ACTIVE_RESERVATION_STATUSES, EventStatus, OrganizerRole, ReservationStatus, UserRole } from '../domain/enums';
import { EventsModule } from '../events/events.module';
import { EventsService } from '../events/events.service';
import { RealtimeService } from '../realtime/realtime';
import { profilesView } from '../domain/sports';
import { AdminGuard } from '../organizers/organizers.module';

const PAGE_SIZE = 20;
class SuspendDto {
  @IsOptional() @IsString() @MaxLength(200) reason?: string;
}
@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);
  constructor(
    @InjectRepository(Organizer) private orgs: Repository<Organizer>,
    @InjectRepository(OrganizerMember) private members: Repository<OrganizerMember>,
    @InjectRepository(PichangaEvent) private events: Repository<PichangaEvent>,
    @InjectRepository(User) private users: Repository<User>,
    private ds: DataSource,
    private eventsSvc: EventsService,
    private rt: RealtimeService,
  ) {}

  // ---------- Gestión de cuentas ----------

  /** Reglas comunes: existe, no es el admin ni uno mismo, y no está eliminada. */
  private async target(adminId: string, userId: string) {
    if (adminId === userId) throw new BadRequestException('No puedes hacer esto con tu propia cuenta');
    const u = await this.users.findOne({ where: { id: userId } });
    if (!u) throw new NotFoundException('Jugador no encontrado');
    if (u.role === UserRole.ADMIN) throw new BadRequestException('No se puede suspender ni eliminar a un administrador');
    if (u.deletedAt) throw new BadRequestException('Esta cuenta ya fue eliminada');
    return u;
  }

  /** Suspende: no puede entrar y sus sesiones abiertas dejan de valer. Sus inscripciones no se tocan. */
  async suspend(adminId: string, userId: string, reason?: string) {
    await this.target(adminId, userId);
    await this.users.update(userId, { active: false, suspensionReason: reason?.trim() || null });
    return { ok: true };
  }

  async reactivate(adminId: string, userId: string) {
    await this.target(adminId, userId);
    await this.users.update(userId, { active: true, suspensionReason: null });
    return { ok: true };
  }

  /**
   * Elimina la cuenta ANONIMIZÁNDOLA (mismo efecto que infra/datos-personales/cancelar.sql): las inscripciones y
   * resultados de partidos pasados se conservan sin datos personales. Además cancela sus inscripciones vivas en
   * pichangas que aún no empiezan, para liberar el cupo. No se puede deshacer.
   */
  async remove(adminId: string, userId: string) {
    await this.target(adminId, userId);
    const owned = await this.members.find({ where: { userId, role: OrganizerRole.OWNER } });
    if (owned.length) {
      const names = (await this.orgs.find({ where: { id: In(owned.map((m) => m.organizerId)) } })).map((o) => o.name);
      throw new ConflictException(`Es dueño de: ${names.join(', ')}. Antes de eliminar la cuenta hay que pasar ese organizador a otro dueño`);
    }
    const { files, freedEvents } = await this.ds.transaction(async (m) => {
      const short = userId.replace(/-/g, '').slice(0, 8);
      await m.update(User, userId, {
        name: 'Usuario eliminado',
        email: `eliminado+${userId}@invalid.local`,
        alias: `eliminado_${short}`,
        phone: null,
        passwordHash: '!',
        googleSub: null,
        privacyConsentAt: null,
        privacyPolicyVersion: null,
        active: false,
        suspensionReason: null,
        deletedAt: new Date(),
      });
      await m.delete(UserSport, { userId });
      await m.delete(OrganizerMember, { userId });
      await m.delete(PushSubscription, { userId });
      const rows = await m.find(Reservation, { where: { userId }, relations: { event: true } });
      const files = rows.map((r) => r.proofPath).filter((p): p is string => !!p);
      const freedEvents = new Set<string>();
      for (const r of rows) {
        const live = [...ACTIVE_RESERVATION_STATUSES, ReservationStatus.LISTA_ESPERA].includes(r.status);
        const cancel = live && r.event.status === EventStatus.ABIERTO;
        if (cancel && ACTIVE_RESERVATION_STATUSES.includes(r.status)) freedEvents.add(r.eventId);
        await m.update(Reservation, r.id, {
          proofPath: null,
          ...(cancel && { status: ReservationStatus.CANCELADO, expiresAt: null }),
        });
      }
      return { files, freedEvents: [...freedEvents] };
    });
    // Después del COMMIT: borrar comprobantes del disco y repartir los cupos liberados.
    for (const f of files) await unlink(f).catch((e) => this.logger.warn(`No se pudo borrar ${f}: ${(e as Error).message}`));
    for (const eventId of freedEvents) {
      await this.eventsSvc.promoteWaitlist(eventId);
      this.rt.emit(eventId, 'reservations');
    }
    return { ok: true, deletedFiles: files.length, freedSpots: freedEvents.length };
  }

  async organizers() {
    const orgs = await this.orgs.find({ order: { name: 'ASC' } });
    if (orgs.length === 0) return [];
    const ids = orgs.map((o) => o.id);
    const [members, counts] = await Promise.all([
      this.members.find({ where: { organizerId: In(ids) } }),
      this.events
        .createQueryBuilder('e')
        .select('e.organizerId', 'organizerId')
        .addSelect('count(*)', 'total')
        .addSelect('count(*) filter (where e.status in (:...active))', 'active')
        .where('e.organizerId IN (:...ids)', { ids })
        .setParameter('active', [EventStatus.ABIERTO, EventStatus.EN_CURSO])
        .groupBy('e.organizerId')
        .getRawMany<{ organizerId: string; total: string; active: string }>(),
    ]);
    return orgs.map((o) => {
      const ms = members.filter((m) => m.organizerId === o.id);
      const owner = ms.find((m) => m.role === OrganizerRole.OWNER);
      const c = counts.find((x) => x.organizerId === o.id);
      return {
        id: o.id,
        name: o.name,
        description: o.description,
        active: o.active,
        logoVersion: o.logoPath ? (o.logoUpdatedAt?.getTime() ?? 1) : null,
        deactivationReason: o.deactivationReason,
        createdAt: o.createdAt,
        owner: owner ? { id: owner.user.id, alias: owner.user.alias, name: owner.user.name, email: owner.user.email } : null,
        hosts: ms.length,
        events: +(c?.total ?? 0),
        activeEvents: +(c?.active ?? 0),
      };
    });
  }

  /** Lista paginada de usuarios con búsqueda por alias, nombre o email. */
  async players(q: string, page: number) {
    const qb = this.users.createQueryBuilder('u').leftJoinAndSelect('u.sportProfiles', 'sp').orderBy('u.createdAt', 'DESC');
    const term = q.trim().toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`);
    if (term) {
      qb.where(
        "(lower(u.alias) LIKE :t ESCAPE '\\' OR lower(u.name) LIKE :t ESCAPE '\\' OR lower(u.email) LIKE :t ESCAPE '\\')",
        { t: `%${term}%` },
      );
    }
    const [users, total] = await qb
      .skip((page - 1) * PAGE_SIZE)
      .take(PAGE_SIZE)
      .getManyAndCount();
    const memberships = users.length ? await this.members.find({ where: { userId: In(users.map((u) => u.id)) } }) : [];
    const orgNames = new Map(
      (memberships.length ? await this.orgs.find({ where: { id: In(memberships.map((m) => m.organizerId)) } }) : []).map((o) => [o.id, o.name]),
    );
    return {
      total,
      page,
      pageSize: PAGE_SIZE,
      items: users.map((u) => ({
        id: u.id,
        alias: u.alias,
        name: u.name,
        email: u.email,
        phone: u.phone,
        role: u.role,
        active: u.active,
        suspensionReason: u.suspensionReason,
        deletedAt: u.deletedAt,
        sports: profilesView(u),
        level: u.level,
        createdAt: u.createdAt,
        organizers: memberships
          .filter((m) => m.userId === u.id)
          .map((m) => ({ id: m.organizerId, name: orgNames.get(m.organizerId) ?? '?', role: m.role })),
      })),
    };
  }
}

@Controller('admin')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminController {
  constructor(private svc: AdminService) {}

  @Get('organizers') organizers() {
    return this.svc.organizers();
  }

  @Get('users') players(@Query('q') q = '', @Query('page') page = '1') {
    return this.svc.players(q, Math.max(1, parseInt(page, 10) || 1));
  }
  @Post('users/:id/suspend') suspend(@CurrentUser() a: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SuspendDto) {
    return this.svc.suspend(a.id, id, dto.reason);
  }
  @Post('users/:id/reactivate') reactivate(@CurrentUser() a: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.reactivate(a.id, id);
  }
  @Delete('users/:id') remove(@CurrentUser() a: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.remove(a.id, id);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([Organizer, OrganizerMember, PichangaEvent, User]), EventsModule],
  providers: [AdminService, AdminGuard],
  controllers: [AdminController],
})
export class AdminModule {}
