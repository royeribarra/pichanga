# Pichanga 🏀

App para organizar pichangas de básquetbol (y, más adelante, otros deportes): convocatoria con cupos y lista de espera, pagos con comprobante, check-in, equipos balanceados, mesa de control en vivo con tiempo real, estadísticas y votación post-evento. Implementa la especificación `reglas_de_negocio_pichanga_b_squetbol_mvp.md`.

Monorepo con dos aplicaciones independientes:

| Carpeta | Qué es |
|---|---|
| `apps/api` | API: NestJS + TypeORM + PostgreSQL + Socket.IO |
| `apps/web` | Front: Next.js (App Router) + Tailwind CSS |
| `infra/` | Terraform (EC2), `deploy.sh`, `backup.sh` |
| `scripts/seed.mjs` | Datos de prueba (solo local) |
| `docs/` | Documentación detallada |

## Documentación

| Documento | Contenido |
|---|---|
| [`docs/arquitectura.md`](docs/arquitectura.md) | Stack, modelo de datos, máquinas de estado, dónde vive cada regla, seguridad, **limitaciones conocidas** |
| [`docs/api.md`](docs/api.md) | Todos los endpoints, permisos y tiempo real |
| [`docs/despliegue-aws.md`](docs/despliegue-aws.md) | Guía paso a paso de AWS, qué está verificado, decisión pendiente de Next.js en Amplify, operación y checklist |
| [`docs/monorepo.md`](docs/monorepo.md) | Qué es un monorepo, cómo lo usamos y ejercicios para profundizar |

## Qué hace la app

- **Eventos y deportes**: cada pichanga elige deporte (básquetbol, fútbol, otro), lugar (nombre legible + enlace a Maps), cupos, cuota, medios de pago y ventana de pago. Solo básquetbol tiene la dinámica de juego; fútbol y otros gestionan convocatoria, cupos, pagos y check-in.
- **Organizadores** (p. ej. Proplay, Chifafest): marcas con logo, equipo de hosts y sus propias pichangas. Los crea el **administrador**, a partir de una solicitud del usuario o directamente. Pueden desactivarse.
- **Una cuenta, varios roles**: ser organizador es una pertenencia, no un tipo de cuenta; el mismo usuario puede organizar y jugar. El admin conviene que use una cuenta aparte.
- **Reservas**: `PENDIENTE_PAGO` → comprobante → el host confirma o rechaza. Los pagos vencidos se liberan solos y la lista de espera avanza. El host también puede sumar jugadores directamente, con o sin cuota.
- **Equipos y partidos**: reparto balanceado (diferencia de medias ≤ 0,4), regla del 6.º hombre, "rey de la pista" (2 victorias seguidas = sale), mesa de control con cronómetro, marcador y confirmación de fin, y tiempo real para todos los asistentes.
- **Cancelaciones**: cancelar y **reabrir** la pichanga; anular y **reanudar** un partido. Siempre con confirmación que explica las consecuencias.
- **Transmisión**: botón "Ver en vivo" hacia el enlace de TikTok del evento (o el de la plataforma).
- **Perfil y alias**: todo jugador tiene un alias único; el nombre real solo lo ve el organizador.
- **Paneles**: "Mis pichangas" (organizadores) y administración (solicitudes, organizadores, jugadores).
- **Diseño mixto**: público cálido y tema oscuro "cancha" para la mesa de control y el panel del host.

## Desarrollo local

Requisitos: Node 24 (con el que se desarrolló y se construyen las imágenes) y Docker.

```bash
cp .env.example .env            # ajusta DB_PASSWORD, JWT_SECRET, ADMIN_EMAIL y ADMIN_PASSWORD
docker compose up -d --build    # API + base de datos en http://localhost:3001 (API_HOST_PORT para cambiar el puerto)

cd apps/web
cp .env.example .env.local      # NEXT_PUBLIC_API_URL apuntando a la API (mismo puerto)
npm install
npm run dev                     # http://localhost:3000
```

`CORS_ORIGINS` de la API debe incluir el origen del front (por defecto `http://localhost:3000`).

### Datos de prueba

```bash
API_URL=http://localhost:3001 node scripts/seed.mjs
```

Crea el escenario completo y es **idempotente**. Se niega a correr contra una API que no sea local (salvo `SEED_ALLOW_REMOTE=1`). Para empezar de cero: `docker compose down -v`. Requiere que la API tenga el admin configurado (el seed usa `admin@pichanga.test` / `Pichanga123!` por defecto, o `ADMIN_EMAIL` / `ADMIN_PASSWORD` del entorno).

**Todas las cuentas del seed usan la contraseña `Pichanga123!`** (solo local).

| Cuenta | Para ver |
|---|---|
| `admin@pichanga.test` | `/admin`: solicitudes, organizadores (desactivar/reactivar), jugadores |
| `host.proplay@pichanga.test` | Organizador Proplay: eventos 1 a 3 (básquet), mesa de control, "Mis pichangas" |
| `host.chifafest@pichanga.test` | Organizador Chifafest: fútbol y básquet lleno |
| `jugador01@…` a `jugador17@pichanga.test` | Vista de jugador |

Eventos del seed:

1. **Parque Kennedy (mañana 7pm)**: jugadores 01–10 confirmados, 11–13 con comprobante por validar, 14–16 pendientes de pago, 17 en lista de espera.
2. **EN VIVO**: 3 equipos (6/6/5), 3 partidos jugados y un cuarto a medias; trae enlace de transmisión.
3. **FINALIZADA**: estadísticas y votación de MVP/nivel abierta.
4. **Chifafest fútbol**: rechazado, cancelado, pendiente y jugadores agregados por el organizador (uno sin cuota).
5. **Chifafest básquet lleno**: lista de espera y promoción por cancelación.
6. **Chifafest cancelada por lluvia**: banner de cancelación.
7. Una solicitud pendiente de organizador ("Hoops Lima") para probar la aprobación del admin.

## Calidad de código

- **TypeScript estricto** en API y front: `strict` más `noUncheckedIndexedAccess`, `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUnusedLocals` y `noUnusedParameters`. Excepción: `strictPropertyInitialization: false` en la API (entidades y DTO con decoradores).
- Comprobación: `npx tsc --noEmit` en cada app, y `npm run build`.
- **No hay pruebas automatizadas todavía.** Es el siguiente paso recomendado (empezando por `domain/team-balancer.ts` y `domain/rotation.ts`, que son funciones puras).

## Despliegue

EC2 con 2 contenedores (API + PostgreSQL) y Amplify para el front. **Lee [`docs/despliegue-aws.md`](docs/despliegue-aws.md) antes de desplegar**: incluye el orden de los pasos, las variables, qué se ha verificado y qué no, y una decisión pendiente sobre la versión de Next.js en Amplify.
