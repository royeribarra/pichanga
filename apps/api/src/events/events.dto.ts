import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  ValidateIf,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { CourtStatus, Sport, TieBreak } from '../domain/enums';

const HTTPS_URL = { protocols: ['https'], require_protocol: true };

export class CreateEventDto {
  /** Opcional: si el usuario pertenece a un solo organizador se usa ese. */
  @IsOptional() @IsUUID() organizerId?: string;
  @IsEnum(Sport) sport: Sport;
  @IsString() @MinLength(3) @MaxLength(100) title: string;
  @Type(() => Date) @IsDate() startsAt: Date;
  @IsInt() @Min(15) @Max(480) durationMin: number;
  @IsString() @MinLength(3) @MaxLength(120) locationName: string;
  @IsUrl() locationUrl: string;
  @IsOptional() @IsUrl(HTTPS_URL, { message: 'El enlace de transmisión debe ser https' }) @MaxLength(300) streamUrl?: string;
  // Rango amplio aquí; el servicio exige 10–20 en básquetbol (lo que soporta su dinámica de equipos).
  @IsOptional() @IsInt() @Min(2) @Max(60) baseCapacity?: number;
  @IsOptional() @IsInt() @Min(2) @Max(60) maxCapacity?: number;
  @IsNumber() @Min(0) fee: number;
  /** Opcional si la lista la arma el organizador (cobra por fuera). */
  @IsOptional() @IsString() @MinLength(3) @MaxLength(500) paymentInfo?: string;
  @IsOptional() @IsBoolean() hostManaged?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(1440) paymentWindowMin?: number;
  @IsOptional() @IsEnum(TieBreak) tieBreak?: TieBreak;
}

export class LocationDto {
  @IsString() @MinLength(3) @MaxLength(120) locationName: string;
  @IsUrl() locationUrl: string;
}

export class StreamDto {
  /** URL https de la transmisión; vacío o null la quita. */
  @ValidateIf((o) => o.streamUrl !== null && o.streamUrl !== '')
  @IsUrl(HTTPS_URL, { message: 'El enlace debe ser una URL https válida' })
  @MaxLength(300)
  streamUrl: string | null;
}

export class CancelEventDto {
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

export class GuestsDto {
  /** Nombres a agregar (uno por persona). Se recortan espacios y se ignoran repetidos. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(60) @IsString({ each: true }) @MinLength(2, { each: true }) @MaxLength(60, { each: true })
  names: string[];
  @IsOptional() @IsBoolean() paid?: boolean;
}

export class ParticipantDto {
  @IsOptional() @IsBoolean() paid?: boolean;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(60) guestName?: string;
}

export class CopyParticipantsDto {
  @IsUUID() fromEventId: string;
}

/** Programa varios horarios a la vez (p. ej. 21:00 y 22:00, todos los días de las próximas 2 semanas). */
export class SeriesDto {
  @IsOptional() @IsUUID() organizerId?: string;
  @IsEnum(Sport) sport: Sport;
  @IsString() @MinLength(3) @MaxLength(100) title: string;
  @IsString() @MinLength(3) @MaxLength(120) locationName: string;
  @IsUrl() locationUrl: string;
  @IsInt() @Min(15) @Max(480) durationMin: number;
  @IsNumber() @Min(0) fee: number;
  @IsOptional() @IsInt() @Min(2) @Max(60) baseCapacity?: number;
  @IsOptional() @IsInt() @Min(2) @Max(60) maxCapacity?: number;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(500) paymentInfo?: string;
  @IsOptional() @IsBoolean() hostManaged?: boolean;
  /** Horas de inicio en hora de Lima, formato HH:MM. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(6) @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { each: true }) slots: string[];
  /** Días de la semana: 0 = domingo … 6 = sábado. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(7) @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) days: number[];
  /** Primer día (YYYY-MM-DD, Lima). Por omisión, hoy. */
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) startDate?: string;
  /** Cuántos días hacia adelante (1–14). */
  @IsInt() @Min(1) @Max(14) daysAhead: number;
}

export class AddPlayerDto {
  @IsUUID() userId: string;
  /** Exento de la cuota (acuerdo previo con el organizador). */
  @IsBoolean() feeWaived: boolean;
}

export class CheckinDto {
  @IsEnum(CourtStatus) courtStatus: CourtStatus;
}
