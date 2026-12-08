# Arquitectura

## Stack

| Capa | Tecnología |
|---|---|
| Front | Next.js 16 (App Router), React 19, Tailwind CSS 4, socket.io-client. Todas las páginas son componentes de cliente que consumen la API |
| API | NestJS, TypeORM, PostgreSQL 17, Socket.IO, JWT (passport-jwt), bcryptjs, multer |
| Lenguaje | TypeScript estricto en ambos (ver abajo) |
| Contenedores | `api` (Node 24 alpine, multi-stage) y `db` (postgres:17-alpine) con `docker-compose.yml` |
| Infra | Terraform (EC2, Security Group, IP elástica), Caddy en el host, Amplify para el front |

## Estructura del repositorio (monorepo)

```
pichanga/
├── apps/
│   ├── api/                 NestJS (su propio package.json, Dockerfile y tsconfig)
│   │   └── src/
│   │       ├── domain/      entidades, enums, reglas puras (balanceo de equipos, rotación, deportes)
│   │       ├── auth/        registro, login, perfil, bootstrap del admin, relleno de alias
│   │       ├── organizers/  organizadores, solicitudes, logo, desactivación
│   │       ├── events/      eventos, reservas, comprobantes, check-in, cancelación/reapertura
│   │       ├── matches/     equipos, partidos en vivo, estadísticas y votos
│   │       ├── admin/       listados de solo lectura para el administrador
│   │       ├── realtime/    gateway Socket.IO
│   │       └── common/      validación de imágenes por contenido
│   └── web/                 Next.js (su propio package.json y tsconfig)
│       ├── app/             páginas (App Router)
│       ├── components/      UI compartida (tarjetas, avatar, diálogo, tema)
│       └── lib/             cliente de la API, auth, hooks de tiempo real, tipos
├── infra/                   terraform/, deploy.sh, backup.sh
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
User ──< OrganizerMember >── Organizer ──< PichangaEvent ──< Reservation >── User
                                  │              │
                          OrganizerRequest       ├──< Team ──< TeamMember >── User
                                                 ├──< Match ──< MatchPlayer >── User
                                                 ├──< MvpVote
                                                 └──< LevelFeedback
```

| Entidad | Notas |
|---|---|
| `User` | `alias` único (sin distinguir mayúsculas), `role` USER/ADMIN, `position`, `level` (1–5). El nombre real y el email son privados |
| `Organizer` | Marca que publica pichangas. `active`, logo (ruta en disco + fecha como versión de caché) |
| `OrganizerMember` | Pertenencia usuario ↔ organizador con rol OWNER/HOST. **Es lo que da permisos de gestión**, no un tipo de cuenta |
| `OrganizerRequest` | Solicitud de un usuario para tener su organizador; la resuelve el admin |
| `PichangaEvent` | Deporte, lugar (nombre + enlace de Maps), cupos, cuota, ventana de pago, desempate, enlace de transmisión, estado y motivo/estado previo de cancelación |
| `Reservation` | Una por (evento, usuario). Estado, comprobante, vencimiento, check-in, `addedByHost`, `feeWaived` |
| `Team`, `TeamMember` | Equipos del evento; `queueOrder` define la cola de banca |
| `Match`, `MatchPlayer` | Partido, reloj (`runningSince` + `elapsedMs`), marcador y alineación jugada |
| `MvpVote`, `LevelFeedback` | Votaciones post-evento, únicas por votante |

El esquema se crea con `synchronize` de TypeORM (ver limitaciones).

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
| Fútbol (sección 6 de la spec) | **No implementado**; solo cupos, pagos y check-in. El catálogo está en `domain/sports.ts` (`engineEnabled`) |

Con 2 equipos no hay "banca de equipos": se sigue jugando entre ellos. Un empate al acabar el tiempo obliga a desempatar antes de finalizar.

## Tiempo real

- El cliente se conecta por Socket.IO al origen de la API, envía `join` con el id del evento y recibe `event:update` (`type`: `match`, `reservations`, `teams` o `event`) cuando algo cambia.
- Al recibirlo, las pantallas vuelven a pedir los datos por REST. Hay un refresco de respaldo cada 15 s por si el socket se corta.
- Las salas viven **en memoria del proceso** (ver limitaciones).

## Archivos subidos

Comprobantes (máx. 5 MB) y logos (máx. 1 MB) se guardan en el volumen `uploads` del contenedor de la API. Solo JPG, PNG o WEBP: se valida el **contenido real** del archivo (primeros bytes), no solo el tipo que declara el navegador; se rechaza SVG. La API nunca devuelve la ruta en disco. Los comprobantes solo los ven su dueño y los hosts del organizador del evento.

## Seguridad y privacidad

- Contraseñas con bcrypt (costo 10); sesión con JWT de 7 días.
- `ValidationPipe` con `whitelist` y `forbidNonWhitelisted`: campos no declarados se rechazan (por ejemplo, no se puede enviar `role` al registrarse).
- El rol de administrador se lee de la base de datos en cada petición protegida, no del token.
- CORS restringido por variable de entorno (`CORS_ORIGINS`).
- El administrador se crea al arrancar con `ADMIN_EMAIL`/`ADMIN_PASSWORD`, y ese email no se puede registrar.
- El nombre real y el email solo los ven el propio usuario, los hosts (nombre) y el admin. Los demás jugadores ven el alias.

## Front

- Todas las páginas son componentes de cliente; el token se guarda en `localStorage` y el contexto de autenticación (`lib/auth.tsx`) carga también los organizadores del usuario para mostrar u ocultar acciones.
- **Diseño mixto**: público cálido (crema, botones tipo pastilla, Nunito) y tema oscuro "cancha" para la mesa de control y el panel del host (Barlow Condensed para el marcador). Los tokens están en `app/globals.css`. `components/ThemeShell.tsx` activa el tema oscuro por ruta reasignando la paleta neutra, de modo que los componentes no necesitan variantes.
- Contraste: texto/enlaces de marca con `brand-700` sobre papel; botones rellenos con texto oscuro (naranja) o `snow` blanco fijo (rojo), incluso en modo oscuro.
- Fuentes locales con `@fontsource` (el build no depende de Google).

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
| Notificaciones | No hay correo, push ni WhatsApp. Los cambios de estado (rechazo, promoción desde la lista de espera, cancelación) solo se ven dentro de la app |
| Pagos | Los pagos son externos (Yape/Plin/transferencia) y no hay registro de devoluciones |
| Fútbol/otros deportes | Solo convocatoria, cupos, pagos y check-in. Las posiciones del perfil son de básquetbol |
| Invitados | Solo se puede agregar a usuarios con cuenta |
| Pruebas | No hay suite de pruebas automatizadas en el repositorio. Las verificaciones durante el desarrollo fueron manuales y con scripts temporales |
| Accesibilidad | Se cuidó (etiquetas, foco, roles, contraste), pero no hay una auditoría con tecnologías de apoyo ni revisión experta |
