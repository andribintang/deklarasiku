# Deploy otomatis ke VPS (GitHub Actions)

Setiap ada perubahan masuk ke `main`, workflow `.github/workflows/deploy.yml`
login ke VPS dan menjalankan `deploy/update.sh` (pull, build, migrasi, restart PM2).
Tidak perlu lagi menjalankan SSH dari komputer sendiri.

## Setup sekali saja

### 1. Di VPS (login root seperti biasa), buat key khusus deploy

```bash
ssh-keygen -t ed25519 -N "" -C github-deploy-deklarasiku -f /root/.ssh/gh_deploy_deklarasiku
echo "command=\"curl -fsSL https://raw.githubusercontent.com/andribintang/deklarasiku/main/deploy/update.sh -o /root/deklarasiku-update.sh && bash /root/deklarasiku-update.sh\",no-port-forwarding,no-X11-forwarding,no-agent-forwarding,no-pty $(cat /root/.ssh/gh_deploy_deklarasiku.pub)" >> /root/.ssh/authorized_keys
cat /root/.ssh/gh_deploy_deklarasiku
```

Key ini dibatasi `command=...`: siapa pun yang memegangnya **hanya bisa menjalankan
update deklarasiku**, tidak bisa membuka shell root atau menyentuh aplikasi lain.

### 2. Di GitHub: Settings > Secrets and variables > Actions > New repository secret

| Name          | Value                                                                 |
|---------------|-----------------------------------------------------------------------|
| `VPS_SSH_KEY` | seluruh isi output `cat` di atas (dari `-----BEGIN` sampai `-----END ... KEY-----`) |
| `VPS_HOST`    | `103.163.139.254`                                                     |

Jangan kirim isi key ini lewat chat/email.

### 3. Uji

GitHub > tab **Actions** > **Deploy ke VPS** > **Run workflow**. Hijau = VPS sudah versi terbaru.

## Mencabut akses

Hapus baris `github-deploy-deklarasiku` dari `/root/.ssh/authorized_keys` di VPS,
dan hapus secret `VPS_SSH_KEY` di GitHub.
