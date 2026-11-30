import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Plus, RefreshCw, Search } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { formatCurrency, periodRange, PERIODS, statusLabel } from '../lib/utils';
import { exportExcel } from '../lib/excel';
import { isBranchRole, MODULES, STATUS_LABELS, type ModuleKey } from '../../shared/config';
import { useAuth } from '../context/AuthContext';
import DocForm, { useCabangList } from '../components/DocForm';
import DocDetail from '../components/DocDetail';
import { displayValue, useLookup } from '../components/FieldInput';
import { ActionBadge, Button, Empty, PageHeader, Spinner, StatusBadge, useToast } from '../components/ui';

export function Filters({
  value,
  onChange,
  showStatus = true,
  extra,
}: {
  value: Record<string, string>;
  onChange: (v: Record<string, string>) => void;
  showStatus?: boolean;
  extra?: React.ReactNode;
}) {
  const { user } = useAuth();
  const cabang = useCabangList();
  const set = (k: string, v: string) => onChange({ ...value, [k]: v });
  return (
    <div className="card mb-4 grid grid-cols-2 gap-2 p-3 md:grid-cols-3 lg:grid-cols-6">
      <select className="input" value={value.period} onChange={(e) => set('period', e.target.value)}>
        {PERIODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      {value.period === 'CUSTOM' && (
        <>
          <input type="date" className="input" value={value.from || ''} onChange={(e) => set('from', e.target.value)} />
          <input type="date" className="input" value={value.to || ''} onChange={(e) => set('to', e.target.value)} />
        </>
      )}
      {showStatus && (
        <select className="input" value={value.status} onChange={(e) => set('status', e.target.value)}>
          <option value="ALL">Semua Status</option>
          <option value="WAITING">Dalam Proses</option>
          {Object.entries(STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      )}
      {(!user || !isBranchRole(user.role) || user.cabang_ids.length > 1) && (
        <select className="input" value={value.cabang_id} onChange={(e) => set('cabang_id', e.target.value)}>
          <option value="ALL">Semua Cabang</option>
          {cabang.filter((c) => !user || !isBranchRole(user.role) || user.cabang_ids.includes(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      )}
      <div className="relative col-span-2 md:col-span-1">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
        <input className="input pl-8" placeholder="Cari..." value={value.search || ''} onChange={(e) => set('search', e.target.value)} />
      </div>
      {extra}
    </div>
  );
}

export function filterParams(f: Record<string, string>) {
  const r = f.period === 'CUSTOM' ? { from: f.from, to: f.to } : periodRange(f.period);
  return { ...r, status: f.status, cabang_id: f.cabang_id, search: f.search || undefined };
}

function Cell({ f, v }: { f: any; v: any }) {
  const rows = useLookup(f.type === 'lookup' && !['vendors', 'mediators'].includes(f.lookup) ? f.lookup : undefined);
  return <>{displayValue(f, v, rows)}</>;
}

export default function ModulePage({ moduleKey }: { moduleKey: ModuleKey }) {
  const mod = MODULES[moduleKey];
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState<any[] | null>(null);
  const [filters, setFilters] = useState<Record<string, string>>({
    period: moduleKey === 'mediator' ? 'ALL' : 'THIS_MONTH',
    status: 'ALL',
    cabang_id: 'ALL',
  });
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const detailId = params.get('id') ? Number(params.get('id')) : null;

  const load = useCallback(() => {
    api
      .get(`/tx/${moduleKey}`, { params: filterParams(filters) })
      .then((r) => setRows(r.data))
      .catch((e) => {
        toast.error(errMsg(e));
        setRows([]);
      });
  }, [moduleKey, filters, toast]);

  useEffect(() => {
    const t = setTimeout(load, filters.search ? 350 : 0);
    return () => clearTimeout(t);
  }, [load, filters.search]);

  useEffect(() => {
    setRows(null);
  }, [moduleKey]);

  const listFields = useMemo(() => mod.headerFields.filter((f) => f.list), [mod]);
  const openDetail = (id: number | null) => {
    if (id) params.set('id', String(id));
    else params.delete('id');
    setParams(params, { replace: true });
  };

  const doExport = () => {
    if (!rows?.length) return;
    exportExcel(`${mod.shortTitle.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}`, [
      {
        name: mod.shortTitle,
        columns: [
          { key: 'cabang_name', label: 'Cabang' },
          ...mod.headerFields.filter((f) => f.type !== 'file').map((f) => ({ key: f.name, label: f.label })),
          { key: 'nama_admin', label: 'Diajukan Oleh' },
          { key: 'status', label: 'Status', get: (r: any) => statusLabel(r.status) },
        ],
        rows,
      },
    ]);
  };

  const total = rows?.reduce((s, r) => s + Number(r[mod.totalField] || 0), 0) || 0;

  return (
    <div>
      <PageHeader
        title={mod.title}
        subtitle={rows ? `${rows.length} dokumen • Total ${formatCurrency(total)}` : undefined}
        actions={
          <>
            <Button variant="secondary" onClick={load}><RefreshCw className="h-4 w-4" /></Button>
            <Button variant="secondary" onClick={doExport}><Download className="h-4 w-4" /> Excel</Button>
            <Button onClick={() => { setEditId(null); setFormOpen(true); }}>
              <Plus className="h-4 w-4" /> Buat Pengajuan
            </Button>
          </>
        }
      />
      <Filters value={filters} onChange={setFilters} />
      <div className="card overflow-x-auto">
        {!rows ? (
          <Spinner />
        ) : rows.length === 0 ? (
          <Empty />
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                {listFields.map((f) => <th key={f.name}>{f.label}</th>)}
                <th>Cabang</th>
                <th>Pengaju</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="cursor-pointer" onClick={() => openDetail(r.id)}>
                  {listFields.map((f, i) => (
                    <td key={f.name} className={['money', 'number', 'percent'].includes(f.type) ? 'whitespace-nowrap text-right' : i === 0 ? 'whitespace-nowrap font-medium text-brand-700' : ''}>
                      <Cell f={f} v={r[f.name]} />
                    </td>
                  ))}
                  <td className="whitespace-nowrap">{r.cabang_name}</td>
                  <td className="whitespace-nowrap">{r.nama_admin}</td>
                  <td>
                    <div className="flex flex-col items-start gap-1">
                      <StatusBadge status={r.status} />
                      {r.action_required && <ActionBadge />}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <DocForm
        mod={mod}
        open={formOpen}
        editId={editId}
        onClose={() => setFormOpen(false)}
        onSaved={(id) => {
          setFormOpen(false);
          load();
          openDetail(id);
        }}
      />
      <DocDetail
        mod={mod}
        id={formOpen ? null : detailId}
        onClose={() => openDetail(null)}
        onEdit={(id) => { setEditId(id); setFormOpen(true); }}
        onChanged={load}
      />
    </div>
  );
}
