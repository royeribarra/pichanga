# Referencia de la API

Base: `https://<api>/api` (local: `http://localhost:3001/api`). JSON salvo las subidas de archivos (`multipart/form-data`, campo `file`).

**Autenticación:** cabecera `Authorization: Bearer <token>` (token de `POST /auth/login` o `/auth/register`, válido 7 días).

Columna **Acceso**: *público* = sin sesión; *sesión* = usuario autenticado; *opcional* = funciona sin sesión pero devuelve más datos con ella; *host* = miembro del organizador del evento; *dueño* = dueño del organizador; *admin* = rol ADMIN.

Errores: `400` validación o regla de negocio, `401` sin sesión (o sesión de una cuenta suspendida o eliminada: se comprueba en cada petición), `403` sin permiso, `404` no existe, `409` conflicto (duplicado), `413` archivo demasiado grande, `503` función no configurada en el servidor (Google). El cuerpo trae `message`.

## Autenticación y perfil

| Método y ruta | Acceso | Descripción |
|---|---|---|
| `POST /auth/register` | público | `{ email, password (8–72), acceptPrivacy (debe ser `true`), name, alias (3–20), phone?, sports: [{ sport, position? }] (1 a 3, sin repetir), level? (1–5) }`. `phone` es opcional y se normaliza a formato internacional (`987654321` pasa a `+51987654321`; de otro país se escribe con `+`). `position` es opcional y debe existir en ese deporte (básquetbol: PG, SG, SF, PF, C; fútbol: GK, DF, MF, FW; otro: ninguna). `level` es obligatorio solo si incluye BASQUETBOL |
| `POST /auth/login` | público | `{ email, password }` → `{ token, user }`. Las cuentas creadas con Google no tienen contraseña. 403 si la cuenta está suspendida o eliminada |
| `GET /auth/google/config` | público | `{ enabled }` (si la API tiene `GOOGLE_CLIENT_ID`) |
| `POST /auth/google` | público | `{ credential }` (ID token del botón de Google). Si existe la cuenta (por identidad de Google o por el mismo email, que se vincula) → `{ token, user }`; si no → `{ needsSignup: true, email, name, suggestedAlias }` (`suggestedAlias` puede ser `null` si no encuentra uno libre). 401 si el token no es válido o el email no está verificado; 403 si la cuenta está suspendida o eliminada; 409 si el email ya está vinculado a otra cuenta de Google; 503 sin `GOOGLE_CLIENT_ID` |
| `POST /auth/google/register` | público | `{ credential, alias, acceptPrivacy: true, sports, level?, phone? }`. Nombre y email salen de Google. Si la cuenta ya existe, solo inicia sesión |
| `GET /auth/me` | sesión | Perfil propio |
| `PATCH /auth/me` | sesión | `{ alias?, name?, phone?, sports? }` (`phone` vacío o `null` lo borra). `sports` es el **conjunto completo deseado** (al menos uno): los deportes que no estén se quitan y la posición no enviada se borra. El nivel no se edita |
| `GET /users/:id/stats` | público | PJ, PG, Win %, +/- globales |
| `GET /health` | público | `{ status: "ok" }` (comprueba la base de datos) |

## Notificaciones push

| Ruta | Acceso | Descripción |
|---|---|---|
| `GET /push/config` | público | `{ enabled, publicKey }`. `enabled: false` si el servidor no tiene claves VAPID |
| `POST /push/subscribe` | sesión | `{ endpoint (https), p256dh, auth }` (de `PushSubscription.toJSON()`). Si el endpoint ya existía, pasa a la cuenta actual |
| `DELETE /push/subscribe` | sesión | `{ endpoint }` quita la suscripción de ese dispositivo |

El aviso que recibe el service worker es JSON `{ title, body, url }`, donde `url` es una ruta de la web.

## Organizadores

| Método y ruta | Acceso | Descripción |
|---|---|---|
| `GET /organizers` | público | Solo organizadores activos |
| `GET /organizers/mine` | sesión | Organizadores a los que perteneces, con tu rol |
| `GET /organizers/:id` | opcional | Detalle. Los miembros solo los ven el equipo y el admin |
| `POST /organizers/requests` | sesión | `{ name, description?, coordinatedWithAdmin: true }` (la casilla es obligatoria). Máx. 3 pendientes |
| `GET /organizers/requests/mine` | sesión | Mis solicitudes |
| `GET /organizers/requests?status=` | admin | Solicitudes (por defecto pendientes) |
| `POST /organizers/requests/:id/approve` | admin | Crea el organizador; el solicitante queda como dueño |
| `POST /organizers/requests/:id/reject` | admin | `{ note? }` |
| `POST /organizers` | admin | `{ name, description?, ownerEmail }` |
| `POST /organizers/:id/members` | dueño o admin | `{ email }` agrega un host |
| `PATCH /organizers/:id/contact` | dueño o admin | `{ contactPhone }` número de contacto público (vacío lo quita). Solo lo reciben usuarios con sesión |
| `POST /organizers/:id/logo` | dueño o admin | Archivo JPG/PNG/WEBP ≤ 1 MB |
| `DELETE /organizers/:id/logo` | dueño o admin | Quita el logo |
| `GET /organizers/:id/logo` | público | Imagen del logo (404 si no hay) |
| `POST /organizers/:id/deactivate` | admin | `{ reason?, cancelActiveEvents? }` |
| `POST /organizers/:id/activate` | admin | Reactiva |

## Eventos

| Método y ruta | Acceso | Descripción |
|---|---|---|
| `GET /events?sport=&organizerId=&when=&from=&to=&page=&pageSize=` | opcional | Listado. `when`: `upcoming` (por omisión), `past` o `all`. `from`/`to`: días de Lima `AAAA-MM-DD`, ambos incluidos, sobre la hora de inicio. Sin `page` devuelve un arreglo (máx. 100); con `page` (desde 1) devuelve `{ items, total, page, pageSize }`, con `pageSize` de 1 a 50 (10 por omisión). La portada usa 10 por página. Con sesión, cada pichanga trae `myReservation` (`{ id, status, paid, feeWaived, addedByHost }` o `null`) |
| `POST /events/series` | host | Crea varios horarios: `{ sport, title, locationName, locationUrl, durationMin, fee, slots: ["21:00"], days: [0-6], daysAhead (1–14), startDate?, hostManaged?, baseCapacity?, maxCapacity?, paymentInfo? }`. Horas de Lima. Devuelve `createdCount`, `alreadyExisted`, `skippedPast`. Idempotente |
| `GET /events/:id/participants` | público | Lista pública: `{ hostManaged, capacity, confirmedCount, paidCount, items: [{ n, name, paid, substitute }] }` |
| `GET /events/mine` | sesión | Pichangas de tus organizadores, con `createdByMe` y `pendingProofs` |
| `GET /events/joined?when=&page=` | sesión | "Mis partidos": pichangas donde estás o estuviste inscrito (te anotaste o te agregó el organizador). `when`: `upcoming` (por omisión) o `past`. 10 por página → `{ items, total, page, pageSize }`; cada item trae `myReservation: { id, status, paid, feeWaived, addedByHost }` |
| `GET /reservations/pending` | sesión | Comprobantes por revisar de **todas** las pichangas de mis organizadores (máx. 200): primero las que aún no terminan, luego las pasadas. Cada item es una reserva vista como host (nombre real y celular) más `event: { id, title, sport, startsAt, durationMin, status, fee, organizerName }`. Vacío si no eres organizador |
| `GET /reservations/pending/count` | sesión | `{ count }` de lo anterior (lo usa la cabecera) |
| `GET /events/:id` | opcional | Detalle; con sesión trae `myReservation`, `canManage` y `organizer.contactPhone`. Sin sesión solo `organizer.hasContact` (si hay número, sin revelarlo) |
| `POST /events` | sesión (organizador activo) | Ver cuerpo abajo. Si perteneces a un solo organizador no hace falta `organizerId` |
| `PATCH /events/:id/status/:status` | host | Solo `FINALIZADO` o `EN_CURSO` (cancelar tiene su ruta) |
| `POST /events/:id/cancel` | host | `{ reason? }` |
| `POST /events/:id/reopen` | host | Reabre un evento cancelado |
| `PATCH /events/:id/location` | host | `{ locationName, locationUrl }` |
| `PATCH /events/:id/stream` | host | `{ streamUrl }` (https) o `null` para quitarlo |

**Cuerpo de `POST /events`:** `sport` (BASQUETBOL/FUTBOL/OTRO), `title`, `startsAt` (fecha futura), `durationMin` (15–480), `locationName`, `locationUrl`, `fee`; opcionales `organizerId`, `streamUrl`, `baseCapacity`, `maxCapacity` (≥ base), `paymentWindowMin` (1–1440), `tieBreak` (MUERTE_SUBITA/TIROS_LIBRES), `hostManaged` y `paymentInfo` (medios de pago). **`paymentInfo` es obligatorio en todos los eventos** (también en listas del organizador, porque los jugadores con cuenta pueden apuntarse y pagar); sin él responde 400. Lo mismo en `POST /events/series`. En básquetbol el cupo debe estar entre 10 y 20; en deportes sin dinámica puede ir de 2 a 60. `hostManaged` solo se admite en deportes sin dinámica de juego.

## Reservas

| Método y ruta | Acceso | Descripción |
|---|---|---|
| `POST /events/:id/join` | sesión | Se inscribe; queda `PENDIENTE_PAGO` (con ventana para subir el comprobante) o `LISTA_ESPERA`. También en listas del organizador (`hostManaged`): al confirmar el comprobante entra a la lista con `paid = true` |
| `POST /events/:id/guests` | host | Lista del organizador (solo `hostManaged` y evento `ABIERTO`; si no, 400): `{ names: [..], paid? }`. Agrega por nombre (sin cuenta), ignora repetidos, el exceso de cupo queda como suplente. Devuelve `added` y `skipped` |
| `PATCH /reservations/:id/participant` | host | `{ paid?, guestName? }` (renombrar solo a participantes sin cuenta) |
| `DELETE /reservations/:id` | host | Quita a un participante de la lista del organizador. Una reserva con cuenta queda `CANCELADO`; la de un nombre sin cuenta se borra. El primer suplente sube (directo si no tiene cuenta o lo agregó el host; si se apuntó solo, a `PENDIENTE_PAGO`) |
| `POST /events/:id/copy-participants` | host | `{ fromEventId }` copia la lista (confirmados y suplentes) de otro horario del mismo organizador, sin pagos. Los participantes con cuenta se copian como agregados por el host (confirmados sin comprobante). Devuelve `{ added, alreadyPresent }` |
| `POST /reservations/:id/proof` | dueño de la reserva | Sube el comprobante (JPG/PNG/WEBP ≤ 5 MB) |
| `GET /reservations/:id/proof` | dueño o host | Descarga el comprobante |
| `POST /reservations/:id/cancel` | dueño | Cancela y libera el cupo |
| `GET /events/:id/reservations` | sesión | El host ve todas, con nombre real y, de quien tiene una reserva viva, `phone`; los demás solo las confirmadas, sin esos datos |
| `POST /reservations/:id/confirm` · `/reject` | host | Valida el comprobante |
| `PATCH /reservations/:id/checkin` | host | `{ courtStatus: CHECKED_IN \| NO_SHOW \| NONE }` |
| `POST /events/:id/players` | host | `{ userId, feeWaived }` suma a alguien confirmado, sin comprobante |
| `GET /players/search?q=` | cualquier organizador | Busca por alias (devuelve id, alias, `sports` con posición y nivel) |

## Partidos y estadísticas

| Método y ruta | Acceso | Descripción |
|---|---|---|
| `POST /events/:id/teams/generate` | host | Con los jugadores en `CHECKED_IN`; solo mientras no haya partidos finalizados. Solo deportes con motor |
| `GET /events/:id/live` | público | Equipos, partido actual, historial y `restorable` |
| `POST /matches/:id/clock/:action` | host | `start`, `pause` o `reset` |
| `POST /matches/:id/score` | host | `{ team: "A"\|"B", delta: -1\|1\|2\|3 }` |
| `GET /matches/:id/finish-preview` | host | Mensaje de confirmación (rechaza empates) |
| `POST /matches/:id/finish` | host | Finaliza y crea el siguiente partido según la rotación |
| `POST /matches/:id/cancel` | host | Anula el partido y crea otro con los mismos equipos |
| `POST /matches/:id/resume` | host | Reanuda un partido anulado (si el nuevo no se ha jugado) |
| `GET /events/:id/stats` | público | Estadísticas por jugador del evento |
| `GET /events/:id/ratings` | sesión | Mis votos y conteo de MVP |
| `POST /events/:id/mvp` | participante | `{ candidateId }`; solo con el evento finalizado |
| `POST /events/:id/level-feedback` | participante | `{ targetId, verdict: MAS_ALTO\|CORRECTO\|MAS_BAJO }` |

## Administración

| Método y ruta | Acceso | Descripción |
|---|---|---|
| `GET /admin/organizers` | admin | Organizadores con dueño, hosts y conteo de pichangas |
| `GET /admin/users?q=&page=` | admin | Usuarios (20 por página, más nuevos primero), búsqueda por alias, nombre o email. Cada item: `id, alias, name, email, phone, role, active, suspensionReason, deletedAt, sports, level, createdAt, organizers`. Incluye las cuentas eliminadas (con `deletedAt`) |
| `POST /admin/users/:id/suspend` | admin | `{ reason? }` suspende: no puede entrar y sus sesiones abiertas dejan de valer. 400 con el admin o uno mismo |
| `POST /admin/users/:id/reactivate` | admin | Quita la suspensión |
| `DELETE /admin/users/:id` | admin | Elimina (anonimiza) la cuenta → `{ deletedFiles, freedSpots }`. 409 si es dueño de un organizador; 400 si ya estaba eliminada |

## Tiempo real (Socket.IO)

Conectar al **origen** de la API (no a `/api`). Eventos:

- cliente → servidor: `join` con el id del evento (UUID), `leave`.
- servidor → cliente: `event:update` con `{ type: "match" | "reservations" | "teams" | "event", payload? }`.

Es de solo lectura y sin autenticación: avisa de que algo cambió y el cliente vuelve a pedir los datos por REST.
