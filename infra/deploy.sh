#!/usr/bin/env bash
# Despliega api + db en la EC2 (2 contenedores) vía rsync + docker compose.
# Uso: ADMIN_EMAIL=tu@correo.com CORS_ORIGINS=https://main.xxxx.amplifyapp.com ./infra/deploy.sh ec2-user@<IP> [ruta/a/key.pem]
set -euo pipefail

TARGET="${1:?Uso: $0 usuario@host [key.pem]}"
KEY="${2:-}"
SSH_OPTS=(-o StrictHostKeyChecking=accept-new)
[[ -n "$KEY" ]] && SSH_OPTS+=(-i "$KEY")
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REMOTE_DIR="/home/ec2-user/pichanga"

ssh "${SSH_OPTS[@]}" "$TARGET" "mkdir -p $REMOTE_DIR"
# -R conserva la ruta relativa (apps/api), que es la que espera docker-compose.yml (build: ./apps/api).
# Se ejecuta desde la raíz del repo para que las rutas relativas sean estables.
(cd "$ROOT" && rsync -azR --delete -e "ssh ${SSH_OPTS[*]}" \
  --exclude node_modules --exclude dist --exclude uploads --exclude '*.tsbuildinfo' \
  ./apps/api ./docker-compose.yml ./infra/backup.sh "$TARGET:$REMOTE_DIR/")

# Primera vez: genera .env con secretos aleatorios (nunca se sobrescribe).
ssh "${SSH_OPTS[@]}" "$TARGET" CORS="${CORS_ORIGINS:-}" ADMIN="${ADMIN_EMAIL:-}" bash -s <<'REMOTE'
set -euo pipefail
cd /home/ec2-user/pichanga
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
docker compose up -d --build
docker image prune -f >/dev/null
chmod +x infra/backup.sh
# Backup diario 03:00 (idempotente)
( crontab -l 2>/dev/null | grep -v 'infra/backup.sh' ; echo "0 3 * * * /home/ec2-user/pichanga/infra/backup.sh >> /home/ec2-user/backup.log 2>&1" ) | crontab -
docker compose ps
REMOTE
echo "Listo. Verifica: curl https://<tu-dominio-api>/api/health"
