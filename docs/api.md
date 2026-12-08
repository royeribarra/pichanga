# Referencia de la API

Base: `https://<api>/api` (local: `http://localhost:3001/api`). JSON salvo las subidas de archivos (`multipart/form-data`, campo `file`).

**Autenticación:** cabecera `Authorization: Bearer <token>` (token de `POST /auth/login` o `/auth/register`, válido 7 días).

Columna **Acceso**: *público* = sin sesión; *sesión* = usuario autenticado; *opcional* = funciona sin sesión pero devuelve más datos con ella; *host* = miembro del organizador del evento; *dueño* = dueño del organizador; *admin* = rol ADMIN.

Errores: `400` validación o regla de negocio, `401` sin sesión, `403` sin permiso, `404` no existe, `409` conflicto (duplicado), `413` archivo demasiado grande. El cuerpo trae `message`.

## Autenticación y perfil

| Método y ruta | Acceso | Descripción |
|---|---|---|
| `POST /auth/register` | público | `{ email, password (8–72), name, alias (3–20), position, level (1–5) }` |
| `POST /auth/login` | público | `{ email, password }` → `{ token, user }` |
| `GET /auth/me` | sesión | Perfil propio |
| `PATCH /auth/me` | sesión | `{ alias?, name?, position? }`. El nivel no se edita |
| `GET /users/:id/stats` | público | PJ, PG, Win %, +/- globales |
| `GET /health` | público | `{ status: "ok" }` (comprueba la base de datos) |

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
| `POST /organizers/:id/logo` | dueño o admin | Archivo JPG/PNG/WEBP ≤ 1 MB |
| `DELETE /organizers/:id/logo` | dueño o admin | Quita el logo |
| `GET /organizers/:id/logo` | público | Imagen del logo (404 si no hay) |
| `POST /organizers/:id/deactivate` | admin | `{ reason?, cancelActiveEvents? }` |
| `POST /organizers/:id/activate` | admin | Reactiva |

## Eventos

| Método y ruta | Acceso | Descripción |
|---|---|---|
| `GET /events?sport=&organizerId=` | público | Listado (máx. 100) |
| `GET /events/mine` | sesión | Pichangas de tus organizadores, con `createdByMe` y `pendingProofs` |
| `GET /events/:id` | opcional | Detalle; con sesión trae `myReservation` y `canManage` |
| `POST /events` | sesión (organizador activo) | Ver cuerpo abajo. Si perteneces a un solo organizador no hace falta `organizerId` |
| `PATCH /events/:id/status/:status` | host | Solo `FINALIZADO` o `EN_CURSO` (cancelar tiene su ruta) |
| `POST /events/:id/cancel` | host | `{ reason? }` |
| `POST /events/:id/reopen` | host | Reabre un evento cancelado |
| `PATCH /events/:id/location` | host | `{ locationName, locationUrl }` |
| `PATCH /events/:id/stream` | host | `{ streamUrl }` (https) o `null` para quitarlo |

**Cuerpo de `POST /events`:** `sport` (BASQUETBOL/FUTBOL/OTRO), `title`, `startsAt` (fecha futura), `durationMin` (15–480), `locationName`, `locationUrl`, `fee`, `paymentInfo`; opcionales `organizerId`, `streamUrl`, `baseCapacity` (10–20), `maxCapacity` (10–20, ≥ base), `paymentWindowMin` (1–1440), `tieBreak` (MUERTE_SUBITA/TIROS_LIBRES).

## Reservas

| Método y ruta | Acceso | Descripción |
|---|---|---|
| `POST /events/:id/join` | sesión | Se inscribe; queda `PENDIENTE_PAGO` o `LISTA_ESPERA` |
| `POST /reservations/:id/proof` | dueño de la reserva | Sube el comprobante (JPG/PNG/WEBP ≤ 5 MB) |
| `GET /reservations/:id/proof` | dueño o host | Descarga el comprobante |
| `POST /reservations/:id/cancel` | dueño | Cancela y libera el cupo |
| `GET /events/:id/reservations` | sesión | El host ve todas (con nombre real); los demás solo las confirmadas |
| `POST /reservations/:id/confirm` · `/reject` | host | Valida el comprobante |
| `PATCH /reservations/:id/checkin` | host | `{ courtStatus: CHECKED_IN \| NO_SHOW \| NONE }` |
| `POST /events/:id/players` | host | `{ userId, feeWaived }` suma a alguien confirmado, sin comprobante |
| `GET /players/search?q=` | cualquier organizador | Busca por alias (devuelve id, alias, posición, nivel) |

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
| `GET /admin/users?q=&page=` | admin | Usuarios (20 por página), búsqueda por alias, nombre o email |

## Tiempo real (Socket.IO)

Conectar al **origen** de la API (no a `/api`). Eventos:

- cliente → servidor: `join` con el id del evento (UUID), `leave`.
- servidor → cliente: `event:update` con `{ type: "match" | "reservations" | "teams" | "event", payload? }`.

Es de solo lectura y sin autenticación: avisa de que algo cambió y el cliente vuelve a pedir los datos por REST.
