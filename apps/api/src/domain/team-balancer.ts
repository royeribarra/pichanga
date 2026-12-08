import { Position } from './enums';

export interface BalancePlayer {
  id: string;
  position: Position;
  level: number;
}

export interface BalanceResult {
  teams: BalancePlayer[][];
  means: number[];
  maxDiff: number;
  /** true si la diferencia máxima entre medias es <= 0.4 */
  balanced: boolean;
  warnings: string[];
}

export const MAX_MEAN_DIFF = 0.4;
const INTERIOR = new Set([Position.C, Position.PF]);

/** Cantidad de equipos según jugadores presentes (sección 2.2). */
export function teamCountFor(n: number): number {
  return n >= 15 ? 3 : 2;
}

/** Acceso por índice que falla con un mensaje claro si el índice no existe (noUncheckedIndexedAccess). */
function at<T>(arr: readonly T[], i: number): T {
  const v = arr[i];
  if (v === undefined) throw new Error(`Índice fuera de rango: ${i}`);
  return v;
}

const mean = (t: BalancePlayer[]) => (t.length ? t.reduce((s, p) => s + p.level, 0) / t.length : 0);
const spread = (teams: BalancePlayer[][]) => {
  const m = teams.map(mean);
  return Math.max(...m) - Math.min(...m);
};

/**
 * Reparto Greedy / Snake balanceado:
 *  1. Un interior (C/PF) por equipo, prioritariamente.
 *  2. El resto por nivel descendente, siempre al equipo de menor suma que tenga cupo.
 *  3. Mejora local: intercambios entre equipos mientras reduzcan la diferencia de medias.
 */
export function balanceTeams(players: BalancePlayer[]): BalanceResult {
  const n = players.length;
  const warnings: string[] = [];
  if (n < 4) throw new Error('Se necesitan al menos 4 jugadores con check-in');
  if (n < 10) {
    warnings.push(`Solo hay ${n} jugadores: no se pueden armar equipos completos de 5v5 (juego reducido 3v3 / 4v4).`);
  }

  const k = teamCountFor(n);
  const base = Math.floor(n / k);
  const extra = n % k; // equipos que terminan con base+1
  const teams: BalancePlayer[][] = Array.from({ length: k }, () => []);
  const byLevel = (a: BalancePlayer, b: BalancePlayer) => b.level - a.level;

  const sumOf = (i: number) => at(teams, i).reduce((s, p) => s + p.level, 0);
  const canAccept = (i: number) => {
    const size = at(teams, i).length;
    if (size < base) return true;
    if (size === base) return teams.filter((t) => t.length > base).length < extra;
    return false;
  };
  const place = (p: BalancePlayer, i: number) => {
    at(teams, i).push(p);
  };

  const interiors = players.filter((p) => INTERIOR.has(p.position)).sort(byLevel);
  const seeded = new Set<string>();
  // Un interior por equipo: el mejor interior va al equipo más débil (el primero en vacío).
  interiors.slice(0, k).forEach((p, i) => {
    place(p, i);
    seeded.add(p.id);
  });
  if (interiors.length < k) {
    warnings.push('No hay suficientes jugadores interiores (C/PF) para asignar uno por equipo.');
  }

  const pool = players.filter((p) => !seeded.has(p.id)).sort(byLevel);
  for (const p of pool) {
    let best = -1;
    for (let i = 0; i < k; i++) {
      if (!canAccept(i)) continue;
      if (best === -1 || sumOf(i) < sumOf(best)) best = i;
    }
    place(p, best);
  }

  // Mejora local por intercambios (no mueve a los interiores sembrados).
  let improved = true;
  let guard = 0;
  while (improved && guard++ < 200 && spread(teams) > MAX_MEAN_DIFF) {
    improved = false;
    const current = spread(teams);
    outer: for (let a = 0; a < k; a++) {
      for (let b = a + 1; b < k; b++) {
        const ta = at(teams, a);
        const tb = at(teams, b);
        for (let i = 0; i < ta.length; i++) {
          for (let j = 0; j < tb.length; j++) {
            const pa = at(ta, i);
            const pb = at(tb, j);
            if (seeded.has(pa.id) || seeded.has(pb.id) || pa.level === pb.level) continue;
            ta[i] = pb;
            tb[j] = pa;
            if (spread(teams) < current - 1e-9) {
              improved = true;
              break outer;
            }
            ta[i] = pa;
            tb[j] = pb;
          }
        }
      }
    }
  }

  const means = teams.map(mean);
  const maxDiff = Math.max(...means) - Math.min(...means);
  const balanced = maxDiff <= MAX_MEAN_DIFF + 1e-9;
  if (!balanced) {
    warnings.push(`Diferencia entre medias de nivel ${maxDiff.toFixed(2)} (> ${MAX_MEAN_DIFF}). Revisa manualmente.`);
  }
  return { teams, means, maxDiff, balanced, warnings };
}
