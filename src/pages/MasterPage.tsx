import { useCallback, useEffect, useMemo, useState } from 'react';
import Fuse from 'fuse.js';
import { Download, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import * as XLSX from 'xlsx';
import { api, errMsg } from '../lib/api';
import { exportExcel } from '../lib/excel';
import { MASTERS } from '../../shared/masters';
import { useAuth } from '../context/AuthContext';
import { useCabangList } from '../components/DocForm';
import { clearLookupCache, displayValue, FieldInput } from '../components/FieldInput';
import { Button, Empty, Modal, PageHeader, Spinner, useToast } from '../components/ui';

export default function MasterPage({ masterKey }: { masterKey: string }) {
  const def = MASTERS[masterKey];
  const { user } = useAuth();
  const toast = useToast();
  const cabang = useCabangList();
  const [rows, setRows] = useState<any[] | null>(null);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Record<string, any> | null>(null);
  const [busy, setBusy] = useState(false);
  const canWrite = !!user && def.writeRoles.includes(user.role);
  const canDelete = !!user && def.deleteRoles.includes(user.role);

  const load = useCallback(() => {
    api.get(`/master/${def.key}`).then((r) => setRows(r.data)).catch((e) => { toast.error(errMsg(e)); setRows([]); });
  }, [def.key, toast]);
  useEffect(() => { setRows(null); load(); }, [load]);

  const listFields = def.fields.filter((f) => f.list);
  const fuse = useMemo(() => new Fuse(rows || [], { keys: def.fields.map((f) => f.name).concat('cabang_name'), threshold: 0.3 }), [rows, def]);
  const shown = q ? fuse.search(q).map((r) => r.item) : rows || [];
  const cabangOpts = cabang.map((c) => ({ value: c.id, label: c.name }));

  const show = (f: any, r: any) => {
    if (f.name === 'cabang_id') return r.cabang_name || 'Semua';
    if (f.boolean) return Number(r[f.name]) ? 'Ya' : 'Tidak';
    if (f.type === 'file') return r[f.name] ? <a href={r[f.name]} target="_blank" rel="noreferrer" className="text-brand-700 underline">Lihat</a> : '-';
    return displayValue(f, r[f.name]);
  };

  const save = async () => {
    setBusy(true);
    try {
      if (edit!.id) await api.put(`/master/${def.key}/${edit!.id}`, edit);
      else await api.post(`/master/${def.key}`, edit);
      toast.success('Tersimpan');
      clearLookupCache();
      setEdit(null);
      load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (r: any) => {
    if (!confirm('Hapus data ini?')) return;
    try {
      await api.delete(`/master/${def.key}/${r.id}`);
      clearLookupCache();
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const importExcel = async (file: File) => {
    try {
      const wb = XLSX.read(await file.arrayBuffer());
      const data: any[] = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
      const mapped = data.map((d) => Object.fromEntries(def.fields.map((f) => [f.name, d[f.label] ?? d[f.name]]).filter(([, v]) => v !== undefined)));
      const r = await api.post(`/master/${def.key}`, { rows: mapped });
      toast.success(`${r.data.ids.length} data diimpor`);
      clearLookupCache();
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const blank = () => Object.fromEntries(def.fields.filter((f) => f.default !== undefined).map((f) => [f.name, f.default]));

  return (
    <div>
      <PageHeader
        title={def.title}
        subtitle={rows ? `${rows.length} data` : undefined}
        actions={
          <>
            <Button variant="secondary" onClick={() => exportExcel(def.key, [{ name: def.title, columns: def.fields.map((f) => ({ key: f.name, label: f.label, get: f.name === 'cabang_id' ? (r: any) => r.cabang_name : undefined })), rows: rows || [] }])}>
              <Download className="h-4 w-4" /> Excel
            </Button>
            {canWrite && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900">
                <Upload className="h-4 w-4" /> Impor
                <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => e.target.files?.[0] && importExcel(e.target.files[0])} />
              </label>
            )}
            {canWrite && <Button onClick={() => setEdit(blank())}><Plus className="h-4 w-4" /> Tambah</Button>}
          </>
        }
      />
      <input className="input mb-3 max-w-sm" placeholder="Cari (toleran salah ketik)..." value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="card overflow-x-auto">
        {!rows ? <Spinner /> : shown.length === 0 ? <Empty /> : (
          <table className="tbl">
            <thead><tr>{listFields.map((f) => <th key={f.name}>{f.label}</th>)}<th /></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id}>
                  {listFields.map((f) => <td key={f.name} className={f.type === 'money' ? 'text-right' : ''}>{show(f, r)}</td>)}
                  <td className="whitespace-nowrap text-right">
                    {canWrite && <button className="rounded p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => setEdit({ ...r })} aria-label="Ubah"><Pencil className="h-4 w-4" /></button>}
                    {canDelete && <button className="rounded p-1.5 text-red-500 hover:bg-red-50" onClick={() => remove(r)} aria-label="Hapus"><Trash2 className="h-4 w-4" /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={`${edit?.id ? 'Ubah' : 'Tambah'} ${def.title}`} size="md"
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Batal</Button><Button loading={busy} onClick={save}>Simpan</Button></>}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {def.fields.map((f) => (
            <div key={f.name} className={f.type === 'textarea' ? 'sm:col-span-2' : ''}>
              <label className="label">{f.label} {f.required && <span className="text-red-500">*</span>}</label>
              <FieldInput field={f} value={edit?.[f.name] != null ? String(edit[f.name]) : ''} onChange={(v) => setEdit((e) => ({ ...e, [f.name]: v }))}
                options={f.name === 'cabang_id' ? cabangOpts : undefined} />
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}
