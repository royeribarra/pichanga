import {
  BadRequestException,
  Body,
  CanActivate,
  ConflictException,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Delete,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { randomUUID } from 'crypto';
import { Response } from 'express';
import { diskStorage } from 'multer';
import { resolve } from 'path';
import { MIME, removeQuietly, sniffFile } from '../common/image';
import { UPLOADS_DIR } from '../events/events.module';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Transform } from 'class-transformer';
import { Equals, IsBoolean, IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { E164, PHONE_MSG, normalizePhone } from '../domain/phone';
import { EventsModule } from '../events/events.module';
import { EventsService } from '../events/events.service';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { AuthUser, CurrentUser, JwtAuthGuard, OptionalJwtGuard } from '../auth/auth';
import { Organizer, OrganizerMember, OrganizerRequest, User } from '../domain/entities';
import { OrganizerRole, RequestStatus, UserRole } from '../domain/enums';

const MAX_PENDING_PER_USER = 3;
const MAX_LOGO_BYTES = 1024 * 1024;
const LOGO_EXT: Record<string, string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

/** Datos públicos de un organizador: sin la ruta del logo, solo una versión para cachear. */
/** `contact` debe pedirse por nombre: así un `.map(publicOrg)` no puede activarlo con el índice del arreglo. */
function publicOrg(o: Organizer, opts: { contact?: boolean } = {}) {
  const { logoPath, logoUpdatedAt, contactPhone, ...rest } = o;
  return {
    ...rest,
    logoVersion: logoPath ? (logoUpdatedAt?.getTime() ?? 1) : null,
    // El número de contacto solo se entrega a usuarios con sesión (evita que un rastreador lo recoja de las páginas públicas).
    ...(opts.contact && { contactPhone }),
  };
}

class RequestOrganizerDto {
  @IsString() @MinLength(2) @MaxLength(60) name: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  /** Debe ser true: el solicitante declara que ya habló con el administrador. */
  @IsBoolean() @Equals(true, { message: 'Debes confirmar que coordinaste con el administrador' })
  coordinatedWithAdmin: boolean;
}
class AdminCreateOrganizerDto {
  @IsString() @MinLength(2) @MaxLength(60) name: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsEmail() ownerEmail: string;
}
class DecisionDto {
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}
class DeactivateDto {
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
  /** También cancela las pichangas abiertas o en curso del organizador. */
  @IsOptional() @IsBoolean() cancelActiveEvents?: boolean;
}
class ContactDto {
  /** Vacío o null lo quita. */
  @IsOptional() @Transform(({ value }) => normalizePhone(value)) @Matches(E164, { message: PHONE_MSG }) contactPhone?: string | null;
}
class AddMemberDto {
  @IsEmail() email: string;
}

/** Autoriza solo a administradores; el rol se lee de la BD (no del token) para que cambios apliquen de inmediato. */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(@InjectRepository(User) private users: Repository<User>) {}
  async canActivate(ctx: ExecutionContext) {
    const id = ctx.switchToHttp().getRequest().user?.id;
    const user = id ? await this.users.findOne({ where: { id } }) : null;
    if (user?.role !== UserRole.ADMIN) throw new ForbiddenException('Solo el administrador puede hacer esto');
    return true;
  }
}

@Injectable()
export class OrganizersService {
  constructor(
    @InjectRepository(Organizer) private orgs: Repository<Organizer>,
    @InjectRepository(OrganizerMember) private members: Repository<OrganizerMember>,
    @InjectRepository(OrganizerRequest) private requests: Repository<OrganizerRequest>,
    @InjectRepository(User) private users: Repository<User>,
    private ds: DataSource,
    private events: EventsService,
  ) {}

  private nameTaken(name: string, m?: EntityManager) {
    return (m ?? this.ds.manager)
      .getRepository(Organizer)
      .createQueryBuilder('o')
      .where('lower(o.name) = lower(:name)', { name })
      .getExists();
  }

  private async createFor(m: EntityManager, ownerId: string, name: string, description?: string | null) {
    if (await this.nameTaken(name, m)) throw new ConflictException('Ya existe un organizador con ese nombre');
    const org = await m.save(Organizer, m.create(Organizer, { name, description: description ?? null }));
    await m.save(OrganizerMember, m.create(OrganizerMember, { organizerId: org.id, userId: ownerId, role: OrganizerRole.OWNER }));
    return org;
  }

  // ---- solicitudes (cualquier usuario) ----

  async request(userId: string, dto: RequestOrganizerDto) {
    const name = dto.name.trim();
    if (await this.nameTaken(name)) throw new ConflictException('Ya existe un organizador con ese nombre');
    const pending = await this.requests.find({ where: { requesterId: userId, status: RequestStatus.PENDIENTE } });
    if (pending.length >= MAX_PENDING_PER_USER) {
      throw new BadRequestException(`Ya tienes ${MAX_PENDING_PER_USER} solicitudes pendientes`);
    }
    if (pending.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      throw new ConflictException('Ya solicitaste un organizador con ese nombre');
    }
    return this.requests.save(
      this.requests.create({
        requesterId: userId,
        name,
        description: dto.description?.trim() || null,
        coordinatedWithAdmin: dto.coordinatedWithAdmin,
      }),
    );
  }

  myRequests(userId: string) {
    return this.requests.find({ where: { requesterId: userId }, order: { createdAt: 'DESC' } });
  }

  // ---- administración ----

  listRequests(status: RequestStatus) {
    return this.requests.find({ where: { status }, order: { createdAt: 'ASC' } }).then((rs) =>
      rs.map((r) => ({ ...r, requester: { id: r.requester.id, name: r.requester.name, email: r.requester.email } })),
    );
  }

  async approve(id: string) {
    return this.ds.transaction(async (m) => {
      const req = await m.findOne(OrganizerRequest, { where: { id } });
      if (!req) throw new NotFoundException('Solicitud no encontrada');
      if (req.status !== RequestStatus.PENDIENTE) throw new BadRequestException('La solicitud ya fue resuelta');
      const org = await this.createFor(m, req.requesterId, req.name, req.description);
      req.status = RequestStatus.APROBADA;
      req.decidedAt = new Date();
      await m.save(OrganizerRequest, req);
      return publicOrg(org);
    });
  }

  async reject(id: string, note?: string) {
    const req = await this.requests.findOne({ where: { id } });
    if (!req) throw new NotFoundException('Solicitud no encontrada');
    if (req.status !== RequestStatus.PENDIENTE) throw new BadRequestException('La solicitud ya fue resuelta');
    req.status = RequestStatus.RECHAZADA;
    req.decisionNote = note?.trim() || null;
    req.decidedAt = new Date();
    await this.requests.save(req);
    return { ok: true };
  }

  async adminCreate(dto: AdminCreateOrganizerDto) {
    const owner = await this.users.findOne({ where: { email: dto.ownerEmail.toLowerCase() } });
    if (!owner) throw new NotFoundException('No existe un usuario con ese email');
    return this.ds.transaction((m) => this.createFor(m, owner.id, dto.name.trim(), dto.description)).then((o) => publicOrg(o));
  }

  // ---- lectura ----

  /** Listado público: solo organizadores activos. */
  list() {
    return this.orgs.find({ where: { active: true }, order: { name: 'ASC' } }).then((os) => os.map((o) => publicOrg(o)));
  }

  async deactivate(id: string, reason?: string, cancelActiveEvents = false) {
    const org = await this.orgs.findOne({ where: { id } });
    if (!org) throw new NotFoundException('Organizador no encontrado');
    if (!org.active) throw new BadRequestException('El organizador ya está desactivado');
    org.active = false;
    org.deactivationReason = reason?.trim() || null;
    org.deactivatedAt = new Date();
    await this.orgs.save(org);
    const cancelled = cancelActiveEvents
      ? await this.events.cancelActiveOfOrganizer(id, org.deactivationReason ?? 'El organizador fue desactivado')
      : 0;
    return { ok: true, cancelledEvents: cancelled };
  }

  async activate(id: string) {
    const org = await this.orgs.findOne({ where: { id } });
    if (!org) throw new NotFoundException('Organizador no encontrado');
    if (org.active) throw new BadRequestException('El organizador ya está activo');
    org.active = true;
    org.deactivationReason = null;
    org.deactivatedAt = null;
    await this.orgs.save(org);
    return { ok: true };
  }

  async mine(userId: string) {
    const rows = await this.members.find({ where: { userId } });
    const orgs = rows.length ? await this.orgs.find({ where: { id: In(rows.map((r) => r.organizerId)) } }) : [];
    return orgs.map((o) => ({ ...publicOrg(o, { contact: true }), role: rows.find((r) => r.organizerId === o.id)!.role }));
  }

  async detail(id: string, userId?: string) {
    const org = await this.orgs.findOne({ where: { id } });
    if (!org) throw new NotFoundException('Organizador no encontrado');
    const members = await this.members.find({ where: { organizerId: id } });
    const me = userId ? members.find((m) => m.userId === userId) : undefined;
    const viewer = userId ? await this.users.findOne({ where: { id: userId } }) : null;
    const isAdmin = viewer?.role === UserRole.ADMIN;
    // El equipo del organizador y el administrador ven la lista de miembros.
    const canSeeMembers = !!me || isAdmin;
    return {
      ...publicOrg(org, { contact: !!userId }),
      active: org.active,
      myRole: me?.role ?? null,
      canManageMembers: me?.role === OrganizerRole.OWNER || isAdmin,
      members: canSeeMembers
        ? members.map((m) => ({ userId: m.userId, alias: m.user.alias, name: m.user.name, email: m.user.email, role: m.role }))
        : undefined,
    };
  }

  // ---- logo ----

  async setContact(orgId: string, actorId: string, contactPhone: string | null) {
    const org = await this.orgs.findOne({ where: { id: orgId } });
    if (!org) throw new NotFoundException('Organizador no encontrado');
    await this.assertOwnerOrAdmin(orgId, actorId, 'Solo el dueño o el administrador pueden cambiar el número de contacto');
    org.contactPhone = contactPhone;
    await this.orgs.save(org);
    return publicOrg(org, { contact: true });
  }

  private async assertCanEditLogo(orgId: string, actorId: string) {
    await this.assertOwnerOrAdmin(orgId, actorId, 'Solo el dueño o el administrador pueden cambiar el logo');
  }

  private async assertOwnerOrAdmin(orgId: string, actorId: string, message: string) {
    const [m, actor] = await Promise.all([
      this.members.findOne({ where: { organizerId: orgId, userId: actorId } }),
      this.users.findOne({ where: { id: actorId } }),
    ]);
    if (m?.role !== OrganizerRole.OWNER && actor?.role !== UserRole.ADMIN) {
      throw new ForbiddenException(message);
    }
  }

  async setLogo(orgId: string, actorId: string, path: string) {
    try {
      const org = await this.orgs.findOne({ where: { id: orgId } });
      if (!org) throw new NotFoundException('Organizador no encontrado');
      await this.assertCanEditLogo(orgId, actorId);
      if (!(await sniffFile(path))) throw new BadRequestException('El logo debe ser una imagen JPG, PNG o WEBP válida');
      const old = org.logoPath;
      org.logoPath = path;
      org.logoUpdatedAt = new Date();
      await this.orgs.save(org);
      await removeQuietly(old);
      return publicOrg(org);
    } catch (e) {
      await removeQuietly(path); // el archivo subido no se conserva si algo falló
      throw e;
    }
  }

  async removeLogo(orgId: string, actorId: string) {
    const org = await this.orgs.findOne({ where: { id: orgId } });
    if (!org) throw new NotFoundException('Organizador no encontrado');
    await this.assertCanEditLogo(orgId, actorId);
    const old = org.logoPath;
    org.logoPath = null;
    org.logoUpdatedAt = null;
    await this.orgs.save(org);
    await removeQuietly(old);
    return publicOrg(org);
  }

  async logoFile(orgId: string) {
    const org = await this.orgs.findOne({ where: { id: orgId } });
    if (!org?.logoPath || !resolve(org.logoPath).startsWith(UPLOADS_DIR)) throw new NotFoundException('Sin logo');
    const kind = await sniffFile(org.logoPath);
    if (!kind) throw new NotFoundException('Sin logo');
    return { path: resolve(org.logoPath), mime: MIME[kind] };
  }

  async addMember(orgId: string, actorId: string, email: string) {
    const actor = await this.members.findOne({ where: { organizerId: orgId, userId: actorId } });
    const actorUser = await this.users.findOne({ where: { id: actorId } });
    if (actor?.role !== OrganizerRole.OWNER && actorUser?.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Solo el dueño o el administrador pueden agregar hosts');
    }
    const user = await this.users.findOne({ where: { email: email.toLowerCase() } });
    if (!user) throw new NotFoundException('No existe un usuario con ese email');
    if (await this.members.exists({ where: { organizerId: orgId, userId: user.id } })) {
      throw new ConflictException('Ya es parte del organizador');
    }
    await this.members.save(this.members.create({ organizerId: orgId, userId: user.id, role: OrganizerRole.HOST }));
    return this.detail(orgId, actorId);
  }
}

// Las rutas fijas ("requests", "mine") van antes que ":id".
@Controller('organizers')
export class OrganizersController {
  constructor(private svc: OrganizersService) {}

  @Get() list() {
    return this.svc.list();
  }
  @UseGuards(JwtAuthGuard) @Get('mine') mine(@CurrentUser() u: AuthUser) {
    return this.svc.mine(u.id);
  }

  @UseGuards(JwtAuthGuard) @Post('requests')
  request(@CurrentUser() u: AuthUser, @Body() dto: RequestOrganizerDto) {
    return this.svc.request(u.id, dto);
  }
  @UseGuards(JwtAuthGuard) @Get('requests/mine')
  myRequests(@CurrentUser() u: AuthUser) {
    return this.svc.myRequests(u.id);
  }
  @UseGuards(JwtAuthGuard, AdminGuard) @Get('requests')
  listRequests(@Query('status') status?: string) {
    const s = (status ?? RequestStatus.PENDIENTE) as RequestStatus;
    if (!Object.values(RequestStatus).includes(s)) throw new BadRequestException('Estado inválido');
    return this.svc.listRequests(s);
  }
  @UseGuards(JwtAuthGuard, AdminGuard) @Post('requests/:id/approve')
  approve(@Param('id', ParseUUIDPipe) id: string) {
    return this.svc.approve(id);
  }
  @UseGuards(JwtAuthGuard, AdminGuard) @Post('requests/:id/reject')
  reject(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DecisionDto) {
    return this.svc.reject(id, dto.note);
  }

  @Get(':id/logo')
  async logo(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const { path, mime } = await this.svc.logoFile(id);
    return res.sendFile(path, {
      headers: { 'Content-Type': mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=86400' },
    });
  }

  @UseGuards(JwtAuthGuard) @Post(':id/logo')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: UPLOADS_DIR,
        filename: (_req, file, cb) => cb(null, `logo-${randomUUID()}${LOGO_EXT[file.mimetype] ?? '.img'}`),
      }),
      limits: { fileSize: MAX_LOGO_BYTES },
      fileFilter: (_req, file, cb) =>
        LOGO_EXT[file.mimetype] ? cb(null, true) : cb(new BadRequestException('Solo imágenes JPG, PNG o WEBP'), false),
    }),
  )
  setLogo(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Falta el archivo "file" (máx. 1 MB)');
    return this.svc.setLogo(id, u.id, file.path);
  }

  @UseGuards(JwtAuthGuard) @Patch(':id/contact')
  setContact(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ContactDto) {
    return this.svc.setContact(id, u.id, dto.contactPhone ?? null);
  }

  @UseGuards(JwtAuthGuard) @Delete(':id/logo')
  removeLogo(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.removeLogo(id, u.id);
  }

  @UseGuards(JwtAuthGuard, AdminGuard) @Post(':id/deactivate')
  deactivate(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DeactivateDto) {
    return this.svc.deactivate(id, dto.reason, dto.cancelActiveEvents);
  }
  @UseGuards(JwtAuthGuard, AdminGuard) @Post(':id/activate')
  activate(@Param('id', ParseUUIDPipe) id: string) {
    return this.svc.activate(id);
  }

  /** Crear un organizador directamente: solo administrador. */
  @UseGuards(JwtAuthGuard, AdminGuard) @Post()
  create(@Body() dto: AdminCreateOrganizerDto) {
    return this.svc.adminCreate(dto);
  }

  @UseGuards(OptionalJwtGuard) @Get(':id')
  detail(@CurrentUser() u: AuthUser | null, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.detail(id, u?.id);
  }
  @UseGuards(JwtAuthGuard) @Post(':id/members')
  addMember(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddMemberDto) {
    return this.svc.addMember(id, u.id, dto.email);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([Organizer, OrganizerMember, OrganizerRequest, User]), EventsModule],
  providers: [OrganizersService, AdminGuard],
  controllers: [OrganizersController],
})
export class OrganizersModule {}
