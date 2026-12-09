import {
  BadRequestException,
  Body,
  ConflictException,
  ForbiddenException,
  Controller,
  createParamDecorator,
  ExecutionContext,
  Get,
  Injectable,
  Logger,
  Module,
  OnApplicationBootstrap,
  Post,
  UnauthorizedException,
  HttpCode,
  UseGuards,
  Patch,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { AuthGuard, PassportModule, PassportStrategy } from '@nestjs/passport';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import {
  ArrayMaxSize,
  ArrayMinSize,
  Equals,
  IsArray,
  IsEmail,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { In, IsNull, Not, Repository } from 'typeorm';
import { Transform, Type } from 'class-transformer';
import { PRIVACY_POLICY_VERSION } from '../domain/legal';
import { E164, PHONE_MSG, normalizePhone } from '../domain/phone';
import { Sport, UserRole } from '../domain/enums';
import { SPORTS, profilesView } from '../domain/sports';
import { User, UserSport } from '../domain/entities';
import { GoogleIdTokenVerifier } from './google';

export interface AuthUser {
  id: string;
  email: string;
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest().user;
});

export class JwtAuthGuard extends AuthGuard('jwt') {}

/** Adjunta el usuario si hay token válido, pero no exige autenticación. */
export class OptionalJwtGuard extends AuthGuard('jwt') {
  override handleRequest<T>(_err: unknown, user: T) {
    return user || (null as T);
  }
}

export const ALIAS_RE = /^[\p{L}\p{N}._-]{3,20}$/u;
export const ALIAS_MSG = 'El alias debe tener 3 a 20 caracteres: letras, números, punto, guion o guion bajo';

/** Un deporte del jugador con su posición opcional. */
export class SportProfileDto {
  @IsEnum(Sport) sport: Sport;
  /** Opcional; debe ser una posición válida para ese deporte (ver domain/sports.ts). */
  @IsOptional() @IsString() @MaxLength(8) position?: string | null;
}

export class RegisterDto {
  @Matches(ALIAS_RE, { message: ALIAS_MSG }) alias: string;
  @IsEmail() email: string;
  @IsString() @MinLength(8) @MaxLength(72) password: string;
  @IsString() @MinLength(2) @MaxLength(60) name: string;
  /** Consentimiento expreso: debe ser true. No se puede registrar a nadie que no haya aceptado la política. */
  @Equals(true, { message: 'Debes aceptar la política de privacidad para crear tu cuenta' }) acceptPrivacy: boolean;
  /** Deportes que juega (al menos uno), cada uno con su posición opcional. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(3) @ValidateNested({ each: true }) @Type(() => SportProfileDto) sports: SportProfileDto[];
  /** Nivel de básquetbol (1–5); obligatorio solo si juega básquetbol. */
  @IsOptional() @IsNumber() @Min(1) @Max(5) level?: number;
  /** Celular opcional. Se normaliza a formato internacional (987654321 pasa a +51987654321). */
  @IsOptional() @Transform(({ value }) => normalizePhone(value)) @Matches(E164, { message: PHONE_MSG }) phone?: string | null;
}

/** Completar el registro tras "Continuar con Google": el nombre y el email vienen de Google. */
export class GoogleCredentialDto {
  /** ID token (JWT) que entrega el botón de Google. */
  @IsString() @MinLength(20) @MaxLength(4096) credential: string;
}
export class GoogleRegisterDto extends GoogleCredentialDto {
  @Matches(ALIAS_RE, { message: ALIAS_MSG }) alias: string;
  @Equals(true, { message: 'Debes aceptar la política de privacidad para crear tu cuenta' }) acceptPrivacy: boolean;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(3) @ValidateNested({ each: true }) @Type(() => SportProfileDto) sports: SportProfileDto[];
  @IsOptional() @IsNumber() @Min(1) @Max(5) level?: number;
  @IsOptional() @Transform(({ value }) => normalizePhone(value)) @Matches(E164, { message: PHONE_MSG }) phone?: string | null;
}
export class LoginDto {
  @IsEmail() email: string;
  @IsString() password: string;
}

export class UpdateProfileDto {
  @IsOptional() @Matches(ALIAS_RE, { message: ALIAS_MSG }) alias?: string;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(60) name?: string;
  /** Conjunto completo de deportes deseado: los que no estén aquí se quitan. */
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(3) @ValidateNested({ each: true }) @Type(() => SportProfileDto) sports?: SportProfileDto[];
  /** Celular; vacío o null lo borra. */
  @IsOptional() @Transform(({ value }) => normalizePhone(value)) @Matches(E164, { message: PHONE_MSG }) phone?: string | null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    @InjectRepository(User) private users: Repository<User>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
    });
  }
  /**
   * Se consulta la cuenta en cada petición para que suspender o eliminar a alguien corte sus sesiones abiertas
   * al instante (el token por sí solo vale 7 días).
   */
  async validate(payload: { sub: string; email: string }): Promise<AuthUser> {
    const ok = await this.users.exists({ where: { id: payload.sub, active: true } });
    if (!ok) throw new UnauthorizedException('Tu sesión ya no es válida');
    return { id: payload.sub, email: payload.email };
  }
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private users: Repository<User>,
    private jwt: JwtService,
    private google: GoogleIdTokenVerifier,
  ) {}

  /** Rechaza deportes repetidos y posiciones que no existen en ese deporte. */
  private validateProfiles(profiles: SportProfileDto[]) {
    const seen = new Set<Sport>();
    for (const p of profiles) {
      if (seen.has(p.sport)) throw new BadRequestException('Deporte repetido');
      seen.add(p.sport);
      if (p.position && !SPORTS[p.sport].positions.includes(p.position)) {
        throw new BadRequestException(`La posición ${p.position} no existe en ${SPORTS[p.sport].label}`);
      }
    }
  }

  private async respond(userId: string) {
    // findOne carga los deportes del jugador (relación eager); el query builder del login no.
    const user = await this.users.findOneOrFail({ where: { id: userId } });
    if (!user.active) {
      throw new ForbiddenException(
        user.deletedAt ? 'Esta cuenta fue eliminada' : 'Tu cuenta está suspendida. Si crees que es un error, escribe al administrador',
      );
    }
    return { token: this.token(user), user: this.publicUser(user) };
  }

  private token(u: User) {
    return this.jwt.sign({ sub: u.id, email: u.email });
  }

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase();
    if (await this.users.findOne({ where: { email } })) throw new ConflictException('El email ya está registrado');
    const user = await this.createAccount({ ...dto, email, passwordHash: await bcrypt.hash(dto.password, 10), googleSub: null });
    return this.respond(user.id);
  }

  /** Reglas comunes a todo registro: alias libre, deportes válidos, nivel si juega básquetbol y consentimiento. */
  private async createAccount(d: {
    email: string;
    name: string;
    alias: string;
    passwordHash: string;
    googleSub: string | null;
    sports: SportProfileDto[];
    level?: number;
    phone?: string | null;
  }) {
    await this.assertAliasFree(d.alias);
    this.validateProfiles(d.sports);
    // La posición es opcional en todos los deportes; el nivel solo se exige a quien juega básquetbol.
    if (d.sports.some((s) => s.sport === Sport.BASQUETBOL) && d.level === undefined) {
      throw new BadRequestException('Si juegas básquetbol indica tu nivel');
    }
    return this.users.manager.transaction(async (m) => {
      const u = await m.save(
        User,
        m.create(User, {
          email: d.email,
          alias: d.alias,
          name: d.name,
          passwordHash: d.passwordHash,
          googleSub: d.googleSub,
          phone: d.phone ?? null,
          privacyConsentAt: new Date(),
          privacyPolicyVersion: PRIVACY_POLICY_VERSION,
          ...(d.level !== undefined && { level: Math.round(d.level * 10) / 10 }),
        }),
      );
      await m.insert(
        UserSport,
        d.sports.map((s) => ({ userId: u.id, sport: s.sport, position: s.position || null })),
      );
      return u;
    });
  }

  // ---------- Google ----------

  /**
   * Busca la cuenta de esa identidad de Google: primero por `sub`; si no, por email (Google lo verificó) y la vincula.
   * Devuelve null si no hay cuenta.
   */
  private async findGoogleAccount(g: { sub: string; email: string }) {
    const bySub = await this.users.createQueryBuilder('u').where('u.googleSub = :sub', { sub: g.sub }).getOne();
    if (bySub) return bySub;
    const byEmail = await this.users.createQueryBuilder('u').addSelect('u.googleSub').where('u.email = :email', { email: g.email }).getOne();
    if (!byEmail) return null;
    if (byEmail.googleSub && byEmail.googleSub !== g.sub) {
      throw new ConflictException('Ese correo ya está vinculado a otra cuenta de Google');
    }
    if (!byEmail.googleSub) await this.users.update(byEmail.id, { googleSub: g.sub });
    return byEmail;
  }

  /** "Continuar con Google": inicia sesión, o indica que falta completar el registro (con alias sugerido). */
  async googleLogin(credential: string) {
    const g = await this.google.verify(credential);
    const user = await this.findGoogleAccount(g);
    if (user) return this.respond(user.id);
    return { needsSignup: true as const, email: g.email, name: g.name, suggestedAlias: await this.suggestAlias(g.name ?? g.email.split('@')[0] ?? '') };
  }

  async googleRegister(dto: GoogleRegisterDto) {
    const g = await this.google.verify(dto.credential);
    // Si ya existe (doble clic, o se registró entre medio) simplemente entra.
    const existing = await this.findGoogleAccount(g);
    if (existing) return this.respond(existing.id);
    const name = (g.name ?? dto.alias).slice(0, 60).padEnd(2, '.');
    const user = await this.createAccount({ ...dto, email: g.email, name, passwordHash: '!', googleSub: g.sub });
    return this.respond(user.id);
  }

  /** Alias libre a partir de un nombre: "José Pérez" pasa a "josep" y, si está tomado, "josep123". */
  async suggestAlias(from: string) {
    const clean = from.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const [first = '', second = ''] = clean.split(/[^a-z0-9]+/).filter(Boolean);
    const base = (first + second.slice(0, 1)).slice(0, 15) || 'jugador';
    const padded = base.length >= 3 ? base : `${base}jug`;
    const free = async (a: string) =>
      !(await this.users.createQueryBuilder('u').where('lower(u.alias) = :a', { a }).getExists());
    if (await free(padded)) return padded;
    for (let i = 0; i < 20; i++) {
      const a = `${padded}${Math.floor(100 + Math.random() * 900)}`;
      if (await free(a)) return a;
    }
    return null;
  }

  get googleEnabled() {
    return this.google.enabled;
  }

  /** Alias único sin distinguir mayúsculas. */
  async assertAliasFree(alias: string, exceptUserId?: string) {
    const taken = await this.users
      .createQueryBuilder('u')
      .where('lower(u.alias) = lower(:alias)', { alias })
      .andWhere(exceptUserId ? 'u.id != :id' : '1=1', { id: exceptUserId })
      .getExists();
    if (taken) throw new ConflictException('Ese alias ya está en uso');
  }

  async login(dto: LoginDto) {
    const user = await this.users
      .createQueryBuilder('u')
      .addSelect('u.passwordHash')
      .where('u.email = :email', { email: dto.email.toLowerCase() })
      .getOne();
    if (!user || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Credenciales inválidas');
    }
    return this.respond(user.id);
  }

  publicUser(u: User) {
    return { id: u.id, email: u.email, name: u.name, alias: u.alias, phone: u.phone, sports: profilesView(u), level: u.level, role: u.role };
  }

  async me(id: string) {
    return this.publicUser(await this.users.findOneOrFail({ where: { id } }));
  }

  async updateProfile(id: string, dto: UpdateProfileDto) {
    const { sports, ...fields } = dto;
    // Con target ES2022 las propiedades opcionales del DTO existen con valor undefined: se descartan para no
    // enviar un UPDATE vacío cuando solo cambian los deportes.
    const rest = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
    if (fields.alias) await this.assertAliasFree(fields.alias, id);
    if (sports) this.validateProfiles(sports);
    await this.users.manager.transaction(async (m) => {
      if (Object.keys(rest).length > 0) await m.update(User, id, rest);
      if (sports) {
        // El conjunto enviado es el estado deseado: se quitan los deportes que ya no estén y se actualizan los demás.
        await m.delete(UserSport, { userId: id, sport: Not(In(sports.map((s) => s.sport))) });
        for (const s of sports) {
          await m.upsert(UserSport, { userId: id, sport: s.sport, position: s.position || null }, ['userId', 'sport']);
        }
      }
    });
    return this.me(id);
  }
}

/**
 * Crea (o promueve) al administrador a partir de ADMIN_EMAIL / ADMIN_PASSWORD al arrancar.
 * Se hace aquí y no en el registro: así nadie puede registrarse primero con el email del admin.
 * Si el usuario ya existe no se toca su contraseña (puede entrar con la suya o con Google).
 * Hay un único administrador: el de ADMIN_EMAIL.
 */
@Injectable()
export class AdminBootstrap implements OnApplicationBootstrap {
  private readonly logger = new Logger(AdminBootstrap.name);
  constructor(
    @InjectRepository(User) private users: Repository<User>,
    private config: ConfigService,
  ) {}

  async onApplicationBootstrap() {
    const email = this.config.get<string>('ADMIN_EMAIL')?.trim().toLowerCase();
    const password = this.config.get<string>('ADMIN_PASSWORD');
    if (!email) {
      this.logger.warn('ADMIN_EMAIL no definido: no habrá administrador y nadie podrá aprobar organizadores');
      return;
    }
    const existing = await this.users.findOne({ where: { email } });
    if (existing) {
      // Se asegura el rol y que no esté suspendida: si no, nadie podría administrar.
      if (existing.role !== UserRole.ADMIN || !existing.active) {
        await this.users.update(existing.id, { role: UserRole.ADMIN, active: true, suspensionReason: null });
      }
    } else {
      if (!password || password.length < 8) {
        this.logger.error('ADMIN_PASSWORD (mín. 8 caracteres) es obligatorio para crear al administrador');
        return;
      }
      await this.users.save(
        this.users.create({
          email,
          name: 'Administrador',
          alias: `admin${Math.floor(100 + Math.random() * 900)}`,
          passwordHash: await bcrypt.hash(password, 10),
          role: UserRole.ADMIN,
          level: 3,
        }),
      );
      this.logger.log(`Administrador creado: ${email}`);
    }
    // Un solo administrador: el de ADMIN_EMAIL. Cualquier otra cuenta con ese rol vuelve a ser usuario común
    // (por ejemplo, el admin anterior si se cambió ADMIN_EMAIL).
    const demoted = await this.users
      .createQueryBuilder()
      .update(User)
      .set({ role: UserRole.USER })
      .where('role = :admin AND email <> :email', { admin: UserRole.ADMIN, email })
      .returning(['email'])
      .execute();
    const emails = (demoted.raw as { email: string }[]).map((r) => r.email);
    if (emails.length) this.logger.warn(`Ya no son administradores (solo puede serlo ${email}): ${emails.join(', ')}`);
  }
}

/**
 * Rellena la tabla user_sports de cuentas anteriores a ella, a partir de las columnas heredadas `users.sports` y
 * `users.position`. Es idempotente (solo toca usuarios sin filas) y omite al administrador, que no juega.
 */
@Injectable()
export class SportProfilesBackfill implements OnApplicationBootstrap {
  private readonly logger = new Logger(SportProfilesBackfill.name);
  constructor(
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(UserSport) private profiles: Repository<UserSport>,
  ) {}

  async onApplicationBootstrap() {
    const missing = await this.users
      .createQueryBuilder('u')
      .where('u.role <> :admin', { admin: UserRole.ADMIN })
      .andWhere('NOT EXISTS (SELECT 1 FROM user_sports us WHERE us."userId" = u.id)')
      .getMany();
    for (const u of missing) {
      const legacy = u.sports?.length ? u.sports : [Sport.BASQUETBOL];
      await this.profiles.insert(
        legacy.map((sport) => ({ userId: u.id, sport, position: sport === Sport.BASQUETBOL ? u.position : null })),
      );
    }
    if (missing.length) this.logger.log(`user_sports rellenada para ${missing.length} usuario(s)`);
  }
}

/** Asigna un alias a cuentas anteriores a la regla de alias obligatorio. */
@Injectable()
export class AliasBackfill implements OnApplicationBootstrap {
  constructor(@InjectRepository(User) private users: Repository<User>) {}

  async onApplicationBootstrap() {
    const missing = await this.users.find({ where: { alias: IsNull() } });
    for (const u of missing) {
      const base = (u.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]/g, '').toLowerCase() || 'jugador').slice(0, 14);
      for (let i = 0; i < 20; i++) {
        const alias = `${base}${Math.floor(100 + Math.random() * 900)}`;
        const taken = await this.users.createQueryBuilder('u').where('lower(u.alias) = :a', { a: alias }).getExists();
        if (!taken) {
          await this.users.update(u.id, { alias });
          break;
        }
      }
    }
  }
}

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @Post('register') register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }
  @Post('login') login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }
  @Get('google/config') googleConfig() {
    return { enabled: this.auth.googleEnabled };
  }
  /** `{ token, user }` si ya tiene cuenta; si no, `{ needsSignup: true, email, name, suggestedAlias }`. */
  @Post('google') @HttpCode(200) google(@Body() dto: GoogleCredentialDto) {
    return this.auth.googleLogin(dto.credential);
  }
  @Post('google/register') googleRegister(@Body() dto: GoogleRegisterDto) {
    return this.auth.googleRegister(dto);
  }
  @UseGuards(JwtAuthGuard) @Get('me') me(@CurrentUser() u: AuthUser) {
    return this.auth.me(u.id);
  }
  @UseGuards(JwtAuthGuard) @Patch('me') update(@CurrentUser() u: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.auth.updateProfile(u.id, dto);
  }
}

@Module({
  imports: [
    TypeOrmModule.forFeature([User, UserSport]),
    PassportModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (c: ConfigService) => ({
        secret: c.getOrThrow<string>('JWT_SECRET'),
        signOptions: { expiresIn: '7d' },
      }),
    }),
  ],
  providers: [AuthService, GoogleIdTokenVerifier, JwtStrategy, AdminBootstrap, AliasBackfill, SportProfilesBackfill],
  controllers: [AuthController],
})
export class AuthModule {}
