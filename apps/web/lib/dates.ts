/** Fechas de calendario (AAAA-MM-DD) en hora de Lima, para los filtros por día. */
const LIMA = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' });
export const limaToday = () => LIMA.format(new Date());
export function addDays(ymd: string, n: number) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** Sábado y domingo de este fin de semana (si hoy es domingo, solo hoy). */
export function thisWeekend(today = limaToday()): [string, string] {
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay(); // 0 = domingo
  if (dow === 0) return [today, today];
  const sat = addDays(today, 6 - dow);
  return [dow === 6 ? today : sat, addDays(sat, 1)];
}
/** "9 dic." a partir de AAAA-MM-DD. */
export const shortDay = (ymd: string) =>
  new Date(`${ymd}T12:00:00Z`).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', timeZone: 'UTC' });
