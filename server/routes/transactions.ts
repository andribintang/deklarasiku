// Mesin transaksi & approval multi-tier generik untuk 6 modul.
import crypto from 'node:crypto';
import { Router, type Request } from 'express';
import { ah, branchScope, HttpError, requireAuth, type AuthUser } from '../auth.js';
import { exec, one, parseJson, pool, q } from '../db.js';
import { syncMediatorFromDoc } from './mediators.js';
import {
  AUTO_APPROVE_NOTES,
  PAYMENT_ROLES,
  actionableSteps,
  approveAsLabels,
  docStatusLabel,
  historyStatusLabels,
  approverLabel,
  activeSteps,
  canActOnStep,
  findStep,
  isBranchRole,
  legacyApprovals,
  LOOKUPS,
  MODULE_LIST,
  MODULES,
  PARALLEL_STATUS,
  parallelSteps,
  pendingSteps,
  statusesForRole,
  stepTokens,
  waitingLabels,
  type FlowStep,
  type Role,
  ROLE_LABELS,
  ROLLBACK_MAX_DAYS,
  STATUS_LABELS,
  type ModuleDef,
  type ModuleKey,
  promoEnded,
  todayWIB,
} from '../../shared/config.js';
import { replyHint, sendTrigger } from '../wa.js';

export const router = Router();
router.use(requireAuth());

function getModule(key: string): ModuleDef {
  const m = MODULES[key as ModuleKey];
  if (!m) throw new HttpError(404, 'Modul tidak dikenal');
  return m;
}

function assertModuleAccess(m: ModuleDef, user: AuthUser) {
  if (m.deniedRoles?.includes(user.role)) throw new HttpError(403, 'Role Anda tidak dapat membuka modul ini');
}

const rupiah = (n: number) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');

function clean(v: unknown, type: string, uppercase?: boolean, digits?: boolean) {
  if (v === undefined || v === null || v === '') return null;
  if (digits && !['number', 'money', 'percent'].includes(type)) {
    const d = String(v).replace(/\D/g, '');
    return d || null;
  }
  if (['number', 'money', 'percent'].includes(type)) {
    const n = digits ? Math.trunc(Number(v)) : Number(v);
    return Number.isFinite(n) ? n : null;
  }
  if (type === 'date') return String(v).slice(0, 10);
  const s = String(v).trim();
  return uppercase ? s.toUpperCase() : s;
}

async function applyFill(fields: ModuleDef['headerFields'], row: Record<string, any>) {
  for (const f of fields) {
    if (f.type !== 'lookup' || !f.fill || !f.lookup || row[f.name] == null) continue;
    const src = LOOKUPS[f.lookup];
    const master = await one(`SELECT * FROM ${src.table} WHERE \`${src.value}\` = ? LIMIT 1`, [row[f.name]]);
    if (!master) continue;
    for (const [dst, col] of Object.entries(f.fill)) {
      // fillEditable: nilai yang sudah diisi / diubah user dipertahankan
      if (f.fillEditable && row[dst] !== null && row[dst] !== undefined && row[dst] !== '') continue;
      if (master[col] !== undefined && master[col] !== null && master[col] !== '') row[dst] = master[col];
    }
  }
}

async function sanitize(m: ModuleDef, body: any) {
  const header: Record<string, any> = {};
  for (const f of m.headerFields) {
    if (f.computed) continue;
    if (body?.header && f.name in body.header) header[f.name] = clean(body.header[f.name], f.type, f.uppercase, f.digits);
  }
  await applyFill(m.headerFields, header);
  const items: Record<string, any>[] = [];
  if (m.itemFields) {
    for (const raw of Array.isArray(body?.items) ? body.items : []) {
      const it: Record<string, any> = {};
      for (const f of m.itemFields) if (!f.computed || f.name in (raw || {})) it[f.name] = clean(raw?.[f.name], f.type, f.uppercase, f.digits);
      it.is_approved = raw?.is_approved === false || raw?.is_approved === 0 ? 0 : 1;
      await applyFill(m.itemFields, it);
      items.push(it);
    }
  }
  m.compute?.(header, items);
  return { header, items };
}

function validate(m: ModuleDef, header: Record<string, any>, items: Record<string, any>[], submit = true) {
  for (const f of m.headerFields) {
    if (f.required && !f.computed && (header[f.name] === null || header[f.name] === undefined))
      throw new HttpError(400, `${f.label} wajib diisi`);
  }
  const hmsg = m.validateHeader?.(header, { submit });
  if (hmsg) throw new HttpError(400, hmsg);
  if (m.itemFields) {
    if (!items.length) throw new HttpError(400, 'Minimal satu baris item wajib diisi');
    items.forEach((it, i) => {
      for (const f of m.itemFields!) {
        if (f.required && !f.computed && (it[f.name] === null || it[f.name] === undefined))
          throw new HttpError(400, `Baris ${i + 1}: ${f.label} wajib diisi`);
      }
    });
    const msg = m.validateItems?.(items, { submit });
    if (msg) throw new HttpError(400, msg);
  }
}

async function nextNumber(prefix: string, cabangCode: string) {
  // Periode nomor dokumen mengikuti waktu WIB, apa pun zona waktu server
  const ym = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit' }).format(new Date()); // "2026-12"
  const period = `${ym.slice(2, 4)}${ym.slice(5, 7)}`;
  const key = `${prefix}-${cabangCode}`;
  const conn = await pool.getConnection();
  try {
    await conn.query(
      'INSERT INTO doc_counters (prefix, period, last_no) VALUES (?, ?, LAST_INSERT_ID(1)) ON DUPLICATE KEY UPDATE last_no = LAST_INSERT_ID(last_no + 1)',
      [key, period],
    );
    const [r]: any = await conn.query('SELECT LAST_INSERT_ID() AS n');
    return `${key}/${period}/${String(r[0].n).padStart(4, '0')}`;
  } finally {
    conn.release();
  }
}

/** Nomor acak unik: <PREFIX>-<KODE_CABANG>-<YYYYMMDD>-<4 digit>, dicek langsung ke database. */
async function randomNumber(m: ModuleDef, cabangCode: string) {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date())
    .replace(/-/g, '');
  for (let i = 0; i < 50; i++) {
    const no = `${m.prefix}-${cabangCode}-${ymd}-${String(crypto.randomInt(0, 10000)).padStart(4, '0')}`;
    if (!(await one(`SELECT 1 FROM ${m.table} WHERE \`${m.numberField}\` = ? LIMIT 1`, [no]))) return no;
  }
  throw new HttpError(503, 'Gagal membuat nomor pengajuan unik, silakan coba lagi');
}

async function docNumber(m: ModuleDef, cabangCode: string) {
  return m.numberFormat === 'random' ? randomNumber(m, cabangCode) : nextNumber(m.prefix, cabangCode);
}

// ------------------------------------------------------------------ Fee Mediator: mediator & duplikasi invoice
const normInv = (v: unknown) => String(v ?? '').trim().toUpperCase();

/**
 * Cari nomor invoice ganda: di dalam form (baris sama) dan di pengajuan lain di database
 * (kecuali dokumen yang sedang diedit dan pengajuan REJECTED / terhapus).
 */
async function invoiceConflicts(items: Record<string, any>[], excludeId = 0) {
  const rowsOf = new Map<string, number[]>();
  items.forEach((it, i) => {
    const no = normInv(it.no_invoice);
    if (no) rowsOf.set(no, [...(rowsOf.get(no) || []), i + 1]);
  });
  const conflicts: Record<string, any>[] = [];
  for (const [no, rows] of rowsOf)
    if (rows.length > 1) conflicts.push({ source: 'form', no_invoice: no, baris: rows.join(', '), no_pengajuan: 'Duplikat di form ini' });
  if (rowsOf.size) {
    const nos = [...rowsOf.keys()];
    const found = await q<any>(
      `SELECT UPPER(TRIM(i.no_invoice)) AS no_invoice, e.id, e.no_pengajuan, e.nama_mediator, e.tanggal, e.status, c.name AS cabang_name
       FROM external_incentive_items i JOIN external_incentives e ON e.id = i.parent_id LEFT JOIN cabang c ON c.id = e.cabang_id
       WHERE e.deleted_at IS NULL AND e.status <> 'REJECTED' AND e.id <> ? AND UPPER(TRIM(i.no_invoice)) IN (${nos.map(() => '?').join(',')})
       ORDER BY e.id`,
      [excludeId, ...nos],
    );
    for (const f of found) conflicts.push({ source: 'db', ...f, baris: (rowsOf.get(f.no_invoice) || []).join(', ') });
  }
  return conflicts;
}

/**
 * Validasi khusus Fee Mediator.
 * Draft: cabang, kecocokan mediator dengan cabang, dan duplikasi invoice.
 * Kirim (strict): ditambah KTP/SIM mediator, alasan cash / rekening transfer, dan kelengkapan baris.
 */
async function mediatorGuard(header: Record<string, any>, items: Record<string, any>[], cabangId: number, excludeId: number, strict: boolean) {
  if (!cabangId) throw new HttpError(400, 'Cabang penugasan wajib dipilih', { code: 'CABANG' });
  if (!header.mediator_id) throw new HttpError(400, 'Nama mediator wajib dipilih dari daftar mediator cabang', { code: 'MEDIATOR' });
  const med = await one<any>('SELECT * FROM mediators WHERE id = ?', [header.mediator_id]);
  if (!med) throw new HttpError(400, 'Mediator tidak ditemukan di database', { code: 'MEDIATOR' });
  if (med.cabang_id && Number(med.cabang_id) !== Number(cabangId))
    throw new HttpError(400, `Mediator ${med.nama} tidak terdaftar di cabang penugasan ini`, { code: 'MEDIATOR' });
  const conflicts = await invoiceConflicts(items, excludeId);
  if (conflicts.length)
    throw new HttpError(409, `Ditemukan ${conflicts.length} nomor invoice ganda`, { code: 'DUPLICATE_INVOICE', conflicts });
  if (!strict) return;
  if (!Number(med.is_active ?? 1)) throw new HttpError(400, `Mediator ${med.nama} sudah dinonaktifkan. Pilih mediator lain atau minta Kepala Bengkel / HO mengaktifkannya kembali.`, { code: 'MEDIATOR' });
  if (!med.ktp_url && !header.ktp_url) throw new HttpError(400, `Foto KTP/SIM mediator ${med.nama} belum diunggah`, { code: 'KTP', mediator_id: med.id });
  if (!header.ktp_url) header.ktp_url = med.ktp_url;
  if (String(header.payment_method || '').toUpperCase() === 'CASH') {
    if (!String(header.alasan_cash || '').trim()) throw new HttpError(400, 'Alasan kenapa CASH wajib diisi', { code: 'CASH' });
  } else {
    for (const [k, label] of [['bank_name', 'Nama Bank'], ['bank_account_no', 'Nomor Rekening'], ['bank_account_name', 'Nama Pemilik Rekening']])
      if (!String(header[k] || '').trim()) throw new HttpError(400, `${label} wajib diisi untuk pembayaran TRANSFER`, { code: 'BANK' });
  }
  items.forEach((it, i) => {
    if (!String(it.plat_nomor || '').trim() || !normInv(it.no_invoice)) throw new HttpError(400, `Baris ${i + 1}: Plat Nomor dan No. Invoice wajib diisi`, { code: 'ITEMS' });
  });
}

/** Status setelah tahap Kepala Bengkel disetujui: approval paralel, atau selesai bila tidak ada tahap lanjutan. */
function afterKabengStatus(m: ModuleDef, adhActive: boolean) {
  return parallelSteps(m, adhActive).length ? PARALLEL_STATUS : 'FINISH';
}

/**
 * Role approver tahap paralel, untuk diberi notifikasi bersamaan setelah Kabeng menyetujui.
 * Tahap dengan beberapa role alternatif (mis. Service Manager / Manager) cukup role utamanya;
 * tahap `parallel` (semua role wajib) mengikutsertakan semua role.
 */
function approverRoles(steps: FlowStep[]): Role[] {
  return [...new Set(steps.flatMap((s) => (s.parallel ? s.roles : s.roles.slice(0, 1))))];
}
const parallelApproverRoles = (m: ModuleDef, adhActive: boolean) => approverRoles(parallelSteps(m, adhActive));

/**
 * Status awal saat dikirim. Bila modul mengizinkan dan pengirimnya Kabeng,
 * tahap Kabeng dianggap disetujui (dicatat di riwayat) dan langsung lanjut ke approval paralel.
 */
function submitPlan(m: ModuleDef, adhActive: boolean, user: AuthUser) {
  const steps = activeSteps(m, adhActive);
  const first = steps[0].status;
  if (m.autoSubmitApprove || (m.kabengAutoApprove && user.role === 'KABENG' && first === 'WAITING_KABENG'))
    return { first, status: afterKabengStatus(m, adhActive), autoKabeng: true };
  return { first, status: first, autoKabeng: false };
}

async function afterSubmit(
  m: ModuleDef,
  docId: number,
  user: AuthUser,
  from: string | null,
  plan: ReturnType<typeof submitPlan>,
  action: 'SUBMIT' | 'RESUBMIT' = 'SUBMIT',
  notes?: string,
) {
  await log(m, docId, user, action, from, plan.first, notes);
  if (plan.autoKabeng) {
    await log(
      m,
      docId,
      user,
      'APPROVE',
      plan.first,
      plan.status,
      m.autoSubmitApprove ? AUTO_APPROVE_NOTES.submit : AUTO_APPROVE_NOTES.kabeng,
    );
    if (plan.status === 'FINISH') await exec(`UPDATE ${m.table} SET finished_at = NOW() WHERE id = ?`, [docId]);
  }
  const doc = await loadDoc(m, docId);
  const data = notifyData(m, doc, user);
  const kabStep = findStep(m, plan.first);
  const no = String(doc[m.numberField] || '');
  // Petunjuk balas WA hanya untuk penerima yang memang approver tahap berikutnya
  const submitHint =
    !plan.autoKabeng || m.autoSubmitApprove
      ? replyHint(no, !plan.autoKabeng && !!kabStep?.itemVerification && !!m.itemsTable)
      : undefined;
  await sendTrigger(m.triggers.submit, data, { ...notifyOpts(m, doc), extraRoles: m.notifyRolesOnSubmit, replyHint: submitHint });
  // Tahap Kabeng terlewati: beri tahu approver berikutnya lewat trigger persetujuan Kabeng
  if (plan.autoKabeng && kabStep?.trigger)
    await sendTrigger(kabStep.trigger, data, {
      ...notifyOpts(m, doc),
      roles: parallelApproverRoles(m, !!doc.adh_approval_active),
      replyHint: replyHint(no),
    });
  return doc;
}

export async function loadDoc(m: ModuleDef, id: number) {
  const doc = await one<any>(
    `SELECT t.*, c.name AS cabang_name, c.code AS cabang_code, c.adh_approval_active
     FROM ${m.table} t LEFT JOIN cabang c ON c.id = t.cabang_id WHERE t.id = ? AND t.deleted_at IS NULL`,
    [id],
  );
  if (!doc) throw new HttpError(404, 'Dokumen tidak ditemukan');
  doc.parallel_approvals = parseJson<string[]>(doc.parallel_approvals, []);
  doc.status_label = docStatusLabel(m, doc);
  return doc;
}

function canView(user: AuthUser, doc: any) {
  if (doc.status === 'DRAFT' && doc.submitted_by !== user.id && user.role !== 'SUPER_ADMIN') return false;
  if (isBranchRole(user.role) && !user.cabang_ids.includes(Number(doc.cabang_id))) return false;
  return true;
}

async function writeItems(conn: any, m: ModuleDef, docId: number, items: Record<string, any>[]) {
  if (!m.itemsTable || !m.itemFields) return;
  await conn.query(`DELETE FROM ${m.itemsTable} WHERE parent_id = ?`, [docId]);
  const cols = ['parent_id', 'sort_order', 'no_urut', 'is_approved', ...m.itemFields.map((f) => f.name)];
  for (const [i, it] of items.entries()) {
    const vals = [docId, i, it.no_urut ?? i + 1, it.is_approved ?? 1, ...m.itemFields.map((f) => it[f.name] ?? null)];
    await conn.query(
      `INSERT INTO ${m.itemsTable} (${cols.map((c) => `\`${c}\``).join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
      vals,
    );
  }
}

async function log(m: ModuleDef, docId: number, user: AuthUser, action: string, from: string | null, to: string | null, notes?: string) {
  await exec(
    'INSERT INTO approval_logs (module, doc_id, action, status_from, status_to, user_id, user_name, role, notes) VALUES (?,?,?,?,?,?,?,?,?)',
    [m.key, docId, action, from, to, user.id, user.display_name, user.role, notes || null],
  );
}

const tgl = (v: unknown) => (v ? new Date(String(v).slice(0, 10) + 'T00:00:00').toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-');

function notifyData(m: ModuleDef, doc: any, user: AuthUser, notes?: string) {
  return {
    ...doc,
    modul: m.title,
    no_pengajuan: doc[m.numberField],
    cabang: doc.cabang_name,
    tanggal: doc[m.dateField],
    total: rupiah(doc[m.totalField]),
    // Input Stok Spare Part: sumber "Lainnya" diganti isian Sumber Lainnya
    // Promo Bengkel: nama promo & masa berlaku untuk template WA
    ...(m.key === 'promo' ? { nama_promo: doc.nama_promo, masa_berlaku: `${tgl(doc.berlaku_mulai)} s.d. ${tgl(doc.berlaku_selesai)}`, target_ue: Number(doc.target_ue) || 0 } : {}),
    ...(doc.sumber_barang ? { sumber_barang: doc.sumber_barang === 'Lainnya' && doc.sumber_lainnya ? doc.sumber_lainnya : doc.sumber_barang } : {}),
    status: STATUS_LABELS[doc.status] || doc.status,
    approver: `${user.display_name} (${user.role})`,
    notes: notes || doc.rejection_reason || doc.revision_notes || '',
  };
}

const notifyOpts = (m: ModuleDef, doc: any) => ({
  cabangId: doc.cabang_id,
  submittedBy: doc.submitted_by,
  link: `${m.path}?id=${doc.id}`,
});

/** Nama Kepala Bengkel aktif sebuah cabang (dipisah koma bila lebih dari satu). Dipakai Pengajuan Promo Bengkel. */
async function kabengNames(cabangId: number): Promise<string | null> {
  const rows = await q<any>(`SELECT display_name, cabang_id, cabang_ids FROM users WHERE is_active = 1 AND role = 'KABENG' ORDER BY display_name`);
  const names = rows
    .filter((u) => Number(u.cabang_id) === cabangId || parseJson<number[]>(u.cabang_ids, []).map(Number).includes(cabangId))
    .map((u) => String(u.display_name || '').trim())
    .filter(Boolean);
  return names.length ? [...new Set(names)].join(', ').slice(0, 255) : null;
}

async function cancelInvoiceGuard(user: AuthUser) {
  const pending = await one<any>(
    `SELECT no_invoice FROM cancel_invoices WHERE submitted_by = ? AND status = 'FINISH' AND deleted_at IS NULL
     AND (no_invoice_pengganti IS NULL OR no_invoice_pengganti = '') LIMIT 1`,
    [user.id],
  );
  if (pending)
    throw new HttpError(
      409,
      `Pengajuan diblokir: lengkapi dulu Nomor Invoice Pengganti untuk invoice ${pending.no_invoice} yang sudah disetujui.`,
    );
}

/** Pengajuan Input Stok Spare Part yang sudah disetujui penuh tetapi No. Good Received-nya belum diisi. */
async function goodReceivedPending(cabangIds: number[]) {
  if (!cabangIds.length) return [];
  return q<any>(
    `SELECT t.id, t.no_pengajuan, t.tanggal, t.cabang_id, c.name AS cabang_name FROM sparepart_stock_inputs t
     LEFT JOIN cabang c ON c.id = t.cabang_id
     WHERE t.deleted_at IS NULL AND t.status = 'FINISH' AND (t.no_good_received IS NULL OR TRIM(t.no_good_received) = '')
       AND t.cabang_id IN (${cabangIds.map(() => '?').join(',')})
     ORDER BY t.finished_at, t.id LIMIT 200`,
    cabangIds,
  );
}

/** Cabang tidak boleh membuat / mengirim pengajuan Input Stok baru selama ada pengajuan disetujui tanpa No. Good Received. */
async function goodReceivedGuard(cabangId: number) {
  const pending = await goodReceivedPending([cabangId]);
  if (pending.length) {
    const nos = pending.map((p) => p.no_pengajuan);
    throw new HttpError(
      409,
      `Pengajuan diblokir: isi dulu No. Good Received untuk pengajuan yang sudah disetujui: ${nos.slice(0, 10).join(', ')}${nos.length > 10 ? ` (+${nos.length - 10} lainnya)` : ''}.`,
    );
  }
}

/** Promo cabang yang sudah berakhir tetapi Actual UE-nya belum diisi. */
async function promoResultPending(cabangIds: number[]) {
  if (!cabangIds.length) return [];
  return q<any>(
    `SELECT t.id, t.no_pengajuan, t.nama_promo, t.berlaku_selesai, t.cabang_id, c.name AS cabang_name FROM workshop_promos t
     LEFT JOIN cabang c ON c.id = t.cabang_id
     WHERE t.deleted_at IS NULL AND t.status = 'FINISH' AND t.actual_ue IS NULL AND t.berlaku_selesai < ?
       AND t.cabang_id IN (${cabangIds.map(() => '?').join(',')})
     ORDER BY t.berlaku_selesai, t.id LIMIT 200`,
    [todayWIB(), ...cabangIds],
  );
}

/** Cabang tidak boleh membuat / mengirim promo baru selama ada promo berakhir tanpa Actual UE. */
async function promoResultGuard(cabangId: number) {
  const nos = (await promoResultPending([cabangId])).map((p) => p.no_pengajuan);
  if (nos.length)
    throw new HttpError(409, `Pengajuan diblokir: isi dulu Actual UE untuk promo yang sudah berakhir: ${nos.slice(0, 10).join(', ')}${nos.length > 10 ? ` (+${nos.length - 10} lainnya)` : ''}.`);
}

const invNo = (v: unknown) => String(v ?? '').trim().toUpperCase();

/**
 * Nomor invoice yang diajukan batal tidak boleh sudah ada di pengajuan Cancel Invoice lain
 * yang masih berjalan / sudah disetujui (pengajuan DITOLAK atau dihapus diabaikan).
 */
async function cancelInvoiceDuplicate(header: Record<string, any>, excludeId: number) {
  const nos = [invNo(header.no_invoice), invNo(header.no_invoice_2)].filter(Boolean);
  if (nos.length === 2 && nos[0] === nos[1]) throw new HttpError(400, 'No. Invoice dan No. Invoice 2 tidak boleh sama');
  if (!nos.length) return;
  const ph = nos.map(() => '?').join(',');
  const hit = await one<any>(
    `SELECT t.no_pengajuan, t.status, UPPER(TRIM(t.no_invoice)) AS a, UPPER(TRIM(t.no_invoice_2)) AS b, c.name AS cabang_name
     FROM cancel_invoices t LEFT JOIN cabang c ON c.id = t.cabang_id
     WHERE t.deleted_at IS NULL AND t.status <> 'REJECTED' AND t.id <> ?
       AND (UPPER(TRIM(t.no_invoice)) IN (${ph}) OR UPPER(TRIM(t.no_invoice_2)) IN (${ph})) LIMIT 1`,
    [excludeId, ...nos, ...nos],
  );
  if (hit) {
    const no = nos.find((x) => x === hit.a || x === hit.b) || nos[0];
    throw new HttpError(
      409,
      `No. Invoice ${no} sudah pernah diajukan pembatalan (${hit.no_pengajuan}, ${hit.cabang_name || '-'}, status ${STATUS_LABELS[hit.status] || hit.status}).`,
    );
  }
}

/**
 * Nomor invoice pengganti harus nomor baru: bukan nomor invoice yang dibatalkan (dokumen ini maupun
 * pengajuan pembatalan lain yang tidak ditolak) dan belum dipakai sebagai pengganti di pengajuan lain.
 */
async function replacementGuard(doc: any, no: string) {
  if ([invNo(doc.no_invoice), invNo(doc.no_invoice_2)].includes(no))
    throw new HttpError(400, `No. Invoice ${no} adalah invoice yang dibatalkan, isi dengan nomor invoice baru`);
  const cancelled = await one<any>(
    `SELECT no_pengajuan FROM cancel_invoices WHERE deleted_at IS NULL AND status <> 'REJECTED' AND id <> ?
       AND (UPPER(TRIM(no_invoice)) = ? OR UPPER(TRIM(no_invoice_2)) = ?) LIMIT 1`,
    [doc.id, no, no],
  );
  if (cancelled)
    throw new HttpError(409, `No. Invoice ${no} sudah diajukan pembatalan (${cancelled.no_pengajuan}), tidak bisa dipakai sebagai invoice pengganti`);
  const used = await one<any>(
    `SELECT no_pengajuan, no_invoice FROM cancel_invoices WHERE deleted_at IS NULL AND id <> ? AND UPPER(TRIM(no_invoice_pengganti)) = ? LIMIT 1`,
    [doc.id, no],
  );
  if (used)
    throw new HttpError(409, `No. Invoice ${no} sudah dipakai sebagai invoice pengganti di ${used.no_pengajuan} (invoice ${used.no_invoice})`);
}

// ------------------------------------------------------------------ badges & approval center
export async function actionRequired(user: AuthUser, m: ModuleDef) {
  if (m.deniedRoles?.includes(user.role)) return [];
  const statuses = statusesForRole(m, user.role);
  if (!statuses.length) return [];
  const [scope, sp] = branchScope(user, 't.cabang_id');
  const rows = await q<any>(
    `SELECT t.*, c.name AS cabang_name, c.adh_approval_active FROM ${m.table} t LEFT JOIN cabang c ON c.id = t.cabang_id
     WHERE t.deleted_at IS NULL AND t.status IN (${statuses.map(() => '?').join(',')}) AND ${scope}
     ORDER BY t.submitted_at ASC, t.id ASC LIMIT 500`,
    [...statuses, ...sp],
  );
  return rows
    .map((r) => {
      const doc = { ...r, parallel_approvals: parseJson<string[]>(r.parallel_approvals, []) };
      return { ...doc, status_label: docStatusLabel(m, doc) };
    })
    .filter((r) => canActOnStep(m, r, user));
}

router.get(
  '/_badges',
  ah(async (req, res) => {
    const out: Record<string, number> = {};
    for (const m of MODULE_LIST) out[m.key] = (await actionRequired(req.user!, m)).length;
    const unread = await one<any>('SELECT COUNT(*) AS n, (SELECT MAX(id) FROM notifications WHERE user_id = ?) AS last_id FROM notifications WHERE user_id = ? AND is_read = 0', [req.user!.id, req.user!.id]);
    const pending =
      req.user!.role === 'SUPER_ADMIN' && !req.user!.impersonated_by
        ? await one<any>('SELECT COUNT(*) AS n FROM users WHERE is_active = 0 AND approved_at IS NULL')
        : null;
    res.json({ modules: out, total: Object.values(out).reduce((a, b) => a + b, 0), notifications: unread?.n || 0, last_notification_id: Number(unread?.last_id) || 0, pending_users: pending?.n || 0 });
  }),
);

router.get(
  '/_approval-center',
  ah(async (req, res) => {
    const out: Record<string, any[]> = {};
    for (const m of MODULE_LIST) out[m.key] = await actionRequired(req.user!, m);
    res.json(out);
  }),
);

router.get(
  '/mediator/_check-invoice',
  ah(async (req, res) => {
    const nos = String(req.query.no || '')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
      .slice(0, 500);
    const exclude = Number(req.query.exclude || 0);
    if (!nos.length) return res.json({ duplicates: [] });
    // Baris dalam form dikirim berurutan, sehingga nomor baris di modal konflik sesuai tampilan
    const conflicts = await invoiceConflicts(nos.map((no_invoice) => ({ no_invoice })), exclude);
    res.json({ duplicates: conflicts.filter((c) => c.source === 'db') });
  }),
);

router.get(
  '/sparepart_stock/_gr-pending',
  ah(async (req, res) => {
    const user = req.user!;
    const ids = isBranchRole(user.role) ? user.cabang_ids : req.query.cabang_id ? [Number(req.query.cabang_id)] : [];
    res.json({ pending: await goodReceivedPending(ids.filter(Boolean)) });
  }),
);

router.get(
  '/promo/_result-pending',
  ah(async (req, res) => {
    const user = req.user!;
    const ids = isBranchRole(user.role) ? user.cabang_ids : req.query.cabang_id ? [Number(req.query.cabang_id)] : [];
    res.json({ pending: await promoResultPending(ids.filter(Boolean)) });
  }),
);

// ------------------------------------------------------------------ list
router.get(
  '/:module',
  ah(async (req, res) => {
    const m = getModule(req.params.module);
    const user = req.user!;
    assertModuleAccess(m, user);
    const where: string[] = ['t.deleted_at IS NULL'];
    const params: any[] = [];
    const [scope, sp] = branchScope(user, 't.cabang_id');
    where.push(scope);
    params.push(...sp);
    where.push("(t.status <> 'DRAFT' OR t.submitted_by = ?)");
    params.push(user.id);
    const { status, cabang_id, from, to, search, mine } = req.query as Record<string, string>;
    if (status && status !== 'ALL') {
      if (status === 'WAITING') where.push("t.status LIKE 'WAITING%'");
      else {
        where.push('t.status = ?');
        params.push(status);
      }
    }
    if (cabang_id && cabang_id !== 'ALL') {
      where.push('t.cabang_id = ?');
      params.push(cabang_id);
    }
    if (from) {
      where.push(`t.\`${m.dateField}\` >= ?`);
      params.push(from);
    }
    if (to) {
      where.push(`t.\`${m.dateField}\` <= ?`);
      params.push(to);
    }
    if (mine === '1') {
      where.push('t.submitted_by = ?');
      params.push(user.id);
    }
    if (search) {
      const cols = m.headerFields.filter((f) => ['text', 'lookup'].includes(f.type)).map((f) => `t.\`${f.name}\``);
      cols.push('t.nama_admin');
      if (!cols.includes(`t.\`${m.numberField}\``)) cols.push(`t.\`${m.numberField}\``);
      where.push(`(${cols.map((c) => `${c} LIKE ?`).join(' OR ')})`);
      params.push(...cols.map(() => `%${search}%`));
    }
    const rows = await q<any>(
      `SELECT t.*, c.name AS cabang_name, c.adh_approval_active FROM ${m.table} t LEFT JOIN cabang c ON c.id = t.cabang_id
       WHERE ${where.join(' AND ')} ORDER BY t.id DESC LIMIT ${Math.min(Math.max(Number(req.query.limit) || 1000, 1), 1000)}`,
      params,
    );
    for (const r of rows) {
      r.parallel_approvals = parseJson<string[]>(r.parallel_approvals, []);
      r.status_label = docStatusLabel(m, r);
      r.action_required = canActOnStep(m, r, user);
    }
    // Prioritas "Action Required" di atas
    rows.sort((a, b) => Number(b.action_required) - Number(a.action_required));
    res.json(rows);
  }),
);

// ------------------------------------------------------------------ tujuan WA manual
/**
 * Daftar nomor tujuan untuk modal "Kirim WhatsApp Manual".
 * - Dibuka oleh pengaju / user cabang (Admin Cabang): Kepala Bengkel cabang dokumen + semua approver modul.
 * - Dibuka oleh approver (Kabeng, ADH, HO, Manager, dst.): user cabang yang mengajukan dokumen.
 */
router.get(
  '/:module/:id/wa-recipients',
  ah(async (req, res) => {
    const m = getModule(req.params.module);
    const user = req.user!;
    assertModuleAccess(m, user);
    const doc = await loadDoc(m, Number(req.params.id));
    if (!canView(user, doc)) throw new HttpError(403, 'Anda tidak berhak melihat dokumen ini');
    const toRow = (u: any) => ({
      id: u.id,
      name: u.display_name,
      role: u.role,
      role_label: ROLE_LABELS[u.role as Role] || u.role,
      phone: u.phone_number || '',
    });
    const isRequester = doc.submitted_by === user.id || user.role === 'ADMIN_CABANG';
    if (!isRequester) {
      const u = await one<any>('SELECT id, display_name, role, phone_number FROM users WHERE id = ?', [doc.submitted_by]);
      return res.json({ mode: 'requester', recipients: u ? [toRow(u)] : [] });
    }
    const steps = activeSteps(m, !!Number(doc.adh_approval_active));
    const roles = [...new Set(steps.flatMap((s) => s.roles))];
    const order = (r: string) => {
      const i = roles.indexOf(r as Role);
      return i === -1 ? 99 : i;
    };
    const users = roles.length
      ? await q<any>(
          `SELECT id, display_name, role, cabang_id, cabang_ids, phone_number FROM users
           WHERE is_active = 1 AND id <> ? AND role IN (${roles.map(() => '?').join(',')})`,
          [user.id, ...roles],
        )
      : [];
    const list = users
      .filter((u) => {
        if (!isBranchRole(u.role)) return true;
        const ids = parseJson<number[]>(u.cabang_ids, []).map(Number);
        if (u.cabang_id) ids.push(Number(u.cabang_id));
        return ids.includes(Number(doc.cabang_id));
      })
      .sort((a, b) => order(a.role) - order(b.role) || String(a.display_name).localeCompare(String(b.display_name)))
      .map(toRow);
    res.json({ mode: 'approver', recipients: list });
  }),
);

// ------------------------------------------------------------------ detail
router.get(
  '/:module/:id',
  ah(async (req, res) => {
    const m = getModule(req.params.module);
    const user = req.user!;
    assertModuleAccess(m, user);
    const doc = await loadDoc(m, Number(req.params.id));
    if (!canView(user, doc)) throw new HttpError(403, 'Anda tidak berhak melihat dokumen ini');
    const items = m.itemsTable ? await q(`SELECT * FROM ${m.itemsTable} WHERE parent_id = ? ORDER BY sort_order, id`, [doc.id]) : [];
    const logs = await q<any>(
      `SELECT l.*, u.signature FROM approval_logs l LEFT JOIN users u ON u.id = l.user_id
       WHERE l.module = ? AND l.doc_id = ? ORDER BY l.id`,
      [m.key, doc.id],
    );
    historyStatusLabels(m, doc, logs).forEach((label, i) => (logs[i].status_label = label));
    const submitter = await one<any>('SELECT display_name, signature, phone_number FROM users WHERE id = ?', [doc.submitted_by]);
    const step = findStep(m, doc.status);
    const lastAction = logs.filter((l) => !['ROLLBACK', 'EDIT', 'REPLACEMENT', 'GOOD_RECEIVED', 'PROMO_RESULT', 'PAYMENT'].includes(l.action)).at(-1);
    const mode = await editMode(m, doc, user);
    const daysSince = lastAction ? (Date.now() - new Date(lastAction.created_at.replace(' ', 'T') + '+07:00').getTime()) / 86400000 : 999;
    res.json({
      doc,
      items,
      logs,
      submitter,
      steps: activeSteps(m, !!doc.adh_approval_active),
      permissions: {
        canEdit: !!mode,
        editMode: mode,
        canSubmit: doc.status === 'DRAFT' && (doc.submitted_by === user.id || user.role === 'SUPER_ADMIN'),
        canApprove: canActOnStep(m, doc, user, { allowSuperAdmin: true }),
        approveAs: approveAsLabels(m, doc, user, { allowSuperAdmin: true }),
        itemVerification: !!step?.itemVerification && canActOnStep(m, doc, user, { allowSuperAdmin: true }),
        canRollback:
          user.role === 'SUPER_ADMIN' && doc.status !== 'DRAFT' && logs.length > 1 && daysSince <= ROLLBACK_MAX_DAYS,
        canDelete:
          ['SUPER_ADMIN', 'HO_ADMIN', 'MANAGER'].includes(user.role) ||
          ((doc.submitted_by === user.id || user.role === 'KABENG') && ['DRAFT', 'WAITING_KABENG', 'REJECTED'].includes(doc.status)),
        canSetReplacement:
          m.key === 'cancel_invoice' &&
          doc.status === 'FINISH' &&
          (doc.submitted_by === user.id || ['SUPER_ADMIN', 'HO_ADMIN', 'KABENG'].includes(user.role)),
        canSetGoodReceived: m.key === 'sparepart_stock' && canSetGoodReceived(doc, user),
        canSetPayment: m.key === 'mediator' && doc.status === 'FINISH' && canSetPayment(doc, user),
        canSetPromoResult: m.key === 'promo' && promoEnded(doc) && canSetPromoResult(doc, user),
      },
    });
  }),
);

// ------------------------------------------------------------------ create
router.post(
  '/:module',
  ah(async (req, res) => {
    const m = getModule(req.params.module);
    const user = req.user!;
    assertModuleAccess(m, user);
    const cabangId = Number(req.body?.cabang_id || user.cabang_id || user.cabang_ids[0]);
    if (!cabangId) throw new HttpError(400, 'Cabang wajib dipilih');
    if (isBranchRole(user.role) && !user.cabang_ids.includes(cabangId)) throw new HttpError(403, 'Cabang bukan wewenang Anda');
    const cabang = await one<any>('SELECT * FROM cabang WHERE id = ?', [cabangId]);
    if (!cabang) throw new HttpError(400, 'Cabang tidak ditemukan');
    if (m.key === 'cancel_invoice') await cancelInvoiceGuard(user);
    if (m.key === 'sparepart_stock') await goodReceivedGuard(cabangId);
    if (m.key === 'promo') await promoResultGuard(cabangId);

    if (m.createRoles && !m.createRoles.includes(user.role))
      throw new HttpError(403, 'Pengajuan baru hanya dapat dibuat oleh ' + m.createRoles.map((r) => ROLE_LABELS[r]).join(', '));

    const { header, items } = await sanitize(m, req.body);
    const submitNow = m.noDraft || !!req.body?.submit;
    if (m.key === 'mediator') await mediatorGuard(header, items, cabangId, 0, submitNow);
    if (submitNow) validate(m, header, items);
    if (m.key === 'cancel_invoice') await cancelInvoiceDuplicate(header, 0);
    header[m.numberField] = await docNumber(m, cabang.code);
    if (m.key === 'promo') header.kepala_bengkel = await kabengNames(cabangId);
    const plan = submitPlan(m, !!cabang.adh_approval_active, user);
    const status = submitNow ? plan.status : 'DRAFT';
    const row: Record<string, any> = {
      ...header,
      cabang_id: cabangId,
      status,
      submitted_by: user.id,
      nama_admin: user.display_name,
      no_wa_admin: user.phone_number,
      submitted_at: submitNow ? new Date() : null,
      last_action_at: new Date(),
    };
    const conn = await pool.getConnection();
    let id = 0;
    try {
      await conn.beginTransaction();
      const cols = Object.keys(row);
      const [r]: any = await conn.query(
        `INSERT INTO ${m.table} (${cols.map((c) => `\`${c}\``).join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
        cols.map((c) => row[c]),
      );
      id = r.insertId;
      await writeItems(conn, m, id, items);
      await conn.commit();
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
    if (submitNow && m.key === 'mediator') await syncMediatorFromDoc(header, header[m.numberField], user);
    let doc;
    if (submitNow) doc = await afterSubmit(m, id, user, null, plan);
    else {
      await log(m, id, user, 'CREATE', null, status);
      doc = await loadDoc(m, id);
    }
    res.json({ id, doc });
  }),
);

// ------------------------------------------------------------------ hak ubah pengajuan
/**
 * Apakah Kepala Bengkel sudah menandatangani (menyetujui) pengajuan sejak terakhir dikirim.
 * Dipakai untuk pengajuan DITOLAK: bila ditolak Kabeng (belum ditandatangani), pengaju masih boleh mengedit & mengirim ulang.
 */
async function kabengSigned(m: ModuleDef, doc: any) {
  const first = activeSteps(m, !!doc.adh_approval_active)[0]?.status;
  if (doc.status === 'DRAFT' || doc.status === first) return false;
  if (doc.status !== 'REJECTED') return true;
  // Tanpa approval Kabeng: pengajuan yang ditolak selalu boleh diubah & dikirim ulang oleh pengaju
  if (m.autoSubmitApprove) return false;
  const logs = await q<any>('SELECT action, status_from FROM approval_logs WHERE module = ? AND doc_id = ? ORDER BY id', [m.key, doc.id]);
  let lastSubmit = -1;
  logs.forEach((l, i) => {
    if (l.action === 'SUBMIT' || l.action === 'RESUBMIT') lastSubmit = i;
  });
  return logs.slice(lastSubmit + 1).some((l) => l.action === 'APPROVE' && l.status_from === first);
}

/**
 * Mode ubah pengajuan untuk user ini:
 * - `draft`      : draft milik sendiri (alur lama).
 * - `resubmit`   : pengaju / Admin Cabang cabang tsb, selama belum ditandatangani Kepala Bengkel
 *                  (Menunggu Kabeng, atau Ditolak oleh Kabeng). Simpan = kirim ulang ke Kabeng.
 * - `superadmin` : Super Admin, status apa pun. Status & riwayat approval tidak berubah, perubahan dicatat di riwayat.
 */
async function editMode(m: ModuleDef, doc: any, user: AuthUser): Promise<'draft' | 'resubmit' | 'superadmin' | null> {
  if (doc.status === 'DRAFT') return doc.submitted_by === user.id || user.role === 'SUPER_ADMIN' ? 'draft' : null;
  if (user.role === 'SUPER_ADMIN') return 'superadmin';
  const owner =
    doc.submitted_by === user.id || (user.role === 'ADMIN_CABANG' && user.cabang_ids.includes(Number(doc.cabang_id)));
  if (!owner) return null;
  const first = activeSteps(m, !!doc.adh_approval_active)[0]?.status;
  if (doc.status !== first && doc.status !== 'REJECTED') return null;
  return (await kabengSigned(m, doc)) ? null : 'resubmit';
}

const fmtVal = (v: unknown) => (v === null || v === undefined || v === '' ? '-' : String(v).length > 40 ? String(v).slice(0, 40) + '…' : String(v));

/** Ringkasan perubahan untuk riwayat (field header + jumlah baris item + total). */
function changeSummary(m: ModuleDef, before: any, beforeItems: any[], header: Record<string, any>, items: Record<string, any>[]) {
  const out: string[] = [];
  for (const f of m.headerFields) {
    if (f.computed || f.type === 'file' || !(f.name in header)) continue;
    const a = before[f.name] instanceof Date ? before[f.name].toISOString().slice(0, 10) : before[f.name];
    const b = header[f.name];
    const same = ['number', 'money', 'percent'].includes(f.type) ? Number(a || 0) === Number(b || 0) : String(a ?? '').slice(0, f.type === 'date' ? 10 : undefined) === String(b ?? '');
    if (!same) out.push(`${f.label}: ${fmtVal(a)} → ${fmtVal(b)}`);
  }
  if (m.itemFields) {
    if (beforeItems.length !== items.length) out.push(`Jumlah item: ${beforeItems.length} → ${items.length}`);
    else {
      const key = (it: any) => JSON.stringify(m.itemFields!.map((f) => (['number', 'money', 'percent'].includes(f.type) ? Number(it[f.name] || 0) : String(it[f.name] ?? ''))));
      const n = items.filter((it, i) => key(it) !== key(beforeItems[i])).length;
      if (n) out.push(`${n} baris item diubah`);
    }
  }
  if (Number(before[m.totalField] || 0) !== Number(header[m.totalField] || 0))
    out.push(`Total: ${rupiah(before[m.totalField])} → ${rupiah(header[m.totalField])}`);
  return out;
}

// ------------------------------------------------------------------ update (draft / kirim ulang / koreksi Super Admin)
router.put(
  '/:module/:id',
  ah(async (req, res) => {
    const m = getModule(req.params.module);
    const user = req.user!;
    assertModuleAccess(m, user);
    const doc = await loadDoc(m, Number(req.params.id));
    const mode = await editMode(m, doc, user);
    if (!mode) {
      if (doc.status === 'DRAFT') throw new HttpError(403, 'Bukan dokumen Anda');
      throw new HttpError(
        400,
        m.autoSubmitApprove
          ? 'Pengajuan sedang diproses approver dan tidak dapat diubah lagi'
          : 'Pengajuan sudah ditandatangani Kepala Bengkel dan tidak dapat diubah lagi',
      );
    }
    const note = String(req.body?.edit_notes || '').trim();
    if (mode === 'superadmin' && !note) throw new HttpError(400, 'Alasan perubahan wajib diisi', { code: 'EDIT_NOTES' });
    const { header, items } = await sanitize(m, req.body);
    const beforeItems = mode === 'superadmin' ? await currentItems(m, doc.id) : [];
    if (m.key === 'promo' && mode !== 'superadmin') header.kepala_bengkel = await kabengNames(Number(doc.cabang_id));
    // Kirim ulang: semua item kembali menunggu verifikasi Kabeng. Koreksi Super Admin: status item
    // (disetujui / ditolak approver) dipertahankan dan total dihitung ulang dari item yang disetujui.
    if (mode === 'resubmit' && m.itemFields) {
      items.forEach((it) => (it.is_approved = 1));
      m.compute?.(header, items);
    }
    if (mode !== 'draft') validate(m, { ...doc, ...header }, items, mode === 'resubmit');
    if (m.key === 'mediator') await mediatorGuard(header, items, Number(doc.cabang_id), doc.id, mode === 'resubmit');
    if (m.key === 'cancel_invoice' && mode !== 'draft') await cancelInvoiceDuplicate({ ...doc, ...header }, doc.id);
    const plan = mode === 'resubmit' ? submitPlan(m, !!doc.adh_approval_active, user) : null;
    const extra: Record<string, any> = {};
    if (plan) Object.assign(extra, { status: plan.status, submitted_at: new Date(), rejection_reason: null, revision_notes: null, parallel_approvals: '[]', last_action_at: new Date() });
    if (mode === 'superadmin') extra.last_action_at = new Date();
    const row = { ...header, ...extra };
    const cols = Object.keys(row);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      // Kunci baris: pastikan status belum berubah (mis. Kabeng menyetujui bersamaan)
      const [cur]: any = await conn.query(`SELECT status FROM ${m.table} WHERE id = ? FOR UPDATE`, [doc.id]);
      if (cur[0]?.status !== doc.status) throw new HttpError(409, 'Status pengajuan baru saja berubah, silakan muat ulang');
      if (cols.length)
        await conn.query(`UPDATE ${m.table} SET ${cols.map((c) => `\`${c}\` = ?`).join(', ')} WHERE id = ?`, [...cols.map((c) => row[c]), doc.id]);
      await writeItems(conn, m, doc.id, items);
      await conn.commit();
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
    if (plan) {
      if (m.key === 'mediator') await syncMediatorFromDoc({ ...doc, ...header }, doc[m.numberField], user);
      await afterSubmit(m, doc.id, user, doc.status, plan, 'RESUBMIT', note || undefined);
      return res.json({ ok: true, mode, status: plan.status });
    }
    if (mode === 'superadmin') {
      const changes = changeSummary(m, doc, beforeItems, header, items);
      await log(m, doc.id, user, 'EDIT', doc.status, doc.status, [note, ...changes].join('\n'));
    }
    res.json({ ok: true, mode, status: doc.status });
  }),
);

async function setStatus(m: ModuleDef, id: number, fields: Record<string, any>) {
  const cols = Object.keys(fields);
  await exec(`UPDATE ${m.table} SET ${cols.map((c) => `\`${c}\` = ?`).join(', ')}, last_action_at = NOW() WHERE id = ?`, [
    ...cols.map((c) => fields[c]),
    id,
  ]);
}

async function currentItems(m: ModuleDef, id: number) {
  return m.itemsTable ? q<any>(`SELECT * FROM ${m.itemsTable} WHERE parent_id = ? ORDER BY sort_order, id`, [id]) : [];
}

// ------------------------------------------------------------------ submit
router.post(
  '/:module/:id/submit',
  ah(async (req, res) => {
    const m = getModule(req.params.module);
    const user = req.user!;
    const doc = await loadDoc(m, Number(req.params.id));
    if (doc.status !== 'DRAFT') throw new HttpError(400, 'Dokumen sudah diajukan');
    if (doc.submitted_by !== user.id && user.role !== 'SUPER_ADMIN') throw new HttpError(403, 'Bukan dokumen Anda');
    if (m.key === 'sparepart_stock') await goodReceivedGuard(Number(doc.cabang_id));
    if (m.key === 'promo') await promoResultGuard(Number(doc.cabang_id));
    const items = await currentItems(m, doc.id);
    if (m.key === 'mediator') {
      await mediatorGuard(doc, items, Number(doc.cabang_id), doc.id, true);
      if (doc.ktp_url) await exec(`UPDATE ${m.table} SET ktp_url = ? WHERE id = ?`, [doc.ktp_url, doc.id]);
    }
    validate(m, doc, items);
    const plan = submitPlan(m, !!doc.adh_approval_active, user);
    const status = plan.status;
    await setStatus(m, doc.id, { status, submitted_at: new Date(), revision_notes: null, parallel_approvals: '[]' });
    if (m.key === 'mediator') await syncMediatorFromDoc(doc, doc[m.numberField], user);
    await afterSubmit(m, doc.id, user, 'DRAFT', plan);
    res.json({ ok: true, status });
  }),
);

// ------------------------------------------------------------------ approve
/**
 * Setujui dokumen sebagai `user` (dipakai tombol Setujui di aplikasi dan balasan WhatsApp).
 * Mengembalikan status baru dan daftar approver yang masih ditunggu.
 */
export async function approveDoc(
  m: ModuleDef,
  doc: any,
  user: AuthUser,
  opts: { notes?: string; itemApprovals?: Record<string, boolean>; allowSuperAdmin?: boolean } = {},
): Promise<{ status: string; waiting: string[] }> {
  const allowSuperAdmin = opts.allowSuperAdmin ?? true;
  {
    const acts = actionableSteps(m, doc, user, { allowSuperAdmin });
    if (!acts.length) throw new HttpError(403, 'Dokumen ini tidak menunggu persetujuan Anda');
    const notes = opts.notes;
    const adhActive = !!doc.adh_approval_active;

    // Tahap paralel setelah Kabeng: siapa pun yang berwenang boleh menyetujui lebih dulu / bersamaan
    if (doc.status === PARALLEL_STATUS) {
      // Kunci baris agar dua approver yang menyetujui bersamaan tidak saling menimpa
      const conn = await pool.getConnection();
      let to = PARALLEL_STATUS;
      let remaining: FlowStep[] = [];
      let approvals: string[] = [];
      try {
        await conn.beginTransaction();
        const [rows]: any = await conn.query(`SELECT status, parallel_approvals FROM ${m.table} WHERE id = ? FOR UPDATE`, [doc.id]);
        const cur = rows[0];
        const curApprovals = parseJson<string[]>(cur?.parallel_approvals, []);
        const fresh = { ...doc, status: cur?.status, parallel_approvals: curApprovals };
        const now = actionableSteps(m, fresh, user, { allowSuperAdmin });
        if (cur?.status !== PARALLEL_STATUS || !now.length) throw new HttpError(409, 'Dokumen sudah diproses approver lain, silakan muat ulang');
        acts.splice(0, acts.length, ...now);
        const done = new Set<string>(curApprovals);
        for (const s of acts) {
          if (user.role === 'SUPER_ADMIN' || !s.parallel) stepTokens(s).forEach((t) => done.add(t));
          else done.add(`${s.status}:${user.role}`);
        }
        approvals = [...done];
        remaining = pendingSteps(m, { ...doc, parallel_approvals: approvals });
        to = remaining.length ? PARALLEL_STATUS : 'FINISH';
        await conn.query(`UPDATE ${m.table} SET status = ?, parallel_approvals = ?, finished_at = ?, last_action_at = NOW() WHERE id = ?`, [
          to,
          JSON.stringify(approvals),
          to === 'FINISH' ? new Date() : null,
          doc.id,
        ]);
        await conn.commit();
      } catch (e) {
        await conn.rollback();
        throw e;
      } finally {
        conn.release();
      }
      for (const s of acts) await log(m, doc.id, user, 'APPROVE', s.status, to, notes);
      if (to === 'FINISH') {
        const fresh = await loadDoc(m, doc.id);
        await sendTrigger(m.triggers.finish, notifyData(m, fresh, user, notes), notifyOpts(m, fresh));
      }
      return { status: to, waiting: to === 'FINISH' ? [] : waitingLabels(m, { ...doc, status: to, parallel_approvals: approvals }) };
    }

    // Tahap Kepala Bengkel (berjenjang)
    const step = acts[0];
    const itemApprovals = opts.itemApprovals;
    if (step.itemVerification && m.itemsTable) {
      // Kepala Bengkel wajib memutuskan setiap item: dicentang (true) atau dihapus dari pengajuan (false).
      // Item yang dihapus tetap tersimpan sebagai riwayat (is_approved = 0) dan tidak dihitung ke total.
      const items = await currentItems(m, doc.id);
      const decided = itemApprovals && typeof itemApprovals === 'object' ? itemApprovals : {};
      const missing = items.filter((it) => typeof decided[String(it.id)] !== 'boolean');
      if (items.length && missing.length)
        throw new HttpError(400, `Masih ada ${missing.length} item yang belum dicentang. Centang semua item atau hapus item yang tidak disetujui.`);
      for (const it of items) it.is_approved = decided[String(it.id)] ? 1 : 0;
      if (items.length && !items.some((it) => it.is_approved)) throw new HttpError(400, 'Minimal satu item harus disetujui');
      const header: Record<string, any> = { ...doc };
      m.compute?.(header, items);
      for (const it of items) await exec(`UPDATE ${m.itemsTable} SET is_approved = ? WHERE id = ?`, [it.is_approved, it.id]);
      const totals: Record<string, any> = {};
      for (const f of m.headerFields) if (f.computed && f.name !== m.numberField && header[f.name] !== undefined) totals[f.name] = header[f.name];
      if (Object.keys(totals).length) await setStatus(m, doc.id, totals);
    }

    // Dokumen lama yang masih di status berjenjang (sebelum migrasi): lanjutkan sebagai paralel
    const first = activeSteps(m, adhActive)[0];
    let approvals: string[] = [];
    if (step.status !== first?.status) {
      approvals = [...legacyApprovals(m, adhActive, step.status, doc.parallel_approvals || []), ...stepTokens(step)];
    }
    const remaining = pendingSteps(m, { ...doc, parallel_approvals: approvals });
    const to = remaining.length ? PARALLEL_STATUS : 'FINISH';
    await setStatus(m, doc.id, {
      status: to,
      parallel_approvals: JSON.stringify(approvals),
      finished_at: to === 'FINISH' ? new Date() : null,
    });
    await log(m, doc.id, user, 'APPROVE', doc.status, to, notes);
    const fresh = await loadDoc(m, doc.id);
    const data = notifyData(m, fresh, user, notes);
    if (to === 'FINISH') await sendTrigger(m.triggers.finish, data, notifyOpts(m, fresh));
    else if (step.trigger && step.status === first?.status)
      // Semua approver paralel diberi tahu sekaligus
      await sendTrigger(step.trigger, data, {
        ...notifyOpts(m, fresh),
        roles: approverRoles(remaining),
        replyHint: replyHint(String(fresh[m.numberField] || '')),
      });
    return { status: to, waiting: to === 'FINISH' ? [] : waitingLabels(m, { ...doc, status: to, parallel_approvals: approvals }) };
  }
}

router.post(
  '/:module/:id/approve',
  ah(async (req, res) => {
    const m = getModule(req.params.module);
    const doc = await loadDoc(m, Number(req.params.id));
    const r = await approveDoc(m, doc, req.user!, { notes: req.body?.notes, itemApprovals: req.body?.item_approvals });
    res.json({ ok: true, ...r });
  }),
);

// ------------------------------------------------------------------ reject / revision
/** Tolak / minta revisi dokumen (aplikasi dan balasan WhatsApp). */
export async function rejectDoc(
  m: ModuleDef,
  doc: any,
  user: AuthUser,
  action: 'reject' | 'revision',
  rawNotes: unknown,
  opts: { allowSuperAdmin?: boolean; logNotes?: string } = {},
) {
  {
      if (!canActOnStep(m, doc, user, { allowSuperAdmin: opts.allowSuperAdmin ?? true }))
        throw new HttpError(403, 'Dokumen ini tidak menunggu persetujuan Anda');
      const notes = String(rawNotes || '').trim();
      if (!notes) throw new HttpError(400, action === 'reject' ? 'Alasan penolakan wajib diisi' : 'Catatan revisi wajib diisi');
      if (action === 'revision' && m.noDraft) throw new HttpError(400, 'Modul ini tidak mendukung revisi, gunakan Tolak');
      const to = action === 'reject' ? 'REJECTED' : 'DRAFT';
      // parallel_approvals dibiarkan agar rollback Super Admin bisa memulihkan progres approval paralel
      await setStatus(m, doc.id, {
        status: to,
        ...(action === 'reject' ? { rejection_reason: notes } : { revision_notes: notes }),
      });
      await log(m, doc.id, user, action === 'reject' ? 'REJECT' : 'REVISION', doc.status, to, opts.logNotes || notes);
      const fresh = await loadDoc(m, doc.id);
      await sendTrigger(action === 'reject' ? 'REQUEST_REJECT' : 'REQUEST_REVISION', notifyData(m, fresh, user, notes), notifyOpts(m, fresh));
      return { status: to };
  }
}

for (const action of ['reject', 'revision'] as const) {
  router.post(
    `/:module/:id/${action}`,
    ah(async (req, res) => {
      const m = getModule(req.params.module);
      const doc = await loadDoc(m, Number(req.params.id));
      const r = await rejectDoc(m, doc, req.user!, action, req.body?.notes);
      res.json({ ok: true, ...r });
    }),
  );
}

// ------------------------------------------------------------------ rollback (SUPER_ADMIN, <= 15 hari)
router.post(
  '/:module/:id/rollback',
  ah(async (req, res) => {
    const m = getModule(req.params.module);
    const user = req.user!;
    if (user.role !== 'SUPER_ADMIN') throw new HttpError(403, 'Rollback khusus Super Admin');
    const doc = await loadDoc(m, Number(req.params.id));
    if (doc.status === 'DRAFT') throw new HttpError(400, 'Dokumen draft tidak bisa di-rollback');
    const adhActive = !!doc.adh_approval_active;
    const first = activeSteps(m, adhActive)[0]?.status;
    const ageOf = (l: any) => (Date.now() - new Date(l.created_at.replace(' ', 'T') + '+07:00').getTime()) / 86400000;
    const tooOld = () => new HttpError(400, `Rollback hanya untuk persetujuan maksimal ${ROLLBACK_MAX_DAYS} hari`);

    // Approval paralel: batalkan persetujuan tahap paralel terakhir yang masih berlaku
    if (doc.status === PARALLEL_STATUS || doc.status === 'FINISH') {
      const done = new Set<string>(doc.parallel_approvals || []);
      const logs = await q<any>(
        "SELECT * FROM approval_logs WHERE module = ? AND doc_id = ? AND action = 'APPROVE' AND status_to IN (?, 'FINISH') ORDER BY id DESC",
        [m.key, doc.id, PARALLEL_STATUS],
      );
      for (const l of logs) {
        const step = findStep(m, l.status_from);
        if (!step || step.status === first) continue;
        const own = step.parallel && l.role !== 'SUPER_ADMIN';
        const tokens = own ? [`${step.status}:${l.role}`] : stepTokens(step);
        if (!tokens.some((t) => done.has(t))) continue;
        if (ageOf(l) > ROLLBACK_MAX_DAYS) throw tooOld();
        tokens.forEach((t) => done.delete(t));
        await setStatus(m, doc.id, { status: PARALLEL_STATUS, parallel_approvals: JSON.stringify([...done]), finished_at: null });
        await log(m, doc.id, user, 'ROLLBACK', doc.status, PARALLEL_STATUS, req.body?.notes || `Batal persetujuan ${own ? approverLabel(l.role) : step.label}`);
        return res.json({ ok: true, status: PARALLEL_STATUS });
      }
      if (doc.status === PARALLEL_STATUS && first) {
        // Belum ada persetujuan paralel: kembali ke tahap Kepala Bengkel
        const kab = await one<any>(
          "SELECT * FROM approval_logs WHERE module = ? AND doc_id = ? AND action = 'APPROVE' AND status_from = ? ORDER BY id DESC LIMIT 1",
          [m.key, doc.id, first],
        );
        if (kab) {
          if (ageOf(kab) > ROLLBACK_MAX_DAYS) throw tooOld();
          await setStatus(m, doc.id, { status: first, parallel_approvals: '[]', finished_at: null });
          await log(m, doc.id, user, 'ROLLBACK', doc.status, first, req.body?.notes);
          return res.json({ ok: true, status: first });
        }
      }
    }

    const last = await one<any>(
      "SELECT * FROM approval_logs WHERE module = ? AND doc_id = ? AND action NOT IN ('ROLLBACK', 'EDIT', 'REPLACEMENT', 'GOOD_RECEIVED', 'PROMO_RESULT', 'PAYMENT') AND status_to = ? ORDER BY id DESC LIMIT 1",
      [m.key, doc.id, doc.status],
    );
    if (!last || !last.status_from) throw new HttpError(400, 'Tidak ada status sebelumnya');
    if (ageOf(last) > ROLLBACK_MAX_DAYS) throw tooOld();
    let status = last.status_from;
    let approvals: string[] = status === PARALLEL_STATUS ? doc.parallel_approvals || [] : [];
    // Riwayat lama (alur berjenjang): kembalikan sebagai approval paralel
    if (status !== first && status !== PARALLEL_STATUS && findStep(m, status)) {
      approvals = legacyApprovals(m, adhActive, status);
      status = PARALLEL_STATUS;
    }
    await setStatus(m, doc.id, { status, parallel_approvals: JSON.stringify(approvals), finished_at: null });
    await log(m, doc.id, user, 'ROLLBACK', doc.status, status, req.body?.notes);
    res.json({ ok: true, status });
  }),
);

// ------------------------------------------------------------------ print mark
router.post(
  '/:module/:id/print',
  ah(async (req, res) => {
    const m = getModule(req.params.module);
    const doc = await loadDoc(m, Number(req.params.id));
    if (!canView(req.user!, doc)) throw new HttpError(403, 'Tidak berhak');
    await exec(`UPDATE ${m.table} SET print_status = 'PRINTED', printed_by = ?, printed_at = NOW() WHERE id = ?`, [
      req.user!.display_name,
      doc.id,
    ]);
    res.json({ ok: true });
  }),
);

// ------------------------------------------------------------------ invoice pengganti (cancel invoice)
router.post(
  '/cancel_invoice/:id/replacement',
  ah(async (req, res) => {
    const m = MODULES.cancel_invoice;
    const user = req.user!;
    const doc = await loadDoc(m, Number(req.params.id));
    if (doc.status !== 'FINISH') throw new HttpError(400, 'Invoice pengganti hanya untuk pengajuan yang sudah selesai');
    if (doc.submitted_by !== user.id && !['SUPER_ADMIN', 'HO_ADMIN', 'KABENG'].includes(user.role))
      throw new HttpError(403, 'Tidak berhak');
    if (!canView(user, doc)) throw new HttpError(403, 'Bukan dokumen cabang Anda');
    const no = String(req.body?.no_invoice_pengganti || '').trim().toUpperCase();
    if (!no) throw new HttpError(400, 'Nomor invoice pengganti wajib diisi');
    if (no !== invNo(doc.no_invoice_pengganti)) await replacementGuard(doc, no);
    await exec(
      'UPDATE cancel_invoices SET no_invoice_pengganti = ?, no_invoice_pengganti_at = NOW(), no_invoice_pengganti_by = ? WHERE id = ?',
      [no, user.display_name, doc.id],
    );
    await log(m, doc.id, user, 'REPLACEMENT', doc.status, doc.status, `Invoice pengganti: ${no}`);
    res.json({ ok: true });
  }),
);

// ------------------------------------------------------------------ No. Good Received (input stok spare part)
/** Diisi Admin Cabang (cabang dokumen) setelah pengajuan disetujui penuh; Super Admin boleh mengoreksi. */
function canSetGoodReceived(doc: any, user: AuthUser) {
  if (doc.status !== 'FINISH') return false;
  return user.role === 'SUPER_ADMIN' || (user.role === 'ADMIN_CABANG' && user.cabang_ids.includes(Number(doc.cabang_id)));
}

router.post(
  '/sparepart_stock/:id/good-received',
  ah(async (req, res) => {
    const m = MODULES.sparepart_stock;
    const user = req.user!;
    const doc = await loadDoc(m, Number(req.params.id));
    if (doc.status !== 'FINISH') throw new HttpError(400, 'No. Good Received hanya bisa diisi setelah pengajuan disetujui');
    if (!canSetGoodReceived(doc, user)) throw new HttpError(403, 'No. Good Received hanya dapat diisi oleh Admin Cabang dari cabang pengajuan ini');
    const no = String(req.body?.no_good_received || '').trim().toUpperCase();
    if (!no) throw new HttpError(400, 'No. Good Received wajib diisi');
    if (no.length > 100) throw new HttpError(400, 'No. Good Received terlalu panjang');
    const old = invNo(doc.no_good_received);
    if (no === old) return res.json({ ok: true });
    const used = await one<any>(
      `SELECT no_pengajuan FROM sparepart_stock_inputs WHERE deleted_at IS NULL AND id <> ? AND UPPER(TRIM(no_good_received)) = ? LIMIT 1`,
      [doc.id, no],
    );
    if (used) throw new HttpError(409, `No. Good Received ${no} sudah dipakai di pengajuan ${used.no_pengajuan}`);
    await exec('UPDATE sparepart_stock_inputs SET no_good_received = ? WHERE id = ?', [no, doc.id]);
    await log(m, doc.id, user, 'GOOD_RECEIVED', doc.status, doc.status, old ? `No. Good Received: ${old} → ${no}` : `No. Good Received: ${no}`);
    res.json({ ok: true });
  }),
);

// ------------------------------------------------------------------ Actual UE (promo bengkel)
/** Diisi Admin Cabang / Kepala Bengkel cabang dokumen (pembuat promo); Super Admin boleh mengoreksi. */
const canSetPromoResult = (doc: any, user: AuthUser) =>
  user.role === 'SUPER_ADMIN' || (['ADMIN_CABANG', 'KABENG'].includes(user.role) && user.cabang_ids.includes(Number(doc.cabang_id)));

router.post(
  '/promo/:id/promo-result',
  ah(async (req, res) => {
    const m = MODULES.promo;
    const user = req.user!;
    const doc = await loadDoc(m, Number(req.params.id));
    if (!canSetPromoResult(doc, user)) throw new HttpError(403, 'Actual UE hanya dapat diisi oleh Admin Cabang atau Kepala Bengkel dari cabang promo ini');
    if (!promoEnded(doc)) throw new HttpError(400, 'Actual UE hanya bisa diisi setelah promo disetujui dan masa berlakunya berakhir');
    const raw = String(req.body?.actual_ue ?? '').trim();
    if (!/^\d{1,7}$/.test(raw)) throw new HttpError(400, 'Actual UE wajib diisi dengan bilangan bulat (isi 0 bila tidak ada)');
    const ue = Number(raw);
    const old = doc.actual_ue === null || doc.actual_ue === undefined ? null : Number(doc.actual_ue);
    if (ue === old) return res.json({ ok: true });
    await exec('UPDATE workshop_promos SET actual_ue = ? WHERE id = ?', [ue, doc.id]);
    await log(m, doc.id, user, 'PROMO_RESULT', doc.status, doc.status, old === null ? `Actual UE: ${ue} unit` : `Actual UE: ${old} → ${ue} unit`);
    res.json({ ok: true });
  }),
);

// ------------------------------------------------------------------ Tanggal bayar (fee mediator)
const canSetPayment = (doc: any, user: AuthUser) =>
  PAYMENT_ROLES.includes(user.role) && (!isBranchRole(user.role) || user.cabang_ids.includes(Number(doc.cabang_id)));

router.post(
  '/mediator/:id/payment',
  ah(async (req, res) => {
    const m = MODULES.mediator;
    const user = req.user!;
    const doc = await loadDoc(m, Number(req.params.id));
    if (!canSetPayment(doc, user)) throw new HttpError(403, 'Tanggal bayar hanya dapat diisi oleh Finance, Admin HO, atau Admin Cabang dari cabang pengajuan ini');
    if (doc.status !== 'FINISH') throw new HttpError(400, 'Tanggal bayar hanya bisa diisi setelah pengajuan disetujui');
    const old = String(doc.tanggal_bayar || '').slice(0, 10);
    const raw = String(req.body?.tanggal_bayar ?? '').trim();
    // Dikosongkan = membatalkan tanggal yang salah isi
    if (!raw && !old) throw new HttpError(400, 'Tanggal bayar wajib diisi');
    if (raw) {
      const d = new Date(`${raw}T00:00:00Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw) throw new HttpError(400, 'Tanggal bayar tidak valid');
      if (raw > todayWIB()) throw new HttpError(400, 'Tanggal bayar tidak boleh lewat dari hari ini');
      if (raw < String(doc.tanggal || '').slice(0, 10)) throw new HttpError(400, 'Tanggal bayar tidak boleh sebelum tanggal pengajuan');
    }
    if (raw === old) return res.json({ ok: true });
    await exec('UPDATE external_incentives SET tanggal_bayar = ? WHERE id = ?', [raw || null, doc.id]);
    await log(m, doc.id, user, 'PAYMENT', doc.status, doc.status, !raw ? `Tanggal bayar ${tgl(old)} dihapus` : old ? `Tanggal bayar: ${tgl(old)} → ${tgl(raw)}` : `Tanggal bayar: ${tgl(raw)}`);
    res.json({ ok: true });
  }),
);

// ------------------------------------------------------------------ delete (soft)
router.delete(
  '/:module/:id',
  ah(async (req: Request, res) => {
    const m = getModule(req.params.module);
    const user = req.user!;
    const doc = await loadDoc(m, Number(req.params.id));
    const admin = ['SUPER_ADMIN', 'HO_ADMIN', 'MANAGER'].includes(user.role);
    const own =
      (doc.submitted_by === user.id || (user.role === 'KABENG' && user.cabang_ids.includes(Number(doc.cabang_id)))) &&
      ['DRAFT', 'WAITING_KABENG', 'REJECTED'].includes(doc.status);
    if (!admin && !own) throw new HttpError(403, 'Dokumen tidak dapat dihapus pada status ini');
    await exec(`UPDATE ${m.table} SET deleted_at = NOW() WHERE id = ?`, [doc.id]);
    await log(m, doc.id, user, 'DELETE', doc.status, null);
    res.json({ ok: true });
  }),
);
