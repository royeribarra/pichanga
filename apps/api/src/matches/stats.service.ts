import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LevelFeedback, Match, MatchPlayer, MvpVote, Reservation, User } from '../domain/entities';
import { EventStatus, LevelVerdict, MatchStatus, ReservationStatus, CourtStatus } from '../domain/enums';
import { EventsService } from '../events/events.service';

const LEVEL_STEP = 0.05;
const VERDICT_DELTA: Record<LevelVerdict, number> = {
  [LevelVerdict.MAS_ALTO]: LEVEL_STEP,
  [LevelVerdict.CORRECTO]: 0,
  [LevelVerdict.MAS_BAJO]: -LEVEL_STEP,
};

export interface PlayerStats {
  userId: string;
  alias: string;
  pj: number;
  pg: number;
  winRate: number;
  plusMinus: number;
}

@Injectable()
export class StatsService {
  constructor(
    @InjectRepository(MatchPlayer) private mp: Repository<MatchPlayer>,
    @InjectRepository(MvpVote) private mvp: Repository<MvpVote>,
    @InjectRepository(LevelFeedback) private feedback: Repository<LevelFeedback>,
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(Reservation) private reservations: Repository<Reservation>,
    private events: EventsService,
  ) {}

  /** PJ, PG, Win Rate y +/- sobre partidos finalizados (de un evento o globales). */
  async stats(opts: { eventId?: string; userId?: string }): Promise<PlayerStats[]> {
    const qb = this.mp
      .createQueryBuilder('mp')
      .innerJoin(Match, 'm', 'm.id = mp.matchId')
      .innerJoin(User, 'u', 'u.id = mp.userId')
      .select('mp.userId', 'userId')
      .addSelect('u.alias', 'alias')
      .addSelect('count(*)', 'pj')
      .addSelect('sum(case when m.winnerTeamId = mp.teamId then 1 else 0 end)', 'pg')
      .addSelect(
        'sum(case when mp.teamId = m.teamAId then m.scoreA - m.scoreB else m.scoreB - m.scoreA end)',
        'pm',
      )
      .where('m.status = :st', { st: MatchStatus.FINALIZADO })
      .groupBy('mp.userId')
      .addGroupBy('u.alias');
    if (opts.eventId) qb.andWhere('m.eventId = :e', { e: opts.eventId });
    if (opts.userId) qb.andWhere('mp.userId = :u', { u: opts.userId });
    const rows = await qb.getRawMany<{ userId: string; alias: string; pj: string; pg: string; pm: string }>();
    return rows
      .map((r) => ({
        userId: r.userId,
        alias: r.alias,
        pj: +r.pj,
        pg: +r.pg,
        winRate: +r.pj ? Math.round((+r.pg / +r.pj) * 1000) / 10 : 0,
        plusMinus: +r.pm,
      }))
      .sort((a, b) => b.winRate - a.winRate || b.plusMinus - a.plusMinus);
  }

  // ---------- Calibración post-evento ----------

  private async assertParticipant(eventId: string, userId: string) {
    const r = await this.reservations.findOne({ where: { eventId, userId } });
    if (!r || r.status !== ReservationStatus.CONFIRMADO || r.courtStatus !== CourtStatus.CHECKED_IN) {
      throw new ForbiddenException('Solo participantes con check-in pueden votar');
    }
  }

  private async assertClosed(eventId: string) {
    const ev = await this.events.getEvent(eventId);
    if (ev.status !== EventStatus.FINALIZADO) throw new BadRequestException('La votación abre cuando el evento finaliza');
  }

  async voteMvp(eventId: string, voterId: string, candidateId: string) {
    await this.assertClosed(eventId);
    if (voterId === candidateId) throw new BadRequestException('No puedes votarte a ti mismo');
    await this.assertParticipant(eventId, voterId);
    await this.assertParticipant(eventId, candidateId);
    if (await this.mvp.findOne({ where: { eventId, voterId } })) throw new ConflictException('Ya votaste MVP');
    await this.mvp.save(this.mvp.create({ eventId, voterId, candidateId }));
    return { ok: true };
  }

  async levelFeedback(eventId: string, voterId: string, targetId: string, verdict: LevelVerdict) {
    await this.assertClosed(eventId);
    if (voterId === targetId) throw new BadRequestException('No puedes calificar tu propio nivel');
    await this.assertParticipant(eventId, voterId);
    await this.assertParticipant(eventId, targetId);
    if (await this.feedback.findOne({ where: { eventId, voterId, targetId } })) {
      throw new ConflictException('Ya calificaste a este jugador');
    }
    await this.feedback.save(this.feedback.create({ eventId, voterId, targetId, verdict }));
    const delta = VERDICT_DELTA[verdict];
    if (delta !== 0) {
      await this.users
        .createQueryBuilder()
        .update(User)
        .set({ level: () => `LEAST(5, GREATEST(1, ROUND(("level" + ${delta})::numeric, 2)))` })
        .where('id = :id', { id: targetId })
        .execute();
    }
    return { ok: true };
  }

  async ratings(eventId: string, userId: string) {
    const [votes, mine, myFeedback, players] = await Promise.all([
      this.mvp.find({ where: { eventId } }),
      this.mvp.findOne({ where: { eventId, voterId: userId } }),
      this.feedback.find({ where: { eventId, voterId: userId } }),
      this.reservations.find({
        where: { eventId, status: ReservationStatus.CONFIRMADO, courtStatus: CourtStatus.CHECKED_IN },
      }),
    ]);
    const tally = new Map<string, number>();
    votes.forEach((v) => tally.set(v.candidateId, (tally.get(v.candidateId) ?? 0) + 1));
    return {
      players: players.flatMap((p) =>
        p.user && p.userId ? [{ userId: p.userId, alias: p.user.alias, mvpVotes: tally.get(p.userId) ?? 0 }] : [],
      ),
      myMvpVote: mine?.candidateId ?? null,
      myFeedback: Object.fromEntries(myFeedback.map((f) => [f.targetId, f.verdict])),
    };
  }
}
