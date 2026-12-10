# Pichanga 🏀

App para organizar pichangas deportivas (básquetbol, fútbol y más): convocatoria con cupos y lista de espera, pagos con comprobante, check-in, equipos balanceados, mesa de control en vivo con tiempo real, estadísticas y votación post-evento. Parte de la especificación `reglas_de_negocio_pichanga_b_squetbol_mvp.md` (qué se mantuvo, cambió o falta: `docs/reglas-de-negocio.md`). Web instalable (PWA) con notificaciones push e inicio de sesión con Google.

Monorepo con dos aplicaciones independientes:

| Carpeta | Qué es |
|---|---|
| `apps/api` | API: NestJS + TypeORM + PostgreSQL + Socket.IO |
| `apps/web` | Front: Next.js (App Router) + Tailwind CSS |
| `infra/` | Terraform (EC2), `deploy.sh`, `backup.sh` y `datos-personales/` (scripts para solicitudes de datos personales) |
| `scripts/seed.mjs` | Datos de prueba (local; para producción y cómo borrarlos, ver `docs/despliegue-aws.md`, paso 5) |
| `docs/` | Documentación detallada |

## Documentación

| Documento | Contenido |
|---|---|
| [`docs/reglas-de-negocio.md`](docs/reglas-de-negocio.md) | **Todas las reglas vigentes**, qué se mantuvo, modificó, agregó o quedó pendiente respecto a la especificación original, roles y privacidad |
| [`docs/arquitectura.md`](docs/arquitectura.md) | Stack, modelo de datos, máquinas de estado, dónde vive cada regla, seguridad, **limitaciones conocidas** |
| [`docs/api.md`](docs/api.md) | Todos los endpoints, permisos y tiempo real |
| [`docs/despliegue-aws.md`](docs/despliegue-aws.md) | Guía paso a paso de AWS, qué está verificado, decisión pendiente de Next.js en Amplify, operación y checklist |
| [`docs/cumplimiento-datos-personales.md`](docs/cumplimiento-datos-personales.md) | Ley 29733 y DS 016-2024-JUS: qué hace el código, tareas legales pendientes y cómo atender solicitudes ARCO |
| [`docs/monorepo.md`](docs/monorepo.md) | Qué es un monorepo, cómo lo usamos y ejercicios para profundizar |

## Qué hace la app

- **Eventos y deportes**: cada pichanga elige deporte (básquetbol, fútbol, otro), lugar (nombre legible + enlace a Maps), horario (se muestra inicio – fin), cupos, cuota, medios de pago (obligatorios) y ventana de pago. Solo básquetbol tiene la dinámica de juego; fútbol y otros gestionan convocatoria, cupos y pagos. Cada deporte tiene su color (fútbol verde, básquet naranja, otro azul).
- **Organizadores** (p. ej. Proplay, Chifafest): marcas con logo, equipo de hosts y sus propias pichangas. Los crea el **administrador**, a partir de una solicitud del usuario o directamente. Pueden desactivarse.
- **Una cuenta, varios roles**: ser organizador es una pertenencia, no un tipo de cuenta; el mismo usuario puede organizar y jugar. El admin conviene que use una cuenta aparte.
- **Fútbol con lista del organizador**: el organizador escribe los nombres de quienes no tienen cuenta y marca con una moneda a quien ya le pagó. Además, **los jugadores con cuenta pueden apuntarse solos y subir su Yape**: el organizador lo confirma y entran a la lista con la moneda. La lista es **pública**: cualquiera la ve sin iniciar sesión, con suplentes si se pasa el cupo. Puede programar varios horarios a la vez (p. ej. 21:00 y 22:00 todos los días) y partir de la lista de otro horario.
- **Reservas**: `PENDIENTE_PAGO` → comprobante → el host confirma o rechaza. Los pagos vencidos se liberan solos y la lista de espera avanza. El host también puede sumar jugadores directamente, con o sin cuota.
- **Comprobantes por revisar**: el organizador ve en una sola página los comprobantes pendientes de todas sus pichangas, con la captura y Confirmar/Rechazar. La cabecera muestra 🧾 con el número.
- **Mis partidos**: cada jugador ve sus pichangas próximas y jugadas con el estado de su inscripción. En la portada, las tarjetas donde estás inscrito llevan un marco del color del estado.
- **Equipos y partidos**: reparto balanceado (diferencia de medias ≤ 0,4), regla del 6.º hombre, "rey de la pista" (2 victorias seguidas = sale), mesa de control con cronómetro, marcador y confirmación de fin, y tiempo real para todos los asistentes.
- **Cancelaciones**: cancelar y **reabrir** la pichanga; anular y **reanudar** un partido. Siempre con confirmación que explica las consecuencias.
- **Transmisión**: botón "Ver en vivo" hacia el enlace de TikTok del evento (o el de la plataforma).
- **Cuentas**: registro con correo y contraseña o con **"Continuar con Google"** (si el correo ya existía, se vincula). Todo jugador tiene un alias único; el nombre real solo lo ve el organizador. Cerrar sesión lleva a la portada y borra la sesión del navegador.
- **Notificaciones push** (opcionales, por dispositivo, se activan en el perfil): pago validado o rechazado, cupo liberado, reserva vencida, pichanga cancelada y, para organizadores, comprobante nuevo. En iPhone requieren instalar la web en la pantalla de inicio.
- **Contacto**: el jugador puede dejar un celular opcional (lo ve solo el organizador de los eventos donde tiene una reserva viva, con atajos a WhatsApp y llamada), y cada organizador puede publicar un número de contacto que ven los usuarios con sesión en sus eventos.
- **Deportes y posición por deporte**: al registrarte eliges uno o varios (básquetbol, fútbol, otro) y, para cada uno, una **posición opcional** (tabla pivot jugador-deporte). El nivel solo se pide a quien juega básquetbol. Puedes cambiarlo en tu perfil, y si tienes un solo deporte la portada abre filtrada por él (puedes elegir "Todos").
- **Portada**: "Próximas" y "Pasadas" a la vista y un panel de filtros plegado (deporte, organizador y fechas, con atajos Hoy, Mañana, Este finde y Próximos 7 días). 10 por página. Los filtros quedan en la URL, así se conservan al volver de una pichanga (que además tiene un enlace "← volver" a la lista de origen).
- **Paneles**: "Mis pichangas" (organizadores) y administración: solicitudes, organizadores y jugadores, con **suspender, reactivar y eliminar** cuentas. Hay un **único administrador**: la cuenta de `ADMIN_EMAIL`.
- **Privacidad**: política en `/privacidad` (v1.2), consentimiento obligatorio al registrarse y scripts para atender solicitudes ARCO (`docs/cumplimiento-datos-personales.md`).
- **Diseño mixto**: público cálido y tema oscuro "cancha" para la mesa de control y el panel del host.

## Desarrollo local

Requisitos: Node 24 (con el que se desarrolló y se construyen las imágenes) y Docker.

```bash
cp .env.example .env            # ajusta DB_PASSWORD, JWT_SECRET, ADMIN_EMAIL y ADMIN_PASSWORD
docker compose up -d --build    # API + base de datos en http://localhost:3001 (API_HOST_PORT para cambiar el puerto)

cd apps/web
cp .env.example .env.local      # NEXT_PUBLIC_API_URL apuntando a la API (mismo puerto). Es también la lista de variables de Amplify
npm install
npm run dev                     # http://localhost:3000
```

`CORS_ORIGINS` de la API debe incluir el origen del front (por defecto `http://localhost:3000`).

Opcionales (sin ellas la app funciona y esas funciones quedan apagadas):

- **Google**: `GOOGLE_CLIENT_ID` en el `.env` de la raíz y `NEXT_PUBLIC_GOOGLE_CLIENT_ID` (mismo valor) en `apps/web/.env.local`. El origen local (`http://localhost:3001` o el que uses) debe estar autorizado en Google Cloud. Ver `docs/despliegue-aws.md`, "Inicio de sesión con Google".
- **Notificaciones push**: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT` en el `.env` de la raíz (`cd apps/api && npx web-push generate-vapid-keys`). Las notificaciones solo se pueden probar en un navegador con ventana (Chrome sin ventana no se suscribe).
- **Datos legales** de la política de privacidad: `NEXT_PUBLIC_LEGAL_*` y `NEXT_PUBLIC_PRIVACY_EMAIL` en `apps/web/.env.local`.

Después de cambiar el `.env` de la raíz: `docker compose up -d api`. Después de cambiar `.env.local`: reinicia `npm run dev`.

### Datos de prueba

```bash
API_URL=http://localhost:3001 node scripts/seed.mjs
```

Crea el escenario completo y es **idempotente**. Se niega a correr contra una API que no sea local (salvo `SEED_ALLOW_REMOTE=1`). Para empezar de cero: `docker compose down -v`. Necesita entrar como el admin: pásale `ADMIN_EMAIL` y la contraseña de esa cuenta, por ejemplo `ADMIN_EMAIL=royeribarrao@gmail.com ADMIN_PASSWORD='<tu contraseña>' API_URL=http://localhost:3011 node scripts/seed.mjs` (por omisión usa `admin@pichanga.test` / `Pichanga123!`, que solo sirve en una base nueva con ese `ADMIN_EMAIL`).

**Todas las cuentas del seed usan la contraseña `Pichanga123!`** (solo local).

| Cuenta | Para ver |
|---|---|
| El de `ADMIN_EMAIL` (`royeribarrao@gmail.com`) | `/admin`: solicitudes, organizadores (desactivar/reactivar), jugadores (suspender/eliminar). Es el único admin |
| `host.proplay@pichanga.test` | Organizador Proplay: eventos 1 a 3 (básquet), mesa de control, "Mis pichangas" |
| `host.chifafest@pichanga.test` | Organizador Chifafest: fútbol y básquet lleno |
| `jugador01@…` a `jugador17@pichanga.test` | Vista de jugador. `jugador16` y `jugador17` solo juegan fútbol (su portada abre filtrada por Fútbol); cada tercero también juega fútbol; el resto, básquetbol |

Eventos del seed:

1. **Pichanga Parque Kennedy 7pm** (al día siguiente de correr el seed): jugadores 01–10 confirmados, 11–13 con comprobante por validar, 14–16 pendientes de pago, 17 en lista de espera.
2. **EN VIVO**: 3 equipos (6/6/5), 3 partidos jugados y un cuarto a medias; trae enlace de transmisión.
3. **FINALIZADA**: estadísticas y votación de MVP/nivel abierta.
4. **Chifafest fútbol con cuentas**: rechazado, cancelado, pendiente y jugadores agregados por el organizador (uno sin cuota).
   **Chifafest "Fútbol 7 de la noche"**: 6 horarios (21:00 y 22:00, 3 días) con lista del organizador, sin cuentas: nombres, moneda de quien pagó y suplentes.
5. **Chifafest básquet lleno**: lista de espera y promoción por cancelación.
6. **Chifafest cancelada por lluvia**: banner de cancelación.
7. **Agenda de 2 semanas** (unas 24 pichangas, para ver la paginación de la portada): "Fulbito de la tarde" (fútbol, diario 18:00), "Básquet nocturno Proplay" (lun/mié/vie 20:00) y "Vóley mixto de playa" (otro, sáb/dom 10:00). Cada vez que corres el seed agrega los días que falten.
8. Una solicitud pendiente de organizador ("Hoops Lima") para probar la aprobación del admin.

## Calidad de código

- **TypeScript estricto** en API y front: `strict` más `noUncheckedIndexedAccess`, `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUnusedLocals` y `noUnusedParameters`. Excepción: `strictPropertyInitialization: false` en la API (entidades y DTO con decoradores).
- Comprobación: `npx tsc --noEmit` en cada app, y `npm run build`.
- **No hay pruebas automatizadas todavía.** Es el siguiente paso recomendado (empezando por `domain/team-balancer.ts` y `domain/rotation.ts`, que son funciones puras).

## Despliegue

EC2 con 2 contenedores (API + PostgreSQL) y Amplify para el front. **Lee [`docs/despliegue-aws.md`](docs/despliegue-aws.md) antes de desplegar**: incluye el orden de los pasos, las variables, qué se ha verificado y qué no, y una decisión pendiente sobre la versión de Next.js en Amplify.
