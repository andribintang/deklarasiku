// Data Mediator: database rekanan mediator + statistik referensi & pencairan fee per cabang.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Award, Ban, CircleDollarSign, Download, Eye, IdCard, Pencil, RotateCcw, Search, Trash2, UserPlus, Users, Car } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { exportExcel } from '../lib/excel';
import { cn, formatCurrency, formatDate, localISO, today } from '../lib/utils';
import { isBranchRole } from '../../shared/config';
import { MASTERS } from '../../shared/masters';
import { useAuth } from '../context/AuthContext';
import { useCabangList } from '../components/DocForm';
import { clearLookupCache } from '../components/FieldInput';
import { Button, Modal, PageHeader, useToast } from '../components/ui';
import DataTable, { type Column } from '../components/DataTable';
import { ImageZoom, MediatorFormModal, type Row } from '../components/MediatorKit';
import MediatorDetail, { Avatar, CopyButton, tierOf, TierBadge } from '../components/MediatorDetail';

type PeriodMode = 'ALL' | 'MONTH' | 'YEAR';
const SORTS = [
  ['unit_desc', 'Unit referensi terbanyak'],
  ['unit_asc', 'Unit referensi tersedikit'],
  ['fee_desc', 'Total fee terbesar'],
  ['fee_asc', 'Total fee terkecil'],
  ['name_asc', 'Nama A–Z'],
  ['name_desc', 'Nama Z–A'],
  ['newest', 'Registrasi terbaru'],
] as const;

function periodParams(mode: PeriodMode, month: string, year: string) {
  if (mode === 'MONTH' && /^\d{4}-\d{2}$/.test(month)) {
    const [y, m] = month.split('-').map(Number);
    return { from: `${month}-01`, to: localISO(new Date(y, m, 0)) };
  }
  if (mode === 'YEAR' && /^\d{4}$/.test(year)) return { from: `${year}-01-01`, to: `${year}-12-31` };
  return {};
}

const n = (v: unknown) => Number(v || 0);

function Kpi({ icon: Icon, label, value, sub, tone }: { icon: any; label: string; value: React.ReactNode; sub: React.ReactNode; tone: string }) {
  return (
    <div className="card flex min-w-0 items-start gap-3 p-3 sm:p-4">
      <div className={cn('hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:flex', tone)}><Icon className="h-5 w-5" /></div>
      <div className="min-w-0">
        <div className="text-xs font-medium text-slate-500">{label}</div>
        <div className="truncate text-base font-bold leading-tight sm:text-xl">{value}</div>
        <div className="mt-0.5 truncate text-xs text-slate-500">{sub}</div>
      </div>
    </div>
  );
}

export default function MediatorPage() {
  const { user } = useAuth();
  const toast = useToast();
  const cabang = useCabangList();
  const def = MASTERS.mediators;
  const branch = !!user && isBranchRole(user.role);
  const canWrite = !!user && def.writeRoles.includes(user.role);
  const canManage = !!user && def.deleteRoles.includes(user.role);

  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState('');
  const [cab, setCab] = useState('ALL');
  const [activity, setActivity] = useState<'ALL' | 'REF' | 'NONE'>('ALL');
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE' | 'ALL'>('ACTIVE');
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>('unit_desc');
  const [pMode, setPMode] = useState<PeriodMode>('ALL');
  const [month, setMonth] = useState(today().slice(0, 7));
  const [year, setYear] = useState(today().slice(0, 4));

  const [form, setForm] = useState<{ open: boolean; mediator: Row | null }>({ open: false, mediator: null });
  const [detail, setDetail] = useState<Row | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'delete' | 'deactivate' | 'activate'; m: Row; used?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const period = useMemo(() => periodParams(pMode, month, year), [pMode, month, year]);
  const load = useCallback(() => {
    api.get('/mediators', { params: period }).then((r) => setRows(r.data)).catch((e) => { toast.error(errMsg(e)); setRows([]); });
  }, [period, toast]);
  useEffect(load, [load]);

  // Cabang yang boleh dipilih: HO semua cabang; user cabang hanya cabangnya sendiri
  const cabangOpts = useMemo(
    () => cabang.filter((c) => !branch || user!.cabang_ids.includes(Number(c.id))).map((c) => ({ value: Number(c.id), label: c.name as string })),
    [cabang, branch, user],
  );
  const showCabangFilter = !branch || cabangOpts.length > 1;

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    let list = (rows || []).filter((m) => {
      if (status === 'ACTIVE' && !n(m.is_active ?? 1)) return false;
      if (status === 'INACTIVE' && n(m.is_active ?? 1)) return false;
      if (cab !== 'ALL' && String(m.cabang_id || '') !== cab) return false;
      if (activity === 'REF' && !n(m.unit_total)) return false;
      if (activity === 'NONE' && n(m.docs_total)) return false;
      if (term) {
        const hay = [m.nama, m.no_hp, m.alamat, m.rekening_bank, m.rekening_nomor, m.rekening_nama, m.cabang_name].join(' ').toLowerCase();
        // No. HP tersimpan 62xxx: pencarian 08xxx juga cocok
        const hp = /^0\d/.test(term) ? '62' + term.slice(1) : '';
        if (!hay.includes(term) && !(hp && String(m.no_hp || '').includes(hp))) return false;
      }
      return true;
    });
    const by = (f: (m: Row) => number | string, dir = 1) => (a: Row, b: Row) => {
      const x = f(a);
      const y = f(b);
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'id')) * dir || String(a.nama).localeCompare(String(b.nama), 'id');
    };
    const cmp = {
      unit_desc: by((m) => n(m.unit_finish), -1),
      unit_asc: by((m) => n(m.unit_finish)),
      fee_desc: by((m) => n(m.fee_finish), -1),
      fee_asc: by((m) => n(m.fee_finish)),
      name_asc: by((m) => String(m.nama)),
      name_desc: by((m) => String(m.nama), -1),
      newest: by((m) => String(m.created_at || ''), -1),
    }[sort];
    list = [...list].sort(cmp);
    return list;
  }, [rows, q, cab, activity, status, sort]);

  const kpi = useMemo(() => {
    const sum = (k: string) => filtered.reduce((s, m) => s + n(m[k]), 0);
    const top = filtered.reduce<Row | null>((best, m) => (n(m.unit_finish) > n(best?.unit_finish) ? m : best), null);
    return {
      total: filtered.length,
      contributing: filtered.filter((m) => n(m.unit_total) > 0).length,
      unitFinish: sum('unit_finish'),
      unitTotal: sum('unit_total'),
      feeFinish: sum('fee_finish'),
      feePending: sum('fee_pending'),
      top,
    };
  }, [filtered]);

  const columns = useMemo<Column<Row>[]>(
    () => [
      {
        key: 'nama',
        header: 'Profil Mediator',
        minWidth: 220,
        value: (m) => m.nama,
        render: (m) => (
          <div className="flex items-center gap-2.5">
            <Avatar name={m.nama} />
            <div className="min-w-0">
              <div className="truncate font-semibold">{m.nama}</div>
              <div className="truncate text-[11px] text-slate-500">#{m.id} · {m.cabang_name || 'Semua cabang'}</div>
              <div className="mt-0.5"><TierBadge unitFinish={n(m.unit_finish)} active={!!n(m.is_active ?? 1)} /></div>
            </div>
          </div>
        ),
      },
      {
        key: 'no_hp',
        header: 'Kontak & Domisili',
        minWidth: 180,
        value: (m) => m.no_hp,
        render: (m) => (
          <div className="min-w-0" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-0.5 font-medium">{m.no_hp || '-'}<CopyButton text={m.no_hp || ''} /></div>
            <div className="line-clamp-2 max-w-[16rem] text-xs text-slate-500">{m.alamat || '-'}</div>
          </div>
        ),
      },
      {
        key: 'rekening_nomor',
        header: 'Info Rekening',
        minWidth: 180,
        value: (m) => (m.rekening_nomor ? `${m.rekening_bank || ''} ${m.rekening_nomor}` : 'Tunai (Cash)'),
        render: (m) =>
          m.rekening_nomor ? (
            <div onClick={(e) => e.stopPropagation()}>
              <div className="text-xs font-semibold">{m.rekening_bank || '-'}</div>
              <div className="flex items-center gap-0.5 font-mono text-sm">{m.rekening_nomor}<CopyButton text={m.rekening_nomor} /></div>
              <div className="truncate text-[11px] text-slate-500">A/n {m.rekening_nama || '-'}</div>
            </div>
          ) : (
            <span className="text-xs text-slate-400">- Tunai (Cash) -</span>
          ),
      },
      {
        key: 'unit_finish',
        header: 'Unit Referensi',
        align: 'right',
        value: (m) => n(m.unit_finish),
        render: (m) => (
          <div className="text-right">
            <div className="text-base font-bold">{n(m.unit_finish)} <span className="text-xs font-normal text-slate-500">unit</span></div>
            <div className="text-[11px] text-slate-500">{n(m.docs_finish)} pengajuan cair</div>
            {n(m.unit_pending) > 0 && <div className="text-[11px] font-medium text-amber-600">+{n(m.unit_pending)} unit pending</div>}
          </div>
        ),
      },
      {
        key: 'fee_finish',
        header: 'Total Fee Diterima',
        align: 'right',
        value: (m) => n(m.fee_finish),
        render: (m) => (
          <div className="text-right">
            <div className="font-bold text-emerald-700 dark:text-emerald-400">{formatCurrency(m.fee_finish)}</div>
            {n(m.fee_pending) > 0 && <div className="text-[11px] text-amber-600">Pending {formatCurrency(m.fee_pending)}</div>}
          </div>
        ),
      },
      {
        key: 'ktp_url',
        header: 'KTP',
        align: 'center',
        sortable: false,
        value: (m) => (m.ktp_url ? 'Ada' : 'Belum'),
        render: (m) =>
          m.ktp_url ? (
            <button title="Lihat KTP/SIM" className="rounded-lg p-1.5 text-brand-700 hover:bg-brand-50 dark:hover:bg-slate-800" onClick={(e) => { e.stopPropagation(); setZoom(m.ktp_url); }}>
              <IdCard className="h-5 w-5" />
            </button>
          ) : (
            <span className="text-[11px] text-amber-600">Belum</span>
          ),
      },
      {
        key: '__aksi',
        header: '',
        sortable: false,
        noExport: true,
        align: 'right',
        render: (m) => (
          <div className="flex justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
            <button title="Lihat riwayat & detail" className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-brand-700 dark:hover:bg-slate-800" onClick={() => setDetail(m)}><Eye className="h-4 w-4" /></button>
            {canWrite && <button title="Edit data" className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-brand-700 dark:hover:bg-slate-800" onClick={() => setForm({ open: true, mediator: m })}><Pencil className="h-4 w-4" /></button>}
            {canManage &&
              (n(m.is_active ?? 1) ? (
                <button title="Nonaktifkan" className="rounded p-1.5 text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/20" onClick={() => setConfirm({ kind: 'deactivate', m })}><Ban className="h-4 w-4" /></button>
              ) : (
                <button title="Aktifkan kembali" className="rounded p-1.5 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/20" onClick={() => setConfirm({ kind: 'activate', m })}><RotateCcw className="h-4 w-4" /></button>
              ))}
            {canManage && <button title="Hapus" className="rounded p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20" onClick={() => setConfirm({ kind: 'delete', m })}><Trash2 className="h-4 w-4" /></button>}
          </div>
        ),
      },
    ],
    [canWrite, canManage],
  );

  const doExport = () => {
    const tier = (m: Row) => tierOf(n(m.unit_finish)).label + (n(m.is_active ?? 1) ? '' : ' (Nonaktif)');
    exportExcel(`data_mediator_${today()}`, [
      {
        name: 'Data Mediator',
        columns: [
          { key: 'no', label: 'No', get: (m) => filtered.indexOf(m) + 1 },
          { key: 'id', label: 'ID Mediator' },
          { key: 'nama', label: 'Nama' },
          { key: 'no_hp', label: 'No HP/WA' },
          { key: 'cabang_name', label: 'Cabang', get: (m) => m.cabang_name || 'Semua cabang' },
          { key: 'alamat', label: 'Alamat' },
          { key: 'rekening_bank', label: 'Bank', get: (m) => m.rekening_bank || (m.rekening_nomor ? '' : 'TUNAI (CASH)') },
          { key: 'rekening_nomor', label: 'No Rekening' },
          { key: 'rekening_nama', label: 'Atas Nama Rekening' },
          { key: 'unit_finish', label: 'Unit Referensi Cair', get: (m) => n(m.unit_finish) },
          { key: 'unit_total', label: 'Total Unit Pengajuan', get: (m) => n(m.unit_total) },
          { key: 'fee_finish', label: 'Total Fee Diterima', get: (m) => n(m.fee_finish) },
          { key: 'fee_pending', label: 'Fee Pending', get: (m) => n(m.fee_pending) },
          { key: 'docs_finish', label: 'Pengajuan Selesai', get: (m) => n(m.docs_finish) },
          { key: 'tier', label: 'Status Partner', get: tier },
          { key: 'created_at', label: 'Tanggal Registrasi', get: (m) => formatDate(m.created_at) },
        ],
        rows: filtered,
      },
    ]);
  };

  const runConfirm = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      if (confirm.kind === 'delete') {
        await api.delete(`/master/mediators/${confirm.m.id}`);
        toast.success('Mediator dihapus');
      } else {
        await api.post(`/mediators/${confirm.m.id}/active`, { active: confirm.kind === 'activate' });
        toast.success(confirm.kind === 'activate' ? 'Mediator diaktifkan kembali' : 'Mediator dinonaktifkan');
      }
      clearLookupCache();
      setConfirm(null);
      load();
    } catch (e: any) {
      // Sudah punya pengajuan: tawarkan nonaktifkan
      if (confirm.kind === 'delete' && e?.response?.data?.code === 'MEDIATOR_USED') setConfirm({ ...confirm, used: errMsg(e) });
      else toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const periodText = pMode === 'MONTH' ? new Date(month + '-01T00:00:00').toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }) : pMode === 'YEAR' ? `Tahun ${year}` : 'Semua periode';
  const years = useMemo(() => Array.from({ length: 6 }, (_, i) => String(new Date().getFullYear() - i)), []);
  const sel = 'h-8 rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900';

  return (
    <div>
      <PageHeader
        title="Data Mediator"
        subtitle={`Database rekanan mediator & statistik pencairan fee · ${periodText}`}
        actions={
          <>
            <Button variant="secondary" onClick={doExport} disabled={!filtered.length}><Download className="h-4 w-4" /> Excel</Button>
            {canWrite && <Button onClick={() => setForm({ open: true, mediator: null })}><UserPlus className="h-4 w-4" /> Registrasi Mediator</Button>}
          </>
        }
      />

      {/* Periode */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-sm dark:border-slate-700 dark:bg-slate-900">
          {(['ALL', 'MONTH', 'YEAR'] as const).map((k) => (
            <button key={k} onClick={() => setPMode(k)} className={cn('rounded-md px-3 py-1 font-medium', pMode === k ? 'bg-brand-700 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800')}>
              {k === 'ALL' ? 'Semua' : k === 'MONTH' ? 'Per Bulan' : 'Per Tahun'}
            </button>
          ))}
        </div>
        {pMode === 'MONTH' && <input type="month" className={sel} value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Bulan" />}
        {pMode === 'YEAR' && (
          <select className={sel} value={year} onChange={(e) => setYear(e.target.value)} aria-label="Tahun">
            {years.map((y) => <option key={y}>{y}</option>)}
          </select>
        )}
        <span className="text-xs text-slate-500">Statistik dihitung dari tanggal pengajuan fee.</span>
      </div>

      {/* KPI */}
      <div className="mb-4 grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
        <Kpi icon={Users} tone="bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300" label="Total Mediator" value={kpi.total} sub={`${kpi.contributing} aktif berkontribusi`} />
        <Kpi icon={Car} tone="bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300" label="Unit Referensi (Cair)" value={`${kpi.unitFinish} unit`} sub={`dari ${kpi.unitTotal} unit diajukan`} />
        <Kpi icon={CircleDollarSign} tone="bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300" label="Total Fee Dicairkan" value={formatCurrency(kpi.feeFinish)} sub={`Pending approval ${formatCurrency(kpi.feePending)}`} />
        <Kpi icon={Award} tone="bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300" label="Top Referrer Partner" value={kpi.top ? kpi.top.nama : '-'} sub={kpi.top ? `${n(kpi.top.unit_finish)} unit cair · ${kpi.top.cabang_name || 'Semua cabang'}` : 'Belum ada unit cair'} />
      </div>

      <DataTable
        id="mediators_v2"
        rows={rows === null ? null : filtered}
        columns={columns}
        rowKey={(m) => m.id}
        searchable={false}
        onRowClick={(m) => setDetail(m)}
        rowClassName={(m) => (n(m.is_active ?? 1) ? undefined : 'opacity-60')}
        emptyText="Belum ada mediator yang cocok dengan filter"
        filters={
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="relative w-full sm:w-60">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
              <input className="input h-8 py-1 pl-8 text-sm" placeholder="Cari nama, HP, alamat, bank, rekening…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            {showCabangFilter && (
              <select className={cn(sel, 'max-w-[11rem]')} value={cab} onChange={(e) => setCab(e.target.value)} aria-label="Cabang">
                <option value="ALL">Semua cabang</option>
                {cabangOpts.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            )}
            <select className={sel} value={activity} onChange={(e) => setActivity(e.target.value as any)} aria-label="Aktivitas">
              <option value="ALL">Semua aktivitas</option>
              <option value="REF">Ada referensi unit</option>
              <option value="NONE">Belum ada transaksi</option>
            </select>
            <select className={sel} value={status} onChange={(e) => setStatus(e.target.value as any)} aria-label="Status">
              <option value="ACTIVE">Mediator aktif</option>
              <option value="INACTIVE">Nonaktif</option>
              <option value="ALL">Aktif & nonaktif</option>
            </select>
            <select className={sel} value={sort} onChange={(e) => setSort(e.target.value as any)} aria-label="Urutkan">
              {SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
        }
      />

      <MediatorFormModal
        open={form.open}
        mediator={form.mediator}
        cabangId={branch && cabangOpts.length === 1 ? cabangOpts[0].value : undefined}
        cabangName={branch && cabangOpts.length === 1 ? cabangOpts[0].label : undefined}
        cabangOptions={cabangOpts}
        submitLabel={form.mediator ? 'Simpan Perubahan' : 'Daftarkan Mediator'}
        onClose={() => setForm({ open: false, mediator: null })}
        onSaved={() => { setForm({ open: false, mediator: null }); load(); }}
      />
      <MediatorDetail mediator={detail} onClose={() => setDetail(null)} />
      <ImageZoom src={zoom} onClose={() => setZoom(null)} />

      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        size="sm"
        title={confirm?.kind === 'delete' ? 'Hapus Mediator' : confirm?.kind === 'activate' ? 'Aktifkan Mediator' : 'Nonaktifkan Mediator'}
        footer={
          confirm?.used ? (
            <>
              <Button variant="secondary" onClick={() => setConfirm(null)}>Batal</Button>
              {n(confirm.m.is_active ?? 1) ? <Button onClick={() => setConfirm({ kind: 'deactivate', m: confirm.m })}>Nonaktifkan saja</Button> : null}
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setConfirm(null)}>Batal</Button>
              <Button variant={confirm?.kind === 'delete' ? 'danger' : 'primary'} loading={busy} onClick={runConfirm}>
                {confirm?.kind === 'delete' ? 'Hapus' : confirm?.kind === 'activate' ? 'Aktifkan' : 'Nonaktifkan'}
              </Button>
            </>
          )
        }
      >
        {confirm && (
          <div className="text-sm text-slate-600 dark:text-slate-300">
            {confirm.used ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">{confirm.used}</p>
            ) : confirm.kind === 'delete' ? (
              <p>Hapus <b>{confirm.m.nama}</b> secara permanen? Hanya mediator yang belum pernah punya pengajuan fee yang bisa dihapus.</p>
            ) : confirm.kind === 'activate' ? (
              <p><b>{confirm.m.nama}</b> akan muncul kembali di pilihan mediator form Fee Mediator.</p>
            ) : (
              <p><b>{confirm.m.nama}</b> tidak akan muncul lagi di form Fee Mediator. Riwayat pengajuan tetap tersimpan dan mediator bisa diaktifkan kembali kapan saja.</p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
