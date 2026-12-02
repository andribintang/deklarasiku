import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { cn, formatCurrency, formatDate, statusLabel } from '../../lib/utils';
import { MODULE_LIST } from '../../../shared/config';
import { useAuth } from '../../context/AuthContext';
import { Filters, filterParams } from '../ModulePage';
import { PageHeader, StatusBadge } from '../../components/ui';
import DataTable from '../../components/DataTable';

/** Monitoring status proses semua dokumen (refresh otomatis tiap 30 detik) */
export default function Monitor() {
  const { user } = useAuth();
  const [f, setF] = useState<Record<string, string>>({ period: 'LAST_30', status: 'WAITING', cabang_id: 'ALL' });
  const [rows, setRows] = useState<any[] | null>(null);
  const navigate = useNavigate();
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const mods = MODULE_LIST.filter((m) => !m.deniedRoles?.includes(user!.role));
      const res = await Promise.all(mods.map((m) => api.get(`/tx/${m.key}`, { params: filterParams(f) }).then((r) => r.data.map((x: any) => ({ ...x, _m: m })))));
      if (alive) setRows(res.flat().sort((a, b) => String(a.last_action_at || '').localeCompare(String(b.last_action_at || ''))));
    };
    load();
    const t = setInterval(load, 30000);
    return () => { alive = false; clearInterval(t); };
  }, [f, user]);
  const age = (d?: string) => (d ? Math.floor((Date.now() - new Date(d.replace(' ', 'T')).getTime()) / 86400000) : 0);
  return (
    <div>
      <PageHeader title="Monitoring Dokumen" subtitle="Diurutkan dari yang paling lama tertahan" />
      <Filters value={f} onChange={setF} />
      <DataTable
        id="monitor"
        rows={rows}
        rowKey={(r) => r._m.key + r.id}
        exportName="Monitoring_Dokumen"
        onRowClick={(r) => navigate(`${r._m.path}?id=${r.id}`)}
        defaultSort={{ key: 'age', dir: 'desc' }}
        columns={[
          { key: 'modul', header: 'Modul', value: (r) => r._m.shortTitle, render: (r) => <span className="whitespace-nowrap rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium dark:bg-slate-800">{r._m.shortTitle}</span> },
          { key: 'no', header: 'No. Dokumen', value: (r) => r[r._m.numberField], className: 'whitespace-nowrap font-semibold text-brand-700' },
          { key: 'cabang_name', header: 'Cabang', className: 'whitespace-nowrap' },
          { key: 'nama_admin', header: 'Pengaju', className: 'whitespace-nowrap' },
          { key: 'total', header: 'Total', align: 'right', total: 'money', value: (r) => Number(r[r._m.totalField] || 0), render: (r) => formatCurrency(r[r._m.totalField]) },
          { key: 'status', header: 'Status', value: (r) => statusLabel(r.status, r.status_label), render: (r) => <StatusBadge status={r.status} label={r.status_label} /> },
          { key: 'last_action_at', header: 'Aksi Terakhir', render: (r) => <span className="whitespace-nowrap text-xs">{formatDate(r.last_action_at, true)}</span> },
          {
            key: 'age',
            header: 'Tertahan',
            align: 'right',
            value: (r) => (r.status.startsWith('WAITING') ? age(r.last_action_at) : -1),
            render: (r) => {
              if (!r.status.startsWith('WAITING')) return <span className="text-slate-400">-</span>;
              const d = age(r.last_action_at);
              return <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', d >= 3 ? 'bg-red-100 text-red-700' : d >= 1 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800')}>{d} hari</span>;
            },
          },
        ]}
      />
    </div>
  );
}
