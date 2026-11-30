// Data awal: super admin, contoh cabang, kategori, alasan cancel, template WA.
// Jalankan: npm run db:seed  (aman diulang; tidak menimpa data yang sudah ada)
import { exec, one, pool } from './db.js';
import { hashPassword } from './auth.js';
import { FALLBACK_TEMPLATES } from './wa.js';

const email = (process.env.SEED_ADMIN_EMAIL || 'superadmin@bintangmotor.local').toLowerCase();
const password = process.env.SEED_ADMIN_PASSWORD || 'admin123';

if (!(await one('SELECT id FROM users WHERE email = ?', [email]))) {
  await exec(
    "INSERT INTO users (email, password_hash, display_name, role, phone_number, is_active) VALUES (?, ?, 'Super Admin', 'SUPER_ADMIN', '6281200000000', 1)",
    [email, await hashPassword(password)],
  );
  console.log(`Super admin dibuat: ${email} / ${password}  (SEGERA ganti password!)`);
}

const cabang = [
  ['HO', 'HEAD OFFICE', 0],
  ['JKT', 'BINTANG MOTOR JAKARTA', 0],
  ['BDG', 'BINTANG MOTOR BANDUNG', 1],
];
for (const [code, name, adh] of cabang)
  await exec('INSERT IGNORE INTO cabang (code, name, adh_approval_active, area_operasional) VALUES (?, ?, ?, ?)', [code, name, adh, 'Jawa']);

if (!(await one('SELECT id FROM expense_categories LIMIT 1'))) {
  const cats = [
    ['ATK & CETAKAN', '6101', 'BENGKEL', 0],
    ['KEBERSIHAN & RUMAH TANGGA', '6102', 'BENGKEL', 0],
    ['BBM & TRANSPORTASI', '6103', 'BENGKEL', 1],
    ['KONSUMSI', '6104', 'BENGKEL', 1],
    ['PERBAIKAN & PEMELIHARAAN', '6105', 'BENGKEL', 0],
    ['JASA BUBUT', '5201', 'PIHAK_KETIGA', 0],
    ['JASA CAT & BODY REPAIR', '5202', 'PIHAK_KETIGA', 0],
    ['JASA DEREK', '5203', 'PIHAK_KETIGA', 0],
  ];
  for (const c of cats) await exec('INSERT INTO expense_categories (nama_kategori, no_akun, jenis, is_service_activity) VALUES (?,?,?,?)', c);
}
if (!(await one('SELECT id FROM alasan_cancel LIMIT 1'))) {
  for (const a of ['SALAH INPUT DATA KONSUMEN', 'SALAH INPUT JASA / PART', 'KONSUMEN BATAL SERVIS', 'PERUBAHAN METODE PEMBAYARAN'])
    await exec('INSERT INTO alasan_cancel (alasan) VALUES (?)', [a]);
}
if (!(await one('SELECT id FROM incentive_categories LIMIT 1'))) {
  for (const a of ['FLEET / INSTANSI', 'KOMUNITAS', 'EVENT'])
    await exec('INSERT INTO incentive_categories (name) VALUES (?)', [a]);
}
for (const f of FALLBACK_TEMPLATES)
  await exec('INSERT IGNORE INTO template_wa (trigger_event, name, content, allowed_roles, category) VALUES (?,?,?,?,?)', [
    f.trigger,
    f.name,
    f.content,
    JSON.stringify(f.allowedRoles),
    f.category,
  ]);
console.log('Seed selesai.');
await pool.end();
