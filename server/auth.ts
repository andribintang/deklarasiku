import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { env } from './env.js';
import { one, parseJson } from './db.js';
import type { Role } from '../shared/config.js';
import { isBranchRole } from '../shared/config.js';
import { HttpError } from './httpError.js';
import { setFileCookie } from './security.js';

export interface AuthUser {
  id: number;
  email: string;
  display_name: string;
  role: Role;
  cabang_id: number | null;
  cabang_ids: number[];
  phone_number: string | null;
  is_active: boolean;
  token_version: number;
  /** masih memakai password awal / hasil reset admin */
  must_change_password: boolean;
  /** id super admin asli bila sedang impersonasi */
  impersonated_by?: number;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export { HttpError };

export const hashPassword = (p: string) => bcrypt.hash(p, 10);
export const checkPassword = (p: string, h: string) => bcrypt.compare(p, h);

/**
 * Token login. `v` = token_version user saat token dibuat: naik ketika password diganti / di-reset admin,
 * sehingga semua sesi lama di perangkat lain otomatis tidak berlaku.
 */
export function signToken(userId: number, version: number, impersonatedBy?: number) {
  return jwt.sign({ sub: userId, v: version, imp: impersonatedBy }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES, algorithm: 'HS256' } as jwt.SignOptions);
}

export function toAuthUser(row: any): AuthUser {
  const ids = parseJson<number[]>(row.cabang_ids, []).map(Number).filter(Boolean);
  if (row.cabang_id && !ids.includes(Number(row.cabang_id))) ids.unshift(Number(row.cabang_id));
  return {
    id: row.id,
    email: row.email,
    display_name: row.display_name,
    role: row.role,
    cabang_id: row.cabang_id,
    cabang_ids: ids,
    phone_number: row.phone_number,
    is_active: !!row.is_active,
    token_version: Number(row.token_version || 0),
    must_change_password: !row.password_changed_at,
  };
}

export async function loadUser(id: number): Promise<AuthUser | undefined> {
  const row = await one('SELECT * FROM users WHERE id = ?', [id]);
  return row ? toAuthUser(row) : undefined;
}

/** Token baru untuk user (memakai token_version terkini). */
export async function tokenFor(userId: number, impersonatedBy?: number) {
  const u = await loadUser(userId);
  if (!u) throw new HttpError(404, 'User tidak ditemukan');
  return signToken(u.id, u.token_version, impersonatedBy);
}

/**
 * Verifikasi token → user aktif. Dipakai API (header Authorization) dan file lampiran (cookie).
 * Token impersonasi juga dicek ke versi token Super Admin aslinya.
 */
export async function userFromToken(token: string): Promise<AuthUser> {
  if (!token) throw new HttpError(401, 'Silakan login terlebih dahulu');
  let payload: any;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    throw new HttpError(401, 'Sesi berakhir, silakan login ulang');
  }
  const user = await loadUser(Number(payload.sub));
  if (!user) throw new HttpError(401, 'User tidak ditemukan');
  if (payload.imp) {
    const orig = await loadUser(Number(payload.imp));
    if (!orig || !orig.is_active || orig.role !== 'SUPER_ADMIN' || Number(payload.v || 0) !== orig.token_version)
      throw new HttpError(401, 'Sesi berakhir, silakan login ulang');
    user.impersonated_by = orig.id;
  } else if (Number(payload.v || 0) !== user.token_version) {
    throw new HttpError(401, 'Password akun ini telah diganti, silakan login ulang');
  }
  return user;
}

/**
 * Wajib login. `allowInactive` untuk endpoint profil/onboarding (akun menunggu persetujuan,
 * atau user yang masih harus mengganti password awal).
 */
export function requireAuth(allowInactive = false) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const h = req.headers.authorization || '';
      const token = h.startsWith('Bearer ') ? h.slice(7) : '';
      const user = await userFromToken(token);
      if (!allowInactive) {
        if (!user.is_active) throw new HttpError(403, 'Akun menunggu persetujuan admin');
        // Password awal / hasil reset admin wajib diganti dulu sebelum memakai aplikasi (kecuali Super Admin sedang impersonasi)
        if (user.must_change_password && !user.impersonated_by)
          throw new HttpError(403, 'Ganti password awal Anda terlebih dahulu', { code: 'PASSWORD_CHANGE_REQUIRED' });
      }
      req.user = user;
      setFileCookie(req, res, token);
      next();
    } catch (e) {
      next(e);
    }
  };
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new HttpError(401, 'Silakan login'));
    if (!roles.includes(req.user.role)) return next(new HttpError(403, 'Anda tidak memiliki akses ke fitur ini'));
    next();
  };
}

/** SUPER_ADMIN, atau sesi impersonasi yang dimulai oleh SUPER_ADMIN (untuk ganti user langsung). */
export async function requireImpersonator(req: Request, _res: Response, next: NextFunction) {
  try {
    if (!req.user) throw new HttpError(401, 'Silakan login');
    if (req.user.role === 'SUPER_ADMIN' && !req.user.impersonated_by) return next();
    if (req.user.impersonated_by) {
      const orig = await loadUser(req.user.impersonated_by);
      if (orig?.role === 'SUPER_ADMIN' && orig.is_active) return next();
    }
    throw new HttpError(403, 'Anda tidak memiliki akses ke fitur ini');
  } catch (e) {
    next(e);
  }
}

/** Filter SQL cabang sesuai role user. Mengembalikan [klausa, params]. */
export function branchScope(user: AuthUser, column = 'cabang_id'): [string, any[]] {
  if (!isBranchRole(user.role)) return ['1=1', []];
  if (!user.cabang_ids.length) return ['1=0', []];
  return [`${column} IN (${user.cabang_ids.map(() => '?').join(',')})`, user.cabang_ids];
}

/** Normalisasi nomor WA ke format 62xxxxxxxx */
export function normalizePhone(p?: string | null): string {
  if (!p) return '';
  let s = String(p).replace(/[^0-9]/g, '');
  if (s.startsWith('0')) s = '62' + s.slice(1);
  else if (s.startsWith('8')) s = '62' + s;
  return s;
}

export const ah =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>) =>
  (req: Request, res: Response, next: NextFunction) =>
    fn(req, res, next).catch(next);
