#!/usr/bin/env bash
# Backup harian database + folder uploads. Contoh cron: 0 2 * * * /var/www/bintang-approval/deploy/backup-mysql.sh
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; source .env; set +a
DEST=${BACKUP_DIR:-/var/backups/bintang-approval}
mkdir -p "$DEST"
STAMP=$(date +%Y%m%d-%H%M)
mysqldump -h "$DB_HOST" -P "${DB_PORT:-3306}" -u "$DB_USER" -p"$DB_PASSWORD" --single-transaction "$DB_NAME" | gzip > "$DEST/db-$STAMP.sql.gz"
tar -czf "$DEST/uploads-$STAMP.tar.gz" "${UPLOAD_DIR:-uploads}" 2>/dev/null || true
find "$DEST" -type f -mtime +14 -delete
echo "Backup selesai: $DEST/db-$STAMP.sql.gz"
