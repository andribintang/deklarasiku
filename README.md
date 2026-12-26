# System Approval Terpadu — Bintang Motor (H2)

Sistem persetujuan terpadu untuk operasional bengkel: **Deklarasi Pengeluaran Bengkel, Jasa Pihak Ke-3, Pembelian Spare Part (APR), Fee Mediator, Deklarasi Kegiatan Servis, dan Cancel Invoice**, dengan 10 role, approval multi-tingkat, laporan + ekspor Excel, cetak formulir A4 bertanda tangan digital, dan notifikasi WhatsApp (Fonnte).

Versi ini adalah implementasi ulang blueprint (React + Firebase) memakai **MySQL** dan **server Node.js sendiri** sehingga bisa di-hosting di VPS.

## Stack

| Lapisan | Teknologi |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 6, Tailwind CSS v4, React Router v7, Recharts, ExcelJS, Fuse.js, react-signature-canvas |
| Backend | Node.js 20+, Express 4, mysql2, JWT + bcrypt, multer (upload) |
| Database | MySQL 8 / MariaDB 10.6+ |
| Notifikasi | Fonnte WhatsApp Gateway, antrean tersimpan di tabel `wa_queue` dengan jeda kirim |

### Perbedaan dari blueprint Firebase

| Blueprint (Firebase) | Versi ini (MySQL + VPS) |
| --- | --- |
| Firebase Auth | Login email/password, password di-hash bcrypt, sesi JWT |
| Firestore 21 koleksi | Tabel MySQL; item pengajuan di tabel detail terpisah; riwayat approval di `approval_logs` |
| `firestore.rules` | Pengecekan role & cabang di setiap endpoint API |
| `onSnapshot` real-time | Polling ringan (badge tiap 20 detik, monitoring tiap 30 detik) |
| Antrean WA di memori | Antrean WA di tabel `wa_queue` (tahan restart, ada riwayat & status kirim) |
| Notifikasi dipicu dari browser | Notifikasi dipicu dari server saat status berubah (tidak bisa dilewati) |

## Struktur

```
shared/config.ts      # Role, status, alur approval & definisi field 6 modul (dipakai server + web)
shared/masters.ts     # Definisi master data (CRUD generik)
server/index.ts       # Entry Express + Vite (dev) / file statis (produksi) + worker WA
server/schema.ts      # DDL MySQL (tabel transaksi dibangun dari shared/config.ts)
server/migrate.ts     # npm run db:migrate  -> membuat/menyinkronkan tabel + menulis database/schema.sql
server/seed.ts        # npm run db:seed     -> super admin, cabang contoh, kategori, template WA
server/wa.ts          # Template WA (22 trigger), routing penerima, antrean Fonnte
server/routes/        # auth, admin (user, pengaturan, template), masters, transactions (mesin approval), reports
src/                  # Aplikasi React
deploy/               # Contoh konfigurasi PM2, Nginx, skrip backup
database/schema.sql   # Skema SQL siap import (phpMyAdmin)
```

Menambah field ke sebuah modul cukup di `shared/config.ts`, lalu jalankan `npm run db:migrate` (kolom baru ditambahkan otomatis).

## Alur approval

| Modul | Tahapan |
| --- | --- |
| Deklarasi Bengkel / Pihak Ke-3 | Draft → Kabeng (verifikasi per item) → [ADH* + Service Manager] → Selesai |
| Pembelian Spare Part | Draft → Kabeng (verifikasi per item) → [ADH* + Koordinator HO + Service Manager] → Selesai |
| Fee Mediator | Draft → Kabeng → [ADH* + Service Manager + Manajer Operasional + Manajer Finance] → Selesai |
| Kegiatan Servis | Draft → Kabeng → [ADH* + Service Manager + Manajer Finance] → Selesai |
| Cancel Invoice | Kabeng → [ADH* + HO] → Selesai (lalu wajib isi No. Invoice Pengganti) |

Tahap di dalam `[ ]` berjalan **paralel** setelah Kepala Bengkel menyetujui (status *Menunggu Approval (Paralel)*): semua approver langsung mendapat notifikasi, boleh menyetujui dalam urutan apa pun dan bersamaan. Dokumen **Selesai** setelah semua tahap tersebut menyetujui. Tolak / Revisi oleh salah satu approver langsung menghentikan pengajuan.

\* hanya jika cabang mengaktifkan *Approval ADH*. Super Admin dapat menyetujui di tahap mana pun, melakukan **rollback** (≤ 15 hari) dan **impersonasi** user.

## Menjalankan di komputer lokal (XAMPP)

1. Jalankan MySQL dari XAMPP Control Panel.
2. Pasang Node.js 20 LTS atau lebih baru.
3. Di folder proyek:
   ```bash
   npm install
   copy .env.example .env      # Windows (Linux/Mac: cp .env.example .env)
   ```
   Ubah `.env`: `NODE_ENV=development`, `DB_USER=root`, `DB_PASSWORD=` (kosong untuk XAMPP default), `APP_URL=http://localhost:3000`.
4. Buat tabel & data awal:
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
5. `npm run dev` lalu buka http://localhost:3000 dan login `superadmin@bintangmotor.local` / `admin123` (aplikasi langsung meminta password baru).

## Deploy ke VPS — cara cepat (satu perintah)

Login ke VPS sebagai root lalu jalankan:

```bash
curl -fsSL https://raw.githubusercontent.com/andribintang/deklarasiku/main/deploy/install.sh | bash
# dengan domain + SSL:
curl -fsSL https://raw.githubusercontent.com/andribintang/deklarasiku/main/deploy/install.sh | DOMAIN=approval.domainanda.com EMAIL=admin@domainanda.com bash
```

Perintah `curl` di atas hanya berlaku selama repo publik. Untuk repo privat, lihat [deploy/AUTO-DEPLOY.md](deploy/AUTO-DEPLOY.md#menjadikan-repo-privat).

Skrip memasang Nginx, MySQL, Node.js 20, PM2, membuat database + `.env` (password & JWT secret acak), build, migrasi, seed, firewall, backup harian, lalu menampilkan URL dan password super admin. Jalankan ulang skrip yang sama untuk update ke versi terbaru.

## Deploy ke VPS manual (Ubuntu 22.04/24.04, tanpa panel)

```bash
# 1. Paket dasar
sudo apt update && sudo apt install -y nginx mysql-server git
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - && sudo apt install -y nodejs
sudo npm i -g pm2

# 2. Database
sudo mysql -e "CREATE DATABASE bintang_approval CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'bintang'@'localhost' IDENTIFIED BY 'PASSWORD_KUAT';
GRANT ALL ON bintang_approval.* TO 'bintang'@'localhost'; FLUSH PRIVILEGES;"

# 3. Aplikasi
sudo mkdir -p /var/www && cd /var/www
sudo git clone https://github.com/andribintang/deklarasiku.git bintang-approval
sudo chown -R $USER: bintang-approval && cd bintang-approval
cp .env.example .env && nano .env      # isi DB_*, APP_URL, JWT_SECRET (openssl rand -hex 32)
npm ci
npm run build
npm run db:migrate && npm run db:seed

# 4. Jalankan dengan PM2 (otomatis hidup saat reboot)
pm2 start deploy/ecosystem.config.cjs && pm2 save && pm2 startup

# 5. Nginx + SSL
sudo cp deploy/nginx.conf /etc/nginx/sites-available/bintang-approval   # ganti server_name
sudo ln -s /etc/nginx/sites-available/bintang-approval /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo apt install -y certbot python3-certbot-nginx && sudo certbot --nginx -d approval.domainanda.com
```

**Update versi baru:** `git pull && npm ci && npm run build && npm run db:migrate && pm2 restart bintang-approval`

**Backup harian:** tambahkan ke `crontab -e`: `0 2 * * * /var/www/bintang-approval/deploy/backup-mysql.sh`

### Jika memakai panel (aaPanel / CyberPanel / cPanel)
- Buat database MySQL lewat panel, isi kredensialnya di `.env`.
- Gunakan menu **Node.js project / Node.js App** di panel: root folder = folder proyek, startup file = `dist-server/index.js`, port = `3000`, env `NODE_ENV=production`.
- Jalankan `npm ci && npm run build && npm run db:migrate && npm run db:seed` lewat terminal panel.
- Arahkan domain ke aplikasi (reverse proxy ke port 3000) dan aktifkan SSL dari panel.

## WhatsApp (Fonnte)

Masuk sebagai admin → **Pengaturan** → isi Token Fonnte, centang *Aktifkan*, atur jeda kirim (default 5 detik) → *Cek Koneksi Perangkat*. Template pesan dan role penerima diatur di menu **Template WA** (ada live preview dan tombol kirim uji coba). Aturan penerima: Kabeng/ADH hanya dari cabangnya, Admin Cabang hanya pemohon asli, role HO menerima semua cabang.

## Keamanan
- Ganti `JWT_SECRET` dan password super admin sebelum dipakai.
- Semua akses data dibatasi role & cabang di server; data dihapus secara *soft delete* (kolom `deleted_at`).
- Upload dibatasi gambar/PDF maks 5 MB, disimpan di folder `uploads/` (ikut di-backup oleh skrip).
