import { Router } from 'express';
import { ah, checkPassword, hashPassword, HttpError, loadUser, normalizePhone, requireAuth, requireImpersonator, signToken, tokenFor } from '../auth.js';
import { changePwByUser, clearFileCookie, clientIp, loginByAccount, loginByIp, registerByIp } from '../security.js';
import { passwordProblem } from '../../shared/password.js';
import { exec, one, q } from '../db.js';
import { ADMIN_ROLES, isBranchRole } from '../../shared/config.js';

export const router = Router();

/** Hash acak untuk menyamakan waktu respons login saat email tidak terdaftar. */
const DUMMY_HASH = '$2a$10$CPWkwpkfOQ/JIP//5hz3.OFiDLNaJSctgyNVs6tO68dLXzF5f.XfW';

async function profile(id: number) {
  const u = await loadUser(id);
  const row = await one<any>('SELECT signature, area_operasional, wilayah, password_changed_at FROM users WHERE id = ?', [id]);
  const ids = u?.cabang_ids || [];
  const cab = ids.length ? await q<any>(`SELECT id, name FROM cabang WHERE id IN (${ids.map(() => '?').join(',')})`, ids) : [];
  const primary = cab.find((c: any) => Number(c.id) === Number(u?.cabang_id)) || cab[0];
  return {
    ...u,
    token_version: undefined,
    must_change_password: undefined,
    cabang_name: primary?.name || null,
    cabang_names: cab.map((c: any) => c.name),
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
    const ip = clientIp(req);
    const acct = `${ip}|${email}`;
    loginByIp.check(ip, 'percobaan login gagal');
    loginByAccount.check(acct, 'percobaan login gagal');
    const row = await one<any>('SELECT * FROM users WHERE email = ?', [email]);
    // bcrypt tetap dijalankan walau email tidak ada, agar waktu respons tidak membocorkan email terdaftar
    const ok = await checkPassword(password, row?.password_hash || DUMMY_HASH);
    if (!row || !ok) {
      loginByIp.hit(ip);
      loginByAccount.hit(acct);
      throw new HttpError(401, 'Email atau password salah');
    }
    loginByAccount.reset(acct);
    await exec('UPDATE users SET last_login_at = NOW() WHERE id = ?', [row.id]);
    res.json({ token: signToken(row.id, Number(row.token_version || 0)), user: await profile(row.id) });
  }),
);

router.post(
  '/register',
  ah(async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const name = String(req.body?.display_name || '').trim();
    registerByIp.check(clientIp(req), 'pendaftaran dari jaringan ini');
    if (!email || !name) throw new HttpError(400, 'Nama, email, dan password wajib diisi');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 190) throw new HttpError(400, 'Format email tidak valid');
    if (name.length > 150) throw new HttpError(400, 'Nama terlalu panjang');
    const pwErr = passwordProblem(password, email);
    if (pwErr) throw new HttpError(400, pwErr);
    if (await one('SELECT id FROM users WHERE email = ?', [email])) throw new HttpError(409, 'Email sudah terdaftar');
    const r = await exec(
      // Password dipilih sendiri saat daftar → tidak perlu dipaksa ganti
      'INSERT INTO users (email, password_hash, display_name, role, phone_number, cabang_id, cabang_ids, is_active, password_changed_at) VALUES (?,?,?,?,?,?,?,0,NOW())',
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
    registerByIp.hit(clientIp(req));
    await notifyPendingRegistration(r.insertId).catch((e) => console.error('notif pendaftar gagal:', e));
    res.json({ token: signToken(r.insertId, 0), user: await profile(r.insertId) });
  }),
);

/** Beri notifikasi ke semua Super Admin aktif bahwa ada pendaftar baru yang menunggu persetujuan. */
async function notifyPendingRegistration(userId: number) {
  const u = await one<any>('SELECT u.display_name, u.email, c.name AS cabang_name FROM users u LEFT JOIN cabang c ON c.id = u.cabang_id WHERE u.id = ?', [userId]);
  if (!u) return;
  const admins = await q<any>("SELECT id FROM users WHERE role = 'SUPER_ADMIN' AND is_active = 1");
  const msg = `${u.display_name} (${u.email})${u.cabang_name ? ` dari cabang ${u.cabang_name}` : ''} mendaftar dan menunggu persetujuan Anda.`;
  for (const a of admins)
    await exec('INSERT INTO notifications (user_id, title, message, link) VALUES (?, ?, ?, ?)', [a.id, 'Pendaftar baru menunggu persetujuan', msg, '/management?tab=users&status=pending']);
}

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
    if (req.body.email !== undefined) {
      const email = String(req.body.email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Format email tidak valid');
      if (email !== u.email) {
        if (await one('SELECT id FROM users WHERE email = ? AND id <> ?', [email, u.id])) throw new HttpError(409, 'Email sudah dipakai user lain');
        sets.push('email = ?');
        vals.push(email);
      }
    }
    // Cabang utama: hanya role admin yang boleh mengubah sendiri (user lain cukup saat onboarding, belum punya cabang).
    // Untuk user multi-cabang, cabang utama lama diganti yang baru.
    const canEditCabang = ADMIN_ROLES.includes(u.role) || !u.cabang_ids.length;
    if (req.body.cabang_id !== undefined && canEditCabang) {
      const cid = Number(req.body.cabang_id) || null;
      if (!cid && isBranchRole(u.role)) throw new HttpError(400, 'Cabang wajib dipilih');
      if (cid && !(await one('SELECT id FROM cabang WHERE id = ? AND is_active = 1', [cid]))) throw new HttpError(400, 'Cabang tidak ditemukan');
      if (cid !== (u.cabang_id ? Number(u.cabang_id) : null)) {
        const rest = u.cabang_ids.filter((x) => x !== Number(u.cabang_id) && x !== cid);
        sets.push('cabang_id = ?', 'cabang_ids = ?');
        vals.push(cid, JSON.stringify(cid ? [cid, ...rest] : rest));
      }
    }
    if (sets.length) await exec(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...vals, u.id]);
    res.json({ user: await profile(u.id) });
  }),
);

router.post(
  '/change-password',
  requireAuth(true),
  ah(async (req, res) => {
    if (req.user!.impersonated_by) throw new HttpError(403, 'Tidak dapat mengganti password saat impersonasi');
    const key = String(req.user!.id);
    changePwByUser.check(key, 'percobaan password lama yang salah');
    const row = await one<any>('SELECT password_hash FROM users WHERE id = ?', [req.user!.id]);
    if (!(await checkPassword(String(req.body?.old_password || ''), row.password_hash))) {
      changePwByUser.hit(key);
      throw new HttpError(400, 'Password lama salah');
    }
    changePwByUser.reset(key);
    const np = String(req.body?.new_password || '');
    const pwErr = passwordProblem(np, req.user!.email);
    if (pwErr) throw new HttpError(400, pwErr);
    if (np === String(req.body?.old_password || '')) throw new HttpError(400, 'Password baru harus berbeda dari password lama');
    // token_version naik → sesi di perangkat lain berakhir; perangkat ini langsung menerima token baru
    await exec('UPDATE users SET password_hash = ?, password_changed_at = NOW(), token_version = token_version + 1 WHERE id = ?', [
      await hashPassword(np),
      req.user!.id,
    ]);
    res.json({ ok: true, token: await tokenFor(req.user!.id) });
  }),
);

/** SUPER_ADMIN masuk sebagai user lain untuk menguji alur */
router.post(
  '/impersonate',
  requireAuth(true),
  requireImpersonator,
  ah(async (req, res) => {
    const target = await loadUser(Number(req.body?.user_id));
    if (!target) throw new HttpError(404, 'User tidak ditemukan');
    // Saat sedang impersonasi, ganti langsung ke user lain dengan tetap mengingat super admin asli
    const orig = req.user!.impersonated_by || req.user!.id;
    const origUser = await loadUser(orig);
    // Token impersonasi diikat ke versi token Super Admin asli (ganti password Super Admin = semua impersonasi berakhir)
    res.json({ token: target.id === orig ? await tokenFor(orig) : signToken(target.id, origUser!.token_version, orig), user: await profile(target.id) });
  }),
);

/** Kembali ke akun super admin asli */
router.post(
  '/stop-impersonate',
  requireAuth(true),
  ah(async (req, res) => {
    const orig = req.user!.impersonated_by;
    if (!orig) throw new HttpError(400, 'Tidak sedang impersonasi');
    res.json({ token: await tokenFor(orig), user: await profile(orig) });
  }),
);

/** Keluar: hapus cookie akses file lampiran. */
router.post('/logout', (_req, res) => {
  clearFileCookie(res);
  res.json({ ok: true });
});
