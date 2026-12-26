// Data Mediator: statistik referensi per mediator, riwayat pengajuan, riwayat perubahan data,
// aktif/nonaktif, cek No. HP ganda, dan sinkron rekening/KTP dari form Fee Mediator ke master.
import { Router } from 'express';
import { ah, branchScope, HttpError, normalizePhone, requireAuth, type AuthUser } from '../auth.js';
import { exec, one, q } from '../db.js';
import { docStatusLabel, isBranchRole, MODULES } from '../../shared/config.js';
import { MASTERS } from '../../shared/masters.js';

export const router = Router();
router.use(requireAuth());

const MED = MODULES.mediator;
const DOCS = MED.table;
const ITEMS = MED.itemsTable!;

/** Kolom master yang dicatat di riwayat perubahan data */
const TRACKED: Record<string, string> = {
  nama: 'Nama',
  no_hp: 'No. HP',
  alamat: 'Alamat',
  cabang_id: 'Cabang',
  rekening_bank: 'Nama Bank',
  rekening_nomor: 'No. Rekening',
  rekening_nama: 'Atas Nama Rekening',
  ktp_url: 'Foto KTP/SIM',
  is_active: 'Status',
};

const norm = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
const upper = (v: unknown) => norm(v).toUpperCase();
/** "BUDI SANTOSO" → "B*** S***" */
const maskName = (v: unknown) => norm(v).split(/\s+/).map((w) => (w ? w[0] + '***' : '')).join(' ');

/** Catat field master mediator yang berubah (sumber: MASTER = halaman Data Mediator, PENGAJUAN = form Fee Mediator). */
export async function logMediatorChanges(
  before: Record<string, any>,
  after: Record<string, any>,
  user: AuthUser,
  source: 'MASTER' | 'PENGAJUAN',
  docNo?: string,
) {
  for (const field of Object.keys(TRACKED)) {
    if (!(field in after)) continue;
    const a = norm(before[field]);
    const b = norm(after[field]);
    if (a === b) continue;
    await exec(
      'INSERT INTO mediator_changes (mediator_id, field, old_value, new_value, source, doc_no, user_id, user_name) VALUES (?,?,?,?,?,?,?,?)',
      [before.id, field, a.slice(0, 500) || null, b.slice(0, 500) || null, source, docNo || null, user.id, user.display_name],
    );
  }
}

/** Mediator yang sudah punya pengajuan tidak boleh dihapus, hanya dinonaktifkan. */
export async function assertMediatorDeletable(id: number, user: AuthUser) {
  const med = await one<any>('SELECT * FROM mediators WHERE id = ?', [id]);
  if (!med) throw new HttpError(404, 'Mediator tidak ditemukan');
  assertMediatorScope(med, user);
  const used = await one<any>(
    `SELECT COUNT(*) AS n FROM ${DOCS} WHERE mediator_id = ? OR ((mediator_id IS NULL OR mediator_id = '') AND UPPER(TRIM(nama_mediator)) = ?)`,
    [String(id), upper(med.nama)],
  );
  if (Number(used?.n))
    throw new HttpError(400, `Mediator ${med.nama} sudah punya ${used.n} pengajuan sehingga tidak bisa dihapus. Gunakan Nonaktifkan.`, { code: 'MEDIATOR_USED' });
}

function assertMediatorScope(med: any, user: AuthUser) {
  if (isBranchRole(user.role) && med.cabang_id && !user.cabang_ids.includes(Number(med.cabang_id)))
    throw new HttpError(403, 'Mediator bukan dari cabang Anda');
}

async function loadMediator(id: number, user: AuthUser) {
  const med = await one<any>('SELECT m.*, c.name AS cabang_name FROM mediators m LEFT JOIN cabang c ON c.id = m.cabang_id WHERE m.id = ?', [id]);
  if (!med) throw new HttpError(404, 'Mediator tidak ditemukan');
  assertMediatorScope(med, user);
  return med;
}

/**
 * Setelah pengajuan Fee Mediator dikirim: rekening & KTP di form yang berbeda dengan master
 * disalin ke master mediator dan dicatat di riwayat perubahan. Nilai kosong tidak menimpa master.
 */
export async function syncMediatorFromDoc(header: Record<string, any>, docNo: string, user: AuthUser) {
  const id = Number(header.mediator_id);
  if (!id) return;
  const med = await one<any>('SELECT * FROM mediators WHERE id = ?', [id]);
  if (!med) return;
  const patch: Record<string, any> = {};
  const transfer = upper(header.payment_method) !== 'CASH';
  const pairs: [string, string, boolean][] = [
    ['bank_name', 'rekening_bank', true],
    ['bank_account_no', 'rekening_nomor', false],
    ['bank_account_name', 'rekening_nama', true],
  ];
  if (transfer)
    for (const [src, dst, up] of pairs) {
      const v = up ? upper(header[src]) : norm(header[src]);
      if (v && v !== norm(med[dst])) patch[dst] = v;
    }
  if (norm(header.ktp_url) && norm(header.ktp_url) !== norm(med.ktp_url)) patch.ktp_url = norm(header.ktp_url);
  const cols = Object.keys(patch);
  if (!cols.length) return;
  await exec(`UPDATE mediators SET ${cols.map((c) => `\`${c}\` = ?`).join(', ')} WHERE id = ?`, [...cols.map((c) => patch[c]), id]);
  await logMediatorChanges(med, patch, user, 'PENGAJUAN', docNo);
}

type Stat = {
  docs_total: number;
  docs_finish: number;
  docs_pending: number;
  unit_finish: number;
  unit_total: number;
  unit_pending: number;
  fee_finish: number;
  fee_pending: number;
  last_tanggal: string | null;
};
const emptyStat = (): Stat => ({ docs_total: 0, docs_finish: 0, docs_pending: 0, unit_finish: 0, unit_total: 0, unit_pending: 0, fee_finish: 0, fee_pending: 0, last_tanggal: null });

function addStat(a: Stat, b: any) {
  for (const k of ['docs_total', 'docs_finish', 'docs_pending', 'unit_finish', 'unit_total', 'unit_pending', 'fee_finish', 'fee_pending'] as const) a[k] += Number(b[k]) || 0;
  const t = b.last_tanggal ? String(b.last_tanggal instanceof Date ? b.last_tanggal.toISOString() : b.last_tanggal).slice(0, 10) : null;
  if (t && (!a.last_tanggal || t > a.last_tanggal)) a.last_tanggal = t;
}

const dateRe = /^\d{4}-\d{2}-\d{2}$/;

/** Daftar mediator + statistik referensi (periode opsional: from/to YYYY-MM-DD pada tanggal pengajuan). */
router.get(
  '/',
  ah(async (req, res) => {
    const user = req.user!;
    if (!MASTERS.mediators.readRoles.includes(user.role)) throw new HttpError(403, 'Anda tidak memiliki akses');
    const where = ['1=1'];
    const params: any[] = [];
    if (isBranchRole(user.role)) {
      const [s, p] = branchScope(user, 'm.cabang_id');
      where.push(`(m.cabang_id IS NULL OR ${s})`);
      params.push(...p);
    }
    const meds = await q<any>(
      `SELECT m.*, c.name AS cabang_name FROM mediators m LEFT JOIN cabang c ON c.id = m.cabang_id WHERE ${where.join(' AND ')} ORDER BY m.nama LIMIT 10000`,
      params,
    );

    const dw = ['deleted_at IS NULL', "status <> 'DRAFT'"];
    const dp: any[] = [];
    const from = String(req.query.from || '');
    const to = String(req.query.to || '');
    if (dateRe.test(from)) (dw.push('tanggal >= ?'), dp.push(from));
    if (dateRe.test(to)) (dw.push('tanggal <= ?'), dp.push(to));
    const agg = `
      SUM(status <> 'REJECTED') AS docs_total,
      SUM(status = 'FINISH') AS docs_finish,
      SUM(status LIKE 'WAITING%') AS docs_pending,
      SUM(CASE WHEN status = 'FINISH' THEN COALESCE(total_unit, 0) ELSE 0 END) AS unit_finish,
      SUM(CASE WHEN status <> 'REJECTED' THEN COALESCE(total_unit, 0) ELSE 0 END) AS unit_total,
      SUM(CASE WHEN status LIKE 'WAITING%' THEN COALESCE(total_unit, 0) ELSE 0 END) AS unit_pending,
      SUM(CASE WHEN status = 'FINISH' THEN COALESCE(grand_total, 0) ELSE 0 END) AS fee_finish,
      SUM(CASE WHEN status LIKE 'WAITING%' THEN COALESCE(grand_total, 0) ELSE 0 END) AS fee_pending,
      MAX(tanggal) AS last_tanggal`;
    const byId = await q<any>(
      `SELECT mediator_id AS k, ${agg} FROM ${DOCS} WHERE ${dw.join(' AND ')} AND mediator_id IS NOT NULL AND mediator_id <> '' GROUP BY mediator_id`,
      dp,
    );
    // Pengajuan lama tanpa ID mediator: dicocokkan lewat nama, hanya bila nama itu unik di master
    const byName = await q<any>(
      `SELECT UPPER(TRIM(nama_mediator)) AS k, ${agg} FROM ${DOCS} WHERE ${dw.join(' AND ')} AND (mediator_id IS NULL OR mediator_id = '') GROUP BY UPPER(TRIM(nama_mediator))`,
      dp,
    );
    const allNames = await q<any>('SELECT UPPER(TRIM(nama)) AS k, COUNT(*) AS n FROM mediators GROUP BY UPPER(TRIM(nama))');
    const uniqueName = new Set(allNames.filter((r) => Number(r.n) === 1).map((r) => r.k));
    const idMap = new Map(byId.map((r) => [String(r.k), r]));
    const nameMap = new Map(byName.map((r) => [String(r.k), r]));

    res.json(
      meds.map((m) => {
        const st = emptyStat();
        const a = idMap.get(String(m.id));
        if (a) addStat(st, a);
        const nk = upper(m.nama);
        const b = uniqueName.has(nk) ? nameMap.get(nk) : undefined;
        if (b) addStat(st, b);
        return { ...m, ...st };
      }),
    );
  }),
);

/** Cek No. HP yang sudah dipakai mediator lain (peringatan saat registrasi / edit). */
router.get(
  '/_check-phone',
  ah(async (req, res) => {
    const hp = normalizePhone(String(req.query.no_hp || ''));
    if (hp.length < 9) return res.json([]);
    const exclude = Number(req.query.exclude) || 0;
    const rows = await q<any>(
      'SELECT m.id, m.nama, m.no_hp, m.is_active, m.cabang_id, c.name AS cabang_name FROM mediators m LEFT JOIN cabang c ON c.id = m.cabang_id WHERE m.no_hp = ? AND m.id <> ? LIMIT 10',
      [hp, exclude],
    );
    // User cabang tetap diberi tahu ada nomor ganda, tetapi nama mediator cabang lain disamarkan
    const user = req.user!;
    const mine = (r: any) => !isBranchRole(user.role) || (r.cabang_id && user.cabang_ids.includes(Number(r.cabang_id)));
    res.json(rows.map((r) => (mine(r) ? r : { ...r, nama: maskName(r.nama) })));
  }),
);

/** Riwayat pengajuan Fee Mediator milik mediator (ID; nama hanya untuk pengajuan lama tanpa ID). */
router.get(
  '/:id/history',
  ah(async (req, res) => {
    const med = await loadMediator(Number(req.params.id), req.user!);
    const docs = await q<any>(
      `SELECT d.id, d.no_pengajuan, d.tanggal, d.status, d.parallel_approvals, d.payment_method, d.fee_perunit, d.total_unit, d.grand_total,
              d.cabang_id, c.name AS cabang_name, c.adh_approval_active
       FROM ${DOCS} d LEFT JOIN cabang c ON c.id = d.cabang_id
       WHERE d.deleted_at IS NULL AND (d.mediator_id = ? OR ((d.mediator_id IS NULL OR d.mediator_id = '') AND UPPER(TRIM(d.nama_mediator)) = ?))
       ORDER BY d.tanggal DESC, d.id DESC LIMIT 2000`,
      [String(med.id), upper(med.nama)],
    );
    const ids = docs.map((d) => d.id);
    const items = ids.length
      ? await q<any>(`SELECT parent_id, plat_nomor, is_approved FROM ${ITEMS} WHERE parent_id IN (${ids.map(() => '?').join(',')}) ORDER BY sort_order, id`, ids)
      : [];
    const plats = new Map<number, string[]>();
    for (const it of items) {
      if (!Number(it.is_approved)) continue;
      const arr = plats.get(it.parent_id) || [];
      arr.push(it.plat_nomor);
      plats.set(it.parent_id, arr);
    }
    res.json(
      docs.map(({ parallel_approvals, adh_approval_active, ...d }) => {
        let pa: string[] = [];
        try {
          pa = typeof parallel_approvals === 'string' ? JSON.parse(parallel_approvals) : parallel_approvals || [];
        } catch {
          pa = [];
        }
        return {
          ...d,
          tanggal: d.tanggal instanceof Date ? d.tanggal.toISOString().slice(0, 10) : d.tanggal,
          status_label: docStatusLabel(MED, { ...d, adh_approval_active, parallel_approvals: pa }),
          plat_nomor: plats.get(d.id) || [],
        };
      }),
    );
  }),
);

/** Riwayat perubahan data mediator (siapa mengubah apa & kapan). */
router.get(
  '/:id/changes',
  ah(async (req, res) => {
    const med = await loadMediator(Number(req.params.id), req.user!);
    const rows = await q<any>('SELECT * FROM mediator_changes WHERE mediator_id = ? ORDER BY id DESC LIMIT 200', [med.id]);
    const cabangIds = [...new Set(rows.filter((r) => r.field === 'cabang_id').flatMap((r) => [r.old_value, r.new_value]).filter(Boolean))];
    const cab = cabangIds.length ? await q<any>(`SELECT id, name FROM cabang WHERE id IN (${cabangIds.map(() => '?').join(',')})`, cabangIds) : [];
    const cabName = new Map(cab.map((c) => [String(c.id), c.name]));
    const show = (field: string, v: string | null) => {
      if (v === null || v === '') return null;
      if (field === 'cabang_id') return cabName.get(v) || v;
      if (field === 'is_active') return Number(v) ? 'Aktif' : 'Nonaktif';
      return v;
    };
    res.json(rows.map((r) => ({ ...r, label: TRACKED[r.field] || r.field, old_value: show(r.field, r.old_value), new_value: show(r.field, r.new_value) })));
  }),
);

/** Aktifkan / nonaktifkan mediator (Kepala Bengkel & role HO). */
router.post(
  '/:id/active',
  ah(async (req, res) => {
    const user = req.user!;
    if (!MASTERS.mediators.deleteRoles.includes(user.role)) throw new HttpError(403, 'Hanya Kepala Bengkel dan HO yang dapat menonaktifkan mediator');
    const med = await loadMediator(Number(req.params.id), user);
    const active = req.body?.active ? 1 : 0;
    await exec('UPDATE mediators SET is_active = ? WHERE id = ?', [active, med.id]);
    await logMediatorChanges(med, { is_active: active }, user, 'MASTER');
    res.json({ ok: true });
  }),
);
