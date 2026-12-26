#!/usr/bin/env bash
# =============================================================================
#  Menyiapkan VPS supaya deploy otomatis tetap jalan setelah repo GitHub privat.
#  Jalankan sebagai root di VPS SEBELUM repo dijadikan privat (lihat AUTO-DEPLOY.md).
#  Perintahnya sama untuk dua kali jalan:
#    1. pertama : membuat deploy key (hanya baca) dan menampilkan yang harus
#                 ditempel di GitHub;
#    2. kedua   : menguji key, lalu mengalihkan git dan perintah deploy ke key itu.
#  Tidak ada yang dialihkan sebelum key terbukti bisa membaca repo.
#  Tidak menyentuh aplikasi yang berjalan. Aman dijalankan ulang.
# =============================================================================
set -euo pipefail

APP_DIR=${APP_DIR:-/var/www/bintang-approval}
BRANCH=${BRANCH:-main}
REPO_SSH=${REPO_SSH:-git@github.com:andribintang/deklarasiku.git}
SSH_DIR=${SSH_DIR:-/root/.ssh}
KEY="$SSH_DIR/deklarasiku_repo"
KNOWN_HOSTS="$SSH_DIR/deklarasiku_known_hosts"
AUTH="$SSH_DIR/authorized_keys"
UPDATE_SH=/root/deklarasiku-update.sh
# Host key resmi GitHub: https://docs.github.com/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints
GITHUB_HOST_KEY='github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl'

log() { echo -e "\n==> $*"; }
die() { echo -e "\nGAGAL: $*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "jalankan sebagai root (sudo -i)."
[ -d "$APP_DIR/.git" ] || die "folder aplikasi $APP_DIR tidak ditemukan."
[ -f "$AUTH" ] || die "$AUTH tidak ditemukan."

log "1/4 Deploy key"
if [ ! -f "$KEY" ]; then
  ssh-keygen -q -t ed25519 -N "" -C deklarasiku-vps-readonly -f "$KEY"
  echo "Key baru dibuat: $KEY"
fi
echo "$GITHUB_HOST_KEY" > "$KNOWN_HOSTS"
GIT_SSH="ssh -i $KEY -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=yes -o UserKnownHostsFile=$KNOWN_HOSTS"

log "2/4 Menguji key ke GitHub"
# Pengaturan git "insteadOf" bisa membelokkan alamat SSH ke HTTPS tanpa login, sehingga
# uji ini lolos selama repo publik lalu deploy gagal setelah privat.
[ "$(git -C "$APP_DIR" ls-remote --get-url "$REPO_SSH")" = "$REPO_SSH" ] || die "git di server ini membelokkan alamat $REPO_SSH (cek: git config --get-regexp insteadof). Belum ada yang diubah."
if ! OUT=$(GIT_SSH_COMMAND="$GIT_SSH" git ls-remote "$REPO_SSH" "refs/heads/$BRANCH" 2>&1); then
  echo "$OUT"
  cat <<MSG

Belum ada yang diubah. Kalau pesan di atas "Permission denied (publickey)",
key ini belum didaftarkan di GitHub. Caranya:

  1. Buka https://github.com/andribintang/deklarasiku/settings/keys/new
  2. Title : VPS deklarasiku
  3. Key   : tempel satu baris ini

$(cat "$KEY.pub")

  4. JANGAN centang "Allow write access", lalu klik Add key.
  5. Jalankan lagi perintah yang sama di VPS.
MSG
  exit 2
fi
[ -n "$OUT" ] || die "branch $BRANCH tidak ditemukan di $REPO_SSH."
echo "Key bisa membaca repo."

log "3/4 Memeriksa perintah deploy di $AUTH"
NEW_CMD="cd $APP_DIR && git fetch origin $BRANCH && git show origin/$BRANCH:deploy/update.sh > $UPDATE_SH && bash $UPDATE_SH"
# Hanya baris key deploy deklarasiku; key lain di server ini tidak disentuh
MATCH=$(grep -cE '^command="[^"]*deklarasiku-update\.sh[^"]*"' "$AUTH" || true)
[ "$MATCH" = "1" ] || die "ditemukan $MATCH baris key deploy deklarasiku (harus tepat 1). Belum ada yang diubah."

log "4/4 Mengalihkan git dan perintah deploy"
git -C "$APP_DIR" config core.sshCommand "$GIT_SSH"
git -C "$APP_DIR" remote set-url origin "$REPO_SSH"
git -C "$APP_DIR" fetch origin "$BRANCH"

if grep -qF "command=\"$NEW_CMD\"" "$AUTH"; then
  echo "Perintah deploy sudah memakai key."
else
  BACKUP="$AUTH.bak-$(date +%Y%m%d-%H%M%S)"
  cp -p "$AUTH" "$BACKUP"
  TMP=$(mktemp "$SSH_DIR/.authorized_keys.XXXXXX")
  NEW_CMD="$NEW_CMD" awk '
    /^command="[^"]*deklarasiku-update\.sh[^"]*"/ {
      rest = $0; sub(/^command="[^"]*"/, "", rest)
      print "command=\"" ENVIRON["NEW_CMD"] "\"" rest; next
    }
    { print }' "$AUTH" > "$TMP"
  [ "$(wc -l < "$TMP")" = "$(awk 'END{print NR}' "$AUTH")" ] || { rm -f "$TMP"; die "hasil perubahan tidak sesuai; $AUTH tidak diubah."; }
  cat "$TMP" > "$AUTH"   # isi saja, supaya pemilik dan izin file tetap
  rm -f "$TMP"
  echo "Perintah deploy diperbarui. Salinan lama: $BACKUP"
fi

cat <<'MSG'

SIAP. Sebelum repo dijadikan privat, uji dulu:
  GitHub > Actions > Deploy ke VPS > Run workflow, tunggu sampai hijau.
Kalau hijau, repo aman dijadikan privat.
MSG
