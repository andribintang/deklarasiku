import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { formatCurrency, formatDate } from '../../lib/utils';
import { MODULE_LIST } from '../../../shared/config';
import { useAuth } from '../../context/AuthContext';
import { Filters, filterParams } from '../ModulePage';
import { Empty, PageHeader, Spinner, StatusBadge } from '../../components/ui';

/** Monitoring status proses semua dokumen (refresh otomatis tiap 30 detik) */
export default function Monitor() {
  const { user } = useAuth();
  const [f, setF] = useState<Record<string, string>>({ period: 'LAST_30', status: 'WAITING', cabang_id: 'ALL' });
  const [rows, setRows] = useState<any[] | null>(null);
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
      <div className="card overflow-x-auto">
        {!rows ? <Spinner /> : !rows.length ? <Empty /> : (
          <table className="tbl">
            <thead><tr><th>Modul</th><th>No. Dokumen</th><th>Cabang</th><th>Pengaju</th><th className="text-right">Total</th><th>Status</th><th>Aksi Terakhir</th><th>Tertahan</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r._m.key + r.id}>
                <td className="whitespace-nowrap">{r._m.shortTitle}</td>
                <td><Link className="text-brand-700 hover:underline" to={`${r._m.path}?id=${r.id}`}>{r[r._m.numberField]}</Link></td>
                <td>{r.cabang_name}</td><td>{r.nama_admin}</td>
                <td className="whitespace-nowrap text-right">{formatCurrency(r[r._m.totalField])}</td>
                <td><StatusBadge status={r.status} /></td>
                <td className="whitespace-nowrap text-xs">{formatDate(r.last_action_at, true)}</td>
                <td className={age(r.last_action_at) >= 3 && r.status.startsWith('WAITING') ? 'font-bold text-red-600' : ''}>{r.status.startsWith('WAITING') ? `${age(r.last_action_at)} hari` : '-'}</td>
              </tr>))}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}
