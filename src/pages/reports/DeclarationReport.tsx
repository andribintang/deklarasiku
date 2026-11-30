import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { api } from '../../lib/api';
import { cn, formatCurrency, formatDate, statusLabel } from '../../lib/utils';
import { exportExcel } from '../../lib/excel';
import { MODULES, type ModuleKey } from '../../../shared/config';
import { Filters, filterParams } from '../ModulePage';
import { Button, Empty, PageHeader, Spinner, StatusBadge } from '../../components/ui';

/** Report Deklarasi (Bengkel & Pihak Ke-3) atau Report Cancel Invoice */
export default function DeclarationReport({ kind }: { kind: 'expense' | 'cancel' }) {
  const tabs: ModuleKey[] = kind === 'expense' ? ['workshop', 'third_party'] : ['cancel_invoice'];
  const [tab, setTab] = useState<ModuleKey>(tabs[0]);
  const [f, setF] = useState<Record<string, string>>({ period: 'THIS_MONTH', status: 'ALL', cabang_id: 'ALL' });
  const [rows, setRows] = useState<any[] | null>(null);
  const [pengganti, setPengganti] = useState('ALL');
  const m = MODULES[tab];
  useEffect(() => {
    setRows(null);
    const t = setTimeout(() => api.get(`/tx/${tab}`, { params: filterParams(f) }).then((r) => setRows(r.data.filter((x: any) => x.status !== 'DRAFT'))), 300);
    return () => clearTimeout(t);
  }, [tab, f]);
  const shown = (rows || []).filter((r) => kind !== 'cancel' || pengganti === 'ALL' || (pengganti === 'EMPTY' ? r.status === 'FINISH' && !r.no_invoice_pengganti : !!r.no_invoice_pengganti));
  const fields = m.headerFields.filter((x) => x.type !== 'file' && x.type !== 'textarea' && x.type !== 'lookup' || x.list);
  const cols = [{ key: 'cabang_name', label: 'Cabang' }, ...fields.map((x) => ({ key: x.name, label: x.label })), { key: 'nama_admin', label: 'Pengaju' },
    { key: 'status', label: 'Status', get: (r: any) => statusLabel(r.status) }, { key: 'finished_at', label: 'Tgl Selesai' }, { key: 'print_status', label: 'Cetak' }];
  return (
    <div>
      <PageHeader title={kind === 'expense' ? 'Report Deklarasi' : 'Report Cancel Invoice'}
        subtitle={rows ? `${shown.length} dokumen • ${formatCurrency(shown.reduce((s, r) => s + Number(r[m.totalField] || 0), 0))}` : ''}
        actions={<Button variant="secondary" onClick={() => exportExcel(`Report_${m.shortTitle.replace(/\s/g, '_')}`, [{ name: m.shortTitle, columns: cols, rows: shown }])}><Download className="h-4 w-4" /> Excel</Button>} />
      {tabs.length > 1 && (
        <div className="mb-3 flex gap-1">{tabs.map((t) => <button key={t} onClick={() => setTab(t)} className={cn('rounded-lg px-3 py-2 text-sm font-medium', tab === t ? 'bg-brand-700 text-white' : 'bg-white dark:bg-slate-900')}>{MODULES[t].title}</button>)}</div>
      )}
      <Filters value={f} onChange={setF} extra={kind === 'cancel' && (
        <select className="input" value={pengganti} onChange={(e) => setPengganti(e.target.value)}>
          <option value="ALL">Semua Invoice Pengganti</option><option value="EMPTY">Belum Diisi</option><option value="FILLED">Sudah Diisi</option>
        </select>)} />
      <div className="card overflow-x-auto">
        {!rows ? <Spinner /> : !shown.length ? <Empty /> : (
          <table className="tbl text-xs">
            <thead><tr><th>Cabang</th>{fields.map((x) => <th key={x.name}>{x.label}</th>)}<th>Pengaju</th><th>Status</th><th>Selesai</th></tr></thead>
            <tbody>{shown.map((r) => (
              <tr key={r.id} className="cursor-pointer" onClick={() => window.open(`${m.path}?id=${r.id}`, '_self')}>
                <td className="whitespace-nowrap">{r.cabang_name}</td>
                {fields.map((x) => <td key={x.name} className={x.type === 'money' ? 'whitespace-nowrap text-right' : 'whitespace-nowrap'}>{x.type === 'money' ? formatCurrency(r[x.name]) : x.type === 'date' ? formatDate(r[x.name]) : r[x.name] ?? '-'}</td>)}
                <td className="whitespace-nowrap">{r.nama_admin}</td><td><StatusBadge status={r.status} /></td><td className="whitespace-nowrap">{formatDate(r.finished_at)}</td>
              </tr>))}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}
