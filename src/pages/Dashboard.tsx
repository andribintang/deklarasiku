import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../lib/api';
import { formatCurrency, periodRange } from '../lib/utils';
import { MODULE_LIST, ROLE_LABELS } from '../../shared/config';
import { useAuth } from '../context/AuthContext';
import { PageHeader, Spinner } from '../components/ui';

const COLORS: Record<string, string> = {
  workshop: '#b91c1c',
  third_party: '#f59e0b',
  sparepart: '#2563eb',
  mediator: '#059669',
  service_activity: '#7c3aed',
  cancel_invoice: '#64748b',
};

export default function Dashboard() {
  const { user } = useAuth();
  const [period, setPeriod] = useState('THIS_MONTH');
  const [data, setData] = useState<any>(null);
  const [badges, setBadges] = useState<any>({ modules: {} });
  useEffect(() => {
    setData(null);
    api.get('/reports/dashboard', { params: periodRange(period) }).then((r) => setData(r.data));
    api.get('/tx/_badges').then((r) => setBadges(r.data));
  }, [period]);

  const sum = (rows: any[] = [], pred: (s: string) => boolean) => rows.filter((r) => pred(r.status)).reduce((a, r) => a + Number(r.n), 0);
  const amt = (rows: any[] = [], pred: (s: string) => boolean) => rows.filter((r) => pred(r.status)).reduce((a, r) => a + Number(r.total), 0);

  return (
    <div>
      <PageHeader
        title={`Selamat datang, ${user?.display_name}`}
        subtitle={ROLE_LABELS[user!.role]}
        actions={
          <select className="input w-44" value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="THIS_MONTH">Bulan Ini</option>
            <option value="LAST_MONTH">Bulan Lalu</option>
            <option value="THIS_YEAR">Tahun Ini</option>
            <option value="ALL">Semua Waktu</option>
          </select>
        }
      />
      {badges.total > 0 && (
        <Link to="/approval-center" className="mb-4 flex items-center justify-between rounded-xl bg-amber-400 p-4 font-semibold text-slate-900">
          <span>Ada {badges.total} dokumen menunggu persetujuan Anda</span>
          <span>Buka Approval Center →</span>
        </Link>
      )}
      {!data ? (
        <Spinner />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {MODULE_LIST.filter((m) => data.modules[m.key]).map((m) => {
              const rows = data.modules[m.key];
              return (
                <Link key={m.key} to={m.path} className="card p-4 transition hover:shadow-md">
                  <div className="mb-2 flex items-center justify-between">
                    <div className="font-semibold" style={{ color: COLORS[m.key] }}>{m.title}</div>
                    {!!badges.modules[m.key] && <span className="rounded-full bg-amber-400 px-2 text-xs font-bold">{badges.modules[m.key]} perlu tindakan</span>}
                  </div>
                  <div className="text-2xl font-bold">{formatCurrency(amt(rows, (s) => s === 'FINISH'))}</div>
                  <div className="text-xs text-slate-500">total disetujui</div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded bg-amber-50 p-1.5 dark:bg-amber-900/20"><b className="block text-base">{sum(rows, (s) => s.startsWith('WAITING'))}</b>Proses</div>
                    <div className="rounded bg-emerald-50 p-1.5 dark:bg-emerald-900/20"><b className="block text-base">{sum(rows, (s) => s === 'FINISH')}</b>Selesai</div>
                    <div className="rounded bg-red-50 p-1.5 dark:bg-red-900/20"><b className="block text-base">{sum(rows, (s) => s === 'REJECTED')}</b>Ditolak</div>
                  </div>
                </Link>
              );
            })}
          </div>
          <div className="card mt-4 p-4">
            <h3 className="mb-3 font-semibold">Tren Nominal Disetujui (6 bulan)</h3>
            <div className="h-72">
              <ResponsiveContainer>
                <BarChart data={data.trend}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="ym" fontSize={12} />
                  <YAxis fontSize={11} tickFormatter={(v) => (v >= 1e6 ? `${v / 1e6}jt` : v)} />
                  <Tooltip formatter={(v: any) => formatCurrency(v)} />
                  <Legend />
                  {MODULE_LIST.filter((m) => data.modules[m.key]).map((m) => (
                    <Bar key={m.key} dataKey={m.key} name={m.shortTitle} stackId="a" fill={COLORS[m.key]} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
