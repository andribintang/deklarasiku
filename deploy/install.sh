#!/usr/bin/env bash
# =============================================================================
#  Instalasi otomatis System Approval Bintang Motor di Ubuntu 22.04 / 24.04
#  Jalankan sebagai root:
#     bash install.sh
#  Opsional (domain + SSL gratis, EMAIL boleh kosong):
#     DOMAIN=approval.domainanda.com EMAIL=admin@domainanda.com bash install.sh
#  Aman dijalankan ulang: dipakai juga untuk UPDATE ke versi terbaru.
# =============================================================================
set -euo pipefail

APP_DIR=${APP_DIR:-/var/www/bintang-approval}
REPO=${REPO:-https://github.com/andribintang/deklarasiku.git}
BRANCH=${BRANCH:-main}
DOMAIN=${DOMAIN:-}
EMAIL=${EMAIL:-}
PORT=${PORT:-3000}
DB_NAME=bintang_approval
DB_USER=bintang

log() { echo -e "\n\033[1;32m==> $*\033[0m"; }
[ "$(id -u)" -eq 0 ] || { echo "Jalankan sebagai root (sudo -i)"; exit 1; }
export DEBIAN_FRONTEND=noninteractive

log "1/8 Memasang paket sistem (nginx, mysql, git, ufw)"
apt-get update -y
apt-get install -y curl git nginx mysql-server ufw ca-certificates gnupg openssl
systemctl enable --now mysql nginx

log "2/8 Memasang Node.js 20 LTS + PM2"
if ! command -v node >/dev/null || [ "$(node -v | cut -c2- | cut -d. -f1)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi
command -v pm2 >/dev/null || npm install -g pm2
node -v

log "3/8 Mengambil kode aplikasi ($BRANCH)"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" fetch origin "$BRANCH"
  git -C "$APP_DIR" checkout -B "$BRANCH" "origin/$BRANCH"
else
  mkdir -p "$(dirname "$APP_DIR")"
  git clone -b "$BRANCH" "$REPO" "$APP_DIR"
fi
cd "$APP_DIR"

FIRST_INSTALL=0
if [ ! -f .env ]; then
  FIRST_INSTALL=1
  log "4/8 Membuat database MySQL & file .env"
  DB_PASS=$(openssl rand -hex 16)
  ADMIN_PASS=$(openssl rand -base64 12 | tr -dc 'A-Za-z0-9' | head -c 12)
  mysql -uroot <<SQL
CREATE DATABASE IF NOT EXISTS \`$DB_NAME\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '$DB_USER'@'localhost' IDENTIFIED BY '$DB_PASS';
ALTER USER '$DB_USER'@'localhost' IDENTIFIED BY '$DB_PASS';
GRANT ALL PRIVILEGES ON \`$DB_NAME\`.* TO '$DB_USER'@'localhost';
FLUSH PRIVILEGES;
SQL
  if [ -n "$DOMAIN" ]; then APP_URL="https://$DOMAIN"; else APP_URL="http://$(curl -fs4 https://api.ipify.org || hostname -I | awk '{print $1}')"; fi
  cat > .env <<ENV
NODE_ENV=production
PORT=$PORT
APP_URL=$APP_URL
JWT_SECRET=$(openssl rand -hex 32)
JWT_EXPIRES=7d
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=$DB_USER
DB_PASSWORD=$DB_PASS
DB_NAME=$DB_NAME
FONNTE_TOKEN=
UPLOAD_DIR=uploads
SEED_ADMIN_EMAIL=superadmin@bintangmotor.local
SEED_ADMIN_PASSWORD=$ADMIN_PASS
ENV
  chmod 600 .env
else
  log "4/8 File .env sudah ada, dipakai apa adanya"
  if [ -n "$DOMAIN" ]; then sed -i "s#^APP_URL=.*#APP_URL=https://$DOMAIN#" .env; fi
fi

log "5/8 Install dependency & build aplikasi"
npm ci --no-audit --no-fund
npm run build

log "6/8 Migrasi database & data awal"
npm run db:migrate
npm run db:seed
mkdir -p uploads

log "7/8 Menjalankan aplikasi dengan PM2"
if pm2 describe bintang-approval >/dev/null 2>&1; then
  pm2 restart bintang-approval --update-env
else
  pm2 start deploy/ecosystem.config.cjs
fi
pm2 save
pm2 startup systemd -u root --hp /root >/dev/null || true
systemctl enable pm2-root >/dev/null 2>&1 || true

log "8/8 Konfigurasi Nginx & firewall"
SERVER_NAME=${DOMAIN:-_}
cat > /etc/nginx/sites-available/bintang-approval <<NGINX
server {
    listen 80;
    listen [::]:80;
    server_name $SERVER_NAME;
    client_max_body_size 10M;

    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 120s;
    }
}
NGINX
ln -sf /etc/nginx/sites-available/bintang-approval /etc/nginx/sites-enabled/bintang-approval
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

ufw allow OpenSSH >/dev/null
ufw allow 'Nginx Full' >/dev/null
ufw --force enable >/dev/null

if [ -n "$DOMAIN" ]; then
  log "SSL Let's Encrypt untuk $DOMAIN"
  apt-get install -y certbot python3-certbot-nginx
  if [ -n "$EMAIL" ]; then CB_MAIL=(-m "$EMAIL"); else CB_MAIL=(--register-unsafely-without-email); fi
  certbot --nginx -d "$DOMAIN" "${CB_MAIL[@]}" --agree-tos --non-interactive --redirect || echo "SSL gagal: pastikan DNS $DOMAIN sudah mengarah ke IP VPS ini, lalu jalankan ulang."
fi

# Backup harian jam 02:00
( crontab -l 2>/dev/null | grep -v backup-mysql.sh; echo "0 2 * * * $APP_DIR/deploy/backup-mysql.sh >> /var/log/bintang-backup.log 2>&1" ) | crontab -

sleep 2
URL=$(grep ^APP_URL .env | cut -d= -f2-)
echo
echo "=============================================================="
if curl -fs "http://127.0.0.1:$PORT/api/health" >/dev/null; then
  echo " ✅ Aplikasi berjalan: $URL"
else
  echo " ⚠️  Aplikasi belum merespons. Cek log: pm2 logs bintang-approval"
fi
if [ "$FIRST_INSTALL" = "1" ]; then
  echo " Login awal : superadmin@bintangmotor.local"
  echo " Password   : $(grep ^SEED_ADMIN_PASSWORD .env | cut -d= -f2-)"
  echo " (segera ganti password di menu Profil)"
fi
echo " Update versi baru: jalankan ulang skrip ini."
echo "=============================================================="
