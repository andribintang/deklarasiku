import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Download, Plus, RefreshCw, Search } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { formatCurrency, formatDate, periodRange, PERIODS, statusLabel, today } from '../lib/utils';
import { exportExcel } from '../lib/excel';
import { isBranchRole, MODULES, STATUS_LABELS, type ModuleKey } from '../../shared/config';
import { useAuth } from '../context/AuthContext';
import { useCabangList } from '../components/DocForm';
import DocDetail from '../components/DocDetail';
import { displayValue, useLookup } from '../components/FieldInput';
import { ActionBadge, Button, PageHeader, StatusBadge, useToast } from '../components/ui';
import DataTable, { type Column } from '../components/DataTable';

export function Filters({
  value,
  onChange,
  showStatus = true,
  showSearch = true,
  extra,
}: {
  value: Record<string, string>;
  onChange: (v: Record<string, string>) => void;
  showStatus?: boolean;
  showSearch?: boolean;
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
      {showSearch && (
        <div className="relative col-span-2 md:col-span-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <input className="input pl-8" placeholder="Cari..." value={value.search || ''} onChange={(e) => set('search', e.target.value)} />
        </div>
      )}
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
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState<any[] | null>(null);
  const [filters, setFilters] = useState<Record<string, string>>({
    period: moduleKey === 'mediator' ? 'ALL' : 'THIS_MONTH',
    status: 'ALL',
    cabang_id: 'ALL',
  });
  const navigate = useNavigate();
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

  const openDetail = (id: number | null) => {
    if (id) params.set('id', String(id));
    else params.delete('id');
    setParams(params, { replace: true });
  };

  const doExport = () => {
    if (!rows?.length) return;
    exportExcel(`${mod.shortTitle.replace(/\s+/g, '_')}_${today()}`, [
      {
        name: mod.shortTitle,
        columns: [
          { key: 'cabang_name', label: 'Cabang' },
          ...mod.headerFields.filter((f) => f.type !== 'file').map((f) => ({ key: f.name, label: f.label })),
          { key: 'nama_admin', label: 'Diajukan Oleh' },
          { key: 'status', label: 'Status', get: (r: any) => statusLabel(r.status, r.status_label) },
        ],
        rows,
      },
    ]);
  };

  const columns = useMemo<Column<any>[]>(() => {
    const isNum = (t: string) => ['money', 'number', 'percent'].includes(t);
    const fieldCols: Column<any>[] = mod.headerFields
      .filter((f) => f.type !== 'file')
      .map((f, i) => ({
        key: f.name,
        header: f.label,
        hidden: !f.list,
        align: isNum(f.type) ? 'right' : undefined,
        total: f.type === 'money' ? 'money' : f.type === 'number' ? true : undefined,
        className: i === 0 ? 'whitespace-nowrap font-semibold text-brand-700' : f.type === 'date' ? 'whitespace-nowrap' : undefined,
        render: (r: any) =>
          // Field yang diisi setelah disetujui (mis. No. Good Received): tandai yang masih kosong pada pengajuan Selesai
          f.postApproval && !r[f.name] && r.status === 'FINISH' ? (
            <span className="whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">Belum diisi</span>
          ) : (
            <Cell f={f} v={r[f.name]} />
          ),
      }));
    return [
      ...fieldCols,
      { key: 'cabang_name', header: 'Cabang', className: 'whitespace-nowrap' },
      { key: 'nama_admin', header: 'Pengaju', className: 'whitespace-nowrap' },
      {
        key: 'status',
        header: 'Status',
        value: (r: any) => statusLabel(r.status, r.status_label),
        render: (r: any) => (
          <div className="flex flex-col items-start gap-1">
            <StatusBadge status={r.status} label={r.status_label} />
            {r.action_required && <ActionBadge />}
          </div>
        ),
      },
      { key: '__created', header: 'Dibuat', hidden: true, value: (r: any) => r.created_at, render: (r: any) => <span className="whitespace-nowrap text-xs text-slate-500">{formatDate(r.created_at, true)}</span> },
    ];
  }, [mod]);

  const total = rows?.reduce((s, r) => s + Number(r[mod.totalField] || 0), 0) || 0;

  return (
    <div>
      <PageHeader
        title={mod.title}
        subtitle={rows ? `${rows.length} dokumen • Total ${formatCurrency(total)}` : undefined}
        actions={
          <>
            <Button variant="secondary" onClick={load}><RefreshCw className="h-4 w-4" /></Button>
            <Button variant="secondary" onClick={doExport}><Download className="h-4 w-4" /> Excel Lengkap</Button>
            {(!mod.createRoles || (user && mod.createRoles.includes(user.role))) && (
              <Button onClick={() => navigate(`${mod.path}/new`)}>
                <Plus className="h-4 w-4" /> Buat Pengajuan
              </Button>
            )}
          </>
        }
      />
      <Filters value={filters} onChange={setFilters} />
      <DataTable
        key={moduleKey}
        id={`mod_${moduleKey}`}
        rows={rows}
        columns={columns}
        rowKey={(r) => r.id}
        onRowClick={(r) => openDetail(r.id)}
        rowClassName={(r) => (r.action_required ? 'shadow-[inset_3px_0_0_0_#f59e0b]' : undefined)}
        exportName={mod.shortTitle.replace(/\s+/g, '_')}
        searchable={false}
        emptyText="Belum ada pengajuan pada periode ini"
        defaultSort={{ key: '__created', dir: 'desc' }}
      />
      <DocDetail
        mod={mod}
        id={detailId}
        onClose={() => openDetail(null)}
        onEdit={(id) => navigate(`${mod.path}/${id}/edit`)}
        onChanged={load}
      />
    </div>
  );
}
