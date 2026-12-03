import { useCallback, useEffect, useMemo, useState } from 'react';
import Fuse from 'fuse.js';
import { Download, PencilLine, Pencil, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { api, errMsg } from '../lib/api';
import { exportExcel } from '../lib/excel';
import { MASTERS } from '../../shared/masters';
import { useAuth } from '../context/AuthContext';
import { useCabangList } from '../components/DocForm';
import { clearLookupCache, displayValue, FieldInput } from '../components/FieldInput';
import { Button, Modal, PageHeader, useToast } from '../components/ui';
import DataTable, { type Column } from '../components/DataTable';
import { AttachmentLink } from '../components/Lightbox';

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
  const isSuper = user?.role === 'SUPER_ADMIN';
  const [sel, setSel] = useState<(string | number)[]>([]);
  const [bulk, setBulk] = useState<null | 'edit' | 'delete'>(null);
  const [bulkField, setBulkField] = useState('');
  const [bulkValue, setBulkValue] = useState('');

  const load = useCallback(() => {
    api.get(`/master/${def.key}`).then((r) => setRows(r.data)).catch((e) => { toast.error(errMsg(e)); setRows([]); });
  }, [def.key, toast]);
  useEffect(() => { setRows(null); setSel([]); load(); }, [load]);

  const fuse = useMemo(() => new Fuse(rows || [], { keys: def.fields.map((f) => f.name).concat('cabang_name'), threshold: 0.3 }), [rows, def]);
  const shown = q ? fuse.search(q).map((r) => r.item) : rows || [];
  const cabangOpts = cabang.map((c) => ({ value: c.id, label: c.name }));

  const show = (f: any, r: any) => {
    if (f.name === 'cabang_id') return r.cabang_name || 'Semua';
    if (f.boolean) return Number(r[f.name]) ? 'Ya' : 'Tidak';
    if (f.type === 'file') return r[f.name] ? <AttachmentLink href={r[f.name]} title={`${f.label} • ${r.nama || r.name || ''}`} className="text-brand-700 underline">Lihat</AttachmentLink> : '-';
    return displayValue(f, r[f.name]);
  };

  const columns = useMemo<Column<any>[]>(() => {
    const cols: Column<any>[] = def.fields.map((f) => ({
      key: f.name,
      header: f.label,
      hidden: !f.list,
      align: f.type === 'money' || f.type === 'number' ? 'right' : undefined,
      value: (r: any) => (f.name === 'cabang_id' ? r.cabang_name || 'Semua' : f.boolean ? (Number(r[f.name]) ? 'Ya' : 'Tidak') : r[f.name]),
      render: (r: any) =>
        f.boolean ? (
          <span className={Number(r[f.name]) ? 'rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' : 'rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-700 dark:text-slate-300'}>
            {Number(r[f.name]) ? 'Ya' : 'Tidak'}
          </span>
        ) : (
          show(f, r)
        ),
    }));
    if (cols[0]) cols[0].className = 'font-medium';
    if (canWrite || canDelete)
      cols.push({
        key: '__aksi',
        header: '',
        sortable: false,
        noExport: true,
        align: 'right',
        render: (r: any) => (
          <div className="flex justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
            {canWrite && <button title="Ubah" className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-brand-700 dark:hover:bg-slate-800" onClick={() => setEdit({ ...r })} aria-label="Ubah"><Pencil className="h-4 w-4" /></button>}
            {canDelete && <button title="Hapus" className="rounded p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20" onClick={() => remove(r)} aria-label="Hapus"><Trash2 className="h-4 w-4" /></button>}
          </div>
        ),
      });
    return cols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [def, canWrite, canDelete]);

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
      // Cocokkan judul kolom tanpa peduli huruf besar/kecil & spasi; kolom cabang juga menerima "Cabang", "Kode Cabang", "Nama Cabang"
      const norm = (x: string) => String(x).toLowerCase().replace(/\s+/g, ' ').trim();
      const pick = (d: any, names: string[]) => {
        const keys = Object.keys(d);
        for (const n of names) {
          const k = keys.find((k) => norm(k) === norm(n));
          if (k !== undefined) return d[k];
        }
        return undefined;
      };
      const mapped = data.map((d) =>
        Object.fromEntries(
          def.fields
            .map((f) => [f.name, pick(d, f.name === 'cabang_id' ? [f.label, f.name, 'Cabang', 'Nama Cabang', 'Kode Cabang', 'cabang_name'] : [f.label, f.name])])
            .filter(([, v]) => v !== undefined),
        ),
      );
      const r = await api.post(`/master/${def.key}`, { rows: mapped });
      toast.success(`${r.data.ids.length} data diimpor`);
      clearLookupCache();
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const openBulkEdit = () => {
    const f = def.fields[0];
    setBulkField(f.name);
    setBulkValue(f.default !== undefined ? String(f.default) : '');
    setBulk('edit');
  };

  const bulkReport = (done: number, failed: { reason: string }[], verb: string) => {
    if (done) toast.success(`${done} data ${verb}`);
    if (failed.length) {
      const reasons = [...new Set(failed.map((f) => f.reason))].join(', ');
      toast.error(`${failed.length} data gagal ${verb}: ${reasons}`);
    }
  };

  const runBulk = async () => {
    setBusy(true);
    try {
      if (bulk === 'edit') {
        const r = await api.post(`/master/${def.key}/_bulk-update`, { ids: sel, field: bulkField, value: bulkValue });
        bulkReport(r.data.updated, r.data.failed, 'diubah');
      } else {
        const r = await api.post(`/master/${def.key}/_bulk-delete`, { ids: sel });
        bulkReport(r.data.deleted, r.data.failed, 'dihapus');
      }
      clearLookupCache();
      setBulk(null);
      setSel([]);
      load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const bulkF = def.fields.find((f) => f.name === bulkField);
  const selRows = (rows || []).filter((r) => sel.includes(r.id));
  const labelField = def.fields[0];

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
      <DataTable
        key={def.key}
        id={`master_${def.key}`}
        rows={rows === null ? null : shown}
        columns={columns}
        rowKey={(r) => r.id}
        searchable={false}
        exportName={def.key}
        selection={isSuper ? { selected: sel, onChange: setSel } : undefined}
        actions={
          isSuper && sel.length > 0 ? (
            <div className="flex items-center gap-1">
              <Button size="sm" variant="secondary" onClick={openBulkEdit}><PencilLine className="h-4 w-4" /> Edit massal</Button>
              <Button size="sm" variant="danger" onClick={() => setBulk('delete')}><Trash2 className="h-4 w-4" /> Hapus massal</Button>
              <button title="Batalkan pilihan" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => setSel([])}><X className="h-4 w-4" /></button>
            </div>
          ) : undefined
        }
        filters={
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
            <input className="input h-8 py-1 pl-8 text-sm" placeholder="Cari (toleran salah ketik)..." value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        }
        onRowClick={canWrite ? (r) => setEdit({ ...r }) : undefined}
      />
      <Modal open={!!edit} onClose={() => setEdit(null)} title={`${edit?.id ? 'Ubah' : 'Tambah'} ${def.title}`} size="md"
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Batal</Button><Button loading={busy} onClick={save}>Simpan</Button></>}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {def.fields.map((f) => (
            <div key={f.name} className={f.type === 'textarea' || f.type === 'pages' ? 'sm:col-span-2' : ''}>
              <label className="label">{f.label} {f.required && <span className="text-red-500">*</span>}</label>
              <FieldInput field={f} value={edit?.[f.name] != null ? String(edit[f.name]) : ''} onChange={(v) => setEdit((e) => ({ ...e, [f.name]: v }))}
                options={f.name === 'cabang_id' ? cabangOpts : undefined} />
            </div>
          ))}
        </div>
      </Modal>
      <Modal open={bulk === 'edit'} onClose={() => setBulk(null)} title={`Edit massal ${def.title}`} size="md"
        footer={<><Button variant="secondary" onClick={() => setBulk(null)}>Batal</Button><Button loading={busy} onClick={runBulk}>Terapkan ke {sel.length} data</Button></>}>
        <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">Pilih satu kolom, lalu isi nilai baru. Nilai ini akan menggantikan isi kolom tersebut pada <b>{sel.length}</b> data yang dipilih.</p>
        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="label">Kolom yang diubah</label>
            <select className="input" value={bulkField} onChange={(e) => { const f = def.fields.find((x) => x.name === e.target.value)!; setBulkField(f.name); setBulkValue(f.default !== undefined ? String(f.default) : ''); }}>
              {def.fields.map((f) => <option key={f.name} value={f.name}>{f.label}</option>)}
            </select>
          </div>
          {bulkF && (
            <div>
              <label className="label">Nilai baru {bulkF.required && <span className="text-red-500">*</span>}</label>
              <FieldInput key={bulkF.name} field={bulkF} value={bulkValue} onChange={(v) => setBulkValue(v == null ? '' : String(v))}
                options={bulkF.name === 'cabang_id' ? cabangOpts : undefined} />
              {!bulkF.required && <p className="mt-1 text-xs text-slate-500">Biarkan kosong untuk mengosongkan kolom ini.</p>}
            </div>
          )}
        </div>
      </Modal>
      <Modal open={bulk === 'delete'} onClose={() => setBulk(null)} title={`Hapus ${sel.length} data ${def.title}?`} size="md"
        footer={<><Button variant="secondary" onClick={() => setBulk(null)}>Batal</Button><Button variant="danger" loading={busy} onClick={runBulk}>Hapus {sel.length} data</Button></>}>
        <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">Data yang dihapus tidak bisa dikembalikan. Data yang masih dipakai transaksi lain akan dilewati.</p>
        <ul className="max-h-60 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2 text-sm dark:border-slate-700 dark:bg-slate-800">
          {selRows.slice(0, 100).map((r) => <li key={r.id} className="truncate py-0.5">{String(r[labelField.name] ?? r.id)}</li>)}
          {selRows.length > 100 && <li className="py-0.5 text-slate-500">dan {selRows.length - 100} data lainnya</li>}
        </ul>
      </Modal>
    </div>
  );
}
