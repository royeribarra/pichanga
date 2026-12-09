# Arquitectura

## Stack

| Capa | Tecnología |
|---|---|
| Front | Next.js 16 (App Router), React 19, Tailwind CSS 4, socket.io-client. Todas las páginas son componentes de cliente que consumen la API |
| API | NestJS, TypeORM, PostgreSQL 17, Socket.IO, JWT (passport-jwt), bcryptjs, multer, `google-auth-library` (inicio con Google), `web-push` (notificaciones) |
| Lenguaje | TypeScript estricto en ambos (ver abajo) |
| Contenedores | `api` (Node 24 alpine, multi-stage) y `db` (postgres:17-alpine) con `docker-compose.yml` |
| Infra | Terraform (EC2, Security Group, IP elástica, registro DNS opcional en Route 53), Caddy en el host, Amplify para el front |

## Estructura del repositorio (monorepo)

```
pichanga/
├── apps/
│   ├── api/                 NestJS (su propio package.json, Dockerfile y tsconfig)
│   │   └── src/
│   │       ├── domain/      entidades, enums, reglas puras (balanceo de equipos, rotación, deportes)
│   │       ├── auth/        registro, login, inicio con Google (google.ts), perfil, bootstrap del admin único,
│   │       │                rellenos de datos antiguos
│   │       ├── organizers/  organizadores, solicitudes, logo, desactivación
│   │       ├── events/      eventos, reservas, comprobantes (y "por revisar"), check-in, cancelación/reapertura,
│   │       │                listas del organizador, "Mis partidos"
│   │       ├── matches/     equipos, partidos en vivo, estadísticas y votos
│   │       ├── admin/       listados del admin y gestión de cuentas (suspender, reactivar, eliminar)
│   │       ├── push/        suscripciones y envío de notificaciones push (VAPID)
│   │       ├── realtime/    gateway Socket.IO
│   │       └── common/      validación de imágenes por contenido
│   └── web/                 Next.js (su propio package.json y tsconfig)
│       ├── app/             páginas (App Router) y manifest.ts (web instalable)
│       ├── components/      UI compartida: cabecera con menús, tarjetas, paginación, Google, notificaciones, diálogos
│       ├── lib/             cliente de la API, auth, tiempo real, tipos, push.ts, pending.ts (contador de
│       │                    comprobantes), back.ts (enlace volver), sport-style.ts, dates.ts (días de Lima)
│       └── public/          sw.js (service worker de notificaciones) e íconos PNG
├── infra/                   terraform/, deploy.sh, backup.sh, datos-personales/ (scripts ARCO)
├── scripts/seed.mjs         datos de prueba (solo local)
├── docs/                    esta documentación
├── docker-compose.yml       producción (api + db)
├── docker-compose.override.yml   solo local: expone el puerto de Postgres
├── amplify.yml              build del front en Amplify
└── reglas_de_negocio_pichanga_b_squetbol_mvp.md   especificación original
```

Más sobre por qué es un monorepo y qué le falta para serlo "de verdad": `docs/monorepo.md`.

## Modelo de datos

```
User ──< UserSport (deporte + posición opcional)
User ──< PushSubscription (un dispositivo con notificaciones)
User ──< OrganizerMember >── Organizer ──< PichangaEvent ──< Reservation >── User
                                  │              │
                          OrganizerRequest       ├──< Team ──< TeamMember >── User
                                                 ├──< Match ──< MatchPlayer >── User
                                                 ├──< MvpVote
                                                 └──< LevelFeedback
```

| Entidad | Notas |
|---|---|
| `User` | `alias` único (sin distinguir mayúsculas), `phone` opcional (formato internacional, privado), `privacyConsentAt` y `privacyPolicyVersion` (consentimiento), `googleSub` (cuenta de Google vinculada, única, no se expone), `active`, `suspensionReason` y `deletedAt` (suspensión y eliminación por el admin), `role` USER/ADMIN y `level` (1–5, de básquetbol; por defecto 3). El nombre real y el email son privados. Los deportes y posiciones están en `UserSport` |
| `UserSport` | **Tabla pivot jugador-deporte**: una fila por (usuario, deporte) con la posición opcional en ese deporte. Las posiciones válidas por deporte están en `domain/sports.ts`. Sustituye a las columnas `users.sports` y `users.position` |
| `Organizer` | Marca que publica pichangas. `active`, logo (ruta en disco + fecha como versión de caché) y `contactPhone` (número público solo para usuarios con sesión) |
| `OrganizerMember` | Pertenencia usuario ↔ organizador con rol OWNER/HOST. **Es lo que da permisos de gestión**, no un tipo de cuenta |
| `OrganizerRequest` | Solicitud de un usuario para tener su organizador; la resuelve el admin |
| `PichangaEvent` | Deporte, lugar (nombre + enlace de Maps), cupos, cuota, medios de pago (obligatorios), ventana de pago, desempate, enlace de transmisión, estado y motivo/estado previo de cancelación. `hostManaged`: lista del organizador (solo deportes sin dinámica de juego) |
| `Reservation` | Una por (evento, usuario). Estado, comprobante, vencimiento, check-in, `addedByHost`, `feeWaived`. En eventos con lista del organizador `userId` puede ser nulo: el participante es solo un nombre (`guestName`) y `paid` marca quién pagó |
| `Team`, `TeamMember` | Equipos del evento; `queueOrder` define la cola de banca |
| `Match`, `MatchPlayer` | Partido, reloj (`runningSince` + `elapsedMs`), marcador y alineación jugada |
| `MvpVote`, `LevelFeedback` | Votaciones post-evento, únicas por votante |
| `PushSubscription` | Un dispositivo con notificaciones activadas: `userId` (se borra en cascada con el usuario), `endpoint` único, claves `p256dh` y `auth` |

El esquema se crea con `synchronize` de TypeORM (ver limitaciones).

## Lista armada por el organizador (fútbol)

Para deportes sin dinámica de juego, el organizador puede marcar el evento como `hostManaged`. Hay dos formas de entrar a la lista:

- **El host anota nombres** (`POST /events/:id/guests`): reservas sin cuenta (`userId` nulo, `guestName`), confirmadas al instante. Se ignoran repetidos sin distinguir mayúsculas y se limpian caracteres de control. También puede agregar usuarios con cuenta (`addedByHost`).
- **El jugador con cuenta se apunta solo** (`POST /events/:id/join`), igual que en básquetbol: `PENDIENTE_PAGO` con ventana de pago → sube comprobante → el host confirma o rechaza en "Comprobantes por validar" del panel o en `/events/review`. Al confirmar (`decide`), además se marca `paid = true`.

Reglas comunes:

- Pasado el cupo, los demás quedan como **suplentes** (`LISTA_ESPERA`). Al liberarse un cupo (`promoteWaitlist`), el primero sube **directo a confirmado** si es un nombre sin cuenta o lo agregó el host; si se apuntó solo, sube a `PENDIENTE_PAGO` con su ventana.
- El host marca `paid` y se muestra una moneda. El cobro de quienes anotó él es externo; la app no registra montos ni devoluciones.
- La lista es **pública** (`GET /events/:id/participants`, sin sesión): solo `CONFIRMADO` y `LISTA_ESPERA`, con `n`, `name`, `paid` y `substitute`. Quien aún no paga no aparece. No se exponen ids, correos, teléfonos ni nombres reales. El host debe usar nombre o apodo.
- El orden de la lista es el orden en que se escribieron los nombres (marcas de tiempo estrictamente crecientes por envío).
- `POST /events/series` crea de una vez los horarios de varios días (horas en hora de Lima, UTC-5 fijo) y no duplica los existentes. `POST /events/:id/copy-participants` parte de la lista de otro horario del mismo organizador (los pagos no se copian).
- El motor de equipos, MVP y nivel ignoran a los participantes sin cuenta. Estos eventos no tienen check-in.

## Listado público y horarios diarios

`GET /events` devuelve por defecto lo **próximo** (`when=upcoming`, condición `UPCOMING_SQL` en `events.service.ts`): abiertos o cancelados cuyo horario aún no termina (inicio + duración) y en curso de las últimas 12 horas. Los finalizados siempre son pasados. `when=past` devuelve el resto (más reciente primero) y `when=all` todo. Así los horarios diarios no llenan la portada de partidos viejos.

- **Filtros**: `sport`, `organizerId` y `from`/`to` (días de Lima `AAAA-MM-DD`, ambos incluidos, sobre la hora de inicio; se convierten con UTC-5 fijo).
- **Paginación**: con `page` (y `pageSize` de 1 a 50, 10 por omisión) responde `{ items, total, page, pageSize }`; sin `page`, un arreglo de hasta 100 (lo usan la página del organizador y el seed). Desempate estable por `id` para no repetir ni saltar eventos.
- **Con sesión** cada pichanga trae `myReservation` (resumen de mi inscripción) para marcar la tarjeta.
- Los eventos no se finalizan solos. En el front, una pichanga abierta cuyo horario ya pasó (o en curso hace más de 12 h) se muestra como **TERMINÓ** (`displayStatus` en `components/ui.tsx`); el estado guardado no cambia.

## Máquinas de estado

**Evento:** `ABIERTO → EN_CURSO → FINALIZADO`, y `CANCELADO` desde ABIERTO o EN_CURSO. `CANCELADO → reabrir` vuelve al estado guardado en `statusBeforeCancel`.

**Reserva:** `PENDIENTE_PAGO → COMPROBANTE_ENVIADO → CONFIRMADO | RECHAZADO`; `PENDIENTE_PAGO → CANCELADO_EXPIRADO` (cron cada 30 s); `LISTA_ESPERA → PENDIENTE_PAGO` al liberarse cupo; `CANCELADO` por el jugador. El organizador puede pasar a alguien directo a `CONFIRMADO` (agregar jugador).

**Partido:** `PENDIENTE → EN_CURSO ⇄ PAUSADO → FINALIZADO`, o `ANULADO` (no cuenta; se puede reanudar mientras el partido de reemplazo siga intacto). Al cancelar el evento, los partidos sin terminar pasan a `ANULADO` marcados `annulledByEventCancel` para poder recuperarlos al reabrir.

## Reglas de negocio y dónde viven

| Regla (spec) | Código |
|---|---|
| Cupo base 15, extendido 20; lista de espera con promoción | `events/events.service.ts` (`join`, `promoteWaitlist`, bloqueo de fila por evento para evitar sobreventa) |
| Ventana de pago y expiración automática | `events.service.ts` (`expirePending`, cron cada 30 s) |
| Validación del organizador (confirmar/rechazar comprobante) | `events.service.ts` (`decide`) |
| Reparto de equipos (2 o 3, interiores primero, snake/greedy, diferencia de medias ≤ 0,4) | `domain/team-balancer.ts` (función pura) |
| 6.º y 7.º hombre (cola circular de banca) | `domain/rotation.ts` (`pickLineup`) |
| Rey de la pista: 7:00 o 11 puntos, 2 victorias seguidas = sale | `domain/rotation.ts` (`nextRotation`), `matches/matches.service.ts` |
| Reloj autoritativo en el servidor | `Match.runningSince` + `elapsedMs`; el cliente solo calcula la cuenta regresiva |
| Estadísticas PJ, PG, Win %, +/- | `matches/stats.service.ts` (consulta agregada) |
| MVP y calibración de nivel (±0,05 por voto, rango 1–5) | `matches/stats.service.ts` |
| Fútbol (sección 6 de la spec) | **No implementado** (sin equipos ni marcador). Hay cupos, pagos con comprobante y, en eventos que no son lista del organizador, check-in. El catálogo está en `domain/sports.ts` (`engineEnabled`) |

Con 2 equipos no hay "banca de equipos": se sigue jugando entre ellos. Un empate al acabar el tiempo obliga a desempatar antes de finalizar.

## Tiempo real

- El cliente se conecta por Socket.IO al origen de la API, envía `join` con el id del evento y recibe `event:update` (`type`: `match`, `reservations`, `teams` o `event`) cuando algo cambia.
- Al recibirlo, las pantallas vuelven a pedir los datos por REST. Hay un refresco de respaldo cada 15 s por si el socket se corta.
- Las salas viven **en memoria del proceso** (ver limitaciones).

## Notificaciones push (PWA)

- **Front:** `app/manifest.ts` (web instalable), íconos PNG en `public/` (generados desde `app/icon.svg`), `public/sw.js` (service worker que solo muestra avisos y abre la URL al tocarlos; sin caché, se sirve con `Cache-Control: no-cache`). `components/PushToggle.tsx` en Mi perfil y `lib/push.ts` (sincroniza al iniciar sesión y borra al cerrarla).
- **API:** módulo global `push/` con `PushService.notify(userIds, { title, body, url })`. No espera ni lanza: se llama fuera de las transacciones, después de guardar. Firma con VAPID (librería `web-push`), TTL 1 hora, y borra las suscripciones que el servicio responde como caducadas (404/410).
- **Tabla** `push_subscriptions`: `userId`, `endpoint` (único por dispositivo), claves `p256dh` y `auth`. Se borra en cascada con el usuario y en `infra/datos-personales/cancelar.sql`.
- Disparadores en `EventsService`: `decide`, `addPlayer`, `attachProof` (a los hosts; el aviso abre `/events/review`), `promoteWaitlist`, `expirePending` y `applyCancel` (incluye la desactivación de un organizador con cancelación de pichangas).

## Archivos subidos

Comprobantes (máx. 5 MB) y logos (máx. 1 MB) se guardan en el volumen `uploads` del contenedor de la API. Solo JPG, PNG o WEBP: se valida el **contenido real** del archivo (primeros bytes), no solo el tipo que declara el navegador; se rechaza SVG. La API nunca devuelve la ruta en disco. Los comprobantes solo los ven su dueño y los hosts del organizador del evento.

## Seguridad y privacidad

- Contraseñas con bcrypt (costo 10); sesión con JWT de 7 días.
- `ValidationPipe` con `whitelist` y `forbidNonWhitelisted`: campos no declarados se rechazan (por ejemplo, no se puede enviar `role` al registrarse).
- El rol de administrador se lee de la base de datos en cada petición protegida, no del token.
- En cada petición con sesión se comprueba que la cuenta siga activa (`users.active`): suspender o eliminar una cuenta corta sus sesiones al instante. Cuesta una consulta por petición, por clave primaria.
- CORS restringido por variable de entorno (`CORS_ORIGINS`).
- El administrador se crea al arrancar con `ADMIN_EMAIL`/`ADMIN_PASSWORD`, y ese email no se puede registrar. Es único: `AdminBootstrap` quita el rol a cualquier otra cuenta.
- El nombre real y el email solo los ven el propio usuario, los hosts (nombre) y el admin. Los demás jugadores ven el alias.

## Front

- Todas las páginas son componentes de cliente; el token se guarda en `localStorage` y el contexto de autenticación (`lib/auth.tsx`) carga también los organizadores del usuario para mostrar u ocultar acciones.
- **Cerrar sesión**: quita la suscripción push del dispositivo (espera como máximo 3 s), borra el token y va a `/` con `window.location.replace` (recarga completa: descarta todo lo que estaba en memoria y "atrás" no vuelve a la página privada).
- **Cabecera** (`components/Header.tsx`): desde `md`, Organizadores, Mis partidos, Perfil, Crear pichanga (organizadores) y un menú con el alias (Comprobantes por revisar, Mis pichangas, Admin, Salir); en pantallas menores, logo solo con ícono, la acción principal y un menú ☰ con todo. Si hay comprobantes pendientes aparece 🧾 con el número (`lib/pending.ts`: se recuenta al navegar, cada minuto, al volver a la pestaña y tras confirmar o rechazar).
- **Estado en la URL**: los filtros y la página de la portada (`?sport=&organizer=&from=&to=&when=past&page=`) y la pestaña de "Mis partidos" (`?tab=jugados&page=`) se guardan con `history.replaceState`, así se conservan al volver y se pueden compartir.
- **Enlace volver** (`lib/back.ts`): las tarjetas abren la pichanga con `?volver=<ruta de origen>`; la página muestra "← Mis partidos", "← Mis pichangas", "← Organizador" o "← Pichangas". Solo se aceptan rutas internas (empiezan con `/` y no con `//`); si no, vuelve a la portada.
- **Horario**: las tarjetas y el detalle muestran inicio y fin (`fmtRange`), por ejemplo "mié, 11 nov., 07:00 p. m. – 09:00 p. m.".
- **Diseño mixto**: público cálido (crema, botones tipo pastilla, Nunito) y tema oscuro "cancha" para la mesa de control y el panel del host (Barlow Condensed para el marcador). Los tokens están en `app/globals.css`. `components/ThemeShell.tsx` activa el tema oscuro por ruta reasignando la paleta neutra, de modo que los componentes no necesitan variantes.
- **Color por deporte**: fútbol verde, básquet naranja y otro azul (tokens `futbol-*`, `basket-*`, `otro-*` en `globals.css`; clases en `lib/sport-style.ts`). Se usa en la franja izquierda de las tarjetas de pichanga, en la etiqueta del deporte (`<SportIcon chip />`) y en el selector de deportes. El naranja de marca (logo, botones, enlaces) no cambia.
- Contraste: texto/enlaces de marca con `brand-700` sobre papel; botones rellenos con texto oscuro (naranja) o `snow` blanco fijo (rojo), incluso en modo oscuro. Los grises de texto del tema claro están oscurecidos respecto a Tailwind (`stone-500` `#4f4943`, `stone-600` `#3a3531`, `stone-700` `#2b2723`, contraste ≥ 7:1 sobre el papel) y el texto base va en peso 500; el modo cancha los redefine.
- Fuentes locales con `@fontsource` (el build no depende de Google).
- **Marca**: `components/Logo.tsx` (una "P" cuyo trazo redondo es una pelota con costuras neutras, que no representa un deporte en particular) y `app/icon.svg`, el mismo dibujo, que Next sirve como favicon. Los íconos de deporte (🏀 ⚽ 🏅) son otra cosa: identifican el deporte de cada evento (`components/SportIcon.tsx`).

## TypeScript

Ambos proyectos usan `strict` más `noUncheckedIndexedAccess`, `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUnusedLocals` y `noUnusedParameters`. La única excepción es `strictPropertyInitialization: false` en la API, porque las entidades de TypeORM y los DTO se inicializan por decoradores y no en el constructor. La API usa TypeScript 6 porque el CLI de Nest no es compatible con la 7.

## Limitaciones conocidas

Estas son las que conviene tener presentes antes de abrir la app al público:

| Tema | Detalle |
|---|---|
| Autenticación | No hay cambio ni recuperación de contraseña, ni verificación de correo, ni límite de intentos de login |
| Sesión | El token JWT se guarda en `localStorage` |
| Esquema de BD | `DB_SYNCHRONIZE=true`: cómodo en el MVP pero puede alterar o borrar columnas ante cambios de entidades. Falta pasar a migraciones |
| Escalado | Una sola instancia: las salas de Socket.IO están en memoria y el cron de expiración corre dentro del proceso. Con varias réplicas harían falta un adaptador (p. ej. Redis) y un único planificador |
| Datos | Postgres y archivos viven en el disco de la EC2. El backup diario cubre solo Postgres; los archivos requieren snapshots de EBS |
| Notificaciones | No hay correo ni WhatsApp. Push es opcional y por dispositivo (sin claves VAPID queda desactivado); no hay preferencias por tipo de aviso ni recordatorios antes de la pichanga. En iPhone requiere la app instalada (iOS 16.4+) |
| Pagos | Los pagos son externos (Yape/Plin/transferencia) y no hay registro de devoluciones |
| Finalización | Las pichangas no se finalizan solas: si nadie las cierra quedan ABIERTO (se muestran como TERMINÓ) |
| Fútbol/otros deportes | Convocatoria, lista del organizador y pagos con comprobante, sin equipos, marcador ni estadísticas. El nivel es solo de básquetbol |
| Invitados | En eventos con lista del organizador se anotan solo por nombre. En básquetbol (con equipos y estadísticas) solo se puede agregar a usuarios con cuenta |
| Lista pública | Los nombres que escribe el host son visibles para cualquiera. La política de privacidad existe (`/privacidad`, v1.2); faltan los datos del responsable, inscribir el banco de datos en el RNPD y la revisión legal (ver `docs/cumplimiento-datos-personales.md`) |
| Columnas heredadas | `users.sports` y `users.position` quedaron sin uso tras crear `user_sports` y se conservan marcadas como obsoletas, porque la sincronización automática de TypeORM las borraría antes de poder copiar sus datos. Al arrancar, `SportProfilesBackfill` copia sus valores a `user_sports` (solo a usuarios sin filas, sin contar al admin). En un siguiente cambio, una vez verificado el relleno, se eliminan del modelo |
| Pruebas | No hay suite de pruebas automatizadas en el repositorio. Las verificaciones durante el desarrollo fueron manuales y con scripts temporales |
| Accesibilidad | Se cuidó (etiquetas, foco, roles, contraste), pero no hay una auditoría con tecnologías de apoyo ni revisión experta |
