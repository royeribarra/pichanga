#!/usr/bin/env bash
# Despliega (o actualiza) api + db EN EL SERVIDOR. Se ejecuta desde la raíz del proyecto en la EC2:
#
#   cd ~/pichanga && git pull && ./infra/server-deploy.sh
#
# La primera vez exige ADMIN_EMAIL y CORS_ORIGINS para crear el .env:
#
#   ADMIN_EMAIL=tu@correo.com CORS_ORIGINS=https://main.xxxx.amplifyapp.com \
#   [GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com] ./infra/server-deploy.sh
#
# Después, CORS_ORIGINS y GOOGLE_CLIENT_ID son opcionales: si los pasas, se actualizan en el .env.
# infra/deploy.sh (desde tu equipo, con rsync) llama a este mismo script.
#
# Qué hace: crea .env con secretos aleatorios (nunca lo sobrescribe), construye y levanta los contenedores, genera
# las claves VAPID si faltan e instala el backup diario (03:00). PICHANGA_NO_CRON=1 omite el backup automático.
# sed -i.bak: funciona igual con GNU sed (Ubuntu) y BSD sed (macOS).
set -euo pipefail
cd "$(dirname "$0")/.."
# Solo el archivo de producción: docker-compose.override.yml es para desarrollo local.
export COMPOSE_FILE=docker-compose.yml
CORS="${CORS_ORIGINS:-}"
ADMIN="${ADMIN_EMAIL:-}"
GOOGLE="${GOOGLE_CLIENT_ID:-}"

if [[ ! -f .env ]]; then
  [[ -n "$CORS" ]] || { echo "Primer despliegue: define CORS_ORIGINS (URL de Amplify)"; exit 1; }
  [[ -n "$ADMIN" ]] || { echo "Primer despliegue: define ADMIN_EMAIL (email del administrador)"; exit 1; }
  umask 077
  cat > .env <<EOF
DB_USER=pichanga
DB_NAME=pichanga
DB_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$(openssl rand -hex 32)
CORS_ORIGINS=$CORS
ADMIN_EMAIL=$ADMIN
ADMIN_PASSWORD=$(openssl rand -base64 18 | tr -d '/+=')
EOF
  echo ".env creado. La contraseña inicial del admin está en $(pwd)/.env (ADMIN_PASSWORD)"
elif [[ -n "$CORS" ]]; then
  sed -i.bak "s|^CORS_ORIGINS=.*|CORS_ORIGINS=$CORS|" .env && rm -f .env.bak
fi
# Inicio de sesión con Google (opcional): el ID de cliente no es secreto; se agrega o reemplaza si se pasa.
if [[ -n "$GOOGLE" ]]; then
  sed -i.bak '/^GOOGLE_CLIENT_ID=/d' .env && rm -f .env.bak
  echo "GOOGLE_CLIENT_ID=$GOOGLE" >> .env
fi

docker compose up -d --build

# Claves VAPID de notificaciones push: se generan una sola vez. Cambiarlas invalida todas las suscripciones.
if ! grep -q '^VAPID_PRIVATE_KEY=.' .env; then
  KEYS=$(docker compose run --rm --no-deps -T api node -e "const k=require('web-push').generateVAPIDKeys();console.log(k.publicKey+' '+k.privateKey)")
  read -r PUB PRIV <<<"$KEYS"
  [[ -n "$PUB" && -n "$PRIV" ]] || { echo "No se pudieron generar las claves VAPID"; exit 1; }
  sed -i.bak '/^VAPID_/d' .env && rm -f .env.bak
  printf 'VAPID_PUBLIC_KEY=%s\nVAPID_PRIVATE_KEY=%s\nVAPID_SUBJECT=mailto:%s\n' "$PUB" "$PRIV" "$(grep '^ADMIN_EMAIL=' .env | cut -d= -f2-)" >> .env
  docker compose up -d api
  echo "Claves VAPID generadas (notificaciones push activas)."
fi

docker image prune -f >/dev/null
chmod +x infra/backup.sh
if [[ "${PICHANGA_NO_CRON:-}" != "1" ]]; then
  # Backup diario 03:00 (idempotente)
  ( crontab -l 2>/dev/null | grep -v 'infra/backup.sh' ; echo "0 3 * * * $(pwd)/infra/backup.sh >> $HOME/backup.log 2>&1" ) | crontab -
fi
docker compose ps
