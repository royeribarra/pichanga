import {
  BadRequestException,
  Body,
  Controller,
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
import { AddPlayerDto, CancelEventDto, CheckinDto, CreateEventDto, LocationDto, StreamDto } from './events.dto';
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
  constructor(private svc: EventsService) {}

  @Get('events') list(@Query('sport') sport?: string, @Query('organizerId') organizerId?: string) {
    if (sport && !Object.values(Sport).includes(sport as Sport)) throw new BadRequestException('Deporte inválido');
    if (organizerId && !isUUID(organizerId)) throw new BadRequestException('organizerId inválido');
    return this.svc.list({ sport: sport as Sport | undefined, organizerId });
  }

  // Debe ir antes de 'events/:id' para que "mine" no se interprete como un id.
  @UseGuards(JwtAuthGuard) @Get('events/mine')
  mine(@CurrentUser() u: AuthUser) {
    return this.svc.listMine(u.id);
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
  providers: [EventsService],
  controllers: [EventsController],
  exports: [EventsService],
})
export class EventsModule {}
