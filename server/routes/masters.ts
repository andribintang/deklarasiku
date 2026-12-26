import { Router } from 'express';
import { ah, branchScope, HttpError, normalizePhone, requireAuth } from '../auth.js';
import { exec, one, q } from '../db.js';
import { isBranchRole, LOOKUPS, MODULES, type LookupKey } from '../../shared/config.js';
import { MASTERS, normPartNumber } from '../../shared/masters.js';
import { assertMediatorDeletable, logMediatorChanges } from './mediators.js';

export const router = Router();
router.use(requireAuth());

/** Data lookup untuk autocomplete form transaksi */
router.get(
  '/_lookup/:key',
  ah(async (req, res) => {
    const src = LOOKUPS[req.params.key as LookupKey];
    if (!src) throw new HttpError(404, 'Lookup tidak dikenal');
    const where: string[] = [src.where || '1=1'];
    const params: any[] = [];
    if (['vendors', 'mediators'].includes(src.table) && isBranchRole(req.user!.role)) {
      const [s, p] = branchScope(req.user!, 'cabang_id');
      where.push(`(cabang_id IS NULL OR ${s})`);
      params.push(...p);
    }
    const rows = await q(`SELECT * FROM ${src.table} WHERE ${where.join(' AND ')} ORDER BY \`${src.label}\` LIMIT 5000`, params);
    res.json(rows);
  }),
);

/** Spare part di master dengan Part Number sama (abaikan huruf besar/kecil & spasi) */
async function findPart(partNumber: unknown, exceptId?: number) {
  const pn = normPartNumber(partNumber);
  if (!pn) return null;
  return one<any>(
    "SELECT id, part_number, description, het, cost FROM master_parts WHERE UPPER(REPLACE(part_number, ' ', '')) = ? AND id <> ? LIMIT 1",
    [pn, exceptId || 0],
  );
}
const partDupError = (p: any) =>
  new HttpError(409, `Part Number ${p.part_number} sudah ada di sistem${p.description ? ` (${p.description})` : ''}`, { existing: p });

/** Cek Part Number sebelum menambah item spare part baru dari form */
router.get(
  '/_parts/check',
  ah(async (req, res) => {
    const existing = await findPart(req.query.part_number);
    res.json({ exists: !!existing, existing });
  }),
);

function getMaster(key: string, req: any, mode: 'read' | 'write' | 'delete') {
  const def = MASTERS[key];
  if (!def) throw new HttpError(404, 'Master tidak dikenal');
  const roles = mode === 'read' ? def.readRoles : mode === 'write' ? def.writeRoles : def.deleteRoles;
  if (!roles.includes(req.user.role)) throw new HttpError(403, 'Anda tidak memiliki akses');
  return def;
}

function body(def: (typeof MASTERS)[string], b: any, user: any) {
  const row: Record<string, any> = {};
  for (const f of def.fields) {
    if (!(f.name in (b || {}))) continue;
    let v = b[f.name];
    if (v === '' || v === undefined) v = null;
    if (v !== null) {
      if (f.boolean) v = v === true || v === '1' || v === 1 ? 1 : 0;
      else if (['money', 'number', 'percent'].includes(f.type)) v = Number(v) || 0;
      else if (f.type === 'phone') v = normalizePhone(v);
      else if (f.name === 'cabang_id') v = Number(v) || null;
      else if (def.table === 'master_parts' && f.name === 'part_number') v = normPartNumber(v) || null;
      else {
        v = String(v).trim();
        if (f.uppercase) v = v.toUpperCase();
      }
    }
    row[f.name] = v;
  }
  for (const f of def.fields) if (f.required && (row[f.name] === null || row[f.name] === undefined) && b?.__create) throw new HttpError(400, `${f.label} wajib diisi`);
  if (def.table === 'master_items' || def.table === 'master_parts') {
    row.modified_by = user.display_name;
    if (b?.__create) row.created_by = user.display_name;
  }
  if (def.branchScoped && isBranchRole(user.role) && 'cabang_id' in row && row.cabang_id && !user.cabang_ids.includes(row.cabang_id))
    throw new HttpError(403, 'Cabang bukan wewenang Anda');
  if (def.branchScoped && isBranchRole(user.role) && b?.__create && !row.cabang_id) row.cabang_id = user.cabang_id;
  return row;
}

/**
 * Kolom cabang boleh diisi id, kode (BM2609), atau nama cabang (BANDUNG).
 * Teks diterjemahkan ke id; teks yang tidak dikenal ditolak agar tidak diam-diam jadi "Semua".
 */
let cabangCache: { at: number; rows: { id: number; code: string; name: string }[] } | null = null;
async function resolveCabang(v: unknown, rowNo?: number): Promise<unknown> {
  if (v === null || v === undefined) return v;
  const t = String(v).trim();
  if (!t || /^semua/i.test(t)) return null;
  if (/^\d+$/.test(t)) return Number(t);
  if (!cabangCache || Date.now() - cabangCache.at > 60_000) cabangCache = { at: Date.now(), rows: await q<any>('SELECT id, code, name FROM cabang') };
  const key = t.toUpperCase().replace(/\s+/g, ' ');
  const norm = (x: string) => String(x || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const hit =
    cabangCache.rows.find((c) => norm(c.code) === key) ||
    cabangCache.rows.find((c) => norm(c.name) === key) ||
    cabangCache.rows.find((c) => norm(c.name).replace(/^(BENGKEL |BINTANG MOTOR )/, '') === key.replace(/^(BENGKEL |BINTANG MOTOR )/, ''));
  if (!hit) throw new HttpError(400, `Cabang "${t}" tidak ditemukan${rowNo ? ` (baris ${rowNo})` : ''}. Isi dengan kode atau nama cabang yang terdaftar.`);
  return hit.id;
}

router.get(
  '/:key',
  ah(async (req, res) => {
    const def = getMaster(req.params.key, req, 'read');
    const where: string[] = ['1=1'];
    const params: any[] = [];
    if (def.branchScoped && isBranchRole(req.user!.role)) {
      const [s, p] = branchScope(req.user!, 'm.cabang_id');
      where.push(`(m.cabang_id IS NULL OR ${s})`);
      params.push(...p);
    }
    const hasCabang = def.fields.some((f) => f.name === 'cabang_id');
    const rows = await q(
      `SELECT m.*${hasCabang ? ', c.name AS cabang_name' : ''} FROM ${def.table} m ${hasCabang ? 'LEFT JOIN cabang c ON c.id = m.cabang_id' : ''}
       WHERE ${where.join(' AND ')} ORDER BY ${def.orderBy.split(',').map((s) => 'm.' + s.trim()).join(', ')} LIMIT 10000`,
      params,
    );
    res.json(rows);
  }),
);

router.post(
  '/:key',
  ah(async (req, res) => {
    const def = getMaster(req.params.key, req, 'write');
    const rows: any[] = Array.isArray(req.body?.rows) ? req.body.rows : [req.body];
    const ids: number[] = [];
    // Terjemahkan cabang semua baris dulu, supaya impor gagal utuh sebelum ada yang tersimpan
    if (def.fields.some((f) => f.name === 'cabang_id'))
      for (const [i, b] of rows.entries()) if (b && 'cabang_id' in b) b.cabang_id = await resolveCabang(b.cabang_id, rows.length > 1 ? i + 2 : undefined);
    const isPart = def.table === 'master_parts';
    if (isPart) {
      // Tolak seluruh kiriman sebelum ada yang tersimpan bila ada Part Number ganda (di DB atau di kiriman ini)
      const seen = new Map<string, number>();
      for (const [i, b] of rows.entries()) {
        const pn = normPartNumber(b?.part_number);
        if (!pn) continue;
        const at = rows.length > 1 ? ` (baris ${i + 2})` : '';
        if (seen.has(pn)) throw new HttpError(409, `Part Number ${pn} ganda di data yang dikirim${at}`);
        seen.set(pn, i);
        const ex = await findPart(pn);
        if (ex) {
          const e = partDupError(ex);
          e.message += at;
          throw e;
        }
      }
    }
    for (const b of rows) {
      const row = body(def, { ...b, __create: true }, req.user);
      const cols = Object.keys(row);
      const r = await exec(
        `INSERT INTO ${def.table} (${cols.map((c) => `\`${c}\``).join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
        cols.map((c) => row[c]),
      ).catch((e) => {
        if (e?.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'Data sudah ada (duplikat)');
        throw e;
      });
      ids.push(r.insertId);
    }
    res.json({ ok: true, ids });
  }),
);

router.put(
  '/:key/:id',
  ah(async (req, res) => {
    const def = getMaster(req.params.key, req, 'write');
    const existing = await one<any>(`SELECT * FROM ${def.table} WHERE id = ?`, [req.params.id]);
    if (!existing) throw new HttpError(404, 'Data tidak ditemukan');
    if (def.branchScoped && isBranchRole(req.user!.role) && existing.cabang_id && !req.user!.cabang_ids.includes(existing.cabang_id))
      throw new HttpError(403, 'Bukan data cabang Anda');
    if (req.body && 'cabang_id' in req.body) req.body.cabang_id = await resolveCabang(req.body.cabang_id);
    const row = body(def, req.body, req.user);
    if (def.table === 'master_parts' && row.part_number) {
      const ex = await findPart(row.part_number, Number(req.params.id));
      if (ex) throw partDupError(ex);
    }
    const cols = Object.keys(row);
    if (cols.length)
      await exec(`UPDATE ${def.table} SET ${cols.map((c) => `\`${c}\` = ?`).join(', ')} WHERE id = ?`, [...cols.map((c) => row[c]), req.params.id]);
    if (def.table === 'mediators') await logMediatorChanges(existing, row, req.user!, 'MASTER');
    res.json({ ok: true });
  }),
);

router.delete(
  '/:key/:id',
  ah(async (req, res) => {
    const def = getMaster(req.params.key, req, 'delete');
    if (def.table === 'mediators') await assertMediatorDeletable(Number(req.params.id), req.user!);
    else if (def.branchScoped && isBranchRole(req.user!.role)) {
      // Kepala Bengkel hanya boleh menghapus data milik cabangnya sendiri (data "Semua cabang" khusus HO)
      const existing = await one<any>(`SELECT cabang_id FROM ${def.table} WHERE id = ?`, [req.params.id]);
      if (!existing) throw new HttpError(404, 'Data tidak ditemukan');
      if (!existing.cabang_id || !req.user!.cabang_ids.includes(Number(existing.cabang_id))) throw new HttpError(403, 'Bukan data cabang Anda');
    }
    await exec(`DELETE FROM ${def.table} WHERE id = ?`, [req.params.id]);
    res.json({ ok: true });
  }),
);

/** Bulk edit & bulk delete: khusus SUPER_ADMIN */
function bulkGuard(req: any) {
  if (req.user.role !== 'SUPER_ADMIN') throw new HttpError(403, 'Fitur massal hanya untuk Super Admin');
  const def = MASTERS[req.params.key];
  if (!def) throw new HttpError(404, 'Master tidak dikenal');
  const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(Number).filter((x: number) => Number.isInteger(x) && x > 0))] as number[];
  if (!ids.length) throw new HttpError(400, 'Tidak ada data yang dipilih');
  if (ids.length > 5000) throw new HttpError(400, 'Maksimal 5000 data sekaligus');
  return { def, ids };
}

router.post(
  '/:key/_bulk-update',
  ah(async (req, res) => {
    const { def, ids } = bulkGuard(req);
    const field = String(req.body?.field || '');
    if (!def.fields.some((f) => f.name === field)) throw new HttpError(400, 'Field tidak valid');
    const value = field === 'cabang_id' ? await resolveCabang(req.body?.value) : req.body?.value;
    const row = body(def, { [field]: value }, req.user);
    if (def.fields.find((f) => f.name === field)?.required && (row[field] === null || row[field] === undefined))
      throw new HttpError(400, 'Nilai wajib diisi untuk field ini');
    const cols = Object.keys(row);
    let updated = 0;
    const failed: { id: number; reason: string }[] = [];
    for (const id of ids) {
      try {
        const r = await exec(`UPDATE ${def.table} SET ${cols.map((c) => `\`${c}\` = ?`).join(', ')} WHERE id = ?`, [...cols.map((c) => row[c]), id]);
        if (r.affectedRows) updated++;
      } catch (e: any) {
        failed.push({ id, reason: e?.code === 'ER_DUP_ENTRY' ? 'Nilai duplikat' : 'Gagal diubah' });
      }
    }
    res.json({ ok: true, updated, failed });
  }),
);

/** Kolom tabel lain yang menyimpan id master ini (tanpa FK di DB) */
function references(table: string): { sql: string; label: string }[] {
  const refs: { sql: string; label: string }[] = [];
  for (const m of Object.values(MODULES)) {
    const groups: [string | undefined, any[]][] = [[m.table, m.headerFields], [m.itemsTable, m.itemFields || []]];
    for (const [t, fields] of groups) {
      if (!t) continue;
      if (table === 'cabang' && t === m.table) refs.push({ sql: `SELECT 1 FROM ${t} WHERE cabang_id = ? LIMIT 1`, label: m.title });
      for (const f of fields) {
        const src = f.type === 'lookup' && f.lookup ? LOOKUPS[f.lookup as LookupKey] : null;
        if (src && src.table === table && src.value === 'id') refs.push({ sql: `SELECT 1 FROM ${t} WHERE \`${f.name}\` = ? LIMIT 1`, label: m.title });
      }
    }
  }
  if (table === 'cabang') {
    refs.push({ sql: "SELECT 1 FROM users WHERE cabang_id = ? OR JSON_CONTAINS(COALESCE(cabang_ids, JSON_ARRAY()), CONCAT(?, '')) LIMIT 1", label: 'User' });
    for (const d of Object.values(MASTERS)) if (d.table !== 'cabang' && d.fields.some((f) => f.name === 'cabang_id')) refs.push({ sql: `SELECT 1 FROM ${d.table} WHERE cabang_id = ? LIMIT 1`, label: d.title });
  }
  return refs;
}

router.post(
  '/:key/_bulk-delete',
  ah(async (req, res) => {
    const { def, ids } = bulkGuard(req);
    let deleted = 0;
    const failed: { id: number; reason: string }[] = [];
    const refs = references(def.table);
    for (const id of ids) {
      let usedBy = '';
      for (const r of refs) {
        const n = (r.sql.match(/\?/g) || []).length;
        if (await one(r.sql, Array(n).fill(id))) { usedBy = r.label; break; }
      }
      if (usedBy) { failed.push({ id, reason: `Masih dipakai di ${usedBy}` }); continue; }
      try {
        const r = await exec(`DELETE FROM ${def.table} WHERE id = ?`, [id]);
        if (r.affectedRows) deleted++;
      } catch (e: any) {
        failed.push({ id, reason: String(e?.code || '').startsWith('ER_ROW_IS_REFERENCED') ? 'Masih dipakai data lain' : 'Gagal dihapus' });
      }
    }
    res.json({ ok: true, deleted, failed });
  }),
);
