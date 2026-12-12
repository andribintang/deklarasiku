// Notifikasi WhatsApp via Fonnte: template, routing penerima, dan antrean dengan jeda kirim.
import crypto from 'node:crypto';
import { exec, getSetting, one, parseJson, q, setSetting } from './db.js';
import { notifyUsers } from './push.js';
import { env } from './env.js';
import { normalizePhone } from './auth.js';
import { HO_ROLES, isBranchRole, type Role, type TriggerEvent } from '../shared/config.js';

export interface WASettings {
  token: string;
  isEnabled: boolean;
  superPhoneNumber: string;
  sendDelaySeconds: number;
  /** Approver boleh menyetujui/menolak dengan membalas WA (webhook pesan masuk Fonnte). */
  replyApproval: boolean;
  /** Kode rahasia di URL webhook, dibuat otomatis. */
  webhookSecret: string;
}
export const WA_DEFAULT: WASettings = {
  token: '',
  isEnabled: false,
  superPhoneNumber: '',
  sendDelaySeconds: 5,
  replyApproval: false,
  webhookSecret: '',
};

export async function getWASettings(): Promise<WASettings> {
  const s = { ...WA_DEFAULT, ...(await getSetting<Partial<WASettings>>('whatsapp', WA_DEFAULT)) };
  if (!s.webhookSecret) {
    // Kode rahasia webhook dibuat sekali lalu disimpan
    s.webhookSecret = crypto.randomBytes(18).toString('hex');
    await setSetting('whatsapp', s);
  }
  if (!s.token && env.FONNTE_TOKEN) s.token = env.FONNTE_TOKEN;
  return s;
}

/** URL webhook pesan masuk yang diisi di dashboard Fonnte. */
export const webhookUrl = (secret: string) => `${env.APP_URL}/api/wa-webhook/${secret}`;

/** Petunjuk balasan WA untuk approver (hanya dikirim bila fitur approval via balasan WA aktif). */
export function replyHint(no: string, appOnly = false) {
  if (appOnly)
    return `\n\n_Ceklis item wajib dilakukan di aplikasi. Untuk menolak, balas:_\n*TOLAK ${no} alasan*`;
  return `\n\n_Approval cepat, balas pesan ini:_\n*SETUJU ${no}* untuk menyetujui\n*TOLAK ${no} alasan* untuk menolak`;
}

interface Tpl {
  trigger: TriggerEvent;
  name: string;
  category: string;
  allowedRoles: Role[];
  content: string;
}

const FOOT = '\n\nBuka aplikasi: {link}\n_Pesan otomatis System Approval Bintang Motor_';
const sub = (modul: string, trigger: TriggerEvent, category: string): Tpl => ({
  trigger,
  name: `${modul} - Pengajuan Baru`,
  category,
  allowedRoles: ['KABENG'],
  content: `*PENGAJUAN ${modul.toUpperCase()} BARU*\n\nNo: {no_pengajuan}\nCabang: {cabang}\nDiajukan oleh: {nama_admin}\nTanggal: {tanggal}\nTotal: {total}\n\nMohon segera diperiksa dan disetujui.${FOOT}`,
});
const kab = (modul: string, trigger: TriggerEvent, category: string, roles: Role[]): Tpl => ({
  trigger,
  name: `${modul} - Disetujui Kabeng`,
  category,
  allowedRoles: roles,
  content: `*${modul.toUpperCase()} DISETUJUI KABENG*\n\nNo: {no_pengajuan}\nCabang: {cabang}\nTotal: {total}\nDisetujui: {approver}\nStatus sekarang: {status}\n\nMenunggu persetujuan Anda (approval paralel, bisa langsung diproses tanpa menunggu approver lain).${FOOT}`,
});
const fin = (modul: string, trigger: TriggerEvent, category: string): Tpl => ({
  trigger,
  name: `${modul} - Selesai`,
  category,
  allowedRoles: ['ADMIN_CABANG', 'KABENG'],
  content: `*${modul.toUpperCase()} SELESAI DISETUJUI* ✅\n\nNo: {no_pengajuan}\nCabang: {cabang}\nTotal: {total}\nApprover terakhir: {approver}\n\nDokumen siap dicetak.${FOOT}`,
});

export const FALLBACK_TEMPLATES: Tpl[] = [
  {
    trigger: 'ADMIN_REQUEST',
    name: 'Cancel Invoice - Pengajuan Baru',
    category: 'Cancel Invoice',
    allowedRoles: ['KABENG'],
    content: `*PENGAJUAN CANCEL INVOICE*\n\nNo Invoice: {no_invoice}\nCabang: {cabang}\nKonsumen: {nama_konsumen} ({no_polisi})\nNominal: {total}\nAlasan: {alasan_cancel}\nDiajukan oleh: {nama_admin}${FOOT}`,
  },
  {
    trigger: 'KABENG_APPROVE',
    name: 'Cancel Invoice - Disetujui Kabeng',
    category: 'Cancel Invoice',
    allowedRoles: ['ADH', 'HO_ADMIN', 'KOORDINATOR_HO', 'SERVICE_MANAGER'],
    content: `*CANCEL INVOICE DISETUJUI KABENG*\n\nNo Invoice: {no_invoice}\nCabang: {cabang}\nNominal: {total}\nStatus: {status}${FOOT}`,
  },
  {
    trigger: 'ADH_APPROVE',
    name: 'Cancel Invoice - Disetujui ADH',
    category: 'Cancel Invoice',
    allowedRoles: ['HO_ADMIN', 'KOORDINATOR_HO'],
    content: `*CANCEL INVOICE DISETUJUI ADH*\n\nNo Invoice: {no_invoice}\nCabang: {cabang}\nNominal: {total}\nMenunggu keputusan HO.${FOOT}`,
  },
  {
    trigger: 'HO_DECISION',
    name: 'Cancel Invoice - Keputusan HO',
    category: 'Cancel Invoice',
    allowedRoles: ['ADMIN_CABANG', 'KABENG'],
    content: `*CANCEL INVOICE DISETUJUI HO* ✅\n\nNo Invoice: {no_invoice}\nCabang: {cabang}\nKonsumen: {nama_konsumen}\n\nMohon segera input *Nomor Invoice Pengganti* di aplikasi.${FOOT}`,
  },
  sub('Deklarasi Bengkel', 'EXPENSE_SUBMIT', 'Deklarasi Bengkel'),
  kab('Deklarasi Bengkel', 'EXPENSE_KABENG_APPROVE', 'Deklarasi Bengkel', ['ADH', 'SERVICE_MANAGER']),
  fin('Deklarasi Bengkel', 'EXPENSE_FINISH', 'Deklarasi Bengkel'),
  sub('Jasa Pihak Ke-3', 'THIRD_PARTY_SUBMIT', 'Jasa Pihak Ke-3'),
  kab('Jasa Pihak Ke-3', 'THIRD_PARTY_KABENG_APPROVE', 'Jasa Pihak Ke-3', ['ADH', 'SERVICE_MANAGER']),
  fin('Jasa Pihak Ke-3', 'THIRD_PARTY_FINISH', 'Jasa Pihak Ke-3'),
  sub('Fee Mediator', 'MEDIATOR_SUBMIT', 'Fee Mediator'),
  kab('Fee Mediator', 'MEDIATOR_KABENG_APPROVE', 'Fee Mediator', ['ADH', 'SERVICE_MANAGER', 'OPERATIONAL_MANAGER', 'FINANCE_MANAGER']),
  fin('Fee Mediator', 'MEDIATOR_FINISH', 'Fee Mediator'),
  sub('Pembelian Spare Part', 'SPAREPART_SUBMIT', 'Spare Part'),
  kab('Pembelian Spare Part', 'SPAREPART_KABENG_APPROVE', 'Spare Part', ['ADH', 'KOORDINATOR_HO', 'SERVICE_MANAGER']),
  fin('Pembelian Spare Part', 'SPAREPART_FINISH', 'Spare Part'),
  sub('Kegiatan Servis', 'SERVICE_ACTIVITY_SUBMIT', 'Kegiatan Servis'),
  kab('Kegiatan Servis', 'SERVICE_ACTIVITY_KABENG_APPROVE', 'Kegiatan Servis', ['ADH', 'SERVICE_MANAGER', 'FINANCE_MANAGER']),
  {
    trigger: 'SERVICE_ACTIVITY_HO_APPROVE',
    name: 'Kegiatan Servis - Disetujui Service Manager',
    category: 'Kegiatan Servis',
    allowedRoles: ['FINANCE_MANAGER'],
    content: `*KEGIATAN SERVIS DISETUJUI SERVICE MANAGER*\n\nNo: {no_pengajuan}\nCabang: {cabang}\nTotal Biaya: {total}\nMenunggu otorisasi Finance.${FOOT}`,
  },
  fin('Kegiatan Servis', 'SERVICE_ACTIVITY_FINISH', 'Kegiatan Servis'),
  {
    trigger: 'SPAREPART_STOCK_SUBMIT',
    name: 'Input Stok Spare Part - Pengajuan Baru',
    category: 'Input Stok Spare Part',
    allowedRoles: ['KOORDINATOR_HO', 'SERVICE_MANAGER', 'FINANCE_MANAGER'],
    content: `*PENGAJUAN INPUT STOK SPARE PART*\n\nNo: {no_pengajuan}\nCabang: {cabang}\nSumber Barang: {sumber_barang}\nDiajukan oleh: {nama_admin}\nTanggal: {tanggal}\nTotal Qty: {total_qty}\nTotal: {total}\n\nMenunggu persetujuan Anda (approval paralel, bisa langsung diproses tanpa menunggu approver lain).${FOOT}`,
  },
  fin('Input Stok Spare Part', 'SPAREPART_STOCK_FINISH', 'Input Stok Spare Part'),
  {
    trigger: 'PROMO_SUBMIT',
    name: 'Promo Bengkel - Pengajuan Baru',
    category: 'Promo Bengkel',
    allowedRoles: ['KABENG'],
    content: `*PENGAJUAN PROMO BENGKEL BARU*\n\nNo: {no_pengajuan}\nCabang: {cabang}\nNama Promo: {nama_promo}\nMasa Berlaku: {masa_berlaku}\nTarget UE: {target_ue} unit\nTotal Estimasi Biaya: {total}\nDiajukan oleh: {nama_admin}\n\nMohon segera diperiksa dan disetujui.${FOOT}`,
  },
  {
    trigger: 'PROMO_KABENG_APPROVE',
    name: 'Promo Bengkel - Disetujui Kabeng',
    category: 'Promo Bengkel',
    allowedRoles: ['SERVICE_MANAGER'],
    content: `*PROMO BENGKEL DIAJUKAN KEPALA BENGKEL*\n\nNo: {no_pengajuan}\nCabang: {cabang}\nNama Promo: {nama_promo}\nMasa Berlaku: {masa_berlaku}\nTarget UE: {target_ue} unit\nTotal Estimasi Biaya: {total}\nKepala Bengkel: {approver}\n\nMenunggu persetujuan Service Manager.${FOOT}`,
  },
  fin('Promo Bengkel', 'PROMO_FINISH', 'Promo Bengkel'),
  {
    trigger: 'REQUEST_REVISION',
    name: 'Umum - Permintaan Revisi',
    category: 'Umum',
    allowedRoles: ['ADMIN_CABANG'],
    content: `*PERMINTAAN REVISI* ✏️\n\nModul: {modul}\nNo: {no_pengajuan}\nCabang: {cabang}\nDiminta oleh: {approver}\nCatatan: {notes}\n\nSilakan perbaiki dan ajukan ulang.${FOOT}`,
  },
  {
    trigger: 'REQUEST_REJECT',
    name: 'Umum - Pengajuan Ditolak',
    category: 'Umum',
    allowedRoles: ['ADMIN_CABANG', 'KABENG'],
    content: `*PENGAJUAN DITOLAK* ❌\n\nModul: {modul}\nNo: {no_pengajuan}\nCabang: {cabang}\nDitolak oleh: {approver}\nAlasan: {notes}${FOOT}`,
  },
];

export async function getTemplate(trigger: string): Promise<Tpl | undefined> {
  const row = await one('SELECT * FROM template_wa WHERE trigger_event = ?', [trigger]);
  if (row) {
    return {
      trigger: row.trigger_event,
      name: row.name,
      category: row.category,
      allowedRoles: parseJson<Role[]>(row.allowed_roles, []),
      content: row.content,
    };
  }
  return FALLBACK_TEMPLATES.find((t) => t.trigger === trigger);
}

const ALIASES: Record<string, string[]> = {
  cabang: ['branch', 'nama_cabang'],
  no_pengajuan: ['no_deklarasi', 'nomor_deklarasi', 'nomor'],
  notes: ['alasan', 'catatan'],
};

export function renderTemplate(content: string, data: Record<string, any>): string {
  const lower: Record<string, any> = {};
  for (const [k, v] of Object.entries(data)) lower[k.toLowerCase()] = v;
  for (const [main, alias] of Object.entries(ALIASES)) {
    for (const a of alias) {
      if (lower[a] === undefined && lower[main] !== undefined) lower[a] = lower[main];
      if (lower[main] === undefined && lower[a] !== undefined) lower[main] = lower[a];
    }
  }
  return content.replace(/\{([a-zA-Z0-9_]+)\}/g, (m, key) => {
    const v = lower[String(key).toLowerCase()];
    return v === undefined || v === null || v === '' ? '-' : String(v);
  });
}

/** Cari penerima sesuai aturan routing blueprint. */
export async function resolveRecipients(roles: Role[], cabangId: number | null, submittedBy?: number | null) {
  if (!roles.length) return [] as { id: number; phone: string }[];
  const users = await q<any>(
    `SELECT id, role, cabang_id, cabang_ids, phone_number FROM users WHERE is_active = 1 AND role IN (${roles.map(() => '?').join(',')})`,
    roles,
  );
  const out: { id: number; phone: string }[] = [];
  for (const u of users) {
    const role = u.role as Role;
    if (role === 'ADMIN_CABANG' && submittedBy) {
      if (u.id !== submittedBy) continue;
    } else if (isBranchRole(role)) {
      const ids = parseJson<number[]>(u.cabang_ids, []).map(Number);
      if (u.cabang_id) ids.push(Number(u.cabang_id));
      if (!cabangId || !ids.includes(Number(cabangId))) continue;
    } else if (!HO_ROLES.includes(role)) continue;
    out.push({ id: u.id, phone: normalizePhone(u.phone_number) });
  }
  return out;
}

export async function enqueueWA(to: string, message: string, trigger?: string) {
  const num = normalizePhone(to);
  if (num.length < 10) return false;
  await exec('INSERT INTO wa_queue (to_number, message, trigger_event) VALUES (?, ?, ?)', [num, message, trigger || null]);
  return true;
}

/** Kirim notifikasi berdasarkan trigger: WA + notifikasi in-app. Tidak pernah melempar error. */
export async function sendTrigger(
  trigger: string,
  data: Record<string, any>,
  opts: {
    cabangId: number | null;
    submittedBy?: number | null;
    link?: string;
    title?: string;
    extraRoles?: Role[];
    /** Role penerima tambahan (WA + in-app), mis. semua approver paralel setelah Kabeng menyetujui */
    roles?: Role[];
    /** Petunjuk balasan WA (lihat replyHint), hanya ditambahkan ke pesan WA bila fitur aktif */
    replyHint?: string;
  },
) {
  try {
    const tpl = await getTemplate(trigger);
    if (!tpl) return;
    const roles = [...new Set([...tpl.allowedRoles, ...(opts.roles || [])])];
    const recipients = await resolveRecipients(roles, opts.cabangId, opts.submittedBy);
    const message = renderTemplate(tpl.content, { link: `${env.APP_URL}${opts.link || ''}`, ...data });
    const settings = await getWASettings();
    const phones = new Set<string>();
    const inApp: number[] = [];
    // Role tambahan (mis. Manager/HO/Super Admin): hanya notifikasi in-app, WA tetap mengikuti template
    const seen = new Set(recipients.map((r) => r.id));
    for (const r of opts.extraRoles?.length ? await resolveRecipients(opts.extraRoles, opts.cabangId) : []) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      inApp.push(r.id);
    }
    for (const r of recipients) {
      inApp.push(r.id);
      if (r.phone) phones.add(r.phone);
    }
    const short = message.split('\n').slice(0, 6).join('\n');
    await notifyUsers(inApp.map((userId) => ({ userId, title: opts.title || tpl.name, message: short, link: opts.link || null })));
    const waMessage = settings.replyApproval && opts.replyHint ? message + opts.replyHint : message;
    if (settings.isEnabled) for (const p of phones) await enqueueWA(p, waMessage, trigger);
  } catch (e) {
    console.error('[WA] gagal memproses trigger', trigger, e);
  }
}

export async function fonnteSend(token: string, target: string, message: string) {
  const body = new URLSearchParams({ target, message, countryCode: '62' });
  const res = await fetch('https://api.fonnte.com/send', {
    method: 'POST',
    headers: { Authorization: token },
    body,
  });
  const text = await res.text();
  let json: any = {};
  try {
    json = JSON.parse(text);
  } catch {
    /* ignore */
  }
  return { ok: res.ok && json.status !== false, text };
}

async function fonntePost(path: string, token: string) {
  const res = await fetch(`https://api.fonnte.com/${path}`, { method: 'POST', headers: { Authorization: token } });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { status: false, reason: text || `HTTP ${res.status}` };
  }
}

/**
 * Cek token Fonnte.
 * - Token PERANGKAT (dipakai untuk kirim pesan) dicek lewat endpoint `/device`.
 * - Token AKUN (menu Settings di dashboard Fonnte) hanya berlaku untuk `/get-devices`,
 *   tidak bisa dipakai mengirim pesan. Endpoint `/get-devices` dengan token perangkat
 *   selalu membalas `unknown user` — itulah penyebab pesan error sebelumnya.
 */
export async function fonnteCheck(token: string) {
  const dev = await fonntePost('device', token);
  if (dev?.status) {
    const connected = String(dev.device_status || '').toLowerCase() === 'connect';
    return {
      ok: connected,
      tokenType: 'device' as const,
      message: connected
        ? 'Token perangkat valid dan WhatsApp terhubung. Siap mengirim pesan.'
        : 'Token perangkat valid, tetapi WhatsApp belum terhubung (disconnect). Scan ulang QR di dashboard Fonnte > Device > Connect.',
      device: dev.device,
      name: dev.name,
      device_status: dev.device_status,
      quota: dev.quota,
      package: dev.package,
      expired: dev.expired,
      raw: dev,
    };
  }
  const acc = await fonntePost('get-devices', token);
  if (acc?.status) {
    return {
      ok: false,
      tokenType: 'account' as const,
      message:
        'Yang diisi adalah TOKEN AKUN, bukan token perangkat. Token akun tidak bisa dipakai mengirim WA. Buka dashboard Fonnte > menu Device, klik tombol Token pada perangkat Anda, lalu salin token itu ke sini.',
      devices: acc.data,
      raw: acc,
    };
  }
  return {
    ok: false,
    tokenType: null,
    message:
      'Token tidak dikenali Fonnte (' + (dev?.reason || acc?.reason || 'unknown') + '). Pastikan token disalin dari dashboard Fonnte > menu Device > tombol Token pada perangkat, tanpa spasi, lalu klik Simpan dan cek lagi.',
    raw: dev,
  };
}

let running = false;
/** Worker antrean: kirim satu pesan, lalu tunggu `sendDelaySeconds`. */
export function startWAWorker() {
  const tick = async () => {
    if (running) return;
    running = true;
    let delay = 3000;
    try {
      const s = await getWASettings();
      if (s.isEnabled && s.token) {
        const job = await one<any>(
          "SELECT * FROM wa_queue WHERE status = 'PENDING' AND attempts < 3 ORDER BY id LIMIT 1",
        );
        if (job) {
          try {
            const r = await fonnteSend(s.token, job.to_number, job.message);
            await exec(
              'UPDATE wa_queue SET status = ?, attempts = attempts + 1, response = ?, sent_at = NOW() WHERE id = ?',
              [r.ok ? 'SENT' : job.attempts + 1 >= 3 ? 'FAILED' : 'PENDING', r.text.slice(0, 1000), job.id],
            );
          } catch (e: any) {
            await exec('UPDATE wa_queue SET attempts = attempts + 1, response = ?, status = IF(attempts + 1 >= 3, "FAILED", "PENDING") WHERE id = ?', [
              String(e?.message || e).slice(0, 1000),
              job.id,
            ]);
          }
          delay = Math.max(1, Number(s.sendDelaySeconds) || 5) * 1000;
        }
      }
    } catch (e) {
      console.error('[WA] worker error', e);
    } finally {
      running = false;
      setTimeout(tick, delay);
    }
  };
  setTimeout(tick, 3000);
}
