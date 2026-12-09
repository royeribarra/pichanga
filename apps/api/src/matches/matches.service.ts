import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { Match, MatchPlayer, PichangaEvent, Reservation, Team, TeamMember } from '../domain/entities';
import {
  CourtStatus,
  EventStatus,
  MATCH_DURATION_SEC,
  MATCH_TARGET_POINTS,
  MatchStatus,
  Position,
  ReservationStatus,
  Sport,
} from '../domain/enums';
import { SPORTS, positionIn } from '../domain/sports';
import { nextRotation, pickLineup } from '../domain/rotation';
import { balanceTeams } from '../domain/team-balancer';
import { EventsService } from '../events/events.service';
import { RealtimeService } from '../realtime/realtime';

@Injectable()
export class MatchesService {
  constructor(
    @InjectRepository(Match) private matches: Repository<Match>,
    @InjectRepository(Team) private teams: Repository<Team>,
    @InjectRepository(Reservation) private reservations: Repository<Reservation>,
    private ds: DataSource,
    private events: EventsService,
    private rt: RealtimeService,
  ) {}

  // ---------- Conformación de equipos ----------

  async generateTeams(eventId: string, hostId: string) {
    const ev = await this.events.assertHost(eventId, hostId);
    if (!SPORTS[ev.sport].engineEnabled) {
      throw new BadRequestException(`La dinámica de juego de ${SPORTS[ev.sport].label} aún no está disponible`);
    }
    if (ev.status === EventStatus.FINALIZADO) throw new BadRequestException('El evento ya finalizó');
    if (ev.status === EventStatus.CANCELADO) throw new BadRequestException('El evento está cancelado');
    const played = await this.matches.count({ where: { eventId, status: MatchStatus.FINALIZADO } });
    if (played > 0) throw new BadRequestException('Ya se jugaron partidos; no se pueden regenerar equipos');

    const present = await this.reservations.find({
      where: { eventId, status: ReservationStatus.CONFIRMADO, courtStatus: CourtStatus.CHECKED_IN },
    });
    let result;
    try {
      result = balanceTeams(
        present.flatMap((r) =>
          r.user && r.userId
            ? [
                {
                  id: r.userId,
                  // La posición es opcional: sin definir se trata como alero (no cuenta como interior).
                  position: (positionIn(r.user, Sport.BASQUETBOL) as Position | null) ?? Position.SF,
                  level: r.user.level,
                },
              ]
            : [],
        ),
      );
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }

    await this.ds.transaction(async (m) => {
      await m.delete(Match, { eventId });
      await m.delete(Team, { eventId });
      const created: Team[] = [];
      for (const [i, members] of result.teams.entries()) {
        const team = await m.save(Team, m.create(Team, { eventId, name: `Equipo ${String.fromCharCode(65 + i)}` }));
        // Mejores niveles primero en la cola de banca: los titulares son los 5 primeros.
        const ordered = [...members].sort((a, b) => b.level - a.level);
        await m.save(
          TeamMember,
          ordered.map((p, idx) => m.create(TeamMember, { teamId: team.id, userId: p.id, queueOrder: idx })),
        );
        created.push(team);
      }
      await m.update(PichangaEvent, eventId, { status: EventStatus.EN_CURSO });
      const [teamA, teamB] = created;
      if (!teamA || !teamB) throw new Error('Se necesitan al menos 2 equipos');
      await this.createMatch(m, eventId, teamA.id, teamB.id);
    });
    this.rt.emit(eventId, 'teams');
    return { ...(await this.state(eventId)), balance: { means: result.means, maxDiff: result.maxDiff, balanced: result.balanced, warnings: result.warnings } };
  }

  // ---------- Partidos ----------

  private async createMatch(m: EntityManager, eventId: string, teamAId: string, teamBId: string) {
    const sequence = (await m.count(Match, { where: { eventId } })) + 1;
    const match = await m.save(
      Match,
      m.create(Match, { eventId, teamAId, teamBId, sequence, durationSec: MATCH_DURATION_SEC }),
    );
    // Partidos jugados por cada integrante (cola circular de banca).
    const finished = await m
      .createQueryBuilder(MatchPlayer, 'mp')
      .select('mp.userId', 'userId')
      .addSelect('count(*)', 'n')
      .innerJoin(Match, 'mt', 'mt.id = mp.matchId')
      .where('mt.eventId = :eventId AND mt.status = :st', { eventId, st: MatchStatus.FINALIZADO })
      .groupBy('mp.userId')
      .getRawMany<{ userId: string; n: string }>();
    const played = new Map(finished.map((f) => [f.userId, +f.n]));
    for (const teamId of [teamAId, teamBId]) {
      const members = await m.find(TeamMember, { where: { teamId } });
      const lineup = pickLineup(
        members.map((x) => ({ userId: x.userId, queueOrder: x.queueOrder, gamesPlayed: played.get(x.userId) ?? 0 })),
      );
      await m.save(
        MatchPlayer,
        lineup.map((userId) => m.create(MatchPlayer, { matchId: match.id, userId, teamId })),
      );
    }
    return match;
  }

  private async getMatch(id: string) {
    const match = await this.matches.findOne({ where: { id } });
    if (!match) throw new NotFoundException('Partido no encontrado');
    return match;
  }

  private async hostMatch(id: string, hostId: string) {
    const match = await this.getMatch(id);
    const ev = await this.events.assertHost(match.eventId, hostId);
    if (ev.status === EventStatus.CANCELADO) throw new BadRequestException('El evento está cancelado');
    if (match.status === MatchStatus.ANULADO) throw new BadRequestException('El partido fue anulado');
    return match;
  }

  private elapsed(m: Match) {
    return m.elapsedMs + (m.runningSince ? Date.now() - m.runningSince.getTime() : 0);
  }

  matchView(m: Match) {
    const remainingMs = Math.max(0, m.durationSec * 1000 - this.elapsed(m));
    const t = (team: Team) => ({ id: team.id, name: team.name });
    return {
      id: m.id,
      eventId: m.eventId,
      sequence: m.sequence,
      status: m.status,
      teamA: t(m.teamA),
      teamB: t(m.teamB),
      scoreA: m.scoreA,
      scoreB: m.scoreB,
      durationSec: m.durationSec,
      remainingMs,
      running: !!m.runningSince,
      serverNow: Date.now(),
      timeUp: remainingMs === 0,
      targetReached: Math.max(m.scoreA, m.scoreB) >= MATCH_TARGET_POINTS,
      tied: m.scoreA === m.scoreB,
      winnerTeamId: m.winnerTeamId,
      players: m.players.map((p) => ({
        userId: p.userId,
        alias: p.user.alias,
        position: positionIn(p.user, Sport.BASQUETBOL),
        teamId: p.teamId,
      })),
    };
  }

  private untouched(m: Match) {
    return m.scoreA === 0 && m.scoreB === 0 && m.elapsedMs === 0 && !m.runningSince && m.status === MatchStatus.PENDIENTE;
  }

  /**
   * Último partido anulado que aún se puede reanudar: no se jugó/finalizó nada después
   * y el partido de reemplazo sigue intacto (0-0, sin tiempo corrido).
   */
  private restorable(all: Match[], current: Match | null, eventCancelled: boolean) {
    if (eventCancelled) return null;
    const annulled = [...all].reverse().find((m) => m.status === MatchStatus.ANULADO);
    if (!annulled) return null;
    if (all.some((m) => m.sequence > annulled.sequence && m.status === MatchStatus.FINALIZADO)) return null;
    if (current && !this.untouched(current)) return null;
    return annulled;
  }

  async state(eventId: string) {
    const ev = await this.events.getEvent(eventId);
    const teams = await this.teams.find({ where: { eventId }, order: { name: 'ASC' } });
    const all = await this.matches.find({ where: { eventId }, order: { sequence: 'ASC' } });
    const current =
      [...all].reverse().find((m) => m.status !== MatchStatus.FINALIZADO && m.status !== MatchStatus.ANULADO) ?? null;
    return {
      teams: teams.map((t) => ({
        id: t.id,
        name: t.name,
        consecutiveWins: t.consecutiveWins,
        members: [...t.members]
          .sort((a, b) => a.queueOrder - b.queueOrder)
          .map((x) => ({ userId: x.userId, alias: x.user.alias, position: positionIn(x.user, Sport.BASQUETBOL), level: x.user.level })),
      })),
      current: current ? this.matchView(current) : null,
      restorable: (() => {
        const r = this.restorable(all, current, ev.status === EventStatus.CANCELADO || ev.status === EventStatus.FINALIZADO);
        return r ? this.matchView(r) : null;
      })(),
      history: all.filter((m) => m.status === MatchStatus.FINALIZADO).map((m) => this.matchView(m)),
    };
  }

  private async broadcast(match: Match) {
    const fresh = await this.getMatch(match.id);
    this.rt.emit(match.eventId, 'match', this.matchView(fresh));
    return this.matchView(fresh);
  }

  // ---------- Mesa de control ----------

  async clock(matchId: string, hostId: string, action: 'start' | 'pause' | 'reset') {
    const m = await this.hostMatch(matchId, hostId);
    if (m.status === MatchStatus.FINALIZADO) throw new BadRequestException('El partido ya finalizó');
    if (action === 'start' && !m.runningSince) {
      m.status = MatchStatus.EN_CURSO;
      m.runningSince = new Date();
    } else if (action === 'pause' && m.runningSince) {
      m.elapsedMs = this.elapsed(m);
      m.runningSince = null;
      m.status = MatchStatus.PAUSADO;
    } else if (action === 'reset') {
      m.elapsedMs = 0;
      m.runningSince = null;
      m.status = MatchStatus.PENDIENTE;
    }
    await this.matches.save(m);
    return this.broadcast(m);
  }

  async score(matchId: string, hostId: string, team: 'A' | 'B', delta: number) {
    const m = await this.hostMatch(matchId, hostId);
    if (m.status === MatchStatus.FINALIZADO) throw new BadRequestException('El partido ya finalizó');
    if (team === 'A') m.scoreA = Math.max(0, m.scoreA + delta);
    else m.scoreB = Math.max(0, m.scoreB + delta);
    // Al llegar al límite de puntos el reloj se detiene (fin inmediato de match).
    if (Math.max(m.scoreA, m.scoreB) >= MATCH_TARGET_POINTS && m.runningSince) {
      m.elapsedMs = this.elapsed(m);
      m.runningSince = null;
      m.status = MatchStatus.PAUSADO;
    }
    await this.matches.save(m);
    return this.broadcast(m);
  }

  private plan(m: Match, teams: Team[]) {
    if (m.scoreA === m.scoreB) {
      throw new BadRequestException('Empate: define el ganador con el desempate (muerte súbita o tiros libres) antes de finalizar');
    }
    const winner = m.scoreA > m.scoreB ? m.teamA : m.teamB;
    const rot = nextRotation({
      teamIds: teams.map((t) => t.id),
      teamAId: m.teamAId,
      teamBId: m.teamBId,
      winnerId: winner.id,
      winnerPrevStreak: teams.find((t) => t.id === winner.id)!.consecutiveWins,
    });
    const name = (id: string) => teams.find((t) => t.id === id)!.name;
    const score = `${Math.max(m.scoreA, m.scoreB)} - ${Math.min(m.scoreA, m.scoreB)}`;
    const next = `Siguiente partido: ${name(rot.nextTeamAId)} vs ${name(rot.nextTeamBId)}.`;
    const message = rot.winnerMustRest
      ? `Ganador: ${winner.name} (${score}). ${winner.name} acumula 2 victorias consecutivas y debe salir a banca. ${next}`
      : `Ganador: ${winner.name} (${score}). ${winner.name} se queda en cancha (${rot.winnerStreak} ${rot.winnerStreak === 1 ? 'victoria consecutiva' : 'victorias consecutivas'}). ${next}`;
    return { winner, rot, message };
  }

  /**
   * Anula el partido en juego (lesión, error de mesa, interrupción) sin contarlo en estadísticas
   * ni en la rotación, y deja listo un partido nuevo con los mismos equipos.
   */
  async cancelMatch(matchId: string, hostId: string) {
    const m = await this.hostMatch(matchId, hostId);
    if (m.status === MatchStatus.FINALIZADO) throw new BadRequestException('El partido ya finalizó');
    await this.ds.transaction(async (tx) => {
      m.elapsedMs = this.elapsed(m);
      m.runningSince = null;
      m.status = MatchStatus.ANULADO;
      await tx.save(Match, m);
      await this.createMatch(tx, m.eventId, m.teamAId, m.teamBId);
    });
    this.rt.emit(m.eventId, 'match');
    return this.state(m.eventId);
  }

  /**
   * Deshace una anulación: el partido vuelve con su marcador y tiempo (en pausa) y se descarta
   * el partido de reemplazo, siempre que este no se haya empezado a jugar.
   */
  async resumeMatch(matchId: string, hostId: string) {
    const m = await this.getMatch(matchId);
    const ev = await this.events.assertHost(m.eventId, hostId);
    if (ev.status === EventStatus.CANCELADO || ev.status === EventStatus.FINALIZADO) {
      throw new BadRequestException('El evento ya no está activo');
    }
    if (m.status !== MatchStatus.ANULADO) throw new BadRequestException('El partido no está anulado');
    const all = await this.matches.find({ where: { eventId: m.eventId }, order: { sequence: 'ASC' } });
    const current =
      [...all].reverse().find((x) => x.status !== MatchStatus.FINALIZADO && x.status !== MatchStatus.ANULADO) ?? null;
    const allowed = this.restorable(all, current, false);
    if (!allowed || allowed.id !== m.id) {
      throw new BadRequestException('Ya no se puede reanudar: el partido siguiente se empezó a jugar o hay otro partido anulado más reciente');
    }
    await this.ds.transaction(async (tx) => {
      const later = all.filter((x) => x.sequence > m.sequence).map((x) => x.id);
      if (later.length) await tx.delete(Match, { id: In(later) });
      m.status = m.scoreA > 0 || m.scoreB > 0 || m.elapsedMs > 0 ? MatchStatus.PAUSADO : MatchStatus.PENDIENTE;
      m.runningSince = null;
      await tx.save(Match, m);
    });
    this.rt.emit(m.eventId, 'match');
    return this.state(m.eventId);
  }

  /** Mensaje de confirmación previo a finalizar. */
  async finishPreview(matchId: string, hostId: string) {
    const m = await this.hostMatch(matchId, hostId);
    if (m.status === MatchStatus.FINALIZADO) throw new BadRequestException('El partido ya finalizó');
    const teams = await this.teams.find({ where: { eventId: m.eventId } });
    const { message, winner, rot } = this.plan(m, teams);
    return { message, winnerTeamId: winner.id, winnerMustRest: rot.winnerMustRest };
  }

  async finish(matchId: string, hostId: string) {
    const m = await this.hostMatch(matchId, hostId);
    if (m.status === MatchStatus.FINALIZADO) throw new BadRequestException('El partido ya finalizó');
    await this.ds.transaction(async (tx) => {
      const teams = await tx.find(Team, { where: { eventId: m.eventId } });
      const { winner, rot } = this.plan(m, teams);
      m.elapsedMs = this.elapsed(m);
      m.runningSince = null;
      m.status = MatchStatus.FINALIZADO;
      m.winnerTeamId = winner.id;
      m.finishedAt = new Date();
      await tx.save(Match, m);
      await tx.update(Team, { id: winner.id }, { consecutiveWins: rot.winnerStreak });
      await tx.update(Team, { id: In([rot.loserId]) }, { consecutiveWins: 0 });
      await this.createMatch(tx, m.eventId, rot.nextTeamAId, rot.nextTeamBId);
    });
    this.rt.emit(m.eventId, 'match');
    return this.state(m.eventId);
  }
}
