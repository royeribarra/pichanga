import { BadRequestException, Body, Controller, Get, Module, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IsEnum, IsIn, IsInt, IsUUID } from 'class-validator';
import { AuthUser, CurrentUser, JwtAuthGuard } from '../auth/auth';
import { ALL_ENTITIES } from '../domain/entities';
import { LevelVerdict } from '../domain/enums';
import { EventsModule } from '../events/events.module';
import { MatchesService } from './matches.service';
import { StatsService } from './stats.service';

class ScoreDto {
  @IsIn(['A', 'B']) team: 'A' | 'B';
  @IsIn([-1, 1, 2, 3]) @IsInt() delta: number;
}
class MvpDto {
  @IsUUID() candidateId: string;
}
class FeedbackDto {
  @IsUUID() targetId: string;
  @IsEnum(LevelVerdict) verdict: LevelVerdict;
}

@Controller()
export class MatchesController {
  constructor(
    private svc: MatchesService,
    private stats: StatsService,
  ) {}

  // Lectura pública para los asistentes (tiempo real vía WebSocket + este endpoint).
  @Get('events/:id/live')
  live(@Param('id', ParseUUIDPipe) id: string) {
    return this.svc.state(id);
  }

  @UseGuards(JwtAuthGuard) @Post('events/:id/teams/generate')
  generate(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.generateTeams(id, u.id);
  }

  @UseGuards(JwtAuthGuard) @Post('matches/:id/clock/:action')
  clock(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('action') action: string) {
    if (!['start', 'pause', 'reset'].includes(action)) throw new BadRequestException('Acción inválida');
    return this.svc.clock(id, u.id, action as 'start' | 'pause' | 'reset');
  }

  @UseGuards(JwtAuthGuard) @Post('matches/:id/score')
  score(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ScoreDto) {
    return this.svc.score(id, u.id, dto.team, dto.delta);
  }

  @UseGuards(JwtAuthGuard) @Post('matches/:id/cancel')
  cancelMatch(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.cancelMatch(id, u.id);
  }

  @UseGuards(JwtAuthGuard) @Post('matches/:id/resume')
  resumeMatch(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.resumeMatch(id, u.id);
  }

  @UseGuards(JwtAuthGuard) @Get('matches/:id/finish-preview')
  preview(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.finishPreview(id, u.id);
  }

  @UseGuards(JwtAuthGuard) @Post('matches/:id/finish')
  finish(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.finish(id, u.id);
  }

  @Get('events/:id/stats')
  eventStats(@Param('id', ParseUUIDPipe) id: string) {
    return this.stats.stats({ eventId: id });
  }

  @Get('users/:id/stats')
  async userStats(@Param('id', ParseUUIDPipe) id: string) {
    return (await this.stats.stats({ userId: id }))[0] ?? { userId: id, pj: 0, pg: 0, winRate: 0, plusMinus: 0 };
  }

  @UseGuards(JwtAuthGuard) @Get('events/:id/ratings')
  ratings(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.stats.ratings(id, u.id);
  }

  @UseGuards(JwtAuthGuard) @Post('events/:id/mvp')
  mvp(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MvpDto) {
    return this.stats.voteMvp(id, u.id, dto.candidateId);
  }

  @UseGuards(JwtAuthGuard) @Post('events/:id/level-feedback')
  feedback(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FeedbackDto) {
    return this.stats.levelFeedback(id, u.id, dto.targetId, dto.verdict);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature(ALL_ENTITIES), EventsModule],
  providers: [MatchesService, StatsService],
  controllers: [MatchesController],
})
export class MatchesModule {}
