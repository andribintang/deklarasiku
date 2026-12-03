// Perlindungan dasar: pembatas percobaan (login, daftar, dll), cookie sesi untuk file lampiran,
// dan pengenalan jenis file dari isinya (bukan dari nama / label kiriman browser).
import type { Request, Response } from 'express';
import { env } from './env.js';
import { HttpError } from './httpError.js';

// ------------------------------------------------------------------ pembatas percobaan (in-memory, 1 proses PM2)
interface Bucket {
  hits: number[];
  lockedUntil: number;
}

export class Limiter {
  private buckets = new Map<string, Bucket>();
  constructor(
    private max: number,
    private windowMs: number,
    private lockMs = windowMs,
  ) {
    // Bersihkan entri kedaluwarsa agar memori tidak terus bertambah
    setInterval(() => {
      const now = Date.now();
      for (const [k, b] of this.buckets) if (b.lockedUntil < now && !b.hits.some((t) => t > now - this.windowMs)) this.buckets.delete(k);
    }, 60_000).unref();
  }

  /** Lempar 429 bila kunci sedang diblokir. */
  check(key: string, what = 'percobaan') {
    const b = this.buckets.get(key);
    const now = Date.now();
    if (b && b.lockedUntil > now) {
      const min = Math.ceil((b.lockedUntil - now) / 60_000);
      throw new HttpError(429, `Terlalu banyak ${what}. Coba lagi dalam ${min} menit.`);
    }
  }

  /** Catat satu percobaan (gagal); blokir bila melewati batas. */
  hit(key: string) {
    const now = Date.now();
    const b = this.buckets.get(key) || { hits: [], lockedUntil: 0 };
    b.hits = b.hits.filter((t) => t > now - this.windowMs);
    b.hits.push(now);
    if (b.hits.length >= this.max) {
      b.lockedUntil = now + this.lockMs;
      b.hits = [];
    }
    this.buckets.set(key, b);
  }

  reset(key: string) {
    this.buckets.delete(key);
  }
}

const MIN = 60_000;
/** Login gagal: 5x per akun+IP dalam 15 menit → kunci 15 menit; 30x per IP (mis. menebak banyak email) → kunci 30 menit. */
export const loginByAccount = new Limiter(5, 15 * MIN);
export const loginByIp = new Limiter(30, 15 * MIN, 30 * MIN);
/** Pendaftaran akun baru: 5 per IP per jam. */
export const registerByIp = new Limiter(5, 60 * MIN);
/** Ganti password (cek password lama) gagal: 5x per user per 15 menit. */
export const changePwByUser = new Limiter(5, 15 * MIN);
/** Kirim WA manual: 20 pesan per user per jam. */
export const notifyByUser = new Limiter(20, 60 * MIN);

export const clientIp = (req: Request) => req.ip || req.socket.remoteAddress || 'unknown';

// ------------------------------------------------------------------ cookie sesi khusus file lampiran
// Token login disimpan di browser (localStorage) dan dikirim lewat header; <img>/<a> ke /uploads tidak bisa
// mengirim header, jadi token yang sama disalin ke cookie HttpOnly yang hanya berlaku untuk path /uploads.
export const FILE_COOKIE = 'bm_file';
const cookieBase = () => `Path=/uploads; HttpOnly; SameSite=Lax${env.NODE_ENV === 'production' ? '; Secure' : ''}`;

export function readCookie(req: Request, name: string): string {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return '';
      }
    }
  }
  return '';
}

export function setFileCookie(req: Request, res: Response, token: string) {
  if (readCookie(req, FILE_COOKIE) === token || res.headersSent) return;
  res.append('Set-Cookie', `${FILE_COOKIE}=${encodeURIComponent(token)}; ${cookieBase()}; Max-Age=${7 * 24 * 3600}`);
}

export function clearFileCookie(res: Response) {
  res.append('Set-Cookie', `${FILE_COOKIE}=; ${cookieBase()}; Max-Age=0`);
}

// ------------------------------------------------------------------ jenis file dari isi (magic bytes)
export type UploadKind = { ext: string; mime: string };

export function detectFile(buf: Buffer): UploadKind | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', mime: 'image/png' };
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  if (/^GIF8[79]a$/.test(buf.toString('latin1', 0, 6))) return { ext: 'gif', mime: 'image/gif' };
  if (buf.toString('latin1', 0, 5) === '%PDF-') return { ext: 'pdf', mime: 'application/pdf' };
  return null;
}

/** Ekstensi yang boleh tampil langsung di browser; selain ini (mis. file lama .html/.svg) dipaksa diunduh. */
export const SAFE_UPLOAD_EXT = /\.(jpe?g|png|webp|gif|pdf)$/i;
