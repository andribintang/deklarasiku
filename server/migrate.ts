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
// Kolom tambahan tabel users (ditambahkan setelah tabel dibuat)
{
  const [cols] = await conn.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users'", [env.DB_NAME]);
  const have = new Set((cols as any[]).map((c) => c.COLUMN_NAME));
  if (!have.has('password_changed_at')) {
    await conn.query('ALTER TABLE users ADD COLUMN password_changed_at DATETIME NULL AFTER last_login_at');
    console.log('+ kolom users.password_changed_at');
  }
}
await conn.end();
console.log(`Migrasi selesai: database ${env.DB_NAME} siap. Skema ditulis ke database/schema.sql`);
