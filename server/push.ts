// Notifikasi in-app + Web Push (notifikasi di HP/laptop saat aplikasi tertutup).
// Kunci VAPID dibuat otomatis sekali dan disimpan di tabel settings (key 'push_vapid'),
// jadi tidak perlu setup apa pun di server. Push dikirim di latar belakang dan tidak
// pernah menahan atau menggagalkan proses approval.
import webpush from 'web-push';
import { exec, getSetting, q } from './db.js';
import { env } from './env.js';

type Vapid = { publicKey: string; privateKey: string };
let vapidP: Promise<Vapid> | null = null;

export function getVapid(): Promise<Vapid> {
  if (!vapidP)
    vapidP = (async () => {
      const cur = await getSetting<Partial<Vapid>>('push_vapid', {});
      if (cur.publicKey && cur.privateKey) return cur as Vapid;
      const k = webpush.generateVAPIDKeys();
      // INSERT IGNORE: kalau dua proses membuat bersamaan, kunci yang pertama tersimpan yang dipakai
      await exec('INSERT IGNORE INTO settings (setting_key, setting_value) VALUES (?, ?)', ['push_vapid', JSON.stringify(k)]);
      const saved = await getSetting<Partial<Vapid>>('push_vapid', {});
      return (saved.publicKey ? saved : k) as Vapid;
    })().catch((e) => {
      vapidP = null;
      throw e;
    });
  return vapidP;
}

const subject = () => (/^https:\/\//.test(env.APP_URL) ? env.APP_URL : 'mailto:admin@example.com');

export type NotifyRow = { userId: number; title: string; message: string; link?: string | null };

/** Simpan notifikasi in-app untuk banyak user sekaligus, lalu kirim push ke perangkat mereka. */
export async function notifyUsers(rows: NotifyRow[]) {
  if (!rows.length) return;
  for (const r of rows)
    await exec('INSERT INTO notifications (user_id, title, message, link) VALUES (?, ?, ?, ?)', [r.userId, r.title, r.message, r.link || null]);
  // Jangan ditunggu: request approval langsung selesai, push menyusul di belakang
  void sendPush(rows).catch((e) => console.error('[push] gagal:', e?.message || e));
}

async function sendPush(rows: NotifyRow[]) {
  const ids = [...new Set(rows.map((r) => r.userId))];
  const subs = await q<any>(`SELECT id, user_id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id IN (${ids.map(() => '?').join(',')})`, ids);
  if (!subs.length) return;
  const v = await getVapid();
  const opts = { vapidDetails: { subject: subject(), publicKey: v.publicKey, privateKey: v.privateKey }, TTL: 60 * 60 * 24, urgency: 'high' as const, timeout: 10000 };
  for (const r of rows) {
    const body = r.message.length > 240 ? `${r.message.slice(0, 237)}...` : r.message;
    const payload = JSON.stringify({ title: r.title, body, link: r.link || '/', tag: r.link || undefined });
    for (const s of subs.filter((x) => x.user_id === r.userId)) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, opts);
      } catch (e: any) {
        // 404/410 = langganan sudah tidak berlaku (app dihapus / izin dicabut): bersihkan
        if (e?.statusCode === 404 || e?.statusCode === 410) await exec('DELETE FROM push_subscriptions WHERE id = ?', [s.id]).catch(() => {});
        else console.error('[push] kirim gagal', e?.statusCode || '', e?.body || e?.message || e);
      }
    }
  }
}
