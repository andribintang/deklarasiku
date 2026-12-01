#!/usr/bin/env bash
# =============================================================================
#  Update cepat aplikasi deklarasiku ke versi terbaru di branch main.
#  Hanya menyentuh folder aplikasi + proses PM2 bintang-approval:
#  tidak memasang paket sistem, tidak mengubah Nginx/SSL/firewall.
#  Dipanggil otomatis oleh GitHub Actions (lihat .github/workflows/deploy.yml),
#  atau manual sebagai root:  bash update.sh
# =============================================================================
set -euo pipefail
APP_DIR=${APP_DIR:-/var/www/bintang-approval}
BRANCH=${BRANCH:-main}
log() { echo -e "\n==> $*"; }

cd "$APP_DIR"
[ -f .env ] || { echo "File .env tidak ada: jalankan install.sh dulu untuk instalasi awal." >&2; exit 1; }
exec 9>/tmp/deklarasiku-update.lock
flock -n 9 || { echo "Update lain sedang berjalan." >&2; exit 1; }

log "Mengambil kode terbaru ($BRANCH)"
# database/schema.sql ditulis ulang oleh db:migrate; buang salinan lokal agar checkout tidak gagal
git checkout -- database/schema.sql 2>/dev/null || true
git fetch origin "$BRANCH"
git checkout -B "$BRANCH" "origin/$BRANCH"
git log --oneline -1

log "Install dependency & build"
npm ci --no-audit --no-fund
npm run build

log "Migrasi database"
npm run db:migrate
npm run db:seed
git checkout -- database/schema.sql 2>/dev/null || true
mkdir -p uploads

log "Restart aplikasi"
pm2 restart bintang-approval --update-env
pm2 save >/dev/null

PORT=$(grep -E '^PORT=' .env | cut -d= -f2)
for i in 1 2 3 4 5 6 7 8 9 10; do
  if curl -fs "http://127.0.0.1:$PORT/api/health" >/dev/null; then
    echo "DEPLOY_OK $(git rev-parse --short HEAD)"
    exit 0
  fi
  sleep 2
done
echo "Aplikasi belum merespons setelah restart. Cek: pm2 logs bintang-approval" >&2
exit 1
