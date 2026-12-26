import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Clock, Download, Printer } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { cn, formatCurrency, formatDate, formatNumber, PERIODS, statusLabel } from '../../lib/utils';
import { exportExcel, type Col } from '../../lib/excel';
import { MODULES, SUMBER_STOK } from '../../../shared/config';
import { buildReport, cancelReasons, KONDISI_PROMO, previousRange, sheetTotals, sparepartVendors, thirdPartyVendors, workshopCategories, type Fmt, type Kpi, type ReportCol, type ReportData, type ReportModule, type ReportSheet } from '../../../shared/reports';
import { Filters, filterParams } from '../ModulePage';
import { useCabangList } from '../../components/DocForm';
import { Button, PageHeader, Spinner, StatusBadge, useToast } from '../../components/ui';
import DataTable, { type Column } from '../../components/DataTable';

const TITLES: Record<ReportModule, string> = {
  workshop: 'Rekap Pengeluaran Bengkel',
  third_party: 'Rekap Jasa Pihak Ke-3',
  sparepart: 'Laporan Pembelian Spare Part',
  mediator: 'Laporan Fee Mediator',
  service_activity: 'Laporan Kegiatan Servis',
  cancel_invoice: 'Rekap Cancel Invoice',
  sparepart_stock: 'Laporan Input Stok Spare Part',
  promo: 'Laporan Promo Bengkel',
};
/** Label pilihan "semua" untuk filter khas tiap modul */
const EXTRA_ALL: Record<ReportModule, string> = {
  workshop: 'Semua Kategori',
  third_party: 'Semua Vendor',
  sparepart: 'Semua Vendor',
  mediator: 'Semua Pembayaran',
  service_activity: 'Semua Kategori Kegiatan',
  cancel_invoice: 'Semua Alasan',
  sparepart_stock: 'Semua Sumber Barang',
  promo: 'Semua Kondisi',
};
type Basis = 'document' | 'finished' | 'active';
/** Pilihan dasar tanggal untuk periode (pilihan pertama = default). Modul lain memakai tanggal pengajuan. */
const BASIS: Partial<Record<ReportModule, { value: Basis; label: string }[]>> = {
  // Invoice lama bisa dibatalkan bulan ini
  cancel_invoice: [{ value: 'document', label: 'Tanggal Invoice' }, { value: 'finished', label: 'Tanggal Selesai' }],
  // Promo yang diajukan bulan lalu bisa masih berjalan bulan ini
  promo: [{ value: 'active', label: 'Masa Berlaku' }, { value: 'document', label: 'Tanggal Pengajuan' }],
};
/** Pilihan filter khas yang diambil dari data periode terpilih */
const EXTRA_OPTIONS: Partial<Record<ReportModule, (d: ReportData) => string[]>> = {
  workshop: workshopCategories,
  third_party: thirdPartyVendors,
  sparepart: sparepartVendors,
  cancel_invoice: cancelReasons,
};

function fmtValue(v: unknown, fmt: Fmt = 'text'): string {
  if (v === null || v === undefined || v === '') return '-';
  if (fmt === 'money') return formatCurrency(Math.round(Number(v)));
  if (fmt === 'number') return formatNumber(v);
  if (fmt === 'percent') return `${Number(v).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`;
  if (fmt === 'date') return formatDate(String(v));
  return String(v);
}
const isNum = (f?: Fmt) => f === 'money' || f === 'number' || f === 'percent';
const cellText = (c: ReportCol, r: any) => (c.key === 'status' ? r.status ? statusLabel(r.status, r.status_label) : '-' : fmtValue(r[c.key], c.fmt));

function toColumns(s: ReportSheet): Column<any>[] {
  return s.cols.map((c, i) => ({
    key: c.key,
    header: c.label,
    hidden: c.hidden,
    align: isNum(c.fmt) ? 'right' : undefined,
    className: cn(i === 0 && 'font-medium', (c.fmt === 'date' || c.key === 'no_dokumen' || c.key === 'cabang_name') && 'whitespace-nowrap'),
    value: c.key === 'status' ? (r) => cellText(c, r) : (r) => r[c.key],
    render: c.key === 'status' ? (r) => (r.status ? <StatusBadge status={r.status} label={r.status_label} /> : '-') : (r) => cellText(c, r),
    total: c.total ? (rows) => fmtValue(sheetTotals({ ...s, cols: [c], rows })[c.key], c.fmt) : undefined,
  }));
}

/** Sheet Excel; sheet yang punya kolom total ditutup baris TOTAL. */
function toExcel(s: ReportSheet) {
  const columns: Col[] = s.cols.map((c) => ({
    key: c.key,
    label: c.label,
    get: (r) => (r._total ? r[c.key] ?? '' : c.key === 'status' ? cellText(c, r) : c.fmt === 'date' ? String(r[c.key] ?? '').slice(0, 10) : isNum(c.fmt) && r[c.key] !== null && r[c.key] !== undefined ? Number(r[c.key]) : r[c.key] ?? ''),
  }));
  const rows = s.rows.length && s.cols.some((c) => c.total) ? [...s.rows, { ...sheetTotals(s), [s.cols[0].key]: 'TOTAL', _total: true }] : s.rows;
  return { name: s.title, columns, rows };
}

function KpiCard({ kpi, prev }: { kpi: Kpi; prev?: Kpi }) {
  let delta = '';
  if (prev && kpi.value !== null && prev.value !== null) {
    const d = kpi.value - prev.value;
    const sign = d > 0 ? '+' : '';
    if (kpi.fmt === 'percent') delta = `${sign}${d.toLocaleString('id-ID', { maximumFractionDigits: 1 })} poin`;
    else if (prev.value) delta = `${sign}${((d / Math.abs(prev.value)) * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`;
  }
  return (
    <div className="card p-3 sm:p-4">
      <div className="text-xs font-medium text-slate-500">{kpi.label}</div>
      <div className="mt-1 text-lg font-bold tabular-nums sm:text-xl">{fmtValue(kpi.value, kpi.fmt)}</div>
      {prev && (
        <div className="mt-1 text-xs text-slate-500">
          Sebelumnya {fmtValue(prev.value, kpi.fmt)}
          {delta && <span className="ml-1 font-semibold text-slate-700 dark:text-slate-300">({delta})</span>}
        </div>
      )}
    </div>
  );
}

/** Versi cetak A4 landscape: ringkasan + tabel rekap. Hanya terlihat saat mencetak. */
function PrintArea({ title, scope, kpis, waiting, sheet }: { title: string; scope: string; kpis: Kpi[]; waiting: ReactNode; sheet: ReportSheet }) {
  const totals = sheetTotals(sheet);
  const th = 'border border-slate-400 bg-slate-100 px-2 py-1 text-left font-semibold';
  const td = 'border border-slate-400 px-2 py-1';
  return createPortal(
    <div className="report-print bg-white text-[11px] text-black">
      <style>{'.report-print { display: none; } @media print { @page { size: A4 landscape; margin: 12mm; } #root { display: none !important; } .report-print { display: block; } .report-print * { print-color-adjust: exact; -webkit-print-color-adjust: exact; } }'}</style>
      <h1 className="text-lg font-bold">{title}</h1>
      <p className="mb-3">{scope}</p>
      <div className="mb-3 grid grid-cols-4 gap-2">
        {kpis.map((k) => (
          <div key={k.label} className="border border-slate-400 p-2">
            <div>{k.label}</div>
            <div className="text-base font-bold">{fmtValue(k.value, k.fmt)}</div>
          </div>
        ))}
      </div>
      <table className="w-full border-collapse">
        <thead>
          <tr>{sheet.cols.map((c) => <th key={c.key} className={cn(th, isNum(c.fmt) && 'text-right')}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {sheet.rows.map((r, i) => (
            <tr key={i} className="break-inside-avoid">{sheet.cols.map((c) => <td key={c.key} className={cn(td, isNum(c.fmt) && 'text-right')}>{cellText(c, r)}</td>)}</tr>
          ))}
          <tr className="break-inside-avoid font-bold">
            {sheet.cols.map((c, i) => <td key={c.key} className={cn(td, isNum(c.fmt) && 'text-right')}>{i === 0 ? 'TOTAL' : c.total ? fmtValue(totals[c.key], c.fmt) : ''}</td>)}
          </tr>
        </tbody>
      </table>
      <p className="mt-2">Total hanya menghitung pengajuan berstatus Selesai. {waiting}</p>
      {sheet.note && <p>{sheet.note}</p>}
    </div>,
    document.body,
  );
}

export default function ModuleReport({ module }: { module: ReportModule }) {
  const mod = MODULES[module];
  const toast = useToast();
  const navigate = useNavigate();
  const cabang = useCabangList();
  const [f, setF] = useState<Record<string, string>>({ period: 'THIS_MONTH', cabang_id: 'ALL' });
  const [extra, setExtra] = useState('');
  const basisOptions = BASIS[module];
  const [basis, setBasis] = useState<Basis>(basisOptions?.[0].value || 'document');
  const [data, setData] = useState<{ cur: ReportData; prev: ReportData | null } | null>(null);
  const [tab, setTab] = useState('rekap');
  const [detailStatus, setDetailStatus] = useState<'FINISH' | 'WAITING'>('FINISH');

  useEffect(() => {
    let alive = true;
    const { from, to, cabang_id } = filterParams(f);
    const before = previousRange(from, to);
    const get = (range: { from?: string; to?: string }) => api.get<ReportData>(`/reports/module/${module}`, { params: { ...range, cabang_id, basis } }).then((r) => r.data);
    setData(null);
    Promise.all([get({ from, to }), before ? get(before) : null])
      .then(([cur, prev]) => alive && setData({ cur, prev }))
      .catch((e) => {
        if (!alive) return;
        toast.error(errMsg(e));
        setData({ cur: { docs: [], items: [] }, prev: null });
      });
    return () => {
      alive = false;
    };
  }, [f, basis, module, toast]);

  const options = useMemo(() => {
    if (module === 'mediator') return ['TRANSFER', 'CASH'];
    if (module === 'sparepart_stock') return SUMBER_STOK;
    if (module === 'promo') return KONDISI_PROMO;
    if (module === 'service_activity') return mod.headerFields.find((x) => x.name === 'kategori_kegiatan')?.options || [];
    const list = (data && EXTRA_OPTIONS[module]?.(data.cur)) || [];
    // Pilihan terpilih tetap tersedia walau tidak ada transaksinya di periode ini
    return extra && !list.includes(extra) ? [extra, ...list] : list;
  }, [module, mod, data, extra]);

  const rep = useMemo(() => (data ? buildReport(module, data.cur, extra, data.prev) : null), [data, module, extra]);
  const prev = useMemo(() => (data?.prev ? buildReport(module, data.prev, extra) : null), [data, module, extra]);

  const { from, to } = filterParams(f);
  const periodText = from && to ? `${formatDate(from)} s.d. ${formatDate(to)}` : PERIODS.find(([k]) => k === f.period)?.[1] || '';
  const cabangText = f.cabang_id === 'ALL' ? 'Semua cabang' : cabang.find((c) => String(c.id) === String(f.cabang_id))?.name || '';
  const scope = [`Periode ${periodText}`, cabangText, basisOptions && `berdasarkan ${basisOptions.find((b) => b.value === basis)!.label.toLowerCase()}`, extra].filter(Boolean).join(' • ');

  const doExport = () => {
    if (!rep) return;
    const detail = { ...rep.detail, rows: rep.detail.rows.filter((r) => r.status === 'FINISH') };
    exportExcel(`${TITLES[module].replace(/\s+/g, '_')}_${from || 'semua'}_${to || ''}`.replace(/_$/, ''), [...rep.sheets, detail, rep.attention].map(toExcel));
  };

  const waitingText = rep && rep.waiting.docs ? `${rep.waiting.docs} pengajuan senilai ${formatCurrency(rep.waiting.total)} masih menunggu approval.` : '';
  const tabs = rep ? [...rep.sheets, rep.detail, rep.attention] : [];
  const active = tabs.find((s) => s.key === tab) || tabs[0];
  const shown = active && active.key === 'rincian' ? { ...active, rows: active.rows.filter((r) => (detailStatus === 'FINISH' ? r.status === 'FINISH' : r.status !== 'FINISH')) } : active;

  return (
    <div>
      <PageHeader
        title={TITLES[module]}
        subtitle="Total hanya menghitung pengajuan berstatus Selesai"
        actions={
          <>
            <Button variant="secondary" disabled={!rep} onClick={() => window.print()}><Printer className="h-4 w-4" /> Cetak</Button>
            <Button variant="secondary" disabled={!rep} onClick={doExport}><Download className="h-4 w-4" /> Excel</Button>
          </>
        }
      />
      <Filters
        value={f}
        onChange={setF}
        showStatus={false}
        showSearch={false}
        extra={
          <>
            <select className="input" aria-label={EXTRA_ALL[module]} value={extra} onChange={(e) => setExtra(e.target.value)}>
              <option value="">{EXTRA_ALL[module]}</option>
              {options.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
            {basisOptions && (
              <select className="input" aria-label="Dasar tanggal" value={basis} onChange={(e) => setBasis(e.target.value as Basis)}>
                {basisOptions.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
              </select>
            )}
          </>
        }
      />
      {!rep || !shown ? (
        <Spinner />
      ) : (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
            {rep.kpis.map((k, i) => <KpiCard key={k.label} kpi={k} prev={prev?.kpis[i]} />)}
          </div>
          {waitingText && (
            <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-900/20 dark:text-amber-200">
              <Clock className="h-4 w-4 shrink-0" /> {waitingText} Belum masuk total.
            </div>
          )}
          <div className="mb-3 flex gap-1 overflow-x-auto" role="tablist">
            {tabs.map((s) => (
              <button
                key={s.key}
                role="tab"
                aria-selected={s.key === shown.key}
                onClick={() => setTab(s.key)}
                className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium', s.key === shown.key ? 'bg-brand-700 text-white' : 'bg-white dark:bg-slate-900')}
              >
                {s.key === 'attention' && <AlertTriangle className="h-4 w-4" />}
                {s.title}
                {s.key === 'attention' && ` (${s.rows.length})`}
              </button>
            ))}
          </div>
          <DataTable
            key={shown.key}
            id={`report_${module}_${shown.key}`}
            rows={shown.rows.map((r, i): any => ({ ...r, _k: i }))}
            rowKey={(r) => r._k}
            exportName={`${TITLES[module]} ${shown.title}`.replace(/\s+/g, '_')}
            columns={toColumns(shown)}
            onRowClick={shown.rows.some((r) => r.doc_id) ? (r) => r.doc_id && navigate(`${mod.path}?id=${r.doc_id}`) : undefined}
            emptyText={shown.key === 'attention' ? 'Tidak ada yang perlu diperhatikan' : 'Belum ada data pada periode ini'}
            filters={
              shown.key === 'rincian' ? (
                <select className="input h-8 w-auto py-1 text-sm" aria-label="Status rincian" value={detailStatus} onChange={(e) => setDetailStatus(e.target.value as 'FINISH' | 'WAITING')}>
                  <option value="FINISH">Selesai</option>
                  <option value="WAITING">Dalam Proses</option>
                </select>
              ) : undefined
            }
          />
          {shown.note && <p className="mt-2 text-xs text-slate-500">{shown.note}</p>}
          <PrintArea title={TITLES[module]} scope={scope} kpis={rep.kpis} waiting={waitingText} sheet={rep.sheets[0]} />
        </>
      )}
    </div>
  );
}
