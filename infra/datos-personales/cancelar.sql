-- Derecho de CANCELACIÓN (supresión) o revocación del consentimiento: ANONIMIZA la cuenta.
-- Lo habitual es hacerlo desde el panel (/admin > Jugadores > Eliminar), que además cancela sus inscripciones en
-- pichangas por empezar y borra los comprobantes del disco. Este script queda para hacerlo sin la web.
-- Se anonimiza en lugar de borrar la fila porque las inscripciones y los resultados de partidos ya jugados la
-- referencian; así la persona deja de ser identificable y las estadísticas del evento no se rompen.
--
-- ANTES (a mano):
--   1. Verifica la identidad de quien lo pide.
--   2. Si la cuenta es DUEÑA de un organizador, transfiere la propiedad primero (el script se detiene).
--
-- Uso: docker compose exec -T db psql -U "$DB_USER" -d "$DB_NAME" -v uid='<uuid del usuario>' -f - < infra/datos-personales/cancelar.sql
--
-- DESPUÉS: si el script terminó con "COMMIT" y sin errores, borra del disco los archivos que listó arriba
-- (ver docs/cumplimiento-datos-personales.md). NUNCA los borres si el script falló.
\set ON_ERROR_STOP on

-- Las variables de psql no se sustituyen dentro de un bloque DO $$: se pasa el id como parámetro de sesión.
SELECT set_config('app.uid', :'uid', false);

BEGIN;

DO $$
DECLARE
  v_uid uuid := current_setting('app.uid')::uuid;
  dueno text;
  v_role text;
BEGIN
  SELECT role::text INTO v_role FROM users WHERE id = v_uid;
  IF v_role IS NULL THEN RAISE EXCEPTION 'No existe un usuario con ese id.'; END IF;
  IF v_role = 'ADMIN' THEN RAISE EXCEPTION 'No se anonimiza la cuenta del administrador con este script.'; END IF;
  SELECT string_agg(o.name, ', ') INTO dueno
    FROM organizer_members m JOIN organizers o ON o.id = m."organizerId"
   WHERE m."userId" = v_uid AND m.role = 'OWNER';
  IF dueno IS NOT NULL THEN
    RAISE EXCEPTION 'La cuenta es dueña de: %. Transfiere la propiedad antes de anonimizarla.', dueno;
  END IF;
END $$;

\echo '== Archivos de comprobantes de esta cuenta (bórralos del disco DESPUÉS, si todo termina bien):'
SELECT "proofPath" FROM reservations WHERE "userId" = :'uid'::uuid AND "proofPath" IS NOT NULL;

UPDATE users SET
  name = 'Usuario eliminado',
  email = 'eliminado+' || id || '@invalid.local',
  alias = 'eliminado_' || substr(replace(id::text, '-', ''), 1, 8),
  phone = NULL,
  "passwordHash" = '!',                 -- no es un hash válido: nadie puede iniciar sesión
  "googleSub" = NULL,                   -- ni con Google
  "privacyConsentAt" = NULL,
  "privacyPolicyVersion" = NULL,
  active = false,                       -- corta las sesiones abiertas
  "suspensionReason" = NULL,
  "deletedAt" = now()
WHERE id = :'uid'::uuid;

DELETE FROM user_sports WHERE "userId" = :'uid'::uuid;
DELETE FROM push_subscriptions WHERE "userId" = :'uid'::uuid;
DELETE FROM organizer_members WHERE "userId" = :'uid'::uuid;           -- solo quedan membresías de host
UPDATE reservations SET "proofPath" = NULL WHERE "userId" = :'uid'::uuid;  -- el archivo se borra aparte

COMMIT;
\echo 'COMMIT: cuenta anonimizada. Falta borrar del disco los archivos listados arriba.'
