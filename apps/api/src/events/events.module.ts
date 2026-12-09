import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { TypeOrmModule } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { Response } from 'express';
import { mkdirSync } from 'fs';
import { diskStorage } from 'multer';
import { extname, resolve } from 'path';
import { AuthUser, CurrentUser, JwtAuthGuard, OptionalJwtGuard } from '../auth/auth';
import { OrganizerMember, PichangaEvent, Reservation } from '../domain/entities';
import { EventStatus, Sport } from '../domain/enums';
import { isUUID } from 'class-validator';
import {
  AddPlayerDto,
  CancelEventDto,
  CheckinDto,
  CopyParticipantsDto,
  CreateEventDto,
  GuestsDto,
  LocationDto,
  ParticipantDto,
  SeriesDto,
  StreamDto,
} from './events.dto';
import { ParticipantsService } from './participants.service';
import { EventsService } from './events.service';

export const UPLOADS_DIR = resolve(process.env.UPLOADS_DIR ?? './uploads');
mkdirSync(UPLOADS_DIR, { recursive: true });

const IMAGE_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

@Controller()
export class EventsController {
  constructor(
    private svc: EventsService,
    private participants: ParticipantsService,
  ) {}

  @UseGuards(OptionalJwtGuard)
  @Get('events')
  list(
    @CurrentUser() u: AuthUser | null,
    @Query('sport') sport?: string,
    @Query('organizerId') organizerId?: string,
    @Query('when') when?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    if (sport && !Object.values(Sport).includes(sport as Sport)) throw new BadRequestException('Deporte inválido');
    if (organizerId && !isUUID(organizerId)) throw new BadRequestException('organizerId inválido');
    if (when && !['upcoming', 'past', 'all'].includes(when)) throw new BadRequestException('when debe ser upcoming, past o all');
    for (const [k, v] of [['from', from], ['to', to]] as const) {
      if (v && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`)))) {
        throw new BadRequestException(`${k} debe ser una fecha AAAA-MM-DD`);
      }
    }
    if (from && to && from > to) throw new BadRequestException('La fecha "desde" no puede ser posterior a "hasta"');
    const p = page === undefined ? undefined : Number(page);
    const size = pageSize === undefined ? undefined : Number(pageSize);
    if (p !== undefined && (!Number.isInteger(p) || p < 1)) throw new BadRequestException('page debe ser un entero desde 1');
    if (size !== undefined && (!Number.isInteger(size) || size < 1 || size > 50)) throw new BadRequestException('pageSize debe estar entre 1 y 50');
    return this.svc.list({
      sport: sport as Sport | undefined,
      organizerId,
      when: when as 'upcoming' | 'past' | 'all' | undefined,
      from,
      to,
      page: p,
      pageSize: size,
      userId: u?.id,
    });
  }

  /** Lista pública de participantes (nombre y marca de pago; sin datos de contacto). */
  @Get('events/:id/participants')
  publicParticipants(@Param('id', ParseUUIDPipe) id: string) {
    return this.participants.publicList(id);
  }

  @UseGuards(JwtAuthGuard) @Post('events/series')
  series(@CurrentUser() u: AuthUser, @Body() dto: SeriesDto) {
    return this.svc.createSeries(u.id, dto);
  }

  @UseGuards(JwtAuthGuard) @Post('events/:id/guests')
  addGuests(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GuestsDto) {
    return this.participants.addGuests(id, u.id, dto.names, dto.paid);
  }

  @UseGuards(JwtAuthGuard) @Post('events/:id/copy-participants')
  copyParticipants(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CopyParticipantsDto) {
    return this.participants.copyFrom(id, u.id, dto.fromEventId);
  }

  @UseGuards(JwtAuthGuard) @Patch('reservations/:id/participant')
  updateParticipant(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ParticipantDto) {
    return this.participants.update(id, u.id, dto);
  }

  @UseGuards(JwtAuthGuard) @Delete('reservations/:id')
  removeParticipant(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.participants.remove(id, u.id);
  }

  /** Comprobantes por revisar de todas las pichangas de mis organizadores. */
  @UseGuards(JwtAuthGuard) @Get('reservations/pending')
  pendingReview(@CurrentUser() u: AuthUser) {
    return this.svc.pendingReview(u.id);
  }
  @UseGuards(JwtAuthGuard) @Get('reservations/pending/count')
  pendingReviewCount(@CurrentUser() u: AuthUser) {
    return this.svc.pendingReviewCount(u.id);
  }
  // Debe ir antes de 'events/:id' para que "mine" no se interprete como un id.
  @UseGuards(JwtAuthGuard) @Get('events/mine')
  mine(@CurrentUser() u: AuthUser) {
    return this.svc.listMine(u.id);
  }
  /** "Mis partidos": pichangas en las que el usuario está o estuvo inscrito. */
  @UseGuards(JwtAuthGuard) @Get('events/joined')
  joined(@CurrentUser() u: AuthUser, @Query('when') when = 'upcoming', @Query('page') page = '1') {
    if (when !== 'upcoming' && when !== 'past') throw new BadRequestException('when debe ser upcoming o past');
    const p = Number(page);
    if (!Number.isInteger(p) || p < 1) throw new BadRequestException('page debe ser un entero desde 1');
    return this.svc.listJoined(u.id, when, p);
  }

  @UseGuards(OptionalJwtGuard)
  @Get('events/:id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser | null) {
    return this.svc.findOne(id, u?.id);
  }

  @UseGuards(JwtAuthGuard) @Post('events')
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateEventDto) {
    return this.svc.create(u.id, dto);
  }

  @UseGuards(JwtAuthGuard) @Patch('events/:id/status/:status')
  setStatus(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('status') status: string,
  ) {
    if (!Object.values(EventStatus).includes(status as EventStatus)) throw new BadRequestException('Estado inválido');
    return this.svc.setStatus(id, u.id, status as EventStatus);
  }

  @UseGuards(JwtAuthGuard) @Post('events/:id/cancel')
  cancelEvent(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelEventDto) {
    return this.svc.cancelEvent(id, u.id, dto.reason);
  }

  @UseGuards(JwtAuthGuard) @Post('events/:id/reopen')
  reopen(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.reopenEvent(id, u.id);
  }

  @UseGuards(JwtAuthGuard) @Patch('events/:id/location')
  location(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LocationDto) {
    return this.svc.setLocation(id, u.id, dto.locationName, dto.locationUrl);
  }

  @UseGuards(JwtAuthGuard) @Patch('events/:id/stream')
  stream(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StreamDto) {
    return this.svc.setStream(id, u.id, dto.streamUrl);
  }

  @UseGuards(JwtAuthGuard) @Get('events/:id/reservations')
  reservations(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.listForEvent(id, u.id);
  }

  @UseGuards(JwtAuthGuard) @Post('events/:id/players')
  addPlayer(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddPlayerDto) {
    return this.svc.addPlayer(id, u.id, dto.userId, dto.feeWaived);
  }

  @UseGuards(JwtAuthGuard) @Get('players/search')
  search(@CurrentUser() u: AuthUser, @Query('q') q = '') {
    return this.svc.searchPlayers(u.id, q);
  }

  @UseGuards(JwtAuthGuard) @Post('events/:id/join')
  join(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.join(id, u.id);
  }

  @UseGuards(JwtAuthGuard) @Post('reservations/:id/proof')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: UPLOADS_DIR,
        filename: (_req, file, cb) => cb(null, `${randomUUID()}${IMAGE_EXT[file.mimetype] ?? extname(file.originalname)}`),
      }),
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (_req, file, cb) =>
        IMAGE_EXT[file.mimetype] ? cb(null, true) : cb(new BadRequestException('Solo imágenes JPG, PNG o WEBP'), false),
    }),
  )
  proof(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('Falta el archivo "file"');
    return this.svc.attachProof(id, u.id, file.path);
  }

  @UseGuards(JwtAuthGuard) @Get('reservations/:id/proof')
  async getProof(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const path = await this.svc.getProofPath(id, u.id);
    if (resolve(path).startsWith(UPLOADS_DIR)) return res.sendFile(resolve(path));
    throw new BadRequestException('Ruta inválida');
  }

  @UseGuards(JwtAuthGuard) @Post('reservations/:id/confirm')
  confirm(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.decide(id, u.id, 'CONFIRMAR');
  }

  @UseGuards(JwtAuthGuard) @Post('reservations/:id/reject')
  reject(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.decide(id, u.id, 'RECHAZAR');
  }

  @UseGuards(JwtAuthGuard) @Post('reservations/:id/cancel')
  cancel(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.cancel(id, u.id);
  }

  @UseGuards(JwtAuthGuard) @Patch('reservations/:id/checkin')
  checkin(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CheckinDto) {
    return this.svc.checkin(id, u.id, dto.courtStatus);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([PichangaEvent, Reservation, OrganizerMember])],
  providers: [EventsService, ParticipantsService],
  controllers: [EventsController],
  exports: [EventsService],
})
export class EventsModule {}
