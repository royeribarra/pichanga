import { Body, Controller, Delete, Get, Global, Module, Post, UseGuards } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IsString, IsUrl, MaxLength } from 'class-validator';
import { AuthUser, CurrentUser, JwtAuthGuard } from '../auth/auth';
import { PushSubscription } from '../domain/entities';
import { PushService } from './push.service';
class SubscribeDto {
  // Solo https: es la URL a la que el servidor enviará los avisos.
  @IsUrl({ protocols: ['https'], require_protocol: true }) @MaxLength(1000) endpoint: string;
  @IsString() @MaxLength(200) p256dh: string;
  @IsString() @MaxLength(100) auth: string;
}
class UnsubscribeDto {
  @IsString() @MaxLength(1000) endpoint: string;
}
@Controller('push')
export class PushController {
  constructor(private push: PushService) {}
  /** Clave pública VAPID que el navegador necesita para suscribirse. `enabled: false` si el servidor no la tiene. */
  @Get('config')
  config() {
    return { enabled: this.push.enabled, publicKey: this.push.publicKey };
  }
  @UseGuards(JwtAuthGuard) @Post('subscribe')
  async subscribe(@CurrentUser() u: AuthUser, @Body() dto: SubscribeDto) {
    await this.push.subscribe(u.id, dto);
    return { ok: true };
  }
  @UseGuards(JwtAuthGuard) @Delete('subscribe')
  async unsubscribe(@CurrentUser() u: AuthUser, @Body() dto: UnsubscribeDto) {
    await this.push.unsubscribe(u.id, dto.endpoint);
    return { ok: true };
  }
}
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([PushSubscription])],
  providers: [PushService],
  controllers: [PushController],
  exports: [PushService],
})
export class PushModule {}
