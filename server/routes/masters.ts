import { Router } from 'express';
import { ah, branchScope, HttpError, normalizePhone, requireAuth } from '../auth.js';
import { exec, one, q } from '../db.js';
import { isBranchRole, LOOKUPS, type LookupKey } from '../../shared/config.js';
import { MASTERS } from '../../shared/masters.js';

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
    const row = body(def, req.body, req.user);
    const cols = Object.keys(row);
    if (cols.length)
      await exec(`UPDATE ${def.table} SET ${cols.map((c) => `\`${c}\` = ?`).join(', ')} WHERE id = ?`, [...cols.map((c) => row[c]), req.params.id]);
    res.json({ ok: true });
  }),
);

router.delete(
  '/:key/:id',
  ah(async (req, res) => {
    const def = getMaster(req.params.key, req, 'delete');
    await exec(`DELETE FROM ${def.table} WHERE id = ?`, [req.params.id]);
    res.json({ ok: true });
  }),
);
