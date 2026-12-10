#!/usr/bin/env bash
# Despliega api + db en la EC2 (2 contenedores) vía rsync + docker compose.
# Sirve para Ubuntu (usuario ubuntu) y Amazon Linux (ec2-user): todo se instala en ~/pichanga del usuario remoto.
# El servidor debe tener Docker con el plugin compose y rsync (en Ubuntu: infra/setup-ubuntu.sh).
# Uso: ADMIN_EMAIL=tu@correo.com CORS_ORIGINS=https://main.xxxx.amplifyapp.com \
#      [GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com] ./infra/deploy.sh ubuntu@<IP> [ruta/a/key.pem]
# CORS_ORIGINS y GOOGLE_CLIENT_ID se pueden volver a pasar en despliegues siguientes para actualizarlos.
set -euo pipefail

TARGET="${1:?Uso: $0 usuario@host [key.pem]}"
KEY="${2:-}"
SSH_OPTS=(-o StrictHostKeyChecking=accept-new)
[[ -n "$KEY" ]] && SSH_OPTS+=(-i "$KEY")
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# Ruta relativa: ssh y rsync la resuelven desde el home del usuario remoto.
REMOTE_DIR="pichanga"

ssh "${SSH_OPTS[@]}" "$TARGET" "mkdir -p $REMOTE_DIR"
# -R conserva la ruta relativa (apps/api), que es la que espera docker-compose.yml (build: ./apps/api).
# Se ejecuta desde la raíz del repo para que las rutas relativas sean estables.
(cd "$ROOT" && rsync -azR --delete -e "ssh ${SSH_OPTS[*]}" \
  --exclude node_modules --exclude dist --exclude uploads --exclude '*.tsbuildinfo' \
  ./apps/api ./docker-compose.yml ./infra/backup.sh ./infra/datos-personales "$TARGET:$REMOTE_DIR/")

# Primera vez: genera .env con secretos aleatorios (nunca se sobrescribe).
ssh "${SSH_OPTS[@]}" "$TARGET" CORS="${CORS_ORIGINS:-}" ADMIN="${ADMIN_EMAIL:-}" GOOGLE="${GOOGLE_CLIENT_ID:-}" bash -s <<'REMOTE'
set -euo pipefail
cd "$HOME/pichanga"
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
  echo ".env creado. La contraseña inicial del admin está en ~/pichanga/.env (ADMIN_PASSWORD)"
elif [[ -n "$CORS" ]]; then
  sed -i "s|^CORS_ORIGINS=.*|CORS_ORIGINS=$CORS|" .env
fi
# Inicio de sesión con Google (opcional): el ID de cliente no es secreto; se agrega o reemplaza si se pasa.
if [[ -n "$GOOGLE" ]]; then
  sed -i '/^GOOGLE_CLIENT_ID=/d' .env
  echo "GOOGLE_CLIENT_ID=$GOOGLE" >> .env
fi
docker compose up -d --build
# Claves VAPID de notificaciones push: se generan una sola vez. Cambiarlas invalida todas las suscripciones.
if ! grep -q '^VAPID_PRIVATE_KEY=.' .env; then
  KEYS=$(docker compose run --rm --no-deps -T api node -e "const k=require('web-push').generateVAPIDKeys();console.log(k.publicKey+' '+k.privateKey)")
  read -r PUB PRIV <<<"$KEYS"
  [[ -n "$PUB" && -n "$PRIV" ]] || { echo "No se pudieron generar las claves VAPID"; exit 1; }
  sed -i '/^VAPID_/d' .env
  printf 'VAPID_PUBLIC_KEY=%s\nVAPID_PRIVATE_KEY=%s\nVAPID_SUBJECT=mailto:%s\n' "$PUB" "$PRIV" "$(grep '^ADMIN_EMAIL=' .env | cut -d= -f2-)" >> .env
  docker compose up -d api
  echo "Claves VAPID generadas (notificaciones push activas)."
fi
docker image prune -f >/dev/null
chmod +x infra/backup.sh
# Backup diario 03:00 (idempotente)
( crontab -l 2>/dev/null | grep -v 'infra/backup.sh' ; echo "0 3 * * * $HOME/pichanga/infra/backup.sh >> $HOME/backup.log 2>&1" ) | crontab -
docker compose ps
REMOTE
echo "Listo. Verifica: curl https://<tu-dominio-api>/api/health"
