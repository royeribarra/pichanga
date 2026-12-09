import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth';
import { ALL_ENTITIES } from './domain/entities';
import { EventsModule } from './events/events.module';
import { AdminModule } from './admin/admin.module';
import { OrganizersModule } from './organizers/organizers.module';
import { MatchesModule } from './matches/matches.module';
import { RealtimeModule } from './realtime/realtime';
import { PushModule } from './push/push.module';
import { HealthController } from './health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (c: ConfigService) => ({
        type: 'postgres' as const,
        host: c.get<string>('DB_HOST', 'localhost'),
        port: +c.get<string>('DB_PORT', '5432'),
        username: c.get<string>('DB_USER', 'pichanga'),
        password: c.getOrThrow<string>('DB_PASSWORD'),
        database: c.get<string>('DB_NAME', 'pichanga'),
        entities: ALL_ENTITIES,
        // MVP: el esquema se sincroniza al arrancar. Migrar a migraciones antes de escalar.
        synchronize: c.get<string>('DB_SYNCHRONIZE', 'true') === 'true',
        retryAttempts: 20,
        retryDelay: 3000,
      }),
    }),
    RealtimeModule,
    PushModule,
    AuthModule,
    OrganizersModule,
    AdminModule,
    EventsModule,
    MatchesModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
