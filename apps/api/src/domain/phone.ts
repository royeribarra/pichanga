/** Número en formato internacional: "+" y de 8 a 15 dígitos (E.164). */
export const E164 = /^\+[1-9]\d{7,14}$/;
export const PHONE_MSG = 'Número de celular inválido. Ejemplos: 987654321 o +51987654321';

/**
 * Normaliza un número escrito a mano al formato internacional.
 * - Un celular peruano de 9 dígitos que empieza con 9 (con o sin espacios o guiones) recibe el código +51.
 * - Con "+" o "00" se respeta el código de país.
 * - Vacío = sin número (null). `undefined` = no se envió el campo.
 * Lo que no se reconoce se devuelve tal cual, y la validación (E164) lo rechaza.
 */
export function normalizePhone(raw: unknown): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (typeof raw !== 'string') return String(raw);
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  let d = trimmed.replace(/[\s().-]/g, '');
  if (d.startsWith('00')) d = `+${d.slice(2)}`;
  if (d.startsWith('+')) return d;
  if (/^9\d{8}$/.test(d)) return `+51${d}`;
  if (/^51\d{9}$/.test(d)) return `+${d}`;
  return d;
}
