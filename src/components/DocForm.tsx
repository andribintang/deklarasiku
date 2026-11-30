import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Plus, Trash2 } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { formatCurrency, today } from '../lib/utils';
import { isBranchRole, type ModuleDef } from '../../shared/config';
import { useAuth } from '../context/AuthContext';
import { FieldInput } from './FieldInput';
import { Button, confetti, Modal, useToast } from './ui';
import { refreshBadges } from './Shell';

export function useCabangList() {
  const [list, setList] = useState<any[]>([]);
  useEffect(() => {
    api.get('/master/cabang').then((r) => setList(r.data)).catch(() => {});
  }, []);
  return list;
}

function blankItem(m: ModuleDef) {
  const it: Record<string, any> = { is_approved: 1 };
  for (const f of m.itemFields || []) {
    if (f.default !== undefined) it[f.name] = f.default;
    if (f.type === 'date') it[f.name] = today();
  }
  return it;
}

export default function DocForm({
  mod,
  open,
  onClose,
  editId,
  onSaved,
}: {
  mod: ModuleDef;
  open: boolean;
  onClose: () => void;
  editId?: number | null;
  onSaved: (id: number) => void;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const cabangAll = useCabangList();
  const [cabangId, setCabangId] = useState<string>('');
  const [header, setHeader] = useState<Record<string, any>>({});
  const [items, setItems] = useState<Record<string, any>[]>([]);
  const [busy, setBusy] = useState<'' | 'draft' | 'submit'>('');
  const [dups, setDups] = useState<any[]>([]);

  const cabangOptions = useMemo(
    () => (user && isBranchRole(user.role) ? cabangAll.filter((c) => user.cabang_ids.includes(c.id)) : cabangAll),
    [cabangAll, user],
  );

  useEffect(() => {
    if (!open) return;
    setDups([]);
    if (editId) {
      api.get(`/tx/${mod.key}/${editId}`).then((r) => {
        setHeader(r.data.doc);
        setItems(r.data.items);
        setCabangId(String(r.data.doc.cabang_id));
      });
    } else {
      const h: Record<string, any> = {};
      for (const f of mod.headerFields) {
        if (f.default !== undefined) h[f.name] = f.default;
        if (f.type === 'date' && f.required) h[f.name] = today();
      }
      setHeader(h);
      setItems(mod.itemFields ? [blankItem(mod)] : []);
      setCabangId(String(user?.cabang_id || user?.cabang_ids[0] || ''));
    }
  }, [open, editId, mod, user]);

  // Hitung ulang otomatis
  const computed = useMemo(() => {
    const h = { ...header };
    const its = items.map((i) => ({ ...i }));
    mod.compute?.(h, its);
    return { h, its };
  }, [header, items, mod]);

  // Deteksi duplikasi nomor invoice Fee Mediator
  useEffect(() => {
    if (mod.key !== 'mediator' || !open) return;
    const nos = items.map((i) => String(i.no_invoice || '').trim()).filter(Boolean);
    if (!nos.length) return setDups([]);
    const local = nos.filter((n, i) => nos.indexOf(n) !== i).map((n) => ({ no_invoice: n, no_pengajuan: 'baris ganda di form ini' }));
    const t = setTimeout(() => {
      api
        .get('/tx/mediator/_check-invoice', { params: { no: nos.join(','), exclude: editId || 0 } })
        .then((r) => setDups([...local, ...r.data.duplicates]))
        .catch(() => setDups(local));
    }, 500);
    return () => clearTimeout(t);
  }, [items, mod.key, open, editId]);

  const setH = (k: string, v: any) => setHeader((h) => ({ ...h, [k]: v }));
  const setI = (idx: number, patch: Record<string, any>) => setItems((list) => list.map((it, i) => (i === idx ? { ...it, ...patch } : it)));

  const pickFill = (fill: Record<string, string> | undefined, row: any, apply: (p: Record<string, any>) => void) => {
    if (!fill) return;
    const p: Record<string, any> = {};
    for (const [dst, col] of Object.entries(fill)) p[dst] = row[col];
    apply(p);
  };

  const save = async (submit: boolean) => {
    if (dups.length && !confirm('Terdapat nomor invoice duplikat. Tetap lanjutkan?')) return;
    setBusy(submit ? 'submit' : 'draft');
    try {
      const payload = { cabang_id: cabangId, header, items, submit };
      let id = editId || 0;
      if (editId) {
        await api.put(`/tx/${mod.key}/${editId}`, payload);
        if (submit) await api.post(`/tx/${mod.key}/${editId}/submit`);
      } else {
        const r = await api.post(`/tx/${mod.key}`, payload);
        id = r.data.id;
      }
      if (submit) confetti();
      toast.success(submit ? 'Pengajuan berhasil dikirim' : 'Draft tersimpan');
      refreshBadges();
      onSaved(id);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy('');
    }
  };

  const headerFields = mod.headerFields.filter((f) => !(f.computed && f.name === mod.numberField && !editId) && f.name !== 'no_invoice_pengganti');

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={`${editId ? 'Ubah' : 'Buat'} ${mod.title}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Batal</Button>
          {!mod.noDraft && (
            <Button variant="secondary" loading={busy === 'draft'} onClick={() => save(false)}>Simpan Draft</Button>
          )}
          <Button loading={busy === 'submit'} onClick={() => save(true)}>Ajukan</Button>
        </>
      }
    >
      {header.revision_notes && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          <b>Catatan revisi:</b> {header.revision_notes}
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="label">Cabang</label>
          <select className="input" value={cabangId} disabled={!!editId} onChange={(e) => setCabangId(e.target.value)}>
            <option value="">- Pilih -</option>
            {cabangOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        {headerFields.map((f) => (
          <div key={f.name} className={f.span === 2 ? 'sm:col-span-2' : ''}>
            <label className="label">
              {f.label} {f.required && !f.computed && <span className="text-red-500">*</span>}
            </label>
            <FieldInput
              field={f}
              value={f.computed ? computed.h[f.name] ?? header[f.name] : header[f.name]}
              onChange={(v) => setH(f.name, v)}
              onPick={(row) => pickFill(f.fill, row, (p) => setHeader((h) => ({ ...h, ...p })))}
            />
          </div>
        ))}
      </div>

      {mod.itemFields && (
        <div className="mt-6">
          <div className="mb-2 flex items-center justify-between">
            <h4 className="font-semibold">{mod.itemTitle}</h4>
            <Button size="sm" variant="secondary" onClick={() => setItems((l) => [...l, blankItem(mod)])}>
              <Plus className="h-4 w-4" /> Tambah Baris
            </Button>
          </div>
          {dups.length > 0 && (
            <div className="mb-2 flex items-start gap-2 rounded-lg bg-red-50 p-2 text-sm text-red-700">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <div>
                Nomor invoice sudah pernah diklaim:{' '}
                {dups.map((d, i) => <span key={i} className="mr-2 font-semibold">{d.no_invoice} ({d.no_pengajuan})</span>)}
              </div>
            </div>
          )}
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="tbl">
              <thead>
                <tr>
                  <th>#</th>
                  {mod.itemFields.map((f) => <th key={f.name}>{f.label}</th>)}
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((it, idx) => (
                  <tr key={idx}>
                    <td className="text-slate-400">{idx + 1}</td>
                    {mod.itemFields!.map((f) => (
                      <td key={f.name} className={f.type === 'lookup' || f.name.includes('item') || f.name === 'description' ? 'min-w-52' : 'min-w-28'}>
                        <FieldInput
                          field={f}
                          value={f.computed ? computed.its[idx]?.[f.name] ?? it[f.name] : it[f.name]}
                          onChange={(v) => setI(idx, { [f.name]: v })}
                          onPick={(row) => pickFill(f.fill, row, (p) => setI(idx, p))}
                        />
                      </td>
                    ))}
                    <td>
                      <button className="rounded p-1.5 text-red-500 hover:bg-red-50" onClick={() => setItems((l) => l.filter((_, i) => i !== idx))} aria-label="Hapus baris">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 text-right text-sm">
            Total: <b className="text-lg">{formatCurrency(computed.h[mod.totalField])}</b>
          </div>
        </div>
      )}
    </Modal>
  );
}
