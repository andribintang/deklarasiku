import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { api } from '../../lib/api';
import { cn, formatCurrency, formatDate, statusLabel } from '../../lib/utils';
import { exportExcel } from '../../lib/excel';
import { MODULES, type ModuleKey } from '../../../shared/config';
import { Filters, filterParams } from '../ModulePage';
import { Button, PageHeader, StatusBadge } from '../../components/ui';
import DataTable, { type Column } from '../../components/DataTable';
import { useNavigate } from 'react-router-dom';
import { countsInTotal } from '../../../shared/reports';
import { totalText } from './totals';

/** Report Deklarasi (Bengkel & Pihak Ke-3) atau Report Cancel Invoice */
export default function DeclarationReport({ kind }: { kind: 'expense' | 'cancel' }) {
  const tabs: ModuleKey[] = kind === 'expense' ? ['workshop', 'third_party'] : ['cancel_invoice'];
  const [tab, setTab] = useState<ModuleKey>(tabs[0]);
  const [f, setF] = useState<Record<string, string>>({ period: 'THIS_MONTH', status: 'ALL', cabang_id: 'ALL' });
  const [rows, setRows] = useState<any[] | null>(null);
  const [pengganti, setPengganti] = useState('ALL');
  const m = MODULES[tab];
  const navigate = useNavigate();
  useEffect(() => {
    setRows(null);
    const t = setTimeout(() => api.get(`/tx/${tab}`, { params: filterParams(f) }).then((r) => setRows(r.data.filter((x: any) => x.status !== 'DRAFT'))), 300);
    return () => clearTimeout(t);
  }, [tab, f]);
  const shown = (rows || []).filter((r) => kind !== 'cancel' || pengganti === 'ALL' || (pengganti === 'EMPTY' ? r.status === 'FINISH' && !r.no_invoice_pengganti : !!r.no_invoice_pengganti));
  const fields = m.headerFields.filter((x) => x.type !== 'file' && x.type !== 'textarea' && x.type !== 'lookup' || x.list);
  const cols = [{ key: 'cabang_name', label: 'Cabang' }, ...fields.map((x) => ({ key: x.name, label: x.label })), { key: 'nama_admin', label: 'Pengaju' },
    { key: 'status', label: 'Status', get: (r: any) => statusLabel(r.status, r.status_label) }, { key: 'finished_at', label: 'Tgl Selesai' }, { key: 'print_status', label: 'Cetak' }];
  return (
    <div>
      <PageHeader title={kind === 'expense' ? 'Report Deklarasi' : 'Report Cancel Invoice'}
        subtitle={rows ? `${shown.length} dokumen • ${totalText(shown, m.totalField, f.status)}` : ''}
        actions={<Button variant="secondary" onClick={() => exportExcel(`Report_${m.shortTitle.replace(/\s/g, '_')}`, [{ name: m.shortTitle, columns: cols, rows: shown }])}><Download className="h-4 w-4" /> Excel Lengkap</Button>} />
      {tabs.length > 1 && (
        <div className="mb-3 flex gap-1">{tabs.map((t) => <button key={t} onClick={() => setTab(t)} className={cn('rounded-lg px-3 py-2 text-sm font-medium', tab === t ? 'bg-brand-700 text-white' : 'bg-white dark:bg-slate-900')}>{MODULES[t].title}</button>)}</div>
      )}
      <Filters value={f} onChange={setF} extra={kind === 'cancel' && (
        <select className="input" value={pengganti} onChange={(e) => setPengganti(e.target.value)}>
          <option value="ALL">Semua Invoice Pengganti</option><option value="EMPTY">Belum Diisi</option><option value="FILLED">Sudah Diisi</option>
        </select>)} />
      <DataTable
        key={tab}
        id={`report_${tab}`}
        rows={rows === null ? null : shown}
        rowKey={(r) => r.id}
        totalFilter={(r) => countsInTotal(r, f.status)}
        totalLabel={f.status === 'ALL' ? 'Total Selesai' : 'Total'}
        exportName={`Report_${m.shortTitle.replace(/\s/g, '_')}`}
        onRowClick={(r) => navigate(`${m.path}?id=${r.id}`)}
        columns={[
          { key: 'cabang_name', header: 'Cabang', className: 'whitespace-nowrap font-medium' },
          ...fields.map((x): Column<any> => ({
            key: x.name,
            header: x.label,
            align: x.type === 'money' || x.type === 'number' ? 'right' : undefined,
            total: x.type === 'money' ? 'money' : undefined,
            className: 'whitespace-nowrap',
            render: (r) => (x.type === 'money' ? formatCurrency(r[x.name]) : x.type === 'date' ? formatDate(r[x.name]) : r[x.name] ?? '-'),
          })),
          { key: 'nama_admin', header: 'Pengaju', className: 'whitespace-nowrap' },
          { key: 'status', header: 'Status', value: (r) => statusLabel(r.status, r.status_label), render: (r) => <StatusBadge status={r.status} label={r.status_label} /> },
          { key: 'finished_at', header: 'Selesai', render: (r) => <span className="whitespace-nowrap">{formatDate(r.finished_at)}</span> },
          { key: 'print_status', header: 'Cetak', hidden: true },
        ]}
      />
    </div>
  );
}
