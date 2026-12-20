// Pengiriman email lewat SMTP (mis. Gmail App Password, Zoho, Mailtrap, SMTP hosting).
// Konfigurasi disimpan di settings key 'smtp' (Pengaturan > Email / SMTP, Super Admin).
import nodemailer from 'nodemailer';
import { getSetting } from './db.js';

export const SMTP_DEFAULT = { host: '', port: 587, secure: false, user: '', pass: '', fromName: '', fromEmail: '' };
export type SmtpSettings = typeof SMTP_DEFAULT;

export const getSmtp = () => getSetting<SmtpSettings>('smtp', SMTP_DEFAULT);
export const smtpReady = (s: SmtpSettings) => !!(s.host && s.port && (s.fromEmail || s.user));

function transport(s: SmtpSettings) {
  return nodemailer.createTransport({
    host: s.host,
    port: Number(s.port) || 587,
    secure: !!s.secure, // true untuk port 465 (SSL), false untuk 587 (STARTTLS)
    auth: s.user ? { user: s.user, pass: s.pass } : undefined,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 20_000,
  });
}

export async function sendMail(to: string, subject: string, html: string, text: string, override?: SmtpSettings) {
  const s = override || (await getSmtp());
  if (!smtpReady(s)) throw new Error('Email (SMTP) belum dikonfigurasi');
  const from = s.fromName ? `"${s.fromName.replace(/"/g, '')}" <${s.fromEmail || s.user}>` : s.fromEmail || s.user;
  await transport(s).sendMail({ from, to, subject, html, text });
}

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Email berisi tautan reset password. */
export function resetPasswordMail(opts: { name: string; appName: string; link: string; minutes: number }) {
  const { name, appName, link, minutes } = opts;
  const subject = `Reset password ${appName}`;
  const text = `Halo ${name},\n\nKami menerima permintaan reset password akun ${appName} Anda.\nBuka tautan berikut untuk membuat password baru (berlaku ${minutes} menit, sekali pakai):\n\n${link}\n\nJika Anda tidak meminta reset password, abaikan email ini. Password Anda tidak berubah.\n`;
  const html = `<!doctype html><html><body style="margin:0;background:#f4f6fa;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;padding:28px">
<tr><td style="font-size:18px;font-weight:bold;padding-bottom:12px">${esc(appName)}</td></tr>
<tr><td style="font-size:14px;line-height:1.6">Halo <b>${esc(name)}</b>,<br><br>Kami menerima permintaan reset password akun Anda. Klik tombol di bawah untuk membuat password baru.</td></tr>
<tr><td align="center" style="padding:22px 0"><a href="${esc(link)}" style="display:inline-block;background:#991b1b;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px;font-size:14px">Buat Password Baru</a></td></tr>
<tr><td style="font-size:12px;line-height:1.6;color:#64748b">Tautan berlaku <b>${minutes} menit</b> dan hanya bisa dipakai sekali. Bila tombol tidak berfungsi, salin tautan ini ke browser:<br><span style="word-break:break-all;color:#334155">${esc(link)}</span><br><br>Jika Anda tidak meminta reset password, abaikan email ini. Password Anda tidak berubah.</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, html, text };
}

/** Pesan error SMTP yang mudah dipahami admin. */
export function smtpErrorText(e: any): string {
  const code = String(e?.code || '');
  const raw = String(e?.response || e?.message || 'tidak diketahui');
  if (code === 'EAUTH') return `Login SMTP ditolak (username / App Password salah). Untuk Gmail wajib pakai App Password 16 huruf, bukan password biasa. Detail: ${raw}`;
  if (['ETIMEDOUT', 'ECONNREFUSED', 'ECONNECTION', 'ESOCKET', 'EHOSTUNREACH', 'ENOTFOUND'].includes(code) || /timeout/i.test(raw))
    return `Server tidak bisa terhubung ke host SMTP (${code || 'timeout'}). Cek host & port, atau port SMTP (465/587) diblokir penyedia VPS. Coba port lain (587 tanpa SSL / 465 dengan SSL). Detail: ${raw}`;
  if (/wrong version number|ssl/i.test(raw)) return `Pengaturan SSL tidak cocok dengan port. Port 465 = centang SSL, port 587 = tanpa SSL. Detail: ${raw}`;
  return raw;
}
