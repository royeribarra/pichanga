import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDate,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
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
  @IsOptional() @IsInt() @Min(10) @Max(20) baseCapacity?: number;
  @IsOptional() @IsInt() @Min(10) @Max(20) maxCapacity?: number;
  @IsNumber() @Min(0) fee: number;
  @IsString() @MinLength(3) @MaxLength(500) paymentInfo: string;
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

export class AddPlayerDto {
  @IsUUID() userId: string;
  /** Exento de la cuota (acuerdo previo con el organizador). */
  @IsBoolean() feeWaived: boolean;
}

export class CheckinDto {
  @IsEnum(CourtStatus) courtStatus: CourtStatus;
}
