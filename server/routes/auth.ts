import { Router } from 'express';
import { ah, checkPassword, hashPassword, HttpError, loadUser, normalizePhone, requireAuth, requireRole, signToken } from '../auth.js';
import { exec, one } from '../db.js';

export const router = Router();

async function profile(id: number) {
  const u = await loadUser(id);
  const row = await one<any>('SELECT signature, area_operasional, wilayah, password_changed_at FROM users WHERE id = ?', [id]);
  return {
    ...u,
    signature: row?.signature || null,
    area_operasional: row?.area_operasional,
    wilayah: row?.wilayah,
    // false = masih memakai password awal / hasil reset admin (belum pernah diganti sendiri)
    password_changed: !!row?.password_changed_at,
  };
}

router.post(
  '/login',
  ah(async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const row = await one<any>('SELECT * FROM users WHERE email = ?', [email]);
    if (!row || !(await checkPassword(password, row.password_hash))) throw new HttpError(401, 'Email atau password salah');
    await exec('UPDATE users SET last_login_at = NOW() WHERE id = ?', [row.id]);
    res.json({ token: signToken(row.id), user: await profile(row.id) });
  }),
);

router.post(
  '/register',
  ah(async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const name = String(req.body?.display_name || '').trim();
    if (!email || !name || password.length < 6) throw new HttpError(400, 'Nama, email, dan password (min. 6 karakter) wajib diisi');
    if (await one('SELECT id FROM users WHERE email = ?', [email])) throw new HttpError(409, 'Email sudah terdaftar');
    const r = await exec(
      'INSERT INTO users (email, password_hash, display_name, role, phone_number, cabang_id, cabang_ids, is_active) VALUES (?,?,?,?,?,?,?,0)',
      [
        email,
        await hashPassword(password),
        name,
        'ADMIN_CABANG',
        normalizePhone(req.body?.phone_number) || null,
        req.body?.cabang_id || null,
        JSON.stringify(req.body?.cabang_id ? [Number(req.body.cabang_id)] : []),
      ],
    );
    res.json({ token: signToken(r.insertId), user: await profile(r.insertId) });
  }),
);

router.get(
  '/me',
  requireAuth(true),
  ah(async (req, res) => {
    res.json({ user: { ...(await profile(req.user!.id)), impersonated_by: req.user!.impersonated_by || null } });
  }),
);

/** Lengkapi / ubah profil sendiri (field non-sensitif saja) */
router.put(
  '/me',
  requireAuth(true),
  ah(async (req, res) => {
    const u = req.user!;
    const sets: string[] = [];
    const vals: any[] = [];
    if (req.body.display_name) {
      sets.push('display_name = ?');
      vals.push(String(req.body.display_name).trim());
    }
    if (req.body.phone_number !== undefined) {
      const p = normalizePhone(req.body.phone_number);
      if (p.length < 10) throw new HttpError(400, 'Nomor WhatsApp tidak valid');
      sets.push('phone_number = ?');
      vals.push(p);
    }
    if (req.body.signature !== undefined) {
      const sig = String(req.body.signature || '');
      if (sig.length > 2_000_000) throw new HttpError(400, 'Ukuran tanda tangan terlalu besar');
      if (sig && !/^data:image\/(png|jpe?g|webp);base64,/.test(sig)) throw new HttpError(400, 'Format tanda tangan tidak valid');
      sets.push('signature = ?');
      vals.push(sig || null);
    }
    // Cabang hanya boleh di-set sendiri saat onboarding (belum punya cabang)
    if (req.body.cabang_id && !u.cabang_ids.length) {
      sets.push('cabang_id = ?', 'cabang_ids = ?');
      vals.push(Number(req.body.cabang_id), JSON.stringify([Number(req.body.cabang_id)]));
    }
    if (sets.length) await exec(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...vals, u.id]);
    res.json({ user: await profile(u.id) });
  }),
);

router.post(
  '/change-password',
  requireAuth(true),
  ah(async (req, res) => {
    const row = await one<any>('SELECT password_hash FROM users WHERE id = ?', [req.user!.id]);
    if (!(await checkPassword(String(req.body?.old_password || ''), row.password_hash))) throw new HttpError(400, 'Password lama salah');
    const np = String(req.body?.new_password || '');
    if (np.length < 6) throw new HttpError(400, 'Password baru minimal 6 karakter');
    if (np === String(req.body?.old_password || '')) throw new HttpError(400, 'Password baru harus berbeda dari password lama');
    await exec('UPDATE users SET password_hash = ?, password_changed_at = NOW() WHERE id = ?', [await hashPassword(np), req.user!.id]);
    res.json({ ok: true });
  }),
);

/** SUPER_ADMIN masuk sebagai user lain untuk menguji alur */
router.post(
  '/impersonate',
  requireAuth(),
  requireRole('SUPER_ADMIN'),
  ah(async (req, res) => {
    const target = await loadUser(Number(req.body?.user_id));
    if (!target) throw new HttpError(404, 'User tidak ditemukan');
    res.json({ token: signToken(target.id, req.user!.id), user: await profile(target.id) });
  }),
);

/** Kembali ke akun super admin asli */
router.post(
  '/stop-impersonate',
  requireAuth(true),
  ah(async (req, res) => {
    const orig = req.user!.impersonated_by;
    if (!orig) throw new HttpError(400, 'Tidak sedang impersonasi');
    res.json({ token: signToken(orig), user: await profile(orig) });
  }),
);
