// Membuat semua tabel (aman dijalankan berulang). Juga menulis database/schema.sql
import fs from 'node:fs';
import mysql from 'mysql2/promise';
import { env } from './env.js';
import { buildSchema } from './schema.js';

const sql = buildSchema();
fs.mkdirSync('database', { recursive: true });
fs.writeFileSync('database/schema.sql', `-- Dibuat otomatis oleh: npm run db:migrate\n-- Bisa juga di-import manual lewat phpMyAdmin.\n\n${sql}`);

const conn = await mysql.createConnection({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  multipleStatements: true,
});
await conn.query(`CREATE DATABASE IF NOT EXISTS \`${env.DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
await conn.query(`USE \`${env.DB_NAME}\``);
await conn.query(sql);

// Sinkron kolom baru (jika field ditambahkan di shared/config.ts setelah tabel dibuat)
const { MODULE_LIST } = await import('../shared/config.js');
const { sqlTypeOf } = await import('./schema.js');
for (const m of MODULE_LIST) {
  const sets: [string, any[]][] = [[m.table, m.headerFields]];
  if (m.itemsTable && m.itemFields) sets.push([m.itemsTable, m.itemFields]);
  for (const [table, fields] of sets) {
    const [cols] = await conn.query('SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?', [env.DB_NAME, table]);
    const have = new Set((cols as any[]).map((c) => c.COLUMN_NAME));
    for (const f of fields) {
      if (!have.has(f.name)) {
        await conn.query(`ALTER TABLE ${table} ADD COLUMN \`${f.name}\` ${sqlTypeOf(f)}`);
        console.log(`+ kolom ${table}.${f.name}`);
      }
    }
  }
}

// Alur approval paralel setelah Kabeng: pindahkan dokumen yang masih di status berjenjang lama
// (WAITING_ADH / WAITING_HO / WAITING_OPERATIONAL / WAITING_FINANCE / ...) ke WAITING_APPROVAL.
// Tahap sebelum status lama dianggap sudah disetujui. Aman dijalankan berulang.
{
  const { PARALLEL_STATUS, legacyApprovals, activeSteps, findStep } = await import('../shared/config.js');
  for (const m of MODULE_LIST) {
    const [rows] = await conn.query(
      `SELECT t.id, t.status, t.parallel_approvals, c.adh_approval_active FROM ${m.table} t LEFT JOIN cabang c ON c.id = t.cabang_id
       WHERE t.status LIKE 'WAITING%' AND t.status NOT IN ('WAITING_KABENG', ?)`,
      [PARALLEL_STATUS],
    );
    let n = 0;
    for (const r of rows as any[]) {
      const adh = !!Number(r.adh_approval_active);
      if (!findStep(m, r.status) || activeSteps(m, adh)[0]?.status === r.status) continue;
      let old: string[] = [];
      try {
        old = typeof r.parallel_approvals === 'string' ? JSON.parse(r.parallel_approvals) : r.parallel_approvals || [];
      } catch {
        old = [];
      }
      const approvals = legacyApprovals(m, adh, r.status, old);
      await conn.query(`UPDATE ${m.table} SET status = ?, parallel_approvals = ? WHERE id = ?`, [PARALLEL_STATUS, JSON.stringify(approvals), r.id]);
      n++;
    }
    if (n) console.log(`~ ${m.table}: ${n} dokumen dipindah ke approval paralel`);
  }
}

// Dokumen approval paralel yang semua tahapnya sudah disetujui tetapi masih "Menunggu Approval"
// (mis. tahap dihapus dari alur: Cancel Invoice tanpa ADH, atau tahap ADH yang dinonaktifkan) → Selesai.
// Dicatat di riwayat sebagai "Selesai otomatis". Aman dijalankan berulang.
{
  const { PARALLEL_STATUS, pendingSteps } = await import('../shared/config.js');
  for (const m of MODULE_LIST) {
    const [rows] = await conn.query(
      `SELECT t.id, t.status, t.cabang_id, t.parallel_approvals, c.adh_approval_active FROM ${m.table} t LEFT JOIN cabang c ON c.id = t.cabang_id
       WHERE t.status = ? AND t.deleted_at IS NULL`,
      [PARALLEL_STATUS],
    );
    let n = 0;
    for (const r of rows as any[]) {
      let approvals: string[] = [];
      try {
        approvals = typeof r.parallel_approvals === 'string' ? JSON.parse(r.parallel_approvals) : r.parallel_approvals || [];
      } catch {
        approvals = [];
      }
      if (pendingSteps(m, { ...r, parallel_approvals: approvals }).length) continue;
      await conn.query(`UPDATE ${m.table} SET status = 'FINISH', finished_at = NOW(), last_action_at = NOW() WHERE id = ? AND status = ?`, [r.id, PARALLEL_STATUS]);
      await conn.query(
        "INSERT INTO approval_logs (module, doc_id, action, status_from, status_to, user_name, role, notes) VALUES (?, ?, 'AUTO_FINISH', ?, 'FINISH', 'Sistem', NULL, ?)",
        [m.key, r.id, PARALLEL_STATUS, 'Semua approver pada alur terbaru sudah menyetujui'],
      );
      n++;
    }
    if (n) console.log(`~ ${m.table}: ${n} dokumen selesai otomatis (semua tahap alur terbaru sudah disetujui)`);
  }
}

// Hitung ulang total dokumen yang punya item tidak disetujui (dulu Kegiatan Servis tetap menghitungnya).
// Hanya field hasil hitungan yang berubah yang ditulis ulang. Aman dijalankan berulang.
for (const m of MODULE_LIST) {
  if (!m.itemsTable || !m.compute) continue;
  const [docs] = await conn.query(`SELECT t.* FROM ${m.table} t WHERE EXISTS (SELECT 1 FROM ${m.itemsTable} i WHERE i.parent_id = t.id AND i.is_approved = 0)`);
  let n = 0;
  for (const doc of docs as any[]) {
    const [items] = await conn.query(`SELECT * FROM ${m.itemsTable} WHERE parent_id = ? ORDER BY sort_order, id`, [doc.id]);
    const header: Record<string, any> = { ...doc };
    m.compute(header, items as any[]);
    const changed = m.headerFields.filter(
      (f) => f.computed && ['money', 'number', 'percent'].includes(f.type) && header[f.name] !== undefined && Number(header[f.name]) !== Number(doc[f.name]),
    );
    if (!changed.length) continue;
    await conn.query(`UPDATE ${m.table} SET ${changed.map((f) => `\`${f.name}\` = ?`).join(', ')} WHERE id = ?`, [...changed.map((f) => header[f.name]), doc.id]);
    n++;
  }
  if (n) console.log(`~ ${m.table}: total ${n} dokumen dihitung ulang (item tidak disetujui dikeluarkan)`);
}

// Spare Part multi vendor: vendor & Nomor APR kini per item. Item dokumen lama mewarisi vendor & APR dari header.
// Aman dijalankan berulang (hanya item yang belum punya vendor).
{
  const [r]: any = await conn.query(
    `UPDATE sparepart_purchase_items i JOIN sparepart_purchases p ON p.id = i.parent_id
     SET i.supplier_id = p.supplier_id, i.supplier = p.supplier, i.nomor_apr = p.nomor_apr
     WHERE (i.supplier_id IS NULL OR i.supplier_id = '') AND (i.supplier IS NULL OR i.supplier = '') AND p.supplier_id IS NOT NULL`,
  );
  if (r.affectedRows) console.log(`~ sparepart_purchase_items: ${r.affectedRows} item mewarisi vendor & Nomor APR dari header`);
}

// Kolom tambahan tabel users (ditambahkan setelah tabel dibuat)
{
  const [cols] = await conn.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users'", [env.DB_NAME]);
  const have = new Set((cols as any[]).map((c) => c.COLUMN_NAME));
  if (!have.has('password_changed_at')) {
    await conn.query('ALTER TABLE users ADD COLUMN password_changed_at DATETIME NULL AFTER last_login_at');
    console.log('+ kolom users.password_changed_at');
  }
  if (!have.has('approved_at')) {
    // approved_at NULL + is_active 0 = pendaftar baru yang menunggu persetujuan.
    // User yang sudah ada dianggap sudah disetujui (yang nonaktif = dinonaktifkan admin).
    await conn.query('ALTER TABLE users ADD COLUMN approved_at DATETIME NULL AFTER password_changed_at');
    await conn.query('UPDATE users SET approved_at = created_at WHERE approved_at IS NULL');
    console.log('+ kolom users.approved_at');
  }
  if (!have.has('token_version')) {
    // Naik setiap password diganti / di-reset admin → sesi login lama di perangkat lain otomatis berakhir
    await conn.query('ALTER TABLE users ADD COLUMN token_version INT NOT NULL DEFAULT 0 AFTER approved_at');
    console.log('+ kolom users.token_version');
  }
}
// Master mediator: status aktif (mediator nonaktif tidak muncul di form Fee Mediator)
{
  const [cols] = await conn.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'mediators'", [env.DB_NAME]);
  if (!(cols as any[]).some((c) => c.COLUMN_NAME === 'is_active')) {
    await conn.query('ALTER TABLE mediators ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1 AFTER rekening_nama');
    console.log('+ kolom mediators.is_active');
  }
}
await conn.end();
console.log(`Migrasi selesai: database ${env.DB_NAME} siap. Skema ditulis ke database/schema.sql`);
