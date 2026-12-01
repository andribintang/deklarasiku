import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { env } from './env.js';
import { one, parseJson } from './db.js';
import type { Role } from '../shared/config.js';
import { isBranchRole } from '../shared/config.js';

export interface AuthUser {
  id: number;
  email: string;
  display_name: string;
  role: Role;
  cabang_id: number | null;
  cabang_ids: number[];
  phone_number: string | null;
  is_active: boolean;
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

export class HttpError extends Error {
  constructor(public status: number, message: string, public data?: Record<string, unknown>) {
    super(message);
  }
}

export const hashPassword = (p: string) => bcrypt.hash(p, 10);
export const checkPassword = (p: string, h: string) => bcrypt.compare(p, h);

export function signToken(userId: number, impersonatedBy?: number) {
  return jwt.sign({ sub: userId, imp: impersonatedBy }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES } as jwt.SignOptions);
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
  };
}

export async function loadUser(id: number): Promise<AuthUser | undefined> {
  const row = await one('SELECT * FROM users WHERE id = ?', [id]);
  return row ? toAuthUser(row) : undefined;
}

/** Wajib login. `allowInactive` untuk endpoint profil/onboarding. */
export function requireAuth(allowInactive = false) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const h = req.headers.authorization || '';
      const token = h.startsWith('Bearer ') ? h.slice(7) : (req.query.token as string) || '';
      if (!token) throw new HttpError(401, 'Silakan login terlebih dahulu');
      let payload: any;
      try {
        payload = jwt.verify(token, env.JWT_SECRET);
      } catch {
        throw new HttpError(401, 'Sesi berakhir, silakan login ulang');
      }
      const user = await loadUser(Number(payload.sub));
      if (!user) throw new HttpError(401, 'User tidak ditemukan');
      if (!user.is_active && !allowInactive) throw new HttpError(403, 'Akun menunggu persetujuan admin');
      if (payload.imp) user.impersonated_by = Number(payload.imp);
      req.user = user;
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
