# Reglas de negocio vigentes

Este documento describe **lo que hace la aplicación hoy**. Parte de la especificación original (`reglas_de_negocio_pichanga_b_squetbol_mvp.md`, un MVP de básquetbol) y deja explícito qué se mantuvo, qué se modificó, qué se agregó y qué quedó pendiente. Si el código y este documento difieren, manda el código: avísalo para corregir el documento.

Leyenda de estado respecto a la especificación original:

| Marca | Significado |
|---|---|
| **IGUAL** | Se implementó como dice la especificación |
| **MODIFICADA** | Se implementó distinto a la especificación (se explica cómo y por qué) |
| **NUEVA** | No existía en la especificación |
| **PENDIENTE** | Está en la especificación y no se implementó |

## 1. Resumen de cambios respecto a la especificación

| Tema | Estado | Resumen |
|---|---|---|
| Deporte | **MODIFICADA** | Ya no es solo básquetbol: cada evento elige Básquetbol, Fútbol u Otro. Solo básquetbol tiene la dinámica de juego |
| Quién organiza | **NUEVA** | Aparecen los **organizadores** (marcas como Proplay o Chifafest), un **administrador** que los aprueba y los **hosts** de cada uno |
| Jugadores | **MODIFICADA** | Alias público único; nombre real visible solo para el organizador. Los deportes y la posición dejan de ser un campo del usuario y pasan a una tabla pivot (sección 3) |
| Reparto de equipos | **MODIFICADA** | El "snake draft" se reemplazó por un reparto voraz con mejora por intercambios (sección 6) |
| Listas de participantes | **NUEVA** | En fútbol y otros deportes sin dinámica el organizador arma la lista a mano (jugadores sin cuenta), con marca de pago y suplentes. La lista es pública |
| Horarios repetidos | **NUEVA** | Se pueden programar varios horarios de varios días a la vez |
| Búsqueda en la portada | **NUEVA** | Próximas o pasadas, deporte, organizador y rango de fechas (con atajos Hoy, Mañana, Este finde y Próximos 7 días), 10 por página. Los filtros quedan en la URL, así se conservan al volver de una pichanga y se pueden compartir |
| Mis partidos | **NUEVA** | Cada jugador ve las pichangas en las que está o estuvo inscrito (próximas y jugadas, 10 por página) con el estado de su inscripción, si pagó y si lo anotó el organizador. En la cabecera junto a "Perfil" |
| Comprobantes por revisar | **NUEVA** | El organizador ve en una sola página (`/events/review`) los comprobantes pendientes de todas sus pichangas, con la captura y los botones Confirmar/Rechazar. Si tiene pendientes, la cabecera muestra 🧾 con el número (se actualiza al navegar, cada minuto y al volver a la pestaña), el menú tiene "Comprobantes por revisar" y "Mis pichangas" muestra un aviso. La notificación push de comprobante nuevo abre esa página |
| Próxima o pasada | **MODIFICADA** | Manda el **horario** (inicio + duración): una pichanga abierta o cancelada es próxima hasta su hora de fin; una en curso, hasta 12 h después de empezar; una finalizada siempre es pasada. Las tarjetas muestran el horario completo ("7:00 p. m. – 9:00 p. m.") y, si el horario ya pasó pero nadie la cerró, la insignia dice **TERMINÓ** en vez de ABIERTO o EN VIVO (el estado real no cambia) |
| Cancelación | **NUEVA** | Se puede cancelar y reabrir una pichanga, y anular y reanudar un partido |
| Rotación "rey de la pista" | **IGUAL** (con detalles) | Ver sección 7 |
| Contacto | **NUEVA** | El jugador puede dejar un celular opcional (lo ve el organizador de los eventos donde se inscribe) y cada organizador puede publicar un número de contacto que ven los usuarios con sesión (sección 3.3 y 4) |
| Notificaciones | **NUEVA** (push) | Avisos push opcionales por dispositivo: rechazo y validación del comprobante, cupo liberado, reserva vencida, pichanga cancelada, alta por el host y comprobante por revisar (sección 9.1). Sin correo ni WhatsApp |
| Fútbol (sección 6 de la especificación) | **PENDIENTE** (parcial) | No hay dinámica de fútbol; sí hay convocatoria, listas y posiciones de fútbol |

## 2. Roles y permisos

Ser **organizador no es un tipo de cuenta**: es pertenecer a un organizador. La misma cuenta puede organizar y jugar. Se recomienda que el administrador use una cuenta aparte.

| Acción | Visitante | Jugador | Host del organizador | Dueño | Admin |
|---|:-:|:-:|:-:|:-:|:-:|
| Ver eventos, listas públicas, resultados y estadísticas | sí | sí | sí | sí | sí |
| Registrarse e iniciar sesión (correo o Google) | sí | | | | |
| Ver el número de contacto del organizador de un evento | | sí | sí | sí | sí |
| Ver el celular de los jugadores con reserva viva en un evento | | | sí (de su organizador) | sí | sí |
| Inscribirse en una pichanga y subir comprobante (también en listas del organizador) | | sí | sí | sí | |
| Ver "Mis partidos" (pichangas en las que estoy o estuve inscrito) | | sí | sí | sí | sí |
| Solicitar ser organizador | | sí | sí | sí | |
| Crear pichangas y horarios repetidos | | | sí | sí | |
| Validar comprobantes (en la pichanga o en "Comprobantes por revisar"), check-in, equipos, mesa de control | | | sí | sí | |
| Armar la lista de un evento (hostManaged), 🪙, suplentes | | | sí | sí | |
| Cancelar/reabrir una pichanga; anular/reanudar un partido | | | sí | sí | |
| Cambiar logo del organizador | | | | sí | sí |
| Agregar hosts | | | | sí | sí |
| Crear, aprobar o rechazar organizadores; desactivar/reactivar | | | | | sí |
| Ver lista de jugadores con correos | | | | | sí |
| Suspender, reactivar y eliminar (anonimizar) cuentas | | | | | sí |

- El permiso de un host se limita a **los eventos de su organizador**. El host de Proplay no puede gestionar eventos de Chifafest.
- El rol de administrador se lee de la base de datos en cada petición; no viaja en el token.
- Hay **un solo administrador**: la cuenta de `ADMIN_EMAIL` (hoy `royeribarrao@gmail.com`). La API la crea al arrancar con `ADMIN_PASSWORD` si no existe, o le da el rol si ya existe (y la reactiva si estaba suspendida). Cualquier otra cuenta con rol de administrador vuelve a ser usuario común al arrancar. Ese correo no se puede registrar de nuevo; puede entrar con su contraseña o con Google.

## 3. Jugadores, deportes y posiciones

### 3.1 Cuenta

- **Alias**: obligatorio, único sin distinguir mayúsculas, 3 a 20 caracteres (letras, números, punto, guion y guion bajo). Es lo único que ven los demás jugadores en listas, equipos, marcador y estadísticas.
- **Nombre real**: lo ven el propio usuario y los hosts del organizador del evento (en la lista de reservas). **Correo**: lo ven el propio usuario, el equipo del organizador (lista de miembros) y el admin.
- **Contraseña**: 8 a 72 caracteres. No hay cambio ni recuperación de contraseña todavía.
- **Celular** (opcional): se pide al registrarse y se edita o borra en el perfil. Se guarda en **formato internacional**: un celular peruano de 9 dígitos que empieza con 9 recibe `+51` (`987 654 321` y `987-654-321` pasan a `+51987654321`); de otro país se escribe con su código (`+54…`, o `00…`). Un número inválido se rechaza. Es privado (ver sección 3.3).
- **Nivel** (1.0 a 5.0): se autoevalúa al registrarse **solo si juega básquetbol**; después lo ajusta la comunidad (sección 8). No es editable por el usuario. Hoy es un único nivel por cuenta, que corresponde a básquetbol.

### 3.2 Deportes que juega y posición (tabla pivot `user_sports`) — MODIFICADA

- Cada jugador elige **uno o más deportes** al registrarse y puede cambiarlos en su perfil (siempre queda al menos uno; el administrador, que no juega, puede no tener ninguno).
- Hay **una fila por jugador y deporte** con la **posición opcional** en ese deporte. La posición válida depende del deporte:

  | Deporte | Posiciones válidas |
  |---|---|
  | Básquetbol | PG (base), SG (escolta), SF (alero), PF (ala-pívot), C (pívot) |
  | Fútbol | GK (arquero), DF (defensa), MF (mediocampista), FW (delantero) |
  | Otro | ninguna |

- Una posición que no existe en ese deporte se rechaza (`GK` en básquetbol, `PG` en fútbol o cualquiera en "Otro").
- **Por qué una tabla pivot**: la posición pertenece a la pareja jugador-deporte, no al jugador. Un mismo jugador puede ser Base en básquetbol y Arquero en fútbol. Agregar un deporte nuevo es agregar valores al catálogo, sin cambiar la tabla de usuarios.
- Al actualizar el perfil, **la lista enviada es el estado deseado**: los deportes que no estén se quitan y la posición no enviada se borra.
- **La posición no es obligatoria en ningún deporte.** En el reparto de equipos de básquetbol, quien no la definió se trata como alero (no cuenta como jugador interior).
- Los deportes del usuario se usan para: pedir posición/nivel solo a quien juega básquetbol, y para que la portada abra filtrada si solo tiene un deporte.

### 3.2.1 Registro e inicio de sesión con Google — NUEVA

- Dos formas de entrar: **"Continuar con Google"** (opción principal, arriba) o correo y contraseña.
- Con Google, el nombre y el correo vienen de la cuenta de Google y solo se acepta un correo **verificado por Google**. Al registrarse solo se pide alias (con una sugerencia a partir del nombre), deportes, nivel si juega básquetbol y aceptar la política. El celular se agrega después en el perfil.
- Si ya existe una cuenta con ese correo, **se vincula** a Google y la persona sigue pudiendo entrar con su contraseña. Una cuenta solo se vincula a una cuenta de Google.
- Las cuentas creadas con Google **no tienen contraseña**. No hay forma de crearla hoy (no existe recuperación de contraseña).
- Si el servidor no tiene configurado Google, el botón no aparece.

### 3.3 Quién ve el celular del jugador — NUEVA

Es un dato personal, así que se limita a quien lo necesita para contactar al jugador:

- **El propio usuario**, en su perfil.
- **Los hosts del organizador del evento**, en la lista de reservas de **ese** evento, y solo de quien tiene una **reserva viva** (pendiente de pago, con comprobante enviado, confirmada o en lista de espera). Cuando el jugador cancela, vence o es rechazado, el celular deja de mostrarse en ese evento. Con él pueden escribirle por WhatsApp o llamarle.
- **El administrador**, en la lista de jugadores.
- **Nunca**: lista pública de participantes, equipos, marcador en vivo, búsqueda de jugadores, listados de eventos, ni otros jugadores.
- Los participantes anotados solo por nombre (listas del organizador) **no tienen celular**: la app no lo pide ni lo guarda.

### 3.4 Consentimiento de privacidad — NUEVA
- Para registrarse hay que aceptar la política de privacidad (`/privacidad`). La API rechaza el registro sin `acceptPrivacy: true` y guarda fecha y versión aceptadas.
- Edad mínima 14 años; de 14 a 17 con autorización de padre, madre o tutor.
- Las solicitudes ARCO se atienden por correo con los scripts de `infra/datos-personales/`. Detalle y tareas legales en `docs/cumplimiento-datos-personales.md`.

## 4. Organizadores y administración — NUEVA

- Un **organizador** es una marca con nombre único (sin distinguir mayúsculas), descripción opcional y logo opcional.
- **Solo el administrador crea organizadores.** Un usuario envía una solicitud (nombre, descripción y la casilla obligatoria "Coordiné con el administrador la creación de este organizador"); el admin la aprueba o la rechaza con un motivo. Al aprobar, el solicitante queda como **dueño**.
  - La casilla es declarativa: lo que protege es que la API exige rol de administrador para crear o aprobar.
  - Máximo 3 solicitudes pendientes por usuario. No se puede pedir un nombre ya existente.
- El **dueño** (o el admin) agrega **hosts** por correo; el usuario debe tener cuenta.
- **Desactivar** un organizador (solo el admin): no puede crear pichangas nuevas y deja de aparecer en el listado público de organizadores. Sus pichangas existentes siguen funcionando, salvo que el admin marque cancelarlas también. Se puede reactivar. Los hosts conservan el acceso a su panel.
- **Logo**: JPG, PNG o WEBP de hasta 1 MB. Se valida el contenido real del archivo (no solo el tipo que declara el navegador) y se rechaza SVG. Sin logo se muestra un avatar con las iniciales.
- **Número de contacto**: el dueño (o el admin) puede publicar un número (WhatsApp o llamadas) para que los jugadores le hagan consultas. Se muestra en cada evento de ese organizador y en su página, con atajos a WhatsApp y llamada. **Solo lo ven los usuarios con sesión**: un visitante ve "Ingresa para ver el contacto", y el número no viaja en las respuestas públicas (listados de eventos ni de organizadores). Es un número que el propio organizador decide publicar; se puede borrar en cualquier momento. Es único por organizador, no por evento.
- Un host que pertenece a un solo organizador crea sus eventos bajo ese organizador sin elegirlo; si pertenece a varios, debe indicar cuál.

### 4.1 Suspender y eliminar cuentas (solo el admin) — NUEVA

En `/admin > Jugadores`. No se puede aplicar al administrador ni a la propia cuenta.

- **Suspender** (reversible, con motivo opcional que solo ve el admin): no puede entrar (ni con contraseña ni con Google) y **sus sesiones abiertas dejan de valer al instante**. Deja de aparecer en la búsqueda de jugadores del host y no se le puede agregar a pichangas. Sus inscripciones y datos no se tocan: si ocupa un cupo, el organizador decide si lo quita. Se puede **reactivar**.
- **Eliminar** (no se puede deshacer): **anonimiza** la cuenta, igual que el derecho de cancelación (ver `docs/cumplimiento-datos-personales.md`). Borra nombre, correo, celular, alias (queda `eliminado_xxxxxxxx`), deportes, vínculo con Google, suscripciones push, membresías de host y los comprobantes de pago (también del disco). Cancela sus inscripciones vivas en pichangas **abiertas** y reparte el cupo a la lista de espera. Los partidos jugados y las pichangas en curso o terminadas se conservan como "Usuario eliminado".
- **No se puede eliminar al dueño de un organizador**: antes hay que pasar el organizador a otro dueño. Hoy no hay pantalla para eso; se hace en la base de datos.

### 4.2 Navegación y sesión — NUEVA

- **Cabecera**: desde pantallas medianas muestra Organizadores, Mis partidos, Perfil, "Crear pichanga" (si organiza) y un menú con el alias (Comprobantes por revisar, Mis pichangas, Admin, Salir). En celular, el logo (solo el ícono), la acción principal y un menú ☰ con todo lo demás. Si hay comprobantes por revisar aparece 🧾 con el número.
- **Volver**: la página de una pichanga tiene arriba "← Mis partidos", "← Mis pichangas", "← Organizador" o "← Pichangas" según desde dónde se llegó, y regresa a la misma pestaña, página y filtros.
- **Cerrar sesión** quita las notificaciones del dispositivo, borra la sesión del navegador y lleva a la portada recargando la página (no queda nada de la cuenta en memoria y "atrás" no vuelve a una página privada).
- **Página de una pichanga**, de arriba abajo: datos del evento, "Mi cupo" (para jugadores, o el host si está inscrito), lista de participantes, contacto del organizador y, en listas del organizador abiertas, cómo apuntarse.

## 5. Eventos y convocatoria

### 5.1 Datos de un evento (especificación 1.1) — MODIFICADA

| Dato | Regla |
|---|---|
| Deporte | Básquetbol, Fútbol u Otro |
| Fecha y hora | Debe ser futura al crear. Se guarda en UTC y se muestra en la hora local del navegador |
| Duración | 15 a 480 minutos |
| Lugar | **Nuevo:** nombre legible obligatorio (3 a 120 caracteres) más enlace de Google Maps. El nombre se ve en el listado sin entrar al evento |
| Cupo | **Básquetbol:** base y máximo entre 10 y 20 (la especificación decía base 15 y extendido hasta 20). **Fútbol y otros:** de 2 a 60. El máximo no puede ser menor que el base |
| Cuota y medios de pago | La cuota es obligatoria (puede ser 0). Los medios de pago son **obligatorios en todos los eventos**, también en las listas del organizador (los jugadores con cuenta pueden apuntarse y pagar) |
| Ventana de pago | 1 a 1440 minutos (por defecto 15). Aplica a quien se apunta solo (también en listas del organizador) |
| Desempate | Muerte súbita o tiros libres. **Es solo informativo**: la app no automatiza el desempate (ver 7.2) |
| Transmisión | **Nuevo:** enlace https opcional. Con el evento en curso aparece "Ver en vivo"; sin enlace propio se usa el TikTok de la plataforma |

### 5.2 Estados del evento

`ABIERTO` → `EN_CURSO` → `FINALIZADO`, y `CANCELADO` desde abierto o en curso.

- Generar equipos pasa el evento a `EN_CURSO`. El host también puede cambiar el estado a mano entre abierto, en curso y finalizado (la app no valida el orden).
- **Los eventos no se finalizan solos.** En los listados, un evento abierto cuya hora de fin (inicio + duración) ya pasó se considera terminado y se muestra como **TERMINÓ**. Las tarjetas y el detalle muestran el horario completo ("7:00 p. m. – 9:00 p. m.").
- Finalizar un evento abre la votación de MVP y de nivel (sección 8).

### 5.3 Listado público — NUEVA

El listado por defecto muestra lo **próximo**: abiertos o cancelados cuya hora de fin aún no llega y en curso de las últimas 12 horas. Los finalizados siempre son pasados. La pestaña "Pasadas" muestra el resto, lo más reciente primero.

- **"Próximas" y "Pasadas" quedan a la vista**; el resto de filtros está en un panel **"Filtros"** plegado. Con filtros activos el botón muestra cuántos hay, al lado un resumen ("Fútbol · 10 dic.") y "Limpiar filtros".
- **Filtros**: deporte, organizador y fechas "Desde"/"Hasta" (días de Lima, ambos incluidos). En "Próximas" hay atajos **Hoy, Mañana, Este finde y Próximos 7 días** y no se pueden elegir días pasados; en "Pasadas", no se pueden elegir días futuros. Cambiar entre Próximas y Pasadas limpia las fechas.
- **10 por página**, con el total en el título. Cualquier cambio de filtro vuelve a la página 1.
- Los filtros y la página quedan en la URL: se conservan al volver de una pichanga y se pueden compartir.
- Si el usuario juega un solo deporte, la portada abre filtrada por él.
- Con sesión, las tarjetas de pichangas donde estoy inscrito muestran "Tu inscripción: …" y un **marco del color del estado** (verde confirmado, naranja pendiente de pago o esperando confirmación, azul en espera o suplente; sin marco si se canceló, venció o fue rechazada).

### 5.4 Horarios que se repiten — NUEVA

El host define horas de inicio (hasta 6, en **hora de Lima**, UTC-5 fijo), días de la semana y cuántos días programar (7 o 14), y la app crea todos los eventos de una vez.

- No crea horarios pasados ni duplica los existentes (mismo organizador, título y hora). Repetir la operación es seguro.
- Máximo 100 eventos por operación.
- Todos los eventos de la serie comparten lugar, cupo, cuota y modo de lista.

### 5.5 Reservas con inscripción de jugadores (especificación 1.2) — MODIFICADA

Aplica a todos los eventos donde el jugador se apunta solo: básquetbol, fútbol y otros sin lista del organizador, y también a quienes se apuntan solos en una lista del organizador (sección 5.6).

1. **Unirme**: el jugador queda `PENDIENTE_PAGO` con una ventana para subir el comprobante, o `LISTA_ESPERA` si el cupo máximo está lleno. Ocupan cupo los estados `PENDIENTE_PAGO`, `COMPROBANTE_ENVIADO` y `CONFIRMADO`.
2. **Comprobante**: imagen JPG, PNG o WEBP de hasta 5 MB. Al subirlo pasa a `COMPROBANTE_ENVIADO` (**estado nuevo**; la especificación no lo distinguía) y deja de correr el vencimiento.
3. **Vencimiento**: un proceso cada 30 segundos pasa a `CANCELADO_EXPIRADO` a quien sigue en `PENDIENTE_PAGO` con la ventana vencida, y sube al primero de la lista de espera. Un comprobante enviado **no vence**: queda esperando al host.
4. **Validación del host**: confirma (`CONFIRMADO`) o rechaza (`RECHAZADO`, libera el cupo). Quien fue rechazado **no puede volver a inscribirse solo**: debe contactar al host.
5. **Lista de espera**: se atiende por orden de llegada. Al liberarse un cupo (cancelación, vencimiento o rechazo), el primero pasa a `PENDIENTE_PAGO` con una ventana de pago nueva.
6. **Cancelar**: el jugador puede cancelar su reserva activa (o su lugar en la lista de espera) y libera el cupo. Quien cancela o vence puede volver a inscribirse y **pasa al final de la cola**.
7. **Inscribirse** solo es posible con el evento `ABIERTO`.
8. **Sin sobreventa**: las operaciones de cupo de un evento se serializan con un bloqueo de fila.

**Agregar jugadores (host)** — NUEVA: el host puede sumar a un jugador con cuenta por alias; queda `CONFIRMADO` sin comprobante, opcionalmente **sin cuota** (acuerdo previo). También puede agregarse a sí mismo para jugar. Solo con el evento abierto y con cupo.

**Check-in (especificación 2.1)** — IGUAL: el host marca `CHECKED_IN` o `NO_SHOW` a los confirmados.

### 5.6 Lista armada por el organizador (fútbol y otros) — NUEVA (modificada: los jugadores con cuenta también se apuntan)

Para deportes **sin dinámica de juego** el host puede marcar el evento como "yo armo la lista".

- **Dos formas de entrar a la lista**:
  1. **El host anota nombres** de personas sin cuenta: el host escribe los nombres (uno por línea, puede pegar varios). Los nombres se limpian (sin caracteres de control, espacios colapsados, máximo 60 caracteres) y se ignoran los repetidos sin distinguir mayúsculas. Entran directo, sin pago por la plataforma.
  2. **El jugador con cuenta se apunta solo**, igual que en básquetbol: queda pendiente de pago con una ventana para subir la captura del Yape/Plin, el host la valida en su panel ("Comprobantes por validar") y, al confirmarla, entra a la lista **con la moneda marcada**. Si la rechaza, no entra. El jugador puede cancelar su cupo.
- **Medios de pago obligatorios** al crear el evento (también en listas del organizador), porque quien se apunta debe saber a dónde pagar.
- **Cupo y suplentes**: pasado el cupo máximo, los demás quedan como **suplentes**. Si alguien sale, el primer suplente sube: **directo a confirmado** si es un nombre anotado por el host (o un jugador que agregó el host); si es un jugador que se apuntó solo, sube a **pendiente de pago** con su ventana para pagar.
- **Pago**: a quienes anotó él, el organizador les cobra por fuera y los marca con una **moneda**. A quienes se apuntaron solos, la moneda se marca sola al confirmar su comprobante. La app no registra montos ni devoluciones.
- **Editar**: el host puede renombrar a un participante sin cuenta, marcar o quitar el pago, quitarlo de la lista y **partir de la lista de otro horario del mismo organizador** (los pagos no se copian). Solo mientras el evento está abierto.
- **El orden de la lista es el orden en que se escribieron los nombres.**
- **Lista pública**: cualquiera la ve sin iniciar sesión, con número, nombre y moneda, y los suplentes aparte. No muestra correos, teléfonos, ids ni nombres reales. **El host debe usar nombre o apodo**, porque la lista es pública.
- En estos eventos hay comprobantes solo para quienes se apuntan solos. No hay check-in, equipos, MVP ni nivel.

### 5.7 Cancelar y reabrir una pichanga — NUEVA

- El host puede **cancelar** una pichanga abierta o en curso con un motivo opcional. Queda `CANCELADO`, con el motivo visible para todos, y se bloquean inscripciones, check-in y mesa de control. Los partidos sin terminar pasan a anulados conservando marcador y tiempo (incluido el tramo que corría).
- **La app no devuelve pagos**: el organizador coordina las devoluciones por fuera. Los avisos y los diálogos lo advierten.
- Se puede **reabrir**: vuelve al estado en que estaba y recupera los partidos anulados por la cancelación, en pausa. Los pagos pendientes que vencieron mientras estuvo cancelada no se restauran. Los partidos anulados a mano antes de cancelar no se reviven.
- Cancelar, reabrir, anular y finalizar piden confirmación en un diálogo que explica las consecuencias.

## 6. Conformación de equipos (especificación 2.2 y 2.3)

Solo en deportes con dinámica (hoy, básquetbol). Se hace con los jugadores **`CONFIRMADO` y `CHECKED_IN`** que tienen cuenta.

### 6.1 Cantidad de equipos — IGUAL (con precisiones)

- **15 o más jugadores:** 3 equipos. **Menos de 15:** 2 equipos (la especificación indicaba 10 a 14 con rotación interna).
- **Menos de 10:** la app avisa que no se pueden armar equipos completos de 5 contra 5 (juego reducido), pero **permite continuar**. **Menos de 4:** error, no se puede armar.
- Los equipos quedan lo más parejos en tamaño posible (por ejemplo, 17 jugadores: 6, 6 y 5).

### 6.2 Algoritmo — MODIFICADA

La especificación pide un reparto "Greedy / Snake Balanced". Se implementó así:

1. **Interiores primero**: se reparte un jugador C o PF a cada equipo, empezando por los de mayor nivel. Si no hay suficientes interiores, avisa.
2. **Voraz por nivel**: los demás, de mayor a menor nivel, van al equipo con **menor suma de nivel** que todavía tenga cupo. Esto reemplaza al patrón serpentina.
3. **Mejora por intercambios**: si la diferencia entre las medias de nivel supera 0,4, se prueban intercambios entre equipos (sin mover a los interiores sembrados) mientras reduzcan la diferencia.
4. Si aun así la diferencia supera **0,4**, se avisa; la meta no se garantiza.

**Verificación**: en 300 sorteos aleatorios por cada tamaño de 10 a 20 jugadores, la diferencia máxima entre medias fue de 0,40 o menos. Con 8 jugadores salió 0,45 y se avisa.

Regenerar equipos **borra los equipos y partidos del evento** y vuelve a empezar; solo se permite mientras no haya partidos finalizados.

### 6.3 Sexto y séptimo hombre (especificación 2.3) — IGUAL

Si un equipo tiene más de 5, juegan los **5 con menos partidos jugados** (desempata el orden en la cola, que parte de mayor a menor nivel). Quien estuvo en banca entra en el siguiente partido del equipo, y así se rotan de forma circular.

## 7. Partido y rotación "rey de la pista" (especificación 3 y 4)

### 7.1 Constantes — IGUAL

| Regla | Valor |
|---|---|
| Duración | 7 minutos de reloj |
| Meta de puntos | 11 |
| Titulares en cancha | 5 por equipo |
| Victorias consecutivas máximas | 2 |

### 7.2 Fin del partido — MODIFICADA

- La especificación dice que el partido termina de inmediato con la **primera** condición. En la app el **reloj se detiene solo al llegar a 11**, pero el partido **lo finaliza el host** ("Finalizar partido") tras un diálogo de confirmación. Al acabar el tiempo no hay finalización automática: el reloj marca 00:00 y avisa con alerta visual y vibración.
- La app **no impide seguir sumando puntos** pasado el 11 ni finalizar antes de tiempo: queda a criterio del host.
- **Empate**: no se puede finalizar. El host define el ganador con el desempate (el primer punto en muerte súbita, sumado con +1) y luego finaliza. La opción de desempate elegida al crear el evento **no automatiza nada**.

### 7.3 Permanencia máxima (especificación 3.3) — IGUAL

- **1 victoria**: el ganador se queda y enfrenta al equipo que esperaba.
- **2 victorias consecutivas**: el ganador sale a banca y entran el perdedor y el equipo que esperaba. Su racha vuelve a 0, igual que la del perdedor.
- **Con 2 equipos** no hay banca de equipos: se sigue jugando entre los mismos.
- El mensaje de confirmación sigue el formato de la especificación ("Ganador: Equipo A (11 - 8). Equipo A acumula 2 victorias consecutivas y debe salir a banca. Siguiente partido: …").

### 7.4 Mesa de control — IGUAL (con extensiones)

- Cronómetro con iniciar, pausar y resetear (el botón dice "Reanudar" cuando está en pausa).
- Marcador con +1, +2, +3 y -1 (corrección; el puntaje no baja de 0).
- Actualización en tiempo real para todos los asistentes.
- El cronómetro es **autoritativo en el servidor**; los clientes solo calculan la cuenta regresiva.
- **Extensión:** "Ver en vivo" lleva al enlace de transmisión.

### 7.5 Anular y reanudar un partido — NUEVA

- **Anular** el partido en juego lo descarta: **no cuenta** en estadísticas, victorias seguidas ni rotación, y se crea otro 0 - 0 con los mismos equipos.
- **Reanudar** devuelve el partido anulado con su marcador y tiempo (en pausa) y descarta el reemplazo, **solo si el partido nuevo sigue sin empezar** (0-0, sin tiempo). No se puede si el evento está cancelado o finalizado.

## 8. Métricas y calibración (especificación 5)

### 8.1 Estadísticas — IGUAL

PJ (apariciones en cancha), PG (victorias), Win Rate (PG/PJ) y +/- (diferencia de puntos mientras estuvo en cancha), solo sobre partidos **finalizados** (no los anulados). Hay estadísticas por evento y globales por jugador.

### 8.2 Votación posterior — MODIFICADA (alcance)

- Solo cuando el evento está **`FINALIZADO`**. Pueden votar y ser votados únicamente los participantes `CONFIRMADO` con `CHECKED_IN`, que tienen cuenta.
- **MVP**: un voto por jugador y evento, y no puede votarse a sí mismo.
- **Nivel** ("¿el nivel coincide con su juego?"): más alto, correcto o más bajo, un voto por jugador y por votado. Cada voto ajusta el nivel del votado en **±0,05**, con el nivel acotado entre 1 y 5. (La especificación solo dice "ajusta el score interno"; el tamaño del paso es una decisión nuestra.)
- No hay MVP ni nivel en las listas del organizador ni en deportes sin dinámica.

## 9. Visibilidad y privacidad

| Dato | Quién lo ve |
|---|---|
| Alias, deportes, posiciones y nivel | Cualquier usuario que vea al jugador en una lista o equipo |
| Nombre real | El propio usuario y los hosts del organizador del evento |
| Correo | El propio usuario, el equipo del organizador y el admin |
| Lista de participantes de un evento | Pública (nombre o alias, moneda y suplentes) |
| Comprobante de pago | El dueño de la reserva y los hosts del organizador del evento |
| Celular del jugador | El propio usuario, los hosts del evento donde tiene una reserva viva y el admin (sección 3.3) |
| Número de contacto del organizador | Cualquier usuario con sesión (el visitante solo ve que existe) |
| Lista de jugadores completa | Solo el administrador |
| Búsqueda de jugadores por alias | Solo organizadores; devuelve alias, deportes y nivel, sin correo ni nombre real |

### 9.1 Notificaciones push — NUEVA

- Son **opcionales y por dispositivo**: se activan en Mi perfil > Notificaciones. El navegador pide permiso. **No usan el celular** del usuario.
- La web se puede instalar (PWA). En iPhone/iPad las notificaciones solo funcionan con la app instalada en la pantalla de inicio (iOS 16.4 o superior).
- Se avisa al **jugador** cuando: el host valida su comprobante, lo rechaza, lo agrega a una pichanga, sube de la lista de espera (con la hora límite para pagar, o "ya estás dentro" si la lista es del organizador), su reserva vence por no pagar a tiempo, o la pichanga se cancela (a quien tenía una reserva viva, con el motivo).
- Se avisa a los **hosts del organizador** cuando un jugador sube un comprobante.
- Al tocar el aviso se abre la pichanga (los hosts van a la pantalla de gestión).
- Al cerrar sesión se quita la suscripción del dispositivo. Al iniciar sesión, si el dispositivo ya tenía avisos activos, pasan a la cuenta actual.
- **Es solo un aviso**: ninguna regla depende de que llegue. La entrega la hace el servicio del navegador (Google, Apple, Mozilla) y puede tardar o perderse. Si el servidor no tiene claves VAPID, la función queda desactivada sin errores.

## 10. Fuera de alcance o pendiente

| Tema | Estado |
|---|---|
| Notificaciones por correo o WhatsApp | No existen. Hay notificaciones push (sección 9.1) |
| Recordatorio antes de la pichanga, aviso de nuevas pichangas de un organizador, preferencias por tipo de aviso | Pendiente. Las notificaciones push existentes se activan o desactivan en bloque |
| Uso sin conexión (caché de páginas) | No existe. El service worker solo recibe notificaciones |
| Dinámica de fútbol (especificación 6: 10 a 12 minutos o 2 goles, arqueros repartidos primero) | Pendiente. Ya se guardan las posiciones de fútbol |
| Nivel por deporte (hoy es uno por cuenta, de básquetbol) | Pendiente. Siguiente paso natural de la tabla pivot: moverlo a `user_sports` cuando exista la dinámica de fútbol |
| Pagos en línea o saldo prepagado | No existe. El cobro es externo y manual |
| Registro de devoluciones | No existe |
| Finalización automática de eventos | No existe |
| Cambio y recuperación de contraseña, verificación de correo, límite de intentos de login | No existe |
| Cancelar una reserva o hacer check-in una vez iniciado el evento | Hoy no se bloquea por el estado del evento |
| Política de privacidad | Redactada (`/privacidad`, versión 1.2). Falta completar los datos del responsable, inscribir el banco de datos y la revisión legal: ver `docs/cumplimiento-datos-personales.md` |
| Eliminar las columnas heredadas `users.sports` y `users.position` | Pendiente (ver `docs/arquitectura.md`) |
