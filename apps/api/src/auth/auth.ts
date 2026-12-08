import {
  Body,
  ConflictException,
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
  UseGuards,
  Patch,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { AuthGuard, PassportModule, PassportStrategy } from '@nestjs/passport';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { IsEmail, IsEnum, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { IsNull, Repository } from 'typeorm';
import { Position, UserRole } from '../domain/enums';
import { User } from '../domain/entities';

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

export class RegisterDto {
  @Matches(ALIAS_RE, { message: ALIAS_MSG }) alias: string;
  @IsEmail() email: string;
  @IsString() @MinLength(8) @MaxLength(72) password: string;
  @IsString() @MinLength(2) @MaxLength(60) name: string;
  @IsEnum(Position) position: Position;
  @IsNumber() @Min(1) @Max(5) level: number;
}

export class LoginDto {
  @IsEmail() email: string;
  @IsString() password: string;
}

export class UpdateProfileDto {
  @IsOptional() @Matches(ALIAS_RE, { message: ALIAS_MSG }) alias?: string;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(60) name?: string;
  @IsOptional() @IsEnum(Position) position?: Position;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
    });
  }
  validate(payload: { sub: string; email: string }): AuthUser {
    return { id: payload.sub, email: payload.email };
  }
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private users: Repository<User>,
    private jwt: JwtService,
  ) {}

  private token(u: User) {
    return this.jwt.sign({ sub: u.id, email: u.email });
  }

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase();
    if (await this.users.findOne({ where: { email } })) throw new ConflictException('El email ya está registrado');
    await this.assertAliasFree(dto.alias);
    const user = await this.users.save(
      this.users.create({
        email,
        alias: dto.alias,
        name: dto.name,
        position: dto.position,
        level: Math.round(dto.level * 10) / 10,
        passwordHash: await bcrypt.hash(dto.password, 10),
      }),
    );
    return { token: this.token(user), user: this.publicUser(user) };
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
    return { token: this.token(user), user: this.publicUser(user) };
  }

  publicUser(u: User) {
    return { id: u.id, email: u.email, name: u.name, alias: u.alias, position: u.position, level: u.level, role: u.role };
  }

  async me(id: string) {
    return this.publicUser(await this.users.findOneOrFail({ where: { id } }));
  }

  async updateProfile(id: string, dto: UpdateProfileDto) {
    if (dto.alias) await this.assertAliasFree(dto.alias, id);
    await this.users.update(id, { ...dto });
    return this.me(id);
  }
}

/**
 * Crea (o promueve) al administrador a partir de ADMIN_EMAIL / ADMIN_PASSWORD al arrancar.
 * Se hace aquí y no en el registro: así nadie puede registrarse primero con el email del admin.
 * Si el usuario ya existe no se toca su contraseña.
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
      if (existing.role !== UserRole.ADMIN) await this.users.update(existing.id, { role: UserRole.ADMIN });
      return;
    }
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
        position: Position.PG,
        level: 3,
      }),
    );
    this.logger.log(`Administrador creado: ${email}`);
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
  @UseGuards(JwtAuthGuard) @Get('me') me(@CurrentUser() u: AuthUser) {
    return this.auth.me(u.id);
  }
  @UseGuards(JwtAuthGuard) @Patch('me') update(@CurrentUser() u: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.auth.updateProfile(u.id, dto);
  }
}

@Module({
  imports: [
    TypeOrmModule.forFeature([User]),
    PassportModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (c: ConfigService) => ({
        secret: c.getOrThrow<string>('JWT_SECRET'),
        signOptions: { expiresIn: '7d' },
      }),
    }),
  ],
  providers: [AuthService, JwtStrategy, AdminBootstrap, AliasBackfill],
  controllers: [AuthController],
})
export class AuthModule {}
