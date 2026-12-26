import { Router } from 'express';
import { ah, branchScope, HttpError, requireAuth, type AuthUser } from '../auth.js';
import { parseJson, q } from '../db.js';
import { docStatusLabel, findStep, HO_ROLES, MODULE_LIST, MODULES, PARALLEL_STATUS, waitingLabels, type ModuleKey, type Role } from '../../shared/config.js';
import { REPORT_MODULES, type ReportModule } from '../../shared/reports.js';
import { ACCOUNT_MODULES, MANAGEMENT_REPORTS, replayApprovals, type ManagementReport } from '../../shared/managementReports.js';
import { actionRequired } from './transactions.js';

export const router = Router();
router.use(requireAuth());

function filters(req: { user?: any; query: any }, m: (typeof MODULE_LIST)[number], alias = 't') {
  const where = [`${alias}.deleted_at IS NULL`, `${alias}.status <> 'DRAFT'`];
  const params: any[] = [];
  const [s, p] = branchScope(req.user, `${alias}.cabang_id`);
  where.push(s);
  params.push(...p);
  const { from, to, cabang_id, status } = req.query;
  if (from) {
    where.push(`${alias}.\`${m.dateField}\` >= ?`);
    params.push(from);
  }
  if (to) {
    where.push(`${alias}.\`${m.dateField}\` <= ?`);
    params.push(to);
  }
  if (cabang_id && cabang_id !== 'ALL') {
    where.push(`${alias}.cabang_id = ?`);
    params.push(cabang_id);
  }
  if (status && status !== 'ALL') {
    if (status === 'WAITING') where.push(`${alias}.status LIKE 'WAITING%'`);
    else {
      where.push(`${alias}.status = ?`);
      params.push(status);
    }
  }
  return { where: where.join(' AND '), params };
}

type Mod = (typeof MODULE_LIST)[number];

const ymKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/**
 * Data dashboard. Bagian "periode" (KPI, kartu modul, cabang) mengikuti filter tanggal;
 * bagian "saat ini" (antrean saya, bottleneck paralel, umur pengajuan) memakai semua
 * dokumen yang masih berjalan; tren selalu 6 bulan terakhir. Semua dibatasi cabang sesuai role.
 */
router.get(
  '/dashboard',
  ah(async (req, res) => {
    const user = req.user!;
    const { from, to, cabang_id } = req.query as Record<string, string>;
    const now = new Date();
    const trendFrom = `${ymKey(new Date(now.getFullYear(), now.getMonth() - 5, 1))}-01`;
    const months: string[] = [];
    for (let i = 5; i >= 0; i--) months.push(ymKey(new Date(now.getFullYear(), now.getMonth() - i, 1)));
    const trend = new Map<string, any>(months.map((ym) => [ym, { ym, submitted: 0, finished: 0, rejected: 0 }]));

    const out: any = {
      generated_at: now.toISOString(),
      modules: {},
      trend: [],
      bottleneck: [],
      aging: { d0: 0, d1: 0, d3: 0, d7: 0 },
      branches: [],
      queue: { total: 0, items: [] as any[] },
      mine: { WAITING: 0, FINISH: 0, REJECTED: 0, DRAFT: 0 },
      recent: [] as any[],
    };
    const bottleneck = new Map<string, { label: string; n: number; modules: Record<string, number> }>();
    const branches = new Map<string, any>();
    const queue: any[] = [];
    const recent: any[] = [];

    for (const m of MODULE_LIST) {
      if (m.deniedRoles?.includes(user.role)) continue;
      const f = filters(req, m); // periode + cabang
      const live = filters({ user, query: { cabang_id } }, m); // semua periode, cabang
      const col = (c: string) => `t.\`${c}\``;

      const [byStatus, cycle, branchRows, running, trendRows, mineRows, recentRows] = await Promise.all([
        q<any>(`SELECT t.status, COUNT(*) AS n, COALESCE(SUM(${col(m.totalField)}),0) AS total FROM ${m.table} t WHERE ${f.where} GROUP BY t.status`, f.params),
        q<any>(
          `SELECT AVG(TIMESTAMPDIFF(MINUTE, t.submitted_at, t.finished_at)) AS mins FROM ${m.table} t
           WHERE ${f.where} AND t.status = 'FINISH' AND t.submitted_at IS NOT NULL AND t.finished_at IS NOT NULL`,
          f.params,
        ),
        q<any>(
          `SELECT t.cabang_id, c.name AS cabang_name, COUNT(*) AS n, COALESCE(SUM(${col(m.totalField)}),0) AS total,
             SUM(t.status LIKE 'WAITING%') AS waiting, SUM(t.status = 'FINISH') AS finish, SUM(t.status = 'REJECTED') AS rejected,
             COALESCE(SUM(CASE WHEN t.status = 'FINISH' THEN ${col(m.totalField)} END),0) AS approved
           FROM ${m.table} t LEFT JOIN cabang c ON c.id = t.cabang_id WHERE ${f.where} GROUP BY t.cabang_id, c.name`,
          f.params,
        ),
        q<any>(
          `SELECT t.id, t.status, t.cabang_id, t.parallel_approvals, t.submitted_at, c.adh_approval_active
           FROM ${m.table} t LEFT JOIN cabang c ON c.id = t.cabang_id WHERE ${live.where} AND t.status LIKE 'WAITING%'`,
          live.params,
        ),
        q<any>(
          `SELECT DATE_FORMAT(${col(m.dateField)}, '%Y-%m') AS ym, COUNT(*) AS n,
             SUM(t.status = 'FINISH') AS finished, SUM(t.status = 'REJECTED') AS rejected,
             COALESCE(SUM(CASE WHEN t.status = 'FINISH' THEN ${col(m.totalField)} END),0) AS approved
           FROM ${m.table} t WHERE ${live.where} AND ${col(m.dateField)} >= ? GROUP BY ym`,
          [...live.params, trendFrom],
        ),
        q<any>(`SELECT t.status, COUNT(*) AS n FROM ${m.table} t WHERE t.deleted_at IS NULL AND t.submitted_by = ? GROUP BY t.status`, [user.id]),
        q<any>(
          `SELECT t.id, t.status, t.cabang_id, t.parallel_approvals, c.adh_approval_active, ${col(m.numberField)} AS doc_number, ${col(m.totalField)} AS total, t.nama_admin, c.name AS cabang_name,
             COALESCE(t.last_action_at, t.submitted_at, t.created_at) AS at
           FROM ${m.table} t LEFT JOIN cabang c ON c.id = t.cabang_id WHERE ${live.where}
           ORDER BY at DESC, t.id DESC LIMIT 8`,
          live.params,
        ),
      ]);

      // ---- per modul (periode)
      const parallel = new Map<string, number>();
      let waitingKabeng = 0;
      for (const r of running) {
        const doc = { ...r, parallel_approvals: parseJson<string[]>(r.parallel_approvals, []) };
        if (r.status === 'WAITING_KABENG') waitingKabeng++;
        for (const label of waitingLabels(m, doc)) {
          if (r.status === PARALLEL_STATUS) parallel.set(label, (parallel.get(label) || 0) + 1);
          const b = bottleneck.get(label) || { label, n: 0, modules: {} };
          b.n++;
          b.modules[m.key] = (b.modules[m.key] || 0) + 1;
          bottleneck.set(label, b);
        }
        const days = r.submitted_at ? (now.getTime() - new Date(r.submitted_at).getTime()) / 86400000 : 0;
        out.aging[days < 1 ? 'd0' : days < 3 ? 'd1' : days < 7 ? 'd3' : 'd7']++;
      }
      out.modules[m.key] = {
        byStatus: byStatus.map((r) => ({ status: r.status, n: Number(r.n), total: Number(r.total) })),
        avgHours: cycle[0]?.mins == null ? null : Number(cycle[0].mins) / 60,
        running: running.length,
        waitingKabeng,
        waitingParallel: running.length - waitingKabeng,
        parallel: [...parallel].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n),
      };

      // ---- cabang
      for (const r of branchRows) {
        const k = String(r.cabang_id);
        const b = branches.get(k) || { cabang_id: r.cabang_id, name: r.cabang_name || `Cabang #${r.cabang_id}`, n: 0, total: 0, approved: 0, waiting: 0, finish: 0, rejected: 0 };
        b.n += Number(r.n);
        b.waiting += Number(r.waiting);
        b.finish += Number(r.finish);
        b.rejected += Number(r.rejected);
        // Cancel Invoice bukan biaya: tidak ikut nominal pengeluaran
        if (m.key !== 'cancel_invoice') {
          b.total += Number(r.total);
          b.approved += Number(r.approved);
        }
        branches.set(k, b);
      }

      // ---- tren 6 bulan
      for (const r of trendRows) {
        const row = trend.get(r.ym);
        if (!row) continue;
        row.submitted += Number(r.n);
        row.finished += Number(r.finished);
        row.rejected += Number(r.rejected);
        row[m.key] = Number(r.approved);
      }

      for (const r of mineRows) {
        const k = r.status.startsWith('WAITING') ? 'WAITING' : r.status;
        if (k in out.mine) out.mine[k] += Number(r.n);
      }
      for (const r of recentRows) {
        const { parallel_approvals, adh_approval_active, ...rest } = r;
        const status_label = docStatusLabel(m, { ...r, parallel_approvals: parseJson<string[]>(parallel_approvals, []) });
        recent.push({ ...rest, status_label, module: m.key, total: Number(r.total) });
      }

      // ---- antrean saya
      for (const r of await actionRequired(user, m)) {
        queue.push({
          module: m.key,
          id: r.id,
          status: r.status,
          status_label: r.status_label,
          doc_number: r[m.numberField],
          cabang_name: r.cabang_name,
          nama_admin: r.nama_admin,
          total: Number(r[m.totalField]) || 0,
          submitted_at: r.submitted_at,
        });
      }
    }

    out.trend = [...trend.values()];
    out.bottleneck = [...bottleneck.values()].sort((a, b) => b.n - a.n);
    out.branches = [...branches.values()].sort((a, b) => b.total - a.total || b.n - a.n);
    const ts = (v: any) => (v ? new Date(v).getTime() : 0);
    queue.sort((a, b) => ts(a.submitted_at) - ts(b.submitted_at));
    out.queue = { total: queue.length, items: queue.slice(0, 8) };
    out.recent = recent.sort((a, b) => ts(b.at) - ts(a.at)).slice(0, 8);
    res.json(out);
  }),
);

/** Laporan per item (contoh: Detail Item Bengkel) */
router.get(
  '/items/:module',
  ah(async (req, res) => {
    const m = MODULES[req.params.module as ModuleKey];
    if (!m || !m.itemsTable) throw new HttpError(404, 'Modul tidak memiliki item');
    const f = filters(req, m);
    const extra: string[] = [];
    const params = [...f.params];
    if (req.query.kategori_id) {
      extra.push('i.kategori_id = ?');
      params.push(req.query.kategori_id);
    }
    if (req.query.search) {
      extra.push(`(${m.itemFields!.filter((x) => x.type === 'text' || x.type === 'lookup').map((x) => `i.\`${x.name}\` LIKE ?`).join(' OR ')})`);
      params.push(...m.itemFields!.filter((x) => x.type === 'text' || x.type === 'lookup').map(() => `%${req.query.search}%`));
    }
    const hasKategori = m.itemFields!.some((x) => x.name === 'kategori_id');
    const rows = await q(
      `SELECT i.*, t.\`${m.numberField}\` AS doc_number, t.\`${m.dateField}\` AS doc_date, t.status, t.nama_admin, t.id AS doc_id,
        t.cabang_id, t.parallel_approvals, c.adh_approval_active, c.name AS cabang_name ${hasKategori ? ', k.nama_kategori' : ''}
       FROM ${m.itemsTable} i JOIN ${m.table} t ON t.id = i.parent_id LEFT JOIN cabang c ON c.id = t.cabang_id
       ${hasKategori ? 'LEFT JOIN expense_categories k ON k.id = i.kategori_id' : ''}
       WHERE ${f.where} ${extra.length ? 'AND ' + extra.join(' AND ') : ''}
       ORDER BY t.\`${m.dateField}\` DESC, t.id DESC, i.sort_order LIMIT 20000`,
      params,
    );
    for (const r of rows as any[]) {
      r.status_label = docStatusLabel(m, { ...r, parallel_approvals: parseJson<string[]>(r.parallel_approvals, []) });
      delete r.parallel_approvals;
    }
    res.json(rows);
  }),
);

/** Boleh melihat rekening mediator di laporan (Daftar Transfer) */
const BANK_ROLES: Role[] = ['FINANCE_MANAGER', 'SUPER_ADMIN'];
const HEADER_KATEGORI = 'LEFT JOIN incentive_categories k ON k.id = t.kategori_insentif_id';

/** Syarat periode laporan (tanpa draft & ditolak). basis=finished: periode memakai tanggal selesai disetujui, bukan tanggal dokumen. */
function periodFilter(user: AuthUser, query: any, m: Mod) {
  const { from, to, cabang_id } = query;
  const byFinished = query.basis === 'finished';
  // basis=active (promo): masa berlaku promo beririsan dengan periode
  const byActive = query.basis === 'active' && m.key === 'promo';
  // basis=paid (fee mediator): periode memakai tanggal bayar
  const byPaid = query.basis === 'paid' && m.key === 'mediator';
  const f = filters({ user, query: byFinished || byActive || byPaid ? { cabang_id } : { from, to, cabang_id } }, m);
  let where = `${f.where} AND t.status <> 'REJECTED'`;
  const add = (sql: string, v: unknown) => {
    if (!v) return;
    where += ` AND ${sql}`;
    f.params.push(v);
  };
  if (byFinished) {
    where += " AND t.status = 'FINISH'";
    add('t.finished_at >= ?', from);
    add('t.finished_at < DATE_ADD(?, INTERVAL 1 DAY)', to);
  }
  if (byPaid) {
    where += " AND t.status = 'FINISH' AND t.tanggal_bayar IS NOT NULL";
    add('t.tanggal_bayar >= ?', from);
    add('t.tanggal_bayar <= ?', to);
  }
  if (byActive) {
    add('t.berlaku_selesai >= ?', from);
    add('t.berlaku_mulai <= ?', to);
  }
  return { where, params: f.params };
}

/** Data laporan per modul: pengajuan (tanpa draft & ditolak) + itemnya. Rekap dihitung di shared/reports.ts */
router.get(
  '/module/:module',
  ah(async (req, res) => {
    if (!REPORT_MODULES.includes(req.params.module as ReportModule)) throw new HttpError(404, 'Laporan tidak ditemukan');
    const m = MODULES[req.params.module as ReportModule];
    if (m.deniedRoles?.includes(req.user!.role)) throw new HttpError(403, 'Tidak punya akses ke laporan ini');
    const f = periodFilter(req.user!, req.query, m);
    const { where } = f;
    const isMediator = m.key === 'mediator';
    const itemKategori = !!m.itemFields?.some((x) => x.name === 'kategori_id');
    const [docs, items] = await Promise.all([
      q<any>(
        `SELECT t.*, c.name AS cabang_name, c.adh_approval_active ${isMediator ? ', k.name AS nama_kategori' : ''}
         FROM ${m.table} t LEFT JOIN cabang c ON c.id = t.cabang_id ${isMediator ? HEADER_KATEGORI : ''}
         WHERE ${where} ORDER BY t.\`${m.dateField}\` DESC, t.id DESC`,
        f.params,
      ),
      !m.itemsTable ? [] : q<any>(
        `SELECT i.* ${itemKategori ? ', k.nama_kategori' : ''}
         FROM ${m.itemsTable} i JOIN ${m.table} t ON t.id = i.parent_id
         ${itemKategori ? 'LEFT JOIN expense_categories k ON k.id = i.kategori_id' : ''}
         WHERE ${where} ORDER BY t.\`${m.dateField}\` DESC, t.id DESC, i.sort_order, i.id`,
        f.params,
      ),
    ]);
    const showBank = BANK_ROLES.includes(req.user!.role);
    const fields = m.headerFields.filter((x) => x.type !== 'file' && (showBank || !x.name.startsWith('bank_'))).map((x) => x.name);
    res.json({
      items,
      docs: docs.map((d) => ({
        id: d.id,
        cabang_id: d.cabang_id,
        cabang_name: d.cabang_name,
        status: d.status,
        status_label: docStatusLabel(m, { ...d, parallel_approvals: parseJson<string[]>(d.parallel_approvals, []) }),
        finished_at: d.finished_at,
        nama_admin: d.nama_admin,
        no_dokumen: d[m.numberField],
        tanggal_dokumen: d[m.dateField],
        ...Object.fromEntries(fields.map((k) => [k, d[k]])),
        ...(isMediator ? { nama_kategori: d.nama_kategori, rekening_lengkap: d.bank_name && d.bank_account_no && d.bank_account_name ? 1 : 0 } : {}),
      })),
    });
  }),
);

/** Laporan gabungan untuk manajemen (khusus role pusat). Rekap dihitung di shared/managementReports.ts */
router.get(
  '/management/:report',
  ah(async (req, res) => {
    const report = req.params.report as ManagementReport;
    if (!MANAGEMENT_REPORTS.includes(report)) throw new HttpError(404, 'Laporan tidak ditemukan');
    const user = req.user!;
    if (!HO_ROLES.includes(user.role)) throw new HttpError(403, 'Tidak punya akses ke laporan ini');
    const modules = MODULE_LIST.filter((m) => !m.deniedRoles?.includes(user.role));
    const label = (m: Mod, d: any) => docStatusLabel(m, { ...d, parallel_approvals: parseJson<string[]>(d.parallel_approvals, []) });

    if (report === 'branches') {
      const rows = await Promise.all(
        modules.map(async (m) => {
          const f = periodFilter(user, req.query, m);
          const docs = await q<any>(
            `SELECT t.id, t.cabang_id, c.name AS cabang_name, c.adh_approval_active, t.status, t.parallel_approvals, t.finished_at,
               t.\`${m.numberField}\` AS no_dokumen, t.\`${m.dateField}\` AS tanggal_dokumen, t.\`${m.totalField}\` AS nilai
             FROM ${m.table} t LEFT JOIN cabang c ON c.id = t.cabang_id WHERE ${f.where}`,
            f.params,
          );
          return docs.map(({ parallel_approvals, adh_approval_active, ...d }) => ({ ...d, module: m.key, status_label: label(m, { ...d, parallel_approvals, adh_approval_active }) }));
        }),
      );
      return res.json({ modules: modules.map((m) => m.key), rows: rows.flat() });
    }

    if (report === 'accounts') {
      const rows = await Promise.all(
        modules
          .filter((m) => m.key in ACCOUNT_MODULES)
          .map(async (m) => {
            const f = periodFilter(user, req.query, m);
            const src = ACCOUNT_MODULES[m.key as keyof typeof ACCOUNT_MODULES];
            const items = await q<any>(
              `SELECT t.id, t.cabang_id, c.name AS cabang_name, c.adh_approval_active, t.status, t.parallel_approvals,
                 t.\`${m.numberField}\` AS no_dokumen, t.\`${m.dateField}\` AS tanggal_dokumen,
                 i.\`${src.item}\` AS keterangan, i.\`${src.amount}\` AS jumlah, k.nama_kategori,
                 COALESCE(NULLIF(TRIM(i.no_akun), ''), TRIM(k.no_akun)) AS no_akun
               FROM ${m.itemsTable} i JOIN ${m.table} t ON t.id = i.parent_id LEFT JOIN cabang c ON c.id = t.cabang_id
               LEFT JOIN expense_categories k ON k.id = i.kategori_id
               WHERE ${f.where} AND i.is_approved = 1 ORDER BY t.\`${m.dateField}\` DESC, t.id DESC, i.sort_order, i.id`,
              f.params,
            );
            return items.map(({ parallel_approvals, adh_approval_active, ...d }) => ({ ...d, module: m.key, status_label: label(m, { ...d, parallel_approvals, adh_approval_active }) }));
          }),
      );
      return res.json({ modules: Object.keys(ACCOUNT_MODULES), rows: rows.flat() });
    }

    // Kinerja approval: keputusan pada periode terpilih, dan semua pengajuan yang sekarang masih menunggu
    const { from, to, cabang_id } = req.query as Record<string, string>;
    const parts = await Promise.all(
      modules.map(async (m) => {
        const [scope, params] = branchScope(user, 't.cabang_id');
        let where = `t.deleted_at IS NULL AND ${scope}`;
        if (cabang_id && cabang_id !== 'ALL') {
          where += ' AND t.cabang_id = ?';
          params.push(cabang_id);
        }
        const inPeriod = ["x.action IN ('APPROVE', 'REJECT', 'REVISION')"];
        const periodParams: string[] = [];
        if (from) {
          inPeriod.push('x.created_at >= ?');
          periodParams.push(from);
        }
        if (to) {
          inPeriod.push('x.created_at < DATE_ADD(?, INTERVAL 1 DAY)');
          periodParams.push(to);
        }
        where += ` AND (t.status LIKE 'WAITING%' OR t.id IN (SELECT x.doc_id FROM approval_logs x WHERE x.module = ? AND ${inPeriod.join(' AND ')}))`;
        params.push(m.key, ...periodParams);
        const [docs, logs] = await Promise.all([
          q<any>(
            `SELECT t.id, t.cabang_id, c.name AS cabang_name, c.adh_approval_active, t.status, t.parallel_approvals, t.submitted_at,
               t.\`${m.numberField}\` AS no_dokumen, t.\`${m.dateField}\` AS tanggal_dokumen
             FROM ${m.table} t LEFT JOIN cabang c ON c.id = t.cabang_id WHERE ${where}`,
            params,
          ),
          q<any>(
            `SELECT l.doc_id, l.action, l.status_from, l.status_to, l.user_id, l.user_name, l.role, l.notes, l.created_at
             FROM approval_logs l JOIN ${m.table} t ON t.id = l.doc_id WHERE l.module = ? AND ${where} ORDER BY l.id`,
            [m.key, ...params],
          ),
        ]);
        const byDoc = new Map<number, any[]>();
        for (const l of logs) {
          const g = byDoc.get(l.doc_id);
          if (g) g.push(l);
          else byDoc.set(l.doc_id, [l]);
        }
        return docs.map((d) => {
          const doc = { ...d, parallel_approvals: parseJson<string[]>(d.parallel_approvals, []) };
          const info = { module: m.key, id: d.id, cabang_name: d.cabang_name, no_dokumen: d.no_dokumen, tanggal_dokumen: d.tanggal_dokumen, status: d.status, status_label: docStatusLabel(m, doc) };
          const r = replayApprovals(m, doc, byDoc.get(d.id) || []);
          return {
            decisions: r.decisions.filter((x) => (!from || x.waktu.slice(0, 10) >= from) && (!to || x.waktu.slice(0, 10) <= to)).map((x) => ({ ...info, ...x })),
            pending: r.pending.map((x) => ({ ...info, ...x })),
          };
        });
      }),
    );
    const all = parts.flat();
    res.json({ modules: modules.map((m) => m.key), rows: all.flatMap((x) => x.decisions), pending: all.flatMap((x) => x.pending) });
  }),
);

/** Laporan harian gabungan Bengkel + Pihak Ke-3 */
router.get(
  '/daily',
  ah(async (req, res) => {
    const w = MODULES.workshop;
    const t = MODULES.third_party;
    const fw = filters(req, w);
    const ft = filters(req, t);
    const rows = await q<any>(
      `SELECT 'BENGKEL' AS jenis, i.tanggal_transaksi AS tanggal, c.name AS cabang_name, t.no_pengajuan, t.status, t.nama_admin,
          i.item_keterangan AS item, k.nama_kategori, i.no_akun, i.qty, i.harga, i.subtotal AS total, NULL AS nama_vendor, i.catatan, i.is_approved,
          t.cabang_id, t.parallel_approvals, c.adh_approval_active
        FROM workshop_expense_items i JOIN workshop_expenses t ON t.id = i.parent_id LEFT JOIN cabang c ON c.id = t.cabang_id
        LEFT JOIN expense_categories k ON k.id = i.kategori_id WHERE ${fw.where}
       UNION ALL
       SELECT 'PIHAK KE-3', i.tanggal_transaksi, c.name, t.no_pengajuan, t.status, t.nama_admin,
          i.item_pekerjaan, k.nama_kategori, i.no_akun, i.qty, i.harga_beli, i.subtotal_beli, i.nama_vendor, i.catatan, i.is_approved,
          t.cabang_id, t.parallel_approvals, c.adh_approval_active
        FROM third_party_expense_items i JOIN third_party_expenses t ON t.id = i.parent_id LEFT JOIN cabang c ON c.id = t.cabang_id
        LEFT JOIN expense_categories k ON k.id = i.kategori_id WHERE ${ft.where}
       ORDER BY tanggal DESC, no_pengajuan LIMIT 20000`,
      [...fw.params, ...ft.params],
    );
    for (const r of rows) {
      const { parallel_approvals, adh_approval_active, ...rest } = r;
      r.status_label = docStatusLabel(r.jenis === 'BENGKEL' ? w : t, { ...rest, adh_approval_active, parallel_approvals: parseJson<string[]>(parallel_approvals, []) });
      delete r.parallel_approvals;
    }
    res.json(rows);
  }),
);
