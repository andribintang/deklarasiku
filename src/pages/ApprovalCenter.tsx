import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { cn, formatCurrency, formatDate, statusLabel } from '../lib/utils';
import { MODULE_LIST, MODULES, type ModuleKey } from '../../shared/config';
import { useAuth } from '../context/AuthContext';
import DocDetail from '../components/DocDetail';
import { PageHeader, StatusBadge } from '../components/ui';
import DataTable from '../components/DataTable';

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
      <DataTable
        key={tab}
        id={`approval_${tab}`}
        rows={data ? rows : null}
        columns={[
          { key: 'no', header: 'No. Dokumen', value: (r) => r[mod.numberField], className: 'whitespace-nowrap font-semibold text-brand-700' },
          { key: 'tgl', header: 'Tanggal', value: (r) => r[mod.dateField], render: (r) => <span className="whitespace-nowrap">{formatDate(r[mod.dateField])}</span> },
          { key: 'cabang_name', header: 'Cabang', className: 'whitespace-nowrap' },
          { key: 'nama_admin', header: 'Pengaju', className: 'whitespace-nowrap' },
          { key: 'total', header: 'Total', align: 'right', total: 'money', value: (r) => Number(r[mod.totalField] || 0), render: (r) => formatCurrency(r[mod.totalField]) },
          { key: 'status', header: 'Status', value: (r) => statusLabel(r.status), render: (r) => <StatusBadge status={r.status} /> },
          {
            key: 'submitted_at',
            header: 'Menunggu',
            render: (r) => {
              const d = r.submitted_at ? Math.floor((Date.now() - new Date(String(r.submitted_at).replace(' ', 'T')).getTime()) / 86400000) : 0;
              return (
                <div className="whitespace-nowrap text-xs">
                  <div className={cn('font-semibold', d >= 3 ? 'text-red-600' : d >= 1 ? 'text-amber-600' : 'text-emerald-600')}>{d === 0 ? 'Hari ini' : `${d} hari`}</div>
                  <div className="text-slate-500">{formatDate(r.submitted_at, true)}</div>
                </div>
              );
            },
          },
        ]}
        rowKey={(r) => r.id}
        onRowClick={(r) => setOpen(r.id)}
        exportName={`Approval_${mod.shortTitle.replace(/\s+/g, '_')}`}
        defaultSort={{ key: 'submitted_at', dir: 'asc' }}
        emptyText="Tidak ada dokumen yang menunggu persetujuan Anda 🎉"
        title={mod.title}
        subtitle="Klik baris untuk memeriksa dan memutuskan"
      />
      <DocDetail mod={mod} id={open} onClose={() => setOpen(null)} onEdit={() => {}} onChanged={load} />
    </div>
  );
}
