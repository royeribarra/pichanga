#!/usr/bin/env node
// Seed de datos de prueba. Usa la API real (mismas reglas de negocio que producción).
//
//   node scripts/seed.mjs                       # API en http://localhost:3001
//   API_URL=http://localhost:3011 node scripts/seed.mjs
//
// Es idempotente: reutiliza usuarios/organizadores y omite eventos que ya existen (mismo título).
// Para empezar de cero: docker compose down -v && docker compose up -d --build
import { deflateSync, crc32 } from 'node:zlib';

const API = (process.env.API_URL ?? 'http://localhost:3001').replace(/\/$/, '') + '/api';
const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(API);
if (!isLocal && process.env.SEED_ALLOW_REMOTE !== '1') {
  console.error(`Rechazado: ${API} no es local. Define SEED_ALLOW_REMOTE=1 si de verdad quieres sembrar datos de prueba ahí.`);
  process.exit(1);
}

const PASSWORD = 'Pichanga123!';
const PLACE = 'Parque Kennedy, Miraflores';
const MAPS_KENNEDY = 'https://www.google.com/maps/search/?api=1&query=Parque+Kennedy+Miraflores+Lima';

// ---------- helpers ----------
async function call(method, path, { token, body, expect } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: { ...(body && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  const ok = expect ? res.status === expect : res.ok;
  if (!ok) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
  return json;
}

/** PNG sintético (sin dependencias) que parece un comprobante: fondo claro con barras. */
function receiptPng(seed) {
  const w = 240, h = 320;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    raw[row] = 0;
    const header = y < 50;
    const bar = y > 70 && y % 22 < 6 && y < 280;
    for (let x = 0; x < w; x++) {
      const o = row + 1 + x * 3;
      let c = [250, 250, 250];
      if (header) c = [116, 41, 168]; // morado estilo billetera
      else if (bar && x > 20 && x < 20 + 120 + ((x * 7 + y * 3 + seed * 13) % 90)) c = [90, 90, 90];
      raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2];
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Logo sintético: balón naranja sobre azul noche (sin dependencias). */
function logoPng() {
  const w = 160, h = 160, cx = 80, cy = 80, R = 62;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    for (let x = 0; x < w; x++) {
      const o = row + 1 + x * 3;
      const d = Math.hypot(x - cx, y - cy);
      let c = [13, 23, 38];
      if (d <= R) {
        c = [249, 115, 22];
        const seam = Math.abs(x - cx) < 3 || Math.abs(y - cy) < 3 || Math.abs(Math.hypot(x - (cx - 80), y - cy) - 80) < 3 || Math.abs(Math.hypot(x - (cx + 80), y - cy) - 80) < 3;
        if (seam) c = [28, 25, 23];
      } else if (d <= R + 4) c = [255, 148, 51];
      raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2];
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

async function uploadProof(player, reservationId) {
  const fd = new FormData();
  fd.append('file', new Blob([receiptPng(player.n)], { type: 'image/png' }), 'comprobante.png');
  const res = await fetch(`${API}/reservations/${reservationId}/proof`, {
    method: 'POST', headers: { authorization: `Bearer ${player.token}` }, body: fd,
  });
  if (!res.ok) throw new Error(`proof ${player.name}: ${res.status} ${await res.text()}`);
}

async function account(email, name, alias, level, sports, phone) {
  const reg = await fetch(`${API}/auth/register`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD, name, alias, level, sports, phone, acceptPrivacy: true }),
  });
  if (reg.ok) return { ...(await reg.json()), created: true };
  if (reg.status !== 409) throw new Error(`register ${email}: ${reg.status} ${await reg.text()}`);
  const login = await call('POST', '/auth/login', { body: { email, password: PASSWORD } });
  // Cuentas previas al alias o a los deportes: se actualizan a los valores del seed (idempotente).
  const patch = {};
  if (login.user.alias !== alias) patch.alias = alias;
  const norm = (list) => JSON.stringify([...(list ?? [])].map((x) => [x.sport, x.position ?? null]).sort());
  if (norm(login.user.sports) !== norm(sports)) patch.sports = sports;
  if (phone && login.user.phone !== `+51${phone}`) patch.phone = phone;
  if (Object.keys(patch).length > 0) {
    login.user = await call('PATCH', '/auth/me', { token: login.token, body: patch }).catch(() => login.user);
  }
  return login;
}

// Solo el administrador crea organizadores (la API lo exige).
async function organizer(admin, owner, name, description) {
  const existing = (await call('GET', '/organizers')).find((o) => o.name.toLowerCase() === name.toLowerCase());
  return existing ?? call('POST', '/organizers', { token: admin.token, body: { name, description, ownerEmail: owner.user.email } });
}

/** Crea el evento si no existe uno con el mismo título para ese organizador. */
async function event(host, org, spec) {
  const found = (await call('GET', `/events?organizerId=${org.id}&when=all`)).find((e) => e.title === spec.title);
  if (found) {
    console.log(`  = ya existe: ${spec.title}`);
    if (!found.locationName) {
      // Eventos creados antes de existir "lugar": se completa (idempotente).
      await call('PATCH', `/events/${found.id}/location`, { token: host.token, body: { locationName: PLACE, locationUrl: found.locationUrl } });
    }
    return { ev: found, isNew: false };
  }
  const ev = await call('POST', '/events', {
    token: host.token,
    body: {
      organizerId: org.id, sport: 'BASQUETBOL', durationMin: 120, locationName: PLACE, locationUrl: MAPS_KENNEDY, fee: 10,
      paymentInfo: `Yape / Plin: 999 888 777 (${host.user.name})\nTransferencia BCP: 191-12345678-0-12`,
      baseCapacity: 15, maxCapacity: 20, paymentWindowMin: 1440, tieBreak: 'MUERTE_SUBITA', ...spec,
    },
  });
  console.log(`  + creado: ${ev.title}`);
  return { ev, isNew: true };
}

const join = (p, ev) => call('POST', `/events/${ev.id}/join`, { token: p.token });
const confirm = (host, r) => call('POST', `/reservations/${r.id}/confirm`, { token: host.token });
const reject = (host, r) => call('POST', `/reservations/${r.id}/reject`, { token: host.token });
const checkin = (host, r, s = 'CHECKED_IN') =>
  call('PATCH', `/reservations/${r.id}/checkin`, { token: host.token, body: { courtStatus: s } });

/** Suma puntos con +3/+2/+1 hasta llegar al marcador pedido (sin pasar de 11 antes de tiempo). */
async function setScore(host, match, team, target) {
  let left = target;
  while (left > 0) {
    const d = left >= 3 ? 3 : left;
    await call('POST', `/matches/${match.id}/score`, { token: host.token, body: { team, delta: d } });
    left -= d;
  }
}

/** Juega un partido: results = [puntosA, puntosB] del partido actual; devuelve el nuevo estado. */
async function playMatch(host, state, [a, b]) {
  const m = state.current;
  await call('POST', `/matches/${m.id}/clock/start`, { token: host.token });
  await setScore(host, m, 'B', b);
  await setScore(host, m, 'A', a);
  return call('POST', `/matches/${m.id}/finish`, { token: host.token });
}

/** Deja el evento listo para jugar: todos confirmados + check-in + equipos generados. */
async function fullRoster(host, ev, players) {
  const rs = [];
  for (const p of players) {
    const r = await join(p, ev);
    await uploadProof(p, r.id);
    await confirm(host, r);
    await checkin(host, r);
    rs.push(r);
  }
  return call('POST', `/events/${ev.id}/teams/generate`, { token: host.token });
}

// ---------- datos ----------
const POS = ['PG', 'SG', 'SF', 'PF', 'C'];
const LEVELS = [4.5, 3.0, 2.5, 4.0, 3.5, 2.0, 3.5, 4.0, 2.5, 3.0, 1.5, 3.5, 4.5, 2.0, 3.0, 3.5, 2.5];
const NAMES = [
  'Diego Quispe', 'Luis Paredes', 'Marco Salazar', 'Andrés Rojas', 'Jorge Castillo', 'Renzo Huamán',
  'Álvaro Mendoza', 'Sebastián Vega', 'Carlos Ramírez', 'Mateo Flores', 'Gustavo Ríos', 'Fabrizio León',
  'Joaquín Cárdenas', 'Bruno Torres', 'Piero Guzmán', 'Nicolás Soto', 'Ítalo Campos',
];

const ALIASES = [
  'diegoq', 'luchoP', 'marquito', 'andy_r', 'jorgito', 'renzo.h', 'alvaro_m', 'seba_v',
  'carlitos', 'mateo10', 'gus_rios', 'fabri_l', 'joaqui', 'brunotorres', 'piero_g', 'nico_s', 'italo.c',
];

// Deportes de interés: la mayoría juega básquet; cada 3.º también fútbol; jugador16 y jugador17 solo fútbol
// (su portada abre filtrada por Fútbol).
// La posición es opcional: jugador17 (i = 16) no define ninguna para mostrarlo.
const FOOT_POS = ['GK', 'DF', 'MF', 'FW'];
const SPORTS_BY_PLAYER = (i) => {
  const basket = { sport: 'BASQUETBOL', position: POS[i % 5] };
  if (i === 15) return [{ sport: 'FUTBOL', position: 'GK' }];
  if (i === 16) return [{ sport: 'FUTBOL', position: null }];
  if (i % 3 === 0) return [basket, { sport: 'FUTBOL', position: FOOT_POS[i % 4] }];
  return [basket];
};

console.log(`Sembrando en ${API}\n`);

console.log('Usuarios');
// El admin lo crea la API al arrancar con ADMIN_EMAIL / ADMIN_PASSWORD (ver .env). Es único: pasa aquí su email y
// la contraseña real de esa cuenta si ya existía (por ejemplo, ADMIN_EMAIL=royeribarrao@gmail.com ADMIN_PASSWORD=...).
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? 'admin@pichanga.test';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? PASSWORD;
const admin = await call('POST', '/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } }).catch(() => {
  throw new Error(`No pude ingresar como admin (${ADMIN_EMAIL}). Define ADMIN_EMAIL/ADMIN_PASSWORD iguales a los del .env de la API.`);
});
const hostP = await account('host.proplay@pichanga.test', 'Host Proplay', 'hostproplay', 4, [{ sport: 'BASQUETBOL', position: 'PG' }], '900000100');
const hostC = await account('host.chifafest@pichanga.test', 'Host Chifafest', 'hostchifa', 3.5, [
  { sport: 'FUTBOL', position: 'MF' },
  { sport: 'BASQUETBOL', position: 'SG' },
], '900000200');
const players = [];
for (let i = 0; i < 17; i++) {
  const n = i + 1;
  const acc = await account(`jugador${String(n).padStart(2, '0')}@pichanga.test`, NAMES[i], ALIASES[i], LEVELS[i], SPORTS_BY_PLAYER(i), `9000000${String(n).padStart(2, '0')}`);
  players.push({ ...acc, n, name: ALIASES[i] });
}
console.log('  2 hosts + 17 jugadores listos');

console.log('Organizadores');
const proplay = await organizer(admin, hostP, 'Proplay', 'Pichangas de básquet en Lima. Cupos limitados, juego parejo.');
const chifa = await organizer(admin, hostC, 'Chifafest', 'Pichangas y torneos relámpago de Chifafest.');

// Solicitud pendiente de ejemplo (para probar la aprobación del admin).
{
  const mine = await call('GET', '/organizers/requests/mine', { token: players[2].token });
  if (!mine.some((r) => r.name === 'Hoops Lima')) {
    await call('POST', '/organizers/requests', {
      token: players[2].token,
      body: { name: 'Hoops Lima', description: 'Pichangas de básquet los domingos en Surco.', coordinatedWithAdmin: true },
    });
    console.log('  + solicitud pendiente: Hoops Lima (jugador03)');
  }
}

// Número de contacto de cada organizador (lo publica su dueño; lo ven los usuarios con sesión). Números de prueba.
for (const [org, host, phone] of [[proplay, hostP, '900111222'], [chifa, hostC, '900333444']]) {
  const detail = await call('GET', `/organizers/${org.id}`, { token: host.token });
  if (detail.contactPhone !== `+51${phone}`) {
    await call('PATCH', `/organizers/${org.id}/contact`, { token: host.token, body: { contactPhone: phone } });
  }
}

// Proplay con logo propio; Chifafest sin logo (se ve el avatar con iniciales).
if (!proplay.logoVersion) {
  const fd = new FormData();
  fd.append('file', new Blob([logoPng()], { type: 'image/png' }), 'logo.png');
  const res = await fetch(`${API}/organizers/${proplay.id}/logo`, { method: 'POST', headers: { authorization: `Bearer ${hostP.token}` }, body: fd });
  if (!res.ok) throw new Error(`logo: ${res.status} ${await res.text()}`);
  console.log('  + logo de Proplay');
}

// Fechas: mañana 19:00 hora Lima (UTC-5). Siempre queda en el futuro.
const tomorrow19 = new Date();
tomorrow19.setUTCDate(tomorrow19.getUTCDate() + 2);
tomorrow19.setUTCHours(0, 0, 0, 0);
const inMinutes = (m) => new Date(Date.now() + m * 60_000).toISOString();

console.log('Eventos Proplay');

// 1) Evento programado, ABIERTO, con todos los estados de reserva.
{
  const { ev, isNew } = await event(hostP, proplay, {
    // Sin fechas relativas en el título ("mañana"): el título no cambia y la fecha sí.
    title: 'Pichanga Parque Kennedy 7pm',
    startsAt: tomorrow19.toISOString(),
    baseCapacity: 15,
    maxCapacity: 16, // 17 jugadores => 1 queda en lista de espera
  });
  if (isNew) {
    const rs = [];
    for (const p of players) rs.push(await join(p, ev));
    for (let i = 0; i < 10; i++) { await uploadProof(players[i], rs[i].id); await confirm(hostP, rs[i]); } // 01-10 CONFIRMADO
    for (let i = 10; i < 13; i++) await uploadProof(players[i], rs[i].id);                                // 11-13 comprobante por validar
    // 14-16 PENDIENTE_PAGO (ventana de 24 h), 17 LISTA_ESPERA
  }
}

// 2) Evento EN CURSO con equipos y varios partidos jugados (vista en vivo + mesa de control).
{
  const { ev, isNew } = await event(hostP, proplay, {
    title: 'Pichanga EN VIVO (demo mesa de control)',
    startsAt: inMinutes(10),
  });
  if (isNew) {
    let state = await fullRoster(hostP, ev, players);
    console.log(`    equipos: ${state.teams.map((t) => `${t.name}=${t.members.length}`).join(' ')}  balance: ${JSON.stringify(state.balance.means.map((x) => +x.toFixed(2)))}`);
    state = await playMatch(hostP, state, [11, 8]);  // A gana (1ª)
    state = await playMatch(hostP, state, [11, 6]);  // A gana (2ª): sale a banca
    state = await playMatch(hostP, state, [9, 11]);  // gana el rival
    // Partido en curso a medias: 5-4 con el reloj pausado.
    const m = state.current;
    await call('POST', `/matches/${m.id}/clock/start`, { token: hostP.token });
    await setScore(hostP, m, 'A', 5);
    await setScore(hostP, m, 'B', 4);
    await call('POST', `/matches/${m.id}/clock/pause`, { token: hostP.token });
  }
  // Enlace de la transmisión (botón "Ver en vivo"). Idempotente.
  await call('PATCH', `/events/${ev.id}/stream`, { token: hostP.token, body: { streamUrl: 'https://www.tiktok.com/@proplay/live' } });
}

// 3) Evento FINALIZADO con estadísticas y votación MVP / nivel abierta.
{
  const { ev, isNew } = await event(hostP, proplay, {
    title: 'Pichanga FINALIZADA (demo estadísticas y votos)',
    startsAt: inMinutes(15),
  });
  if (isNew) {
    let state = await fullRoster(hostP, ev, players);
    for (const r of [[11, 7], [8, 11], [11, 10], [11, 4], [6, 11]]) state = await playMatch(hostP, state, r);
    await call('PATCH', `/events/${ev.id}/status/FINALIZADO`, { token: hostP.token });
    // Algunos votos ya emitidos; el resto queda para probar en la UI.
    const target = players[12]; // Joaquín
    for (const voter of players.slice(0, 4)) {
      await call('POST', `/events/${ev.id}/mvp`, { token: voter.token, body: { candidateId: target.user.id } });
    }
    await call('POST', `/events/${ev.id}/level-feedback`, {
      token: players[1].token, body: { targetId: target.user.id, verdict: 'MAS_ALTO' },
    });
  }
}

console.log('Eventos Chifafest');

// 4) Fútbol: solo convocatoria/pagos/check-in (sin dinámica de juego).
{
  const { ev, isNew } = await event(hostC, chifa, {
    title: 'Fútbol 7 Parque Kennedy (sin motor de juego)',
    sport: 'FUTBOL',
    startsAt: tomorrow19.toISOString(),
    baseCapacity: 14, maxCapacity: 14, durationMin: 90,
  });
  if (isNew) {
    const rs = [];
    for (const p of players.slice(0, 7)) rs.push(await join(p, ev));
    for (let i = 0; i < 4; i++) { await uploadProof(players[i], rs[i].id); await confirm(hostC, rs[i]); }
    await checkin(hostC, rs[0]);
    await uploadProof(players[4], rs[4].id); await reject(hostC, rs[4]);          // RECHAZADO
    await call('POST', `/reservations/${rs[5].id}/cancel`, { token: players[5].token }); // CANCELADO
    // jugador07: PENDIENTE_PAGO
  }
  // El organizador suma gente directamente (sin pasar por el pago). Idempotente: ignora si ya están.
  for (const [userId, feeWaived] of [[players[7].user.id, true], [players[8].user.id, false], [hostC.user.id, true]]) {
    await call('POST', `/events/${ev.id}/players`, { token: hostC.token, body: { userId, feeWaived } }).catch(() => undefined);
  }
}

// 5) Básquet pequeño y lleno: lista de espera + promoción por cancelación.
{
  const { ev, isNew } = await event(hostC, chifa, {
    title: 'Chifafest Basket Kennedy (cupo 10, lleno)',
    startsAt: tomorrow19.toISOString(),
    baseCapacity: 10, maxCapacity: 10,
  });
  if (isNew) {
    const rs = [];
    for (const p of players.slice(0, 12)) rs.push(await join(p, ev)); // 01-10 ocupan cupo, 11-12 en espera
    for (let i = 0; i < 4; i++) { await uploadProof(players[i], rs[i].id); await confirm(hostC, rs[i]); }
    // jugador10 cancela => se libera cupo => jugador11 pasa a PENDIENTE_PAGO; jugador12 sigue en espera
    await call('POST', `/reservations/${rs[9].id}/cancel`, { token: players[9].token });
  }
}

// 7) Fútbol con lista armada por el organizador (sin cuentas): 2 horarios diarios, 21:00 y 22:00.
{
  const title = 'Fútbol 7 de la noche (lista del organizador)';
  const serie = await call('POST', '/events/series', {
    token: hostC.token,
    body: {
      sport: 'FUTBOL', title, locationName: PLACE, locationUrl: MAPS_KENNEDY, durationMin: 60, fee: 10,
      baseCapacity: 10, maxCapacity: 10, hostManaged: true, paymentInfo: `Yape / Plin: 988 777 666 (${hostC.user.name})`, slots: ['21:00', '22:00'], days: [0, 1, 2, 3, 4, 5, 6], daysAhead: 3,
    },
  });
  console.log(`  + serie de fútbol: ${serie.createdCount} horarios creados, ${serie.alreadyExisted} ya existían`);
  const upcoming = (await call('GET', `/events?organizerId=${chifa.id}&when=upcoming`)).filter((e) => e.title === title);
  const roster = ['Juan Pérez', 'Luis R.', 'Carlos', 'Mateo', 'Diego', 'Pedro', 'Sergio', 'Andrés', 'Marco', 'Renzo', 'Fabrizio', 'Piero'];
  // [evento, cuántos ya pagaron]. Con cupo 10, los 2 últimos del primer horario quedan como suplentes.
  for (const [ev, paidUpTo] of [[upcoming[0], 7], [upcoming[1], 3]]) {
    if (!ev) continue;
    const current = await call('GET', `/events/${ev.id}/participants`);
    if (current.items.length > 0) continue; // idempotente
    await call('POST', `/events/${ev.id}/guests`, { token: hostC.token, body: { names: roster.slice(0, paidUpTo), paid: true } });
    await call('POST', `/events/${ev.id}/guests`, { token: hostC.token, body: { names: roster.slice(paidUpTo), paid: false } });
  }
}

// 6) Pichanga cancelada (banner de cancelación).
{
  const { ev } = await event(hostC, chifa, {
    title: 'Chifafest Basket (CANCELADA por lluvia)',
    startsAt: tomorrow19.toISOString(),
    baseCapacity: 10, maxCapacity: 10,
  });
  if (ev.status !== 'CANCELADO') {
    await call('POST', `/events/${ev.id}/cancel`, { token: hostC.token, body: { reason: 'Lluvia fuerte en Miraflores. Se reprograma.' } });
  }
}

// 8) Agenda de 2 semanas para ver la paginación de la portada (10 por página): ~24 pichangas de los tres deportes.
//    POST /events/series no duplica horarios existentes, así que volver a correr el seed no crea copias. Al ser
//    relativa a hoy, cada vez que se corre agrega los días nuevos que faltan.
{
  const MAPS = (q) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
  const agenda = [
    [hostC, { sport: 'FUTBOL', title: 'Fulbito de la tarde', locationName: 'Losa del Parque Kennedy, Miraflores', durationMin: 60, fee: 10, hostManaged: true, paymentInfo: `Yape / Plin: 988 777 666 (${hostC.user.name})`, baseCapacity: 14, maxCapacity: 16, slots: ['18:00'], days: [0, 1, 2, 3, 4, 5, 6] }],
    [hostP, { sport: 'BASQUETBOL', title: 'Básquet nocturno Proplay', locationName: 'Polideportivo Proplay, San Isidro', durationMin: 120, fee: 15, baseCapacity: 15, maxCapacity: 20, paymentInfo: `Yape / Plin: 999 888 777 (${hostP.user.name})\nTransferencia BCP: 191-12345678-0-12`, slots: ['20:00'], days: [1, 3, 5] }],
    [hostC, { sport: 'OTRO', title: 'Vóley mixto de playa', locationName: 'Playa Waikiki, Miraflores', durationMin: 90, fee: 5, hostManaged: true, paymentInfo: `Yape / Plin: 988 777 666 (${hostC.user.name})`, baseCapacity: 12, maxCapacity: 14, slots: ['10:00'], days: [6, 0] }],
  ];
  for (const [host, spec] of agenda) {
    const r = await call('POST', '/events/series', { token: host.token, body: { ...spec, locationUrl: MAPS(spec.locationName), daysAhead: 14 } });
    console.log(`  + agenda "${spec.title}": ${r.createdCount} creadas, ${r.alreadyExisted} ya existían`);
  }
}
console.log(`
Listo. Contraseña de todas las cuentas: ${PASSWORD}

ADMINISTRADOR
  ${ADMIN_EMAIL}  -> /admin: aprueba o rechaza la solicitud pendiente "Hoops Lima" (jugador03)

ORGANIZADOR (vista host)
  host.proplay@pichanga.test     -> Proplay    (eventos 1-3, básquet)
  host.chifafest@pichanga.test   -> Chifafest  (eventos 4-5, fútbol y básquet)

JUGADOR (vista jugador), jugadorNN@pichanga.test
  Evento "Pichanga Parque Kennedy 7pm" (al día siguiente de correr el seed):
    jugador16 y jugador17 solo juegan fútbol (portada filtrada); jugador01, 04, 07... básquet y fútbol; el resto básquet.
    jugador01-10 CONFIRMADO  | 11-13 comprobante en revisión | 14-16 pendiente de pago | 17 lista de espera
  Chifafest "Fútbol 7 de la noche": SIN cuentas. Lista armada por el organizador, con 🪙 de quien pagó y suplentes (21:00 y 22:00). Se ve sin iniciar sesión.
  Evento "EN VIVO": botón "Ver en vivo" (TikTok del evento). Chifafest "CANCELADA por lluvia": banner de cancelación.
  Agenda de 2 semanas (portada con 3 páginas): "Fulbito de la tarde" diario 18:00, "Básquet nocturno Proplay" lun/mié/vie 20:00, "Vóley mixto de playa" sáb/dom 10:00.
  Evento "EN VIVO" y "FINALIZADA": los 17 jugaron (3 equipos: 6/6/5, regla del 6to hombre)
  Chifafest fútbol: 05 rechazado, 06 cancelado, 07 pendiente, 08 y 09 agregados por el organizador (08 sin cuota), y el propio host jugando | Chifafest básquet: 11 promovido, 12 en espera

Celulares (números de prueba): jugadorNN = 9000000NN, host Proplay = 900000100, host Chifafest = 900000200.
  Contacto de organizador: Proplay 900 111 222, Chifafest 900 333 444 (visibles solo con sesión en cada evento).

Pruebas sugeridas
  - Como Host Proplay: valida los 3 comprobantes de 11-13, haz check-in y genera equipos (con 10-16 jugadores cambia el nº de equipos).
  - Como jugador14: sube comprobante y mira cómo pasa a "en revisión".
  - Como Host Proplay en "EN VIVO": mesa de control (partido en curso 5-4).
  - Como cualquier jugador en "FINALIZADA": estadísticas y votación MVP/nivel.
  - Como admin: aprueba "Hoops Lima"; luego jugador03 podrá crear pichangas como ese organizador.
  - Host Chifafest NO puede gestionar eventos de Proplay (y viceversa).
`);
