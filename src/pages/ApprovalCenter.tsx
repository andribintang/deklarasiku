import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { cn, formatCurrency, formatDate } from '../lib/utils';
import { MODULE_LIST, MODULES, type ModuleKey } from '../../shared/config';
import { useAuth } from '../context/AuthContext';
import DocDetail from '../components/DocDetail';
import { Empty, PageHeader, Spinner, StatusBadge } from '../components/ui';

/** Pusat Persetujuan Terpadu: semua dokumen yang menunggu tindakan user, per modul. */
export default function ApprovalCenter({ only }: { only?: ModuleKey }) {
  const { user } = useAuth();
  const [data, setData] = useState<Record<string, any[]> | null>(null);
  const [params, setParams] = useSearchParams();
  const mods = MODULE_LIST.filter((m) => (!only || m.key === only) && !m.deniedRoles?.includes(user!.role));
  const [tab, setTab] = useState<ModuleKey>((params.get('tab') as ModuleKey) || only || mods[0].key);
  const [open, setOpen] = useState<number | null>(null);

  const load = useCallback(() => {
    api.get('/tx/_approval-center').then((r) => {
      setData(r.data);
    });
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    if (!params.get('tab') && data && !only) {
      const first = mods.find((m) => data[m.key]?.length);
      if (first) setTab(first.key);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const mod = MODULES[tab];
  const rows = data?.[tab] || [];
  return (
    <div>
      <PageHeader title={only ? 'Approval Cancel Invoice' : 'Approval Center'} subtitle="Setiap pengajuan diperiksa dan diputuskan satu per satu demi akuntabilitas." />
      {!only && (
        <div className="mb-4 flex gap-1 overflow-x-auto">
          {mods.map((m) => (
            <button
              key={m.key}
              onClick={() => { setTab(m.key); params.set('tab', m.key); setParams(params, { replace: true }); }}
              className={cn('flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium', tab === m.key ? 'bg-brand-700 text-white' : 'bg-white text-slate-600 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300')}
            >
              {m.shortTitle}
              {!!data?.[m.key]?.length && <span className="rounded-full bg-amber-400 px-1.5 text-[11px] font-bold text-slate-900">{data[m.key].length}</span>}
            </button>
          ))}
        </div>
      )}
      <div className="card overflow-x-auto">
        {!data ? (
          <Spinner />
        ) : rows.length === 0 ? (
          <Empty text="Tidak ada dokumen yang menunggu persetujuan Anda 🎉" />
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>No. Dokumen</th>
                <th>Tanggal</th>
                <th>Cabang</th>
                <th>Pengaju</th>
                <th className="text-right">Total</th>
                <th>Status</th>
                <th>Diajukan</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="cursor-pointer" onClick={() => setOpen(r.id)}>
                  <td className="font-medium text-brand-700">{r[mod.numberField]}</td>
                  <td>{formatDate(r[mod.dateField])}</td>
                  <td>{r.cabang_name}</td>
                  <td>{r.nama_admin}</td>
                  <td className="whitespace-nowrap text-right">{formatCurrency(r[mod.totalField])}</td>
                  <td><StatusBadge status={r.status} /></td>
                  <td className="whitespace-nowrap text-xs text-slate-500">{formatDate(r.submitted_at, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <DocDetail mod={mod} id={open} onClose={() => setOpen(null)} onEdit={() => {}} onChanged={load} />
    </div>
  );
}
