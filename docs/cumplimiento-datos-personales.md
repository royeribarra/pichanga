# Cumplimiento de datos personales (Perú)

Este documento resume qué exige la norma peruana, qué ya hace la aplicación, qué falta hacer **fuera del código** y cómo atender una solicitud de un usuario. No es asesoría legal: **que lo revise un abogado** antes de abrir al público.

## 1. Marco legal

- **Ley 29733**, Ley de Protección de Datos Personales.
- **Decreto Supremo 016-2024-JUS**, nuevo Reglamento de la ley, vigente desde el 31 de marzo de 2025.
- Autoridad: Autoridad Nacional de Protección de Datos Personales (ANPD), del Ministerio de Justicia y Derechos Humanos (MINJUSDH).

Fuentes: gob.pe (texto del DS 016-2024-JUS), página del Registro Nacional de Protección de Datos Personales (RNPD) y notas de prensa del MINJUSDH. No se citan montos de multas ni plazos que no se pudieron confirmar en la fuente oficial: consúltalos con el abogado.

## 2. Qué datos personales trata la app

| Dato | Para qué | Quién lo ve |
|---|---|---|
| Email y contraseña (guardada con hash) | Iniciar sesión | Solo el sistema |
| Nombre real | Identificar a quien reserva | Hosts del evento, admin y la propia persona |
| Alias | Nombre público | Todos |
| Celular (opcional) | Que el host contacte | Hosts del evento (con reserva viva), admin y la propia persona |
| Deportes, posición y nivel | Armar equipos | Según la pantalla; el nivel lo usa el balanceo |
| Comprobante de pago (imagen) | Validar el pago | Hosts del evento y admin |
| Fecha y versión de la política aceptada | Prueba del consentimiento | Solo el sistema |
| Identificador de la cuenta de Google (si entra con Google) | Iniciar sesión | Solo el sistema. Google confirma identidad y correo |
| Suspensión o eliminación de la cuenta (estado, motivo y fecha) | Gestión de la cuenta por el admin | Solo el admin |
| Suscripción push del dispositivo (opcional) | Enviar avisos de sus pichangas | Solo el sistema; el aviso pasa cifrado por el servicio del navegador (Google, Apple, Mozilla) |

## 3. Qué ya hace el código

- Página pública `/privacidad` (14 secciones) enlazada en el footer.
- Casilla obligatoria en el registro. La API exige `acceptPrivacy: true` (responde 400 si falta) y guarda `users.privacyConsentAt` y `users.privacyPolicyVersion`.
- Los datos del responsable se leen de variables de entorno. Si faltan, la política los muestra resaltados como pendientes y, en desarrollo, aparece un aviso.
- Reglas de visibilidad del celular y del contacto del organizador (ver `reglas-de-negocio.md`).
- Edad mínima 14 años; de 14 a 17 con autorización de padre, madre o tutor (declarado en la política).
- Scripts para atender solicitudes ARCO en `infra/datos-personales/`.

## 4. Lista de tareas fuera del código

- [ ] Completar en Amplify las variables `NEXT_PUBLIC_LEGAL_NAME`, `NEXT_PUBLIC_LEGAL_ID` (RUC o DNI), `NEXT_PUBLIC_LEGAL_ADDRESS` y `NEXT_PUBLIC_PRIVACY_EMAIL`. Vuelve a desplegar (se leen al compilar).
- [ ] Tener un correo real y revisado para solicitudes de datos personales.
- [ ] **Inscribir el banco de datos de usuarios en el RNPD.** Es una obligación legal; el trámite es gratuito y de aprobación automática. Declara que hay **flujo transfronterizo** (los datos están en AWS, fuera de Perú) e indica la región usada.
- [ ] Revisión de un abogado: política, edad mínima y autorización de menores.
- [ ] Términos y condiciones y Libro de Reclamaciones: **verificar con el abogado** si aplican a este servicio. No están implementados.
- [ ] Si cambias de región de AWS o de proveedor, actualizar la política y la inscripción en el RNPD.
- [ ] Procedimiento ante incidentes: si hay una filtración, avisar a la ANPD y a las personas afectadas. La política promete aviso en aproximadamente 48 horas; confirma el plazo exacto con el abogado.

## 5. Atender una solicitud ARCO

ARCO = Acceso, Rectificación, Cancelación y Oposición. La política indica que se piden por correo. Primero **verifica la identidad** de quien escribe (por ejemplo, que el correo sea el de la cuenta).

Los scripts se ejecutan desde la raíz del repositorio en el servidor (el contenedor de la base de datos se llama `db`; usuario y base por defecto `pichanga`, o `DB_USER`/`DB_NAME` del `.env`).

### Acceso (entregar una copia de sus datos)

```bash
docker compose exec -T db psql -U pichanga -d pichanga -v email='persona@correo.com' -f - < infra/datos-personales/acceso.sql
```

Busca por el **correo de la cuenta** e imprime los datos de la cuenta (incluido si está vinculada a Google, suspendida o eliminada), deportes, dispositivos con notificaciones, inscripciones, organizadores y los nombres en listas de organizadores que coinciden con su nombre o alias. Envía el resultado a la persona por el correo de la cuenta.

### Rectificación

El usuario puede corregir alias, nombre, celular y deportes en `/profile`. El email y el nivel los cambia un admin con SQL, previa verificación.

### Cancelación (supresión) y revocación del consentimiento

**Lo habitual es hacerlo desde el panel**: `/admin > Jugadores > Eliminar`. Anonimiza la cuenta, borra los comprobantes del disco, cancela sus inscripciones en pichangas **abiertas** y corta sus sesiones. El script de abajo hace la anonimización sin la web (no cancela inscripciones).

Ambos **anonimizan** la cuenta en lugar de borrar la fila, porque inscripciones y partidos pasados la referencian.

1. Si la cuenta es **dueña de un organizador**, transfiere la propiedad primero (el script se detiene con un error).
2. Ejecuta:

```bash
docker compose exec -T db psql -U pichanga -d pichanga -v uid='<uuid del usuario>' -f - < infra/datos-personales/cancelar.sql
```

3. El script muestra las rutas de los comprobantes de esa persona y termina con `COMMIT`. **Solo si terminó con `COMMIT` y sin errores**, borra esos archivos del contenedor de la API:

```bash
docker compose exec -T api rm -f /data/uploads/<archivo>.png
```

El script no toca cuentas ADMIN ni ids inexistentes (responde con error). Está probado: deja nombre "Usuario eliminado", email y alias genéricos, celular nulo, contraseña inválida, sin vínculo con Google, sin deportes, membresías ni suscripciones push, y sin rutas de comprobantes.

### Oposición

Si la persona se opone al tratamiento, se atiende como cancelación (no hay tratamientos opcionales adicionales).

## 6. Cambiar la política

1. Edita el texto en `apps/web/app/privacidad/page.tsx`.
2. Sube la versión y la fecha en **dos** sitios: `apps/web/lib/legal.ts` (`PRIVACY_POLICY_VERSION`, `PRIVACY_POLICY_DATE`) y `apps/api/src/domain/legal.ts`.
3. Los usuarios nuevos quedarán con la versión nueva (hoy `1.2`: la `1.1` agregó las notificaciones push y la `1.2` el inicio de sesión con Google). Los antiguos conservan la que aceptaron.

## 7. Limitaciones conocidas

- El usuario no puede descargar ni eliminar su cuenta por su cuenta: lo pide por correo y el admin la elimina desde el panel (o con los scripts). La descarga de datos se hace con `acceso.sql`.
- Los usuarios creados antes de la política no tienen registro de consentimiento.
- No hay borrado automático por tiempo de retención.
- No hay pantalla que pida volver a aceptar cuando la política cambia.
- No existe registro de quién consultó datos personales (log de acceso de admin).
- Los respaldos (`infra/backup.sh`) conservan datos anteriores a una anonimización hasta que se roten. Define cuánto tiempo los guardas.
