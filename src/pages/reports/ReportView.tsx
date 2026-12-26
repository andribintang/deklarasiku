import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Clock, Download, Printer } from 'lucide-react';
import { cn, formatCurrency, formatDate, formatNumber, PERIODS, statusLabel } from '../../lib/utils';
import { exportExcel, type Col } from '../../lib/excel';
import { sheetTotals, type Fmt, type Kpi, type ReportCol, type ReportResult, type ReportSheet } from '../../../shared/reports';
import { Filters, filterParams } from '../ModulePage';
import { useCabangList } from '../../components/DocForm';
import { Button, PageHeader, Spinner, StatusBadge } from '../../components/ui';
import DataTable, { type Column } from '../../components/DataTable';

export const FINISH_ONLY = 'Total hanya menghitung pengajuan berstatus Selesai';

/** 0.5 -> "30 menit", 5.25 -> "5 jam 15 menit", 51 -> "2 hari 3 jam" */
function formatHours(h: number): string {
  const menit = Math.round(h * 60);
  if (menit < 1) return 'Kurang dari 1 menit';
  if (menit < 60) return `${menit} menit`;
  if (menit < 1440) return `${Math.floor(menit / 60)} jam${menit % 60 ? ` ${menit % 60} menit` : ''}`;
  const jam = Math.round(menit / 60);
  return `${Math.floor(jam / 24)} hari${jam % 24 ? ` ${jam % 24} jam` : ''}`;
}

function fmtValue(v: unknown, fmt: Fmt = 'text'): string {
  if (v === null || v === undefined || v === '') return '-';
  if (fmt === 'money') return formatCurrency(Math.round(Number(v)));
  if (fmt === 'number') return formatNumber(v);
  if (fmt === 'percent') return `${Number(v).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`;
  if (fmt === 'date') return formatDate(String(v));
  if (fmt === 'month') return new Date(`${String(v).slice(0, 10)}T00:00:00`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  if (fmt === 'duration') return formatHours(Number(v));
  return String(v);
}
const isNum = (f?: Fmt) => f === 'money' || f === 'number' || f === 'percent' || f === 'duration';
const cellText = (c: ReportCol, r: any) => (c.key === 'status' ? r.status ? statusLabel(r.status, r.status_label) : '-' : fmtValue(r[c.key], c.fmt));

function toColumns(s: ReportSheet): Column<any>[] {
  return s.cols.map((c, i) => ({
    key: c.key,
    header: c.label,
    hidden: c.hidden,
    align: isNum(c.fmt) ? 'right' : undefined,
    className: cn(i === 0 && 'font-medium', (c.fmt === 'date' || c.fmt === 'month' || c.fmt === 'duration' || c.key === 'no_dokumen' || c.key === 'cabang_name') && 'whitespace-nowrap'),
    value: c.key === 'status' ? (r) => cellText(c, r) : (r) => r[c.key],
    render: c.key === 'status' ? (r) => (r.status ? <StatusBadge status={r.status} label={r.status_label} /> : '-') : (r) => cellText(c, r),
    total: c.total ? (rows) => fmtValue(sheetTotals({ ...s, cols: [c], rows })[c.key], c.fmt) : undefined,
  }));
}

/** Sheet Excel; sheet yang punya kolom total ditutup baris TOTAL. */
function toExcel(s: ReportSheet) {
  const columns: Col[] = s.cols.map((c) => ({
    key: c.key,
    label: c.fmt === 'duration' ? `${c.label} (jam)` : c.label,
    get: (r) => (r._total ? r[c.key] ?? '' : c.key === 'status' ? cellText(c, r) : c.fmt === 'date' ? String(r[c.key] ?? '').slice(0, 10) : c.fmt === 'month' ? String(r[c.key] ?? '').slice(0, 7) : isNum(c.fmt) && r[c.key] !== null && r[c.key] !== undefined ? Number(r[c.key]) : r[c.key] ?? ''),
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
function PrintArea({ title, subtitle, scope, kpis, waiting, sheet }: { title: string; subtitle: string; scope: string; kpis: Kpi[]; waiting: ReactNode; sheet: ReportSheet }) {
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
      <p className="mt-2">{subtitle}. {waiting}</p>
      {sheet.note && <p>{sheet.note}</p>}
    </div>,
    document.body,
  );
}

export type ReportFilter = Record<string, string>;
export const DEFAULT_FILTER: ReportFilter = { period: 'THIS_MONTH', cabang_id: 'ALL' };

/** Kerangka semua laporan: filter, kartu ringkasan, tab tabel, Excel, dan cetak. */
export default function ReportView({
  id, title, subtitle = FINISH_ONLY, filter, onFilter, filterExtra, scopeExtra = [], rep, prev, rowPath,
}: {
  id: string;
  title: string;
  subtitle?: string;
  filter: ReportFilter;
  onFilter: (f: ReportFilter) => void;
  filterExtra?: ReactNode;
  /** Keterangan filter tambahan untuk judul cetakan */
  scopeExtra?: (string | undefined | false)[];
  /** null = data sedang dimuat */
  rep: ReportResult | null;
  prev: ReportResult | null;
  /** Halaman yang dibuka saat baris pengajuan diklik */
  rowPath: (row: any) => string;
}) {
  const navigate = useNavigate();
  const cabang = useCabangList();
  const [tab, setTab] = useState('rekap');
  const [detailStatus, setDetailStatus] = useState<'FINISH' | 'WAITING'>('FINISH');

  const { from, to } = filterParams(filter);
  const periodText = from && to ? `${formatDate(from)} s.d. ${formatDate(to)}` : PERIODS.find(([k]) => k === filter.period)?.[1] || '';
  const cabangText = filter.cabang_id === 'ALL' ? 'Semua cabang' : cabang.find((c) => String(c.id) === String(filter.cabang_id))?.name || '';
  const scope = [`Periode ${periodText}`, cabangText, ...scopeExtra].filter(Boolean).join(' • ');

  const doExport = () => {
    if (!rep) return;
    const detail = rep.detail.key === 'rincian' ? { ...rep.detail, rows: rep.detail.rows.filter((r) => r.status === 'FINISH') } : rep.detail;
    exportExcel(`${title.replace(/\s+/g, '_')}_${from || 'semua'}_${to || ''}`.replace(/_$/, ''), [...rep.sheets, detail, rep.attention].map(toExcel));
  };

  const waitingText = rep && rep.waiting.docs ? `${rep.waiting.docs} pengajuan senilai ${formatCurrency(rep.waiting.total)} masih menunggu approval.` : '';
  const tabs = rep ? [...rep.sheets, rep.detail, rep.attention] : [];
  const active = tabs.find((s) => s.key === tab) || tabs[0];
  const shown = active && active.key === 'rincian' ? { ...active, rows: active.rows.filter((r) => (detailStatus === 'FINISH' ? r.status === 'FINISH' : r.status !== 'FINISH')) } : active;

  return (
    <div>
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={
          <>
            <Button variant="secondary" disabled={!rep} onClick={() => window.print()}><Printer className="h-4 w-4" /> Cetak</Button>
            <Button variant="secondary" disabled={!rep} onClick={doExport}><Download className="h-4 w-4" /> Excel</Button>
          </>
        }
      />
      <Filters
        value={filter}
        onChange={onFilter}
        showStatus={false}
        showSearch={false}
        extra={filterExtra}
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
            id={`report_${id}_${shown.key}`}
            rows={shown.rows.map((r, i): any => ({ ...r, _k: i }))}
            rowKey={(r) => r._k}
            exportName={`${title} ${shown.title}`.replace(/\s+/g, '_')}
            columns={toColumns(shown)}
            onRowClick={shown.rows.some((r) => r.doc_id) ? (r) => r.doc_id && navigate(`${rowPath(r)}?id=${r.doc_id}`) : undefined}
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
          <PrintArea title={title} subtitle={subtitle} scope={scope} kpis={rep.kpis} waiting={waitingText} sheet={rep.sheets[0]} />
        </>
      )}
    </div>
  );
}
