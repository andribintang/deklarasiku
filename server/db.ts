import mysql, { type ResultSetHeader } from 'mysql2/promise';
import { env } from './env.js';

export const pool = mysql.createPool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true,
  decimalNumbers: true,
  timezone: '+07:00',
  charset: 'utf8mb4',
});

// Samakan zona waktu sesi MySQL dengan WIB agar NOW()/CURRENT_TIMESTAMP konsisten
(pool as any).pool.on('connection', (conn: any) => conn.query("SET time_zone = '+07:00'"));

export async function q<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  const [rows] = await pool.query(sql, params);
  return rows as T[];
}

export async function one<T = any>(sql: string, params: any[] = []): Promise<T | undefined> {
  const rows = await q<T>(sql, params);
  return rows[0];
}

export async function exec(sql: string, params: any[] = []): Promise<ResultSetHeader> {
  const [res] = await pool.query(sql, params);
  return res as ResultSetHeader;
}

export function parseJson<T>(v: unknown, fallback: T): T {
  if (v === null || v === undefined || v === '') return fallback;
  if (typeof v !== 'string') return v as T;
  try {
    return JSON.parse(v) as T;
  } catch {
    return fallback;
  }
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await one<{ setting_value: unknown }>('SELECT setting_value FROM settings WHERE setting_key = ?', [key]);
  return row ? { ...fallback, ...parseJson<T>(row.setting_value, fallback) } : fallback;
}

export async function setSetting(key: string, value: unknown) {
  await exec(
    'INSERT INTO settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)',
    [key, JSON.stringify(value)],
  );
}
