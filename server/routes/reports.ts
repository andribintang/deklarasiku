import { Router } from 'express';
import { ah, branchScope, HttpError, requireAuth } from '../auth.js';
import { q } from '../db.js';
import { MODULE_LIST, MODULES, type ModuleKey } from '../../shared/config.js';

export const router = Router();
router.use(requireAuth());

function filters(req: any, m: (typeof MODULE_LIST)[number], alias = 't') {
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

router.get(
  '/dashboard',
  ah(async (req, res) => {
    const out: any = { modules: {}, trend: [] };
    const trendMap = new Map<string, any>();
    for (const m of MODULE_LIST) {
      if (m.deniedRoles?.includes(req.user!.role)) continue;
      const f = filters(req, m);
      const byStatus = await q<any>(
        `SELECT t.status, COUNT(*) AS n, COALESCE(SUM(t.\`${m.totalField}\`),0) AS total FROM ${m.table} t WHERE ${f.where} GROUP BY t.status`,
        f.params,
      );
      out.modules[m.key] = byStatus;
      const trend = await q<any>(
        `SELECT DATE_FORMAT(t.\`${m.dateField}\`, '%Y-%m') AS ym, COALESCE(SUM(t.\`${m.totalField}\`),0) AS total
         FROM ${m.table} t WHERE ${f.where} AND t.status = 'FINISH' AND t.\`${m.dateField}\` >= DATE_SUB(CURDATE(), INTERVAL 6 MONTH)
         GROUP BY ym ORDER BY ym`,
        f.params,
      );
      for (const r of trend) {
        const row = trendMap.get(r.ym) || { ym: r.ym };
        row[m.key] = Number(r.total);
        trendMap.set(r.ym, row);
      }
    }
    out.trend = [...trendMap.values()].sort((a, b) => a.ym.localeCompare(b.ym));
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
        c.name AS cabang_name ${hasKategori ? ', k.nama_kategori' : ''}
       FROM ${m.itemsTable} i JOIN ${m.table} t ON t.id = i.parent_id LEFT JOIN cabang c ON c.id = t.cabang_id
       ${hasKategori ? 'LEFT JOIN expense_categories k ON k.id = i.kategori_id' : ''}
       WHERE ${f.where} ${extra.length ? 'AND ' + extra.join(' AND ') : ''}
       ORDER BY t.\`${m.dateField}\` DESC, t.id DESC, i.sort_order LIMIT 20000`,
      params,
    );
    res.json(rows);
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
          i.item_keterangan AS item, k.nama_kategori, i.no_akun, i.qty, i.harga, i.subtotal AS total, NULL AS nama_vendor, i.catatan, i.is_approved
        FROM workshop_expense_items i JOIN workshop_expenses t ON t.id = i.parent_id LEFT JOIN cabang c ON c.id = t.cabang_id
        LEFT JOIN expense_categories k ON k.id = i.kategori_id WHERE ${fw.where}
       UNION ALL
       SELECT 'PIHAK KE-3', i.tanggal_transaksi, c.name, t.no_pengajuan, t.status, t.nama_admin,
          i.item_pekerjaan, k.nama_kategori, i.no_akun, i.qty, i.harga_beli, i.subtotal_beli, i.nama_vendor, i.catatan, i.is_approved
        FROM third_party_expense_items i JOIN third_party_expenses t ON t.id = i.parent_id LEFT JOIN cabang c ON c.id = t.cabang_id
        LEFT JOIN expense_categories k ON k.id = i.kategori_id WHERE ${ft.where}
       ORDER BY tanggal DESC, no_pengajuan LIMIT 20000`,
      [...fw.params, ...ft.params],
    );
    res.json(rows);
  }),
);
