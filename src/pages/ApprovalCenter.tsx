import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { cn, formatCurrency, formatDate, statusLabel } from '../lib/utils';
import { approveAsLabels, isBranchRole, MODULE_LIST, MODULES, PARALLEL_STATUS, type ModuleKey } from '../../shared/config';
import { useAuth } from '../context/AuthContext';
import DocDetail from '../components/DocDetail';
import { Button, confetti, Modal, PageHeader, StatusBadge, useToast } from '../components/ui';
import { refreshBadges } from '../components/Shell';
import DataTable, { type Column } from '../components/DataTable';

type Quick = { row: any; action: 'approve' | 'reject' };

/** Pusat Persetujuan Terpadu: semua dokumen yang menunggu tindakan user, per modul. */
export default function ApprovalCenter({ only }: { only?: ModuleKey }) {
  const { user } = useAuth();
  const [data, setData] = useState<Record<string, any[]> | null>(null);
  const [params, setParams] = useSearchParams();
  const mods = MODULE_LIST.filter((m) => (!only || m.key === only) && !m.deniedRoles?.includes(user!.role));
  const [tab, setTab] = useState<ModuleKey>((params.get('tab') as ModuleKey) || only || mods[0].key);
  const [open, setOpen] = useState<number | null>(null);
  const navigate = useNavigate();
  const toast = useToast();
  // Quick approve / tolak di baris tabel: khusus user kantor pusat (role non-cabang)
  const quickAllowed = !!user && !isBranchRole(user.role);
  const [quick, setQuick] = useState<Quick | null>(null);
  const [quickNote, setQuickNote] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);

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
  /** Quick action hanya untuk tahap paralel (setelah Kabeng); tahap Kabeng butuh verifikasi item di detail. */
  // Label sesuai role yang login (tahap paralel hanya menampilkan bagian role user, bukan gabungan semua role)
  const quickSteps = (r: any) => (quickAllowed && r.status === PARALLEL_STATUS ? approveAsLabels(mod, r, user!) : []);
  const openQuick = (row: any, action: Quick['action']) => {
    setQuickNote('');
    setQuick({ row, action });
  };
  const runQuick = async () => {
    if (!quick) return;
    const note = quickNote.trim();
    if (quick.action === 'reject' && !note) return toast.error('Alasan penolakan wajib diisi');
    setQuickBusy(true);
    try {
      const r = await api.post(`/tx/${mod.key}/${quick.row.id}/${quick.action}`, { notes: note || undefined });
      const no = quick.row[mod.numberField];
      if (quick.action === 'approve') {
        confetti();
        toast.success(r.data.waiting?.length ? `${no} disetujui. Menunggu: ${r.data.waiting.join(', ')}` : `${no} disetujui`);
      } else toast.success(`${no} ditolak`);
      setQuick(null);
      // Hapus baris langsung agar terasa cepat, lalu sinkronkan dengan server
      setData((d) => (d ? { ...d, [mod.key]: (d[mod.key] || []).filter((x) => x.id !== quick.row.id) } : d));
      refreshBadges();
      load();
    } catch (e) {
      toast.error(errMsg(e));
      load();
    } finally {
      setQuickBusy(false);
    }
  };
  const quickColumn: Column<any> = {
    key: '_quick',
    header: 'Aksi Cepat',
    align: 'center',
    sortable: false,
    noExport: true,
    render: (r) => {
      const steps = quickSteps(r);
      if (!steps.length) return <span className="text-xs text-slate-400">Buka detail</span>;
      return (
        <div className="flex items-center justify-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => openQuick(r, 'approve')}
            title={`Setujui sebagai ${steps.join(' & ')}`}
            aria-label={`Setujui ${r[mod.numberField]}`}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700"
          >
            <Check className="h-3.5 w-3.5" /> Setujui
          </button>
          <button
            type="button"
            onClick={() => openQuick(r, 'reject')}
            title="Tolak (wajib isi alasan)"
            aria-label={`Tolak ${r[mod.numberField]}`}
            className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:hover:bg-red-950/40"
          >
            <X className="h-3.5 w-3.5" /> Tolak
          </button>
        </div>
      );
    },
  };
  const qSteps = quick ? quickSteps(quick.row) : [];
  return (
    <div>
      <PageHeader
        title={only ? 'Approval Cancel Invoice' : 'Approval Center'}
        subtitle={
          quickAllowed
            ? 'Setujui atau tolak langsung dari baris tabel, atau klik baris untuk memeriksa detail.'
            : 'Setiap pengajuan diperiksa dan diputuskan satu per satu demi akuntabilitas.'
        }
      />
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
          { key: 'status', header: 'Status', value: (r) => statusLabel(r.status, r.status_label), render: (r) => <StatusBadge status={r.status} label={r.status_label} /> },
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
          ...(quickAllowed ? [quickColumn] : []),
        ]}
        rowKey={(r) => r.id}
        onRowClick={(r) => setOpen(r.id)}
        exportName={`Approval_${mod.shortTitle.replace(/\s+/g, '_')}`}
        defaultSort={{ key: 'submitted_at', dir: 'asc' }}
        emptyText="Tidak ada dokumen yang menunggu persetujuan Anda 🎉"
        title={mod.title}
        subtitle={quickAllowed ? 'Aksi cepat di kolom kanan, atau klik baris untuk detail' : 'Klik baris untuk memeriksa dan memutuskan'}
      />
      <DocDetail mod={mod} id={open} onClose={() => setOpen(null)} onEdit={(id) => navigate(`${mod.path}/${id}/edit`)} onChanged={load} />
      <Modal
        open={!!quick}
        onClose={() => !quickBusy && setQuick(null)}
        size="sm"
        title={quick?.action === 'approve' ? 'Setujui Pengajuan' : 'Tolak Pengajuan'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setQuick(null)} disabled={quickBusy}>
              Batal
            </Button>
            <Button variant="secondary" onClick={() => { const id = quick!.row.id; setQuick(null); setOpen(id); }} disabled={quickBusy}>
              Lihat Detail
            </Button>
            {quick?.action === 'approve' ? (
              <Button variant="success" loading={quickBusy} onClick={runQuick}>
                <Check className="h-4 w-4" /> Setujui
              </Button>
            ) : (
              <Button variant="danger" loading={quickBusy} onClick={runQuick} disabled={!quickNote.trim()}>
                <X className="h-4 w-4" /> Tolak
              </Button>
            )}
          </>
        }
      >
        {quick && (
          <div className="space-y-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs text-slate-500">{mod.title}</div>
                  <div className="truncate font-semibold text-brand-700">{quick.row[mod.numberField]}</div>
                  <div className="text-xs text-slate-500">
                    {quick.row.cabang_name} • {quick.row.nama_admin} • {formatDate(quick.row[mod.dateField])}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-500">Total</div>
                  <div className="text-lg font-bold tabular-nums">{formatCurrency(quick.row[mod.totalField])}</div>
                </div>
              </div>
              {quick.action === 'approve' && qSteps.length > 0 && (
                <div className="mt-2 text-xs text-emerald-700 dark:text-emerald-400">
                  Disetujui sebagai: <b>{qSteps.join(' & ')}</b>
                </div>
              )}
            </div>
            <div>
              <label className="label" htmlFor="quick-note">
                {quick.action === 'reject' ? (
                  <>
                    Alasan penolakan <span className="text-red-600">*</span>
                  </>
                ) : (
                  'Catatan (opsional)'
                )}
              </label>
              <textarea
                id="quick-note"
                autoFocus
                className="input min-h-20"
                value={quickNote}
                onChange={(e) => setQuickNote(e.target.value)}
                placeholder={quick.action === 'reject' ? 'Tuliskan alasan penolakan untuk pengaju' : ''}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) runQuick();
                }}
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
