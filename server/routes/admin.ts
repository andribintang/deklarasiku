import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { detectFile, notifyByUser } from '../security.js';
import { passwordProblem } from '../../shared/password.js';
import { ah, hashPassword, HttpError, normalizePhone, requireAuth, requireImpersonator, requireRole } from '../auth.js';
import { exec, getSetting, one, parseJson, pool, q, setSetting } from '../db.js';
import { env } from '../env.js';
import { ADMIN_ROLES, ROLES, type Role } from '../../shared/config.js';
import { META_DEFAULT } from '../meta.js';
import { getVapid, notifyUsers } from '../push.js';
import { getSmtp, sendMail, smtpErrorText, SMTP_DEFAULT, smtpReady, type SmtpSettings } from '../mail.js';
import { enqueueWA, FALLBACK_TEMPLATES, fonnteCheck, fonnteSend, getWASettings, renderTemplate, WA_DEFAULT, webhookUrl } from '../wa.js';

export const router = Router();

const COMPANY_DEFAULT = { name: 'Bintang Motor', logoUrl: '', address: '', phone: '' };
/** Tampilan aplikasi: ikon header sidebar + favicon tab browser (diatur Super Admin). */
// + meta Open Graph (judul, deskripsi, gambar) yang tampil saat link dibagikan di WhatsApp.
// + latar halaman login: bawaan, warna solid, gradasi 2 warna, atau gambar unggahan.
const LOGIN_BG_DEFAULT = {
  loginBgType: 'default',
  loginBgColor: '#991b1b',
  loginBgColor2: '#0f172a',
  loginBgAngle: 135,
  loginBgImageUrl: '',
  loginBgOverlay: 30,
};
export const BRANDING_DEFAULT = { appName: 'Bintang Motor', appSubtitle: 'System Approval H2', iconUrl: '', faviconUrl: '', ...META_DEFAULT, ...LOGIN_BG_DEFAULT };
const HEX = /^#[0-9a-f]{6}$/i;
const cleanHex = (v: unknown, def: string) => (HEX.test(String(v || '').trim()) ? String(v).trim().toLowerCase() : def);
const clampInt = (v: unknown, min: number, max: number, def: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def;
};
const UPLOAD_URL = /^\/uploads\/[\w.-]+$/;
const cleanUploadUrl = (v: unknown) => {
  const s = String(v || '').trim();
  if (!s) return '';
  if (!UPLOAD_URL.test(s)) throw new HttpError(400, 'URL gambar tidak valid, unggah ulang gambar');
  return s;
};
export const getBranding = () => getSetting('branding', BRANDING_DEFAULT);

function cleanLoginBg(b: any) {
  const type = ['default', 'solid', 'gradient', 'image'].includes(b.loginBgType) ? b.loginBgType : 'default';
  const img = cleanUploadUrl(b.loginBgImageUrl);
  if (type === 'image' && !img) throw new HttpError(400, 'Unggah gambar latar login terlebih dahulu');
  return {
    loginBgType: type,
    loginBgColor: cleanHex(b.loginBgColor, LOGIN_BG_DEFAULT.loginBgColor),
    loginBgColor2: cleanHex(b.loginBgColor2, LOGIN_BG_DEFAULT.loginBgColor2),
    loginBgAngle: clampInt(b.loginBgAngle, 0, 360, LOGIN_BG_DEFAULT.loginBgAngle),
    loginBgImageUrl: img,
    loginBgOverlay: clampInt(b.loginBgOverlay, 0, 80, LOGIN_BG_DEFAULT.loginBgOverlay),
  };
}

// ------------------------------------------------------------ publik (tanpa login)
router.get('/health', (_req, res) => res.json({ status: 'ok' }));
router.get(
  '/health/db',
  requireAuth(),
  requireRole(...ADMIN_ROLES),
  ah(async (_req, res) => {
    const r = await one<any>('SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()');
    res.json({ status: 'ok', tables: r?.n });
  }),
);
router.get(
  '/public/bootstrap',
  ah(async (_req, res) => {
    res.json({
      company: await getSetting('company', COMPANY_DEFAULT),
      branding: await getBranding(),
      cabang: await q("SELECT id, name, code FROM cabang WHERE is_active = 1 ORDER BY name"),
      // Tombol "Lupa password" mengirim tautan via email hanya bila SMTP sudah diatur Super Admin
      emailReset: smtpReady(await getSmtp()),
    });
  }),
);

// Favicon dinamis: index.html menunjuk ke sini sehingga ikon tab ikut pengaturan bahkan sebelum JS dimuat.
router.get(
  '/public/favicon',
  ah(async (_req, res) => {
    const b = await getBranding();
    res.set('Cache-Control', 'no-cache');
    res.redirect(302, b.faviconUrl || '/favicon.svg');
  }),
);

// Manifest PWA dinamis: nama & ikon aplikasi di HP ikut pengaturan branding.
router.get(
  '/public/manifest',
  ah(async (_req, res) => {
    const b = await getBranding();
    const icons: any[] = [];
    // Ikon unggahan Super Admin dipakai lebih dulu; ikon bawaan tetap disertakan sebagai cadangan ukuran 192/512.
    if (b.iconUrl) icons.push({ src: b.iconUrl, sizes: 'any', purpose: 'any' });
    icons.push(
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    );
    const name = [b.appSubtitle, b.appName].filter(Boolean).join(' ') || 'System Approval H2 Bintang Motor';
    res.set('Cache-Control', 'no-cache');
    res.type('application/manifest+json').send(
      JSON.stringify({
        name,
        short_name: (b.appName || 'Approval BM').slice(0, 12),
        description: 'Approval terpadu operasional bengkel Bintang Motor',
        id: '/',
        start_url: '/?source=pwa',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f4f6fa',
        theme_color: '#0f172a',
        lang: 'id',
        icons,
        shortcuts: [
          { name: 'Approval Center', url: '/approval-center', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Deklarasi Bengkel Baru', url: '/workshop-expenses/new', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
        ],
      }),
    );
  }),
);

// ------------------------------------------------------------ upload file (KTP, lampiran, logo)
const uploadDir = path.resolve(env.UPLOAD_DIR);
fs.mkdirSync(uploadDir, { recursive: true });
// File ditampung di memori dulu, jenisnya dikenali dari isi file (bukan nama / label browser),
// lalu disimpan dengan nama acak + ekstensi sesuai isi. Mencegah file .html/.svg berbahaya ikut terunggah.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 5 },
});
const UPLOAD_ERR = 'Hanya foto (JPG/PNG/WEBP/GIF) atau PDF, maksimal 5 MB';
router.post(
  '/upload',
  requireAuth(),
  (req, res, next) =>
    upload.single('file')(req, res, (err: any) => {
      if (err) return next(new HttpError(400, err?.code === 'LIMIT_FILE_SIZE' ? 'Ukuran file maksimal 5 MB' : UPLOAD_ERR));
      next();
    }),
  ah(async (req, res) => {
    if (!req.file) throw new HttpError(400, 'File tidak ditemukan');
    const kind = detectFile(req.file.buffer);
    if (!kind) throw new HttpError(400, UPLOAD_ERR);
    const name = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}.${kind.ext}`;
    await fs.promises.writeFile(path.join(uploadDir, name), req.file.buffer, { flag: 'wx' });
    res.json({ url: `/uploads/${name}` });
  }),
);

// ------------------------------------------------------------ pengumuman & notifikasi user
router.get(
  '/messages/active',
  requireAuth(),
  ah(async (_req, res) => {
    res.json({
      headers: await q('SELECT * FROM header_messages WHERE is_active = 1 ORDER BY id DESC'),
      popups: await q('SELECT * FROM popup_messages WHERE is_active = 1 ORDER BY id DESC'),
    });
  }),
);
router.get(
  '/notifications',
  requireAuth(),
  ah(async (req, res) => {
    // ?since=<id>: hanya notifikasi baru setelah id itu (untuk popup + suara), paling lama dulu
    const since = Number(req.query.since);
    if (Number.isFinite(since) && since >= 0 && req.query.since !== undefined)
      return res.json(await q('SELECT * FROM notifications WHERE user_id = ? AND id > ? ORDER BY id ASC LIMIT 10', [req.user!.id, since]));
    res.json(await q('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50', [req.user!.id]));
  }),
);

// ------------------------------------------------------------ Web Push (notifikasi saat aplikasi tertutup)
router.get(
  '/push/key',
  requireAuth(),
  ah(async (_req, res) => {
    res.json({ publicKey: (await getVapid()).publicKey });
  }),
);
router.post(
  '/push/subscribe',
  requireAuth(),
  ah(async (req, res) => {
    // Saat impersonasi jangan daftarkan perangkat admin sebagai perangkat user yang ditiru
    if (req.user!.impersonated_by) throw new HttpError(400, 'Tidak bisa mengaktifkan notifikasi saat sedang login sebagai user lain');
    const endpoint = String(req.body?.endpoint || '');
    const p256dh = String(req.body?.keys?.p256dh || '');
    const auth = String(req.body?.keys?.auth || '');
    if (!/^https:\/\//.test(endpoint) || endpoint.length > 700 || !p256dh || !auth || p256dh.length > 255 || auth.length > 255)
      throw new HttpError(400, 'Data langganan notifikasi tidak valid');
    const hash = crypto.createHash('sha256').update(endpoint).digest('hex');
    const ua = String(req.headers['user-agent'] || '').slice(0, 255);
    await exec(
      `INSERT INTO push_subscriptions (user_id, endpoint, endpoint_hash, p256dh, auth, user_agent) VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), p256dh = VALUES(p256dh), auth = VALUES(auth), user_agent = VALUES(user_agent)`,
      [req.user!.id, endpoint, hash, p256dh, auth, ua],
    );
    // Batas wajar per user (mis. ganti HP berkali-kali): simpan 10 perangkat terbaru
    await exec(
      `DELETE FROM push_subscriptions WHERE user_id = ? AND id NOT IN (SELECT id FROM (SELECT id FROM push_subscriptions WHERE user_id = ? ORDER BY id DESC LIMIT 10) t)`,
      [req.user!.id, req.user!.id],
    );
    res.json({ ok: true });
  }),
);
router.post(
  '/push/unsubscribe',
  requireAuth(),
  ah(async (req, res) => {
    const endpoint = String(req.body?.endpoint || '');
    const owners = [req.user!.id, req.user!.impersonated_by || req.user!.id];
    if (endpoint)
      await exec('DELETE FROM push_subscriptions WHERE endpoint_hash = ? AND user_id IN (?, ?)', [crypto.createHash('sha256').update(endpoint).digest('hex'), ...owners]);
    res.json({ ok: true });
  }),
);
router.post(
  '/push/test',
  requireAuth(),
  ah(async (req, res) => {
    await notifyUsers([{ userId: req.user!.id, title: 'Tes notifikasi', message: 'Notifikasi di perangkat ini sudah aktif. Anda akan diberi tahu setiap ada approval baru.', link: '/profile' }]);
    res.json({ ok: true });
  }),
);
router.post(
  '/notifications/read',
  requireAuth(),
  ah(async (req, res) => {
    await exec('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.user!.id]);
    res.json({ ok: true });
  }),
);

// ------------------------------------------------------------ manajemen user
const users = Router();
users.use(requireAuth(), requireRole(...ADMIN_ROLES));

const pubUser = (u: any) => ({
  ...u,
  password_hash: undefined,
  signature: undefined,
  cabang_ids: parseJson<number[]>(u.cabang_ids, []),
  /** pendaftar mandiri yang belum pernah disetujui admin */
  is_pending: !u.is_active && !u.approved_at,
});

users.get(
  '/',
  ah(async (_req, res) => {
    const rows = await q('SELECT u.*, c.name AS cabang_name FROM users u LEFT JOIN cabang c ON c.id = u.cabang_id ORDER BY u.display_name');
    res.json(rows.map(pubUser));
  }),
);

function userFields(b: any, actorRole: Role) {
  const row: Record<string, any> = {};
  if (b.display_name !== undefined) row.display_name = String(b.display_name).trim();
  if (b.email !== undefined) row.email = String(b.email).trim().toLowerCase();
  if (b.role !== undefined) {
    if (!ROLES.includes(b.role)) throw new HttpError(400, 'Role tidak valid');
    if (b.role === 'SUPER_ADMIN' && actorRole !== 'SUPER_ADMIN') throw new HttpError(403, 'Hanya Super Admin yang dapat membuat Super Admin');
    row.role = b.role;
  }
  if (b.cabang_ids !== undefined) {
    const ids = (Array.isArray(b.cabang_ids) ? b.cabang_ids : []).map(Number).filter(Boolean);
    row.cabang_ids = JSON.stringify(ids);
    row.cabang_id = ids[0] || null;
  }
  if (b.phone_number !== undefined) row.phone_number = normalizePhone(b.phone_number) || null;
  if (b.area_operasional !== undefined) row.area_operasional = b.area_operasional || null;
  if (b.wilayah !== undefined) row.wilayah = b.wilayah || null;
  if (b.is_active !== undefined) row.is_active = b.is_active ? 1 : 0;
  return row;
}

users.post(
  '/',
  ah(async (req, res) => {
    const row = userFields(req.body, req.user!.role);
    if (!row.email || !row.display_name) throw new HttpError(400, 'Nama dan email wajib diisi');
    const pw = String(req.body.password || '');
    const pwErr = passwordProblem(pw, row.email);
    if (pwErr) throw new HttpError(400, pwErr);
    row.password_hash = await hashPassword(pw);
    if (row.is_active === undefined) row.is_active = 1;
    row.approved_at = new Date();
    const cols = Object.keys(row);
    const r = await exec(`INSERT INTO users (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, cols.map((c) => row[c])).catch((e) => {
      if (e?.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'Email sudah terdaftar');
      throw e;
    });
    res.json({ ok: true, id: r.insertId });
  }),
);

users.put(
  '/:id',
  ah(async (req, res) => {
    const target = await one<any>('SELECT role FROM users WHERE id = ?', [req.params.id]);
    if (!target) throw new HttpError(404, 'User tidak ditemukan');
    if (target.role === 'SUPER_ADMIN' && req.user!.role !== 'SUPER_ADMIN') throw new HttpError(403, 'Tidak dapat mengubah Super Admin');
    const row = userFields(req.body, req.user!.role);
    const cols = Object.keys(row);
    if (cols.length) await exec(`UPDATE users SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, [...cols.map((c) => row[c]), req.params.id]);
    if (row.is_active) await exec('UPDATE users SET approved_at = COALESCE(approved_at, NOW()) WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  }),
);

/** Akun Super Admin hanya boleh diubah / di-reset / dinonaktifkan oleh Super Admin. */
async function guardTarget(req: any) {
  const target = await one<any>('SELECT id, email, role FROM users WHERE id = ?', [req.params.id]);
  if (!target) throw new HttpError(404, 'User tidak ditemukan');
  if (target.role === 'SUPER_ADMIN' && req.user!.role !== 'SUPER_ADMIN') throw new HttpError(403, 'Tidak dapat mengubah akun Super Admin');
  return target;
}

users.post(
  '/:id/password',
  ah(async (req, res) => {
    const target = await guardTarget(req);
    const pw = String(req.body.password || '');
    const pwErr = passwordProblem(pw, target.email);
    if (pwErr) throw new HttpError(400, pwErr);
    // Password hasil reset admin = password sementara: user wajib menggantinya saat login berikutnya,
    // dan semua sesi login lama user tersebut langsung berakhir.
    await exec('UPDATE users SET password_hash = ?, password_changed_at = NULL, token_version = token_version + 1 WHERE id = ?', [
      await hashPassword(pw),
      target.id,
    ]);
    res.json({ ok: true });
  }),
);

users.post(
  '/:id/toggle',
  ah(async (req, res) => {
    if (Number(req.params.id) === req.user!.id) throw new HttpError(400, 'Tidak dapat menonaktifkan akun sendiri');
    await guardTarget(req);
    await exec('UPDATE users SET is_active = 1 - is_active WHERE id = ?', [req.params.id]);
    await exec('UPDATE users SET approved_at = COALESCE(approved_at, NOW()) WHERE id = ? AND is_active = 1', [req.params.id]);
    res.json({ ok: true });
  }),
);

users.post(
  '/delete-bulk',
  ah(async (req, res) => {
    const ids: number[] = (req.body.ids || []).map(Number).filter((id: number) => id && id !== req.user!.id);
    if (!ids.length) return res.json({ ok: true, deleted: 0 });
    const r = await exec(`DELETE FROM users WHERE id IN (${ids.map(() => '?').join(',')}) AND role <> 'SUPER_ADMIN'`, ids);
    res.json({ ok: true, deleted: r.affectedRows });
  }),
);

users.delete(
  '/:id',
  ah(async (req, res) => {
    if (Number(req.params.id) === req.user!.id) throw new HttpError(400, 'Tidak dapat menghapus akun sendiri');
    await exec("DELETE FROM users WHERE id = ? AND role <> 'SUPER_ADMIN'", [req.params.id]);
    res.json({ ok: true });
  }),
);

/** Daftar user ringkas (untuk impersonasi) */
router.get(
  '/users-lite',
  requireAuth(true),
  requireImpersonator,
  ah(async (_req, res) => {
    res.json(await q('SELECT u.id, u.display_name, u.email, u.role, c.name AS cabang_name FROM users u LEFT JOIN cabang c ON c.id = u.cabang_id WHERE u.is_active = 1 ORDER BY u.role, u.display_name'));
  }),
);

router.use('/users', users);

// ------------------------------------------------------------ pengaturan
const settings = Router();
settings.use(requireAuth(), requireRole(...ADMIN_ROLES));

settings.get('/company', ah(async (_req, res) => res.json(await getSetting('company', COMPANY_DEFAULT))));
settings.post(
  '/company',
  ah(async (req, res) => {
    const { name, logoUrl, address, phone } = req.body || {};
    await setSetting('company', { name, logoUrl, address, phone });
    res.json({ ok: true });
  }),
);
settings.get('/branding', ah(async (_req, res) => res.json(await getBranding())));
settings.post(
  '/branding',
  requireRole('SUPER_ADMIN'),
  ah(async (req, res) => {
    const b = req.body || {};
    await setSetting('branding', {
      appName: String(b.appName || '').trim().slice(0, 60) || BRANDING_DEFAULT.appName,
      appSubtitle: String(b.appSubtitle ?? '').trim().slice(0, 80),
      iconUrl: cleanUploadUrl(b.iconUrl),
      faviconUrl: cleanUploadUrl(b.faviconUrl),
      metaTitle: String(b.metaTitle || '').trim().slice(0, 90) || META_DEFAULT.metaTitle,
      metaDescription: String(b.metaDescription || '').trim().replace(/\s+/g, ' ').slice(0, 200) || META_DEFAULT.metaDescription,
      metaImageUrl: cleanUploadUrl(b.metaImageUrl),
      metaImageWidth: b.metaImageUrl ? Math.max(0, Math.min(5000, Math.round(Number(b.metaImageWidth) || 0))) : 0,
      metaImageHeight: b.metaImageUrl ? Math.max(0, Math.min(5000, Math.round(Number(b.metaImageHeight) || 0))) : 0,
      ...cleanLoginBg(b),
    });
    res.json({ ok: true });
  }),
);
/** Token Fonnte hanya ditampilkan utuh ke Super Admin; role admin lain melihat versi tersamar. */
const MASK = '••••';
const maskToken = (t: string) => (t ? `${MASK}${t.slice(-4)}` : '');
const isMasked = (t: string) => t.startsWith(MASK);

settings.get(
  '/whatsapp',
  ah(async (req, res) => {
    const s = { ...WA_DEFAULT, ...(await getSetting('whatsapp', WA_DEFAULT)) };
    const { webhookSecret } = await getWASettings();
    const stats = await q("SELECT status, COUNT(*) AS n FROM wa_queue GROUP BY status");
    const token = req.user!.role === 'SUPER_ADMIN' ? s.token : maskToken(s.token);
    res.json({ ...s, token, webhookSecret, webhookUrl: webhookUrl(webhookSecret), envTokenSet: !!env.FONNTE_TOKEN, queue: stats });
  }),
);
settings.post(
  '/whatsapp',
  ah(async (req, res) => {
    const { token, isEnabled, superPhoneNumber, sendDelaySeconds, replyApproval, regenerateSecret } = req.body || {};
    const cur = await getWASettings();
    const raw = String(token || '').trim();
    // Token tersamar dikirim balik apa adanya = token lama tidak diubah
    const keep = isMasked(raw) ? cur.token : raw;
    await setSetting('whatsapp', {
      token: keep,
      isEnabled: !!isEnabled,
      superPhoneNumber: normalizePhone(superPhoneNumber),
      sendDelaySeconds: Math.max(1, Number(sendDelaySeconds) || 5),
      replyApproval: !!replyApproval,
      // Ganti kode rahasia bila URL webhook bocor (URL di dashboard Fonnte harus diperbarui)
      webhookSecret: regenerateSecret ? crypto.randomBytes(18).toString('hex') : cur.webhookSecret,
    });
    res.json({ ok: true });
  }),
);
settings.post(
  '/whatsapp/check',
  ah(async (req, res) => {
    const sent = String(req.body?.token || '').trim();
    const token = (sent && !isMasked(sent) ? sent : (await getWASettings()).token || '').trim();
    if (!token) throw new HttpError(400, 'Token Fonnte belum diisi');
    try {
      res.json(await fonnteCheck(token));
    } catch (e: any) {
      throw new HttpError(400, 'Gagal menghubungi Fonnte: ' + e?.message);
    }
  }),
);
settings.get(
  '/whatsapp/queue',
  ah(async (_req, res) => res.json(await q('SELECT * FROM wa_queue ORDER BY id DESC LIMIT 100'))),
);
// Email / SMTP untuk lupa password (Super Admin). Password SMTP tidak pernah dikirim balik ke browser.
const PASS_MASK = '********';
function cleanSmtp(b: any, cur: SmtpSettings): SmtpSettings {
  const port = Math.round(Number(b.port) || 587);
  if (port < 1 || port > 65535) throw new HttpError(400, 'Port SMTP tidak valid');
  const fromEmail = String(b.fromEmail || '').trim().toLowerCase();
  if (fromEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEmail)) throw new HttpError(400, 'Email pengirim tidak valid');
  const pass = String(b.pass ?? '');
  return {
    host: String(b.host || '').trim().slice(0, 190),
    port,
    secure: !!b.secure,
    user: String(b.user || '').trim().slice(0, 190),
    // Kosong/tanda bintang = pakai password tersimpan
    pass: !pass || pass === PASS_MASK ? cur.pass : pass,
    fromName: String(b.fromName || '').trim().slice(0, 100),
    fromEmail,
  };
}
settings.get(
  '/smtp',
  requireRole('SUPER_ADMIN'),
  ah(async (_req, res) => {
    const s = { ...SMTP_DEFAULT, ...(await getSmtp()) };
    res.json({ ...s, pass: s.pass ? PASS_MASK : '', passSet: !!s.pass, ready: smtpReady(s) });
  }),
);
settings.post(
  '/smtp',
  requireRole('SUPER_ADMIN'),
  ah(async (req, res) => {
    const b = req.body || {};
    const next = b.clear ? SMTP_DEFAULT : cleanSmtp(b, await getSmtp());
    await setSetting('smtp', next);
    res.json({ ok: true });
  }),
);
settings.post(
  '/smtp/test',
  requireRole('SUPER_ADMIN'),
  ah(async (req, res) => {
    const s = cleanSmtp(req.body || {}, await getSmtp());
    const to = String(req.body?.to || req.user!.email).trim();
    if (!smtpReady(s)) throw new HttpError(400, 'Isi minimal Host, Port dan Email pengirim');
    try {
      await sendMail(
        to,
        'Tes email System Approval',
        '<p>Email tes dari System Approval berhasil terkirim. Pengaturan SMTP sudah benar.</p>',
        'Email tes dari System Approval berhasil terkirim. Pengaturan SMTP sudah benar.',
        s,
      );
    } catch (e: any) {
      // 400 (bukan 5xx): proxy / Cloudflare bisa mengganti isi respons 502 sehingga pesan asli hilang
      console.error('tes SMTP gagal:', e?.code, e?.response || e?.message);
      throw new HttpError(400, 'Gagal mengirim: ' + smtpErrorText(e));
    }
    res.json({ ok: true, to });
  }),
);
router.use('/settings', settings);

/** Kirim WA manual (modal WA ke HO / pihak terkait) — semua user login */
router.post(
  '/notify',
  requireAuth(),
  ah(async (req, res) => {
    const to = normalizePhone(String(req.body?.to || ''));
    const message = String(req.body?.message || '').trim();
    if (!message) throw new HttpError(400, 'Pesan kosong');
    if (message.length > 2000) throw new HttpError(400, 'Pesan terlalu panjang (maks. 2000 karakter)');
    // Hanya ke nomor user aplikasi yang aktif, agar nomor WA perusahaan tidak bisa dipakai mengirim pesan ke sembarang nomor
    if (!to || !(await one('SELECT id FROM users WHERE phone_number = ? AND is_active = 1 LIMIT 1', [to])))
      throw new HttpError(400, 'Nomor tujuan harus nomor WhatsApp user aplikasi yang aktif');
    const key = String(req.user!.id);
    notifyByUser.check(key, 'pesan WA dikirim');
    notifyByUser.hit(key);
    const s = await getWASettings();
    if (!s.isEnabled) throw new HttpError(400, 'WhatsApp Gateway belum diaktifkan di Pengaturan');
    if (!(await enqueueWA(to, message, 'MANUAL'))) throw new HttpError(400, 'Nomor WA tidak valid');
    res.json({ ok: true, queued: true });
  }),
);

// ------------------------------------------------------------ template WA
const tpl = Router();
tpl.use(requireAuth(), requireRole(...ADMIN_ROLES));

tpl.get(
  '/',
  ah(async (_req, res) => {
    const rows = await q<any>('SELECT * FROM template_wa');
    const map = new Map(rows.map((r) => [r.trigger_event, r]));
    res.json(
      FALLBACK_TEMPLATES.map((f) => {
        const r = map.get(f.trigger);
        return r
          ? { ...r, allowed_roles: parseJson(r.allowed_roles, []), isCustom: true }
          : { trigger_event: f.trigger, name: f.name, category: f.category, content: f.content, allowed_roles: f.allowedRoles, isCustom: false };
      }),
    );
  }),
);

tpl.put(
  '/:trigger',
  ah(async (req, res) => {
    const f = FALLBACK_TEMPLATES.find((t) => t.trigger === req.params.trigger);
    if (!f) throw new HttpError(404, 'Trigger tidak dikenal');
    const { name, content, allowed_roles, description } = req.body || {};
    if (!content) throw new HttpError(400, 'Isi template wajib diisi');
    await exec(
      `INSERT INTO template_wa (trigger_event, name, description, content, allowed_roles, category) VALUES (?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE name = VALUES(name), description = VALUES(description), content = VALUES(content), allowed_roles = VALUES(allowed_roles)`,
      [f.trigger, name || f.name, description || null, content, JSON.stringify(allowed_roles || f.allowedRoles), f.category],
    );
    res.json({ ok: true });
  }),
);

/** Sinkron: tambah template bawaan yang belum ada tanpa menimpa yang sudah diedit */
tpl.post(
  '/sync',
  ah(async (_req, res) => {
    let added = 0;
    for (const f of FALLBACK_TEMPLATES) {
      const r = await exec(
        'INSERT IGNORE INTO template_wa (trigger_event, name, content, allowed_roles, category) VALUES (?,?,?,?,?)',
        [f.trigger, f.name, f.content, JSON.stringify(f.allowedRoles), f.category],
      );
      added += r.affectedRows;
    }
    res.json({ ok: true, added });
  }),
);

/** Reset semua template ke standar */
tpl.post(
  '/reset',
  ah(async (_req, res) => {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query('DELETE FROM template_wa');
      for (const f of FALLBACK_TEMPLATES)
        await conn.query('INSERT INTO template_wa (trigger_event, name, content, allowed_roles, category) VALUES (?,?,?,?,?)', [
          f.trigger,
          f.name,
          f.content,
          JSON.stringify(f.allowedRoles),
          f.category,
        ]);
      await conn.commit();
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
    res.json({ ok: true });
  }),
);

const SAMPLE = {
  no_pengajuan: 'DKB-JKT/2611/0001',
  cabang: 'BINTANG MOTOR JAKARTA',
  nama_admin: 'Budi (Admin Cabang)',
  tanggal: '2026-11-30',
  total: 'Rp 1.250.000',
  status: 'Menunggu Kabeng',
  approver: 'Andi (KABENG)',
  notes: 'Mohon lampirkan nota asli',
  modul: 'Deklarasi Pengeluaran Bengkel',
  no_invoice: 'INV-001234',
  nama_konsumen: 'PT MAJU JAYA',
  no_polisi: 'B 1234 XYZ',
  alasan_cancel: 'SALAH INPUT',
};

tpl.post(
  '/test',
  ah(async (req, res) => {
    const s = await getWASettings();
    if (!s.token) throw new HttpError(400, 'Token Fonnte belum diisi');
    const to = normalizePhone(req.body?.to || req.user!.phone_number || s.superPhoneNumber);
    if (!to) throw new HttpError(400, 'Nomor tujuan uji coba kosong');
    const msg = renderTemplate(String(req.body?.content || ''), { ...SAMPLE, link: env.APP_URL });
    const r = await fonnteSend(s.token, to, msg);
    res.json({ ok: r.ok, response: r.text });
  }),
);
router.use('/templates', tpl);
