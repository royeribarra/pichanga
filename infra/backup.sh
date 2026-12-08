#!/usr/bin/env bash
# Backup lógico de Postgres (el contenedor no tiene RDS). Conserva 7 días.
# Opcional: BACKUP_S3_URI=s3://mi-bucket/pichanga para copiar fuera de la instancia.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; source .env; set +a
OUT=/home/ec2-user/backups
mkdir -p "$OUT"
FILE="$OUT/pichanga-$(date +%F-%H%M).sql.gz"
docker compose exec -T db pg_dump -U "${DB_USER:-pichanga}" "${DB_NAME:-pichanga}" | gzip > "$FILE"
find "$OUT" -name 'pichanga-*.sql.gz' -mtime +7 -delete
if [[ -n "${BACKUP_S3_URI:-}" ]]; then aws s3 cp "$FILE" "$BACKUP_S3_URI/"; fi
echo "backup ok: $FILE"
