import { Controller, Get, Injectable, Module, Query, UseGuards } from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { JwtAuthGuard } from '../auth/auth';
import { Organizer, OrganizerMember, PichangaEvent, User } from '../domain/entities';
import { EventStatus, OrganizerRole } from '../domain/enums';
import { AdminGuard } from '../organizers/organizers.module';

const PAGE_SIZE = 20;

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(Organizer) private orgs: Repository<Organizer>,
    @InjectRepository(OrganizerMember) private members: Repository<OrganizerMember>,
    @InjectRepository(PichangaEvent) private events: Repository<PichangaEvent>,
    @InjectRepository(User) private users: Repository<User>,
  ) {}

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
    const qb = this.users.createQueryBuilder('u').orderBy('u.createdAt', 'DESC');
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
        role: u.role,
        position: u.position,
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
}

@Module({
  imports: [TypeOrmModule.forFeature([Organizer, OrganizerMember, PichangaEvent, User])],
  providers: [AdminService, AdminGuard],
  controllers: [AdminController],
})
export class AdminModule {}
