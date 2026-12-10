#!/usr/bin/env bash
# Prepara una EC2 con Ubuntu (22.04 o 24.04) para Pichanga. Se ejecuta UNA vez en el servidor, como el usuario ubuntu:
#
#   scp -i <llave>.pem infra/setup-ubuntu.sh ubuntu@<IP>:~
#   ssh -i <llave>.pem ubuntu@<IP> 'sudo bash ~/setup-ubuntu.sh api.armatupichanga.com'
#
# El argumento es el dominio de la API. Sin dominio propio usa <ip-con-guiones>.sslip.io (p. ej. 3-90-12-34.sslip.io):
# Caddy saca el certificado HTTPS para ese nombre. Se puede volver a correr para cambiar el dominio.
#
# Instala: swap de 2 GB (la t3.micro tiene 1 GB de RAM y el build de la API lo necesita), Docker con el plugin
# compose, rsync, y Caddy en el host (termina HTTPS y hace proxy a la API en 127.0.0.1:3001, WebSockets incluidos).
set -euo pipefail
DOMAIN="${1:?Uso: sudo bash setup-ubuntu.sh <dominio-de-la-api>}"
APP_USER="${SUDO_USER:-ubuntu}"
[[ $EUID -eq 0 ]] || { echo "Ejecútalo con sudo"; exit 1; }

echo "== Swap de 2 GB"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
sysctl -w vm.swappiness=10 >/dev/null
grep -q '^vm.swappiness' /etc/sysctl.conf || echo 'vm.swappiness=10' >> /etc/sysctl.conf

echo "== Paquetes"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y ca-certificates curl rsync openssl
# Docker desde el repositorio oficial de Docker (trae docker compose v2 como plugin).
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker
usermod -aG docker "$APP_USER"

echo "== Caddy (HTTPS automático)"
if ! command -v caddy >/dev/null; then
  case "$(uname -m)" in
    x86_64) CADDY_ARCH=amd64 ;;
    aarch64) CADDY_ARCH=arm64 ;;
    *) echo "Arquitectura no soportada: $(uname -m)"; exit 1 ;;
  esac
  curl -fsSL "https://caddyserver.com/api/download?os=linux&arch=${CADDY_ARCH}" -o /usr/local/bin/caddy
  chmod +x /usr/local/bin/caddy
fi
groupadd --system caddy 2>/dev/null || true
id caddy >/dev/null 2>&1 || useradd --system --gid caddy --create-home --home-dir /var/lib/caddy --shell /usr/sbin/nologin caddy
mkdir -p /etc/caddy
cat > /etc/caddy/Caddyfile <<EOF
${DOMAIN} {
  encode gzip
  reverse_proxy 127.0.0.1:3001
}
EOF
cat > /etc/systemd/system/caddy.service <<'EOF'
[Unit]
Description=Caddy
After=network-online.target
Wants=network-online.target
[Service]
User=caddy
Group=caddy
ExecStart=/usr/local/bin/caddy run --environ --config /etc/caddy/Caddyfile
ExecReload=/usr/local/bin/caddy reload --config /etc/caddy/Caddyfile
AmbientCapabilities=CAP_NET_BIND_SERVICE
Restart=on-failure
LimitNOFILE=1048576
[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable caddy
systemctl restart caddy

echo
echo "Listo:"
echo "  - $(docker --version), $(docker compose version)"
echo "  - Caddy sirve https://${DOMAIN} -> 127.0.0.1:3001 (dará 502 hasta que corra la API)"
echo "  - Swap: $(swapon --show --noheadings | awk '{print $3}')"
echo "Cierra la sesión SSH y vuelve a entrar para que '$APP_USER' pueda usar docker sin sudo."
