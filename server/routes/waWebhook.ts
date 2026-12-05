// Webhook pesan masuk Fonnte: approver menyetujui / menolak pengajuan dengan membalas WhatsApp.
//   SETUJU <nomor>          → setujui
//   TOLAK <nomor> <alasan>  → tolak (alasan wajib)
// Keamanan: URL memuat kode rahasia (Pengaturan > WhatsApp), dan nomor pengirim harus milik
// user aktif yang sedang ditunggu approval-nya untuk dokumen tersebut.
import crypto from 'node:crypto';
import express, { Router } from 'express';
import { HttpError, normalizePhone, toAuthUser, type AuthUser } from '../auth.js';
import { one, q } from '../db.js';
import { actionableSteps, canActOnStep, isBranchRole, MODULE_LIST, PARALLEL_STATUS, STATUS_LABELS, type ModuleDef } from '../../shared/config.js';
import { enqueueWA, fonnteSend, getWASettings } from '../wa.js';
import { approveDoc, actionRequired, loadDoc, rejectDoc } from './transactions.js';

export const router = Router();
router.use(express.urlencoded({ extended: false }));

const APPROVE_WORDS = ['SETUJU', 'SETUJUI', 'DISETUJUI', 'YA', 'OK', 'OKE', 'ACC', 'APPROVE'];
const REJECT_WORDS = ['TOLAK', 'DITOLAK', 'REJECT'];
const BARE_WORDS = ['SETUJU', 'SETUJUI', 'YA', 'TOLAK'];

export type ParsedReply =
  | { kind: 'approve'; no: string | null }
  | { kind: 'reject'; no: string | null; reason: string }
  | null;

/** Baca isi balasan. Mengembalikan null bila pesan bukan perintah approval. */
export function parseReply(text: string): ParsedReply {
  const t = String(text || '')
    .replace(/[*_~`]/g, '')
    .trim();
  const m = t.match(/^([A-Za-z]+)[\s:,.!-]*(.*)$/s);
  if (!m) return null;
  const word = m[1].toUpperCase();
  const rest = m[2].trim();
  // Nomor dokumen selalu berawalan kode modul + tanda hubung, mis. DKB-JKT01/2612/0001
  const nm = rest.match(/^([A-Za-z]{3}-[^\s]+)\s*(.*)$/s);
  const no = nm ? nm[1].replace(/[.,;:!?]+$/, '').toUpperCase() : null;
  const tail = (nm ? nm[2] : rest).trim();
  // Tanpa nomor, hanya kata kunci utama yang dibalas petunjuk (agar "ok"/"oke" biasa tidak dijawab bot)
  if (!no && !BARE_WORDS.includes(word)) return null;
  if (APPROVE_WORDS.includes(word)) return { kind: 'approve', no };
  if (REJECT_WORDS.includes(word)) return { kind: 'reject', no, reason: tail.replace(/^[\s:,-]+/, '') };
  return null;
}

async function reply(to: string, message: string) {
  const s = await getWASettings();
  if (!s.token) return;
  const text = `${message}\n\n_Pesan otomatis System Approval Bintang Motor_`;
  try {
    const r = await fonnteSend(s.token, to, text);
    if (!r.ok) await enqueueWA(to, text, 'WA_REPLY');
  } catch {
    await enqueueWA(to, text, 'WA_REPLY');
  }
}

async function findDoc(no: string): Promise<{ m: ModuleDef; doc: any } | null> {
  for (const m of MODULE_LIST) {
    const row = await one<any>(`SELECT id FROM ${m.table} WHERE UPPER(\`${m.numberField}\`) = ? AND deleted_at IS NULL LIMIT 1`, [no]);
    if (row) return { m, doc: await loadDoc(m, row.id) };
  }
  return null;
}

async function usersByPhone(phone: string): Promise<AuthUser[]> {
  const rows = await q<any>("SELECT * FROM users WHERE is_active = 1 AND phone_number IS NOT NULL AND phone_number <> ''");
  return rows.filter((r) => normalizePhone(r.phone_number) === phone).map(toAuthUser);
}

function canSee(user: AuthUser, m: ModuleDef, doc: any) {
  if (m.deniedRoles?.includes(user.role)) return false;
  if (isBranchRole(user.role) && !user.cabang_ids.includes(Number(doc.cabang_id))) return false;
  return true;
}

async function pendingList(users: AuthUser[]) {
  const nos: string[] = [];
  for (const u of users)
    for (const m of MODULE_LIST) for (const d of await actionRequired(u, m)) nos.push(`• ${d[m.numberField]} (${m.title}, ${d.cabang_name || '-'})`);
  return [...new Set(nos)];
}

const help = (list: string[]) =>
  (list.length
    ? `Pengajuan yang menunggu persetujuan Anda:\n${list.slice(0, 15).join('\n')}${list.length > 15 ? `\n…dan ${list.length - 15} lainnya` : ''}`
    : 'Saat ini tidak ada pengajuan yang menunggu persetujuan Anda.') +
  `\n\nCara membalas:\n*SETUJU <nomor>* untuk menyetujui\n*TOLAK <nomor> <alasan>* untuk menolak`;

/** Proses satu pesan masuk. Mengembalikan teks balasan (null = abaikan tanpa membalas). */
export async function handleIncoming(senderRaw: string, text: string): Promise<string | null> {
  const cmd = parseReply(text);
  if (!cmd) return null;
  const phone = normalizePhone(senderRaw);
  const users = await usersByPhone(phone);
  // Nomor tidak terdaftar: abaikan diam-diam agar tidak membocorkan info ke orang luar
  if (!users.length) return null;

  if (!cmd.no) return `Nomor pengajuan belum ditulis.\n\n${help(await pendingList(users))}`;

  const found = await findDoc(cmd.no);
  const visible = found ? users.filter((u) => canSee(u, found.m, found.doc)) : [];
  if (!found || !visible.length) return `Pengajuan *${cmd.no}* tidak ditemukan. Periksa kembali nomornya.`;
  const { m, doc } = found;
  const no = doc[m.numberField];

  // Pilih akun yang memang sedang ditunggu (satu nomor HP bisa dipakai beberapa akun)
  const actor = visible.find((u) => canActOnStep(m, doc, u));
  if (!actor) {
    const st = doc.status_label || STATUS_LABELS[doc.status] || doc.status;
    return `Pengajuan *${no}* tidak sedang menunggu persetujuan Anda.\nStatus saat ini: ${st}`;
  }

  if (cmd.kind === 'reject') {
    if (!cmd.reason) return `Alasan penolakan wajib diisi.\nContoh: *TOLAK ${no} nominal tidak sesuai*`;
    await rejectDoc(m, doc, actor, 'reject', cmd.reason, { allowSuperAdmin: false, logNotes: `${cmd.reason}\n(via WhatsApp)` });
    return `❌ Pengajuan *${no}* (${m.title}, ${doc.cabang_name || '-'}) berhasil *DITOLAK*.\nAlasan: ${cmd.reason}`;
  }

  const step = actionableSteps(m, doc, actor)[0];
  if (doc.status !== PARALLEL_STATUS && step?.itemVerification && m.itemsTable) {
    const items = await one<any>(`SELECT COUNT(*) AS n FROM ${m.itemsTable} WHERE parent_id = ?`, [doc.id]);
    if (Number(items?.n) > 0)
      return `Pengajuan *${no}* perlu ceklis item satu per satu, jadi persetujuannya harus dilakukan di aplikasi.\nUntuk menolak lewat WA, balas: *TOLAK ${no} alasan*`;
  }
  const r = await approveDoc(m, doc, actor, { notes: 'Disetujui via WhatsApp', allowSuperAdmin: false });
  const after =
    r.status === 'FINISH' ? 'Status: *Selesai disetujui* ✅' : r.waiting.length ? `Masih menunggu approval: ${r.waiting.join(', ')}` : '';
  return `✅ Pengajuan *${no}* (${m.title}, ${doc.cabang_name || '-'}) berhasil *DISETUJUI* sebagai ${actor.display_name}.\n${after}`.trim();
}

// Fonnte kadang mengecek URL dengan GET
router.get('/:secret', (_req, res) => {
  res.json({ ok: true });
});

router.post('/:secret', async (req, res) => {
  const s = await getWASettings().catch(() => null);
  const given = Buffer.from(String(req.params.secret || ''));
  const want = Buffer.from(s?.webhookSecret || '');
  if (!s || !want.length || given.length !== want.length || !crypto.timingSafeEqual(given, want)) {
    return res.status(404).json({ status: false });
  }
  // Balas Fonnte secepatnya, proses di belakang
  res.json({ status: true });
  if (!s.replyApproval) return;
  const b = req.body || {};
  const sender = String(b.sender || '');
  const message = String(b.message ?? b.text ?? '');
  // Abaikan pesan grup dan pesan tanpa teks
  if (!sender || !message || b.member || b.isgroup === true || b.isgroup === 'true' || /@g\.us|-/.test(sender)) return;
  try {
    const out = await handleIncoming(sender, message);
    if (out) await reply(normalizePhone(sender), out);
  } catch (e: any) {
    const msg = e instanceof HttpError ? e.message : 'Terjadi kesalahan sistem, silakan proses lewat aplikasi.';
    if (!(e instanceof HttpError)) console.error('[WA webhook]', e);
    await reply(normalizePhone(sender), `⚠️ Gagal memproses balasan: ${msg}`);
  }
});
