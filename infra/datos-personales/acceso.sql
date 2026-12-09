-- Derecho de ACCESO: reúne los datos personales de una persona.
-- Uso:  docker compose exec -T db psql -U "$DB_USER" -d "$DB_NAME" -v email='persona@correo.com' -f - < infra/datos-personales/acceso.sql
-- Verifica antes la identidad de quien lo pide (ver docs/cumplimiento-datos-personales.md).
\echo '== Cuenta'
SELECT id, alias, name AS nombre, email, phone AS celular, level AS nivel, role AS rol,
       "createdAt" AS creada, "privacyConsentAt" AS acepto_politica_en, "privacyPolicyVersion" AS version_politica,
       ("googleSub" IS NOT NULL) AS vinculada_a_google,
       active AS activa, "suspensionReason" AS motivo_suspension, "deletedAt" AS eliminada_en
FROM users WHERE email = lower(:'email');

\echo '== Deportes y posición'
SELECT us.sport AS deporte, us.position AS posicion
FROM user_sports us JOIN users u ON u.id = us."userId" WHERE u.email = lower(:'email');

\echo '== Dispositivos con notificaciones activadas'
SELECT left(s.endpoint, 60) || '…' AS dispositivo, s."createdAt" AS activado
FROM push_subscriptions s JOIN users u ON u.id = s."userId" WHERE u.email = lower(:'email');
\echo '== Inscripciones'
SELECT e.title AS evento, e."startsAt" AS fecha, r.status AS estado, r.paid AS pago_marcado,
       (r."proofPath" IS NOT NULL) AS tiene_comprobante, r."createdAt" AS creada
FROM reservations r JOIN users u ON u.id = r."userId" JOIN events e ON e.id = r."eventId"
WHERE u.email = lower(:'email') ORDER BY e."startsAt";

\echo '== Organizadores a los que pertenece'
SELECT o.name AS organizador, m.role AS rol
FROM organizer_members m JOIN users u ON u.id = m."userId" JOIN organizers o ON o.id = m."organizerId"
WHERE u.email = lower(:'email');

\echo '== Nombres en listas de organizadores que coinciden con el nombre o alias (sin cuenta)'
SELECT e.title AS evento, e."startsAt" AS fecha, r."guestName" AS nombre_en_lista
FROM reservations r JOIN events e ON e.id = r."eventId"
WHERE r."userId" IS NULL AND lower(r."guestName") IN (
  SELECT lower(name) FROM users WHERE email = lower(:'email') UNION SELECT lower(alias) FROM users WHERE email = lower(:'email')
);
