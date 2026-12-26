// Komponen tampilan detail/approval dokumen: header ringkas, stepper alur approval,
// panel sorotan per modul (angka penting untuk approver), bagian informasi berkelompok,
// dan riwayat persetujuan. Hanya presentasi; logika approval tetap di DocDetail.
import { useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Banknote,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  FileText,
  Image as ImageIcon,
  MapPin,
  Package,
  PackagePlus,
  Pencil,
  RotateCcw,
  Send,
  TrendingDown,
  TrendingUp,
  Undo2,
  User,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { fileUrls, todayWIB, PARALLEL_STATUS, ROLE_LABELS, stepDone, type Field, type ModuleDef } from '../../shared/config';
import { FORM_LAYOUTS } from '../lib/formLayout';
import { cn, formatCurrency, formatDate, formatNumber } from '../lib/utils';
import { displayValue, useLookup } from './FieldInput';
import { StatusBadge, useToast } from './ui';
import { isImageUrl, useLightbox } from './Lightbox';

const n = (v: unknown) => Number(v) || 0;
const pct = (a: number, b: number) => (b ? (a / b) * 100 : 0);
const isImage = isImageUrl;

/** Salin teks ke clipboard (fallback untuk browser lama / non-HTTPS). */
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

export function CopyBtn({ text, label, small }: { text: string; label: string; small?: boolean }) {
  const toast = useToast();
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      title={`Salin ${label}`}
      aria-label={`Salin ${label}`}
      onClick={async () => {
        if (await copyText(text)) {
          setOk(true);
          toast.success(`${label} disalin`);
          setTimeout(() => setOk(false), 1500);
        } else toast.error('Gagal menyalin, salin manual');
      }}
      className={cn(
        small ? 'h-6 w-6' : 'h-7 w-7',
        'flex shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800',
      )}
    >
      {ok ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

// ---------------------------------------------------------------- Judul bagian
export function SectionTitle({ icon, children, right }: { icon?: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-2.5 flex flex-wrap items-center gap-2">
      {icon && <span className="flex h-6 w-6 items-center justify-center rounded-md bg-brand-50 text-brand-700 dark:bg-brand-800/20 dark:text-brand-500">{icon}</span>}
      <h4 className="text-sm font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">{children}</h4>
      {right && <div className="ml-auto">{right}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- Header dokumen
/** Judul singkat per modul (mis. nama kegiatan, nama mediator) untuk header. */
function headline(mod: ModuleDef, d: any): { title?: string; sub?: string } {
  switch (mod.key) {
    case 'service_activity':
      return { title: d.nama_kegiatan, sub: [d.kategori_kegiatan, d.lokasi_kegiatan].filter(Boolean).join(' • ') };
    case 'mediator':
      return { title: d.nama_mediator, sub: d.alamat_instansi };
    case 'sparepart':
      return { title: d.supplier, sub: d.nomor_apr ? `APR ${d.nomor_apr}` : undefined };
    case 'sparepart_stock':
      return { title: d.sumber_barang === 'Lainnya' && d.sumber_lainnya ? d.sumber_lainnya : d.sumber_barang, sub: 'Sumber barang' };
    case 'promo':
      return { title: d.nama_promo, sub: d.target_konsumen };
    case 'cancel_invoice':
      return { title: d.nama_konsumen, sub: [d.no_polisi, d.no_work_order && `WO ${d.no_work_order}`].filter(Boolean).join(' • ') };
    default:
      return {};
  }
}

const TOTAL_LABEL: Record<string, string> = {
  workshop: 'Grand Total',
  third_party: 'Total Beli',
  sparepart: 'Total Cost',
  mediator: 'Total Fee',
  service_activity: 'Total Pengeluaran',
  cancel_invoice: 'Nominal Invoice',
  sparepart_stock: 'Total Harga Jual',
  promo: 'Total Estimasi Biaya',
};

export function DocHero({ mod, doc }: { mod: ModuleDef; doc: any }) {
  const h = headline(mod, doc);
  const dateVal = doc[mod.dateField];
  return (
    <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-gradient-to-br from-white to-slate-50 dark:border-slate-800 dark:from-slate-900 dark:to-slate-900/60">
      <div className="absolute inset-y-0 left-0 w-1 bg-brand-600" />
      <div className="flex flex-col gap-4 p-4 pl-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{mod.title}</span>
            <StatusBadge status={doc.status} label={doc.status_label} />
          </div>
          <div className="mt-1 flex items-center gap-2">
            <span className="font-mono text-lg font-bold tracking-wide text-slate-900 sm:text-xl dark:text-white">{doc[mod.numberField]}</span>
            {doc[mod.numberField] && <CopyBtn text={String(doc[mod.numberField])} label="Nomor dokumen" />}
          </div>
          {h.title && <div className="mt-1 truncate text-base font-semibold text-slate-800 dark:text-slate-100">{h.title}</div>}
          {h.sub && <div className="truncate text-sm text-slate-500">{h.sub}</div>}
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
            <span className="flex items-center gap-1"><Building2 className="h-3.5 w-3.5" /> {doc.cabang_name}</span>
            <span className="flex items-center gap-1"><User className="h-3.5 w-3.5" /> {doc.nama_admin}</span>
            {dateVal && <span className="flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" /> {formatDate(String(dateVal))}</span>}
            <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> Dibuat {formatDate(doc.created_at, true)}</span>
            {doc.print_status === 'PRINTED' && <span>Dicetak {doc.printed_by} {formatDate(doc.printed_at, true)}</span>}
          </div>
        </div>
        <div className="shrink-0 rounded-xl border border-brand-100 bg-white px-4 py-3 text-left shadow-sm sm:min-w-52 sm:text-right dark:border-brand-800/40 dark:bg-slate-900">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{TOTAL_LABEL[mod.key] || 'Total'}</div>
          <div className="text-2xl font-extrabold tabular-nums text-brand-700 dark:text-brand-500">{formatCurrency(doc[mod.totalField])}</div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Stepper alur approval
export function ApprovalStepper({ data, mod }: { data: any; mod?: ModuleDef }) {
  // Tanpa approval Kabeng: tahap pertama (pengaju) sudah diwakili node "Pengajuan"
  const auto = !!mod?.autoSubmitApprove;
  const doc = data.doc;
  const steps: any[] = data.steps;
  const isParallel = doc.status === PARALLEL_STATUS;
  const approvals: string[] = doc.parallel_approvals || [];
  const curIdx = steps.findIndex((s) => s.status === doc.status);
  const lastApprove = (status: string) => data.logs.filter((l: any) => l.action === 'APPROVE' && l.status_from === status).at(-1);
  const submitLog = data.logs.filter((l: any) => l.action === 'SUBMIT').at(-1);
  const rejected = doc.status === 'REJECTED';
  const draft = doc.status === 'DRAFT';

  type Node = { key: string; label: string; state: 'done' | 'active' | 'todo' | 'rejected'; who?: string; when?: string; extra?: string };
  const nodes: Node[] = [
    {
      key: 'submit',
      label: 'Pengajuan',
      state: draft ? 'active' : 'done',
      who: submitLog?.user_name || doc.nama_admin,
      when: submitLog?.created_at,
    },
  ];
  steps.forEach((s, i) => {
    if (auto && i === 0) return;
    const done = doc.status === 'FINISH' || (isParallel ? i === 0 || stepDone(s, approvals) : curIdx > -1 && i < curIdx);
    const active = !rejected && !draft && (isParallel ? i > 0 && !done : i === curIdx);
    const log = lastApprove(s.status);
    const roleDone =
      s.parallel && !done
        ? approvals.filter((a) => a.startsWith(s.status + ':')).map((a) => ROLE_LABELS[a.split(':')[1] as keyof typeof ROLE_LABELS] || a.split(':')[1])
        : [];
    nodes.push({
      key: s.status,
      label: s.label,
      state: done ? 'done' : active ? 'active' : 'todo',
      who: done ? log?.user_name : undefined,
      when: done ? log?.created_at : undefined,
      extra: roleDone.length ? `${roleDone.join(', ')} ✓` : active ? 'Menunggu' : undefined,
    });
  });
  if (steps.length > 0) {
    const rejLog = data.logs.filter((l: any) => l.action === 'REJECT').at(-1);
    nodes.push(
      rejected
        ? { key: 'end', label: 'Ditolak', state: 'rejected', who: rejLog?.user_name, when: rejLog?.created_at }
        : { key: 'end', label: 'Selesai', state: doc.status === 'FINISH' ? 'done' : 'todo' },
    );
  }

  const dot = (st: Node['state']) =>
    st === 'done' ? (
      <CheckCircle2 className="h-5 w-5 text-emerald-600" />
    ) : st === 'active' ? (
      <Clock className="h-5 w-5 animate-pulse text-amber-500" />
    ) : st === 'rejected' ? (
      <XCircle className="h-5 w-5 text-red-600" />
    ) : (
      <Circle className="h-5 w-5 text-slate-300 dark:text-slate-600" />
    );

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Alur Persetujuan</span>
        {steps.length > 2 && <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-sky-700 dark:bg-sky-900/40 dark:text-sky-300">{auto ? 'approval paralel' : 'setelah Kabeng: paralel'}</span>}
      </div>
      <ol className="flex flex-wrap items-stretch gap-2">
        {nodes.map((nd, i) => (
          <li key={nd.key} className="flex items-center gap-2">
            {i > 0 && <span className="hidden h-px w-4 bg-slate-300 sm:block dark:bg-slate-700" />}
            <div
              className={cn(
                'flex min-w-32 items-start gap-2 rounded-lg border px-2.5 py-2',
                nd.state === 'done' && 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/50 dark:bg-emerald-950/20',
                nd.state === 'active' && 'border-amber-300 bg-amber-50 ring-2 ring-amber-100 dark:border-amber-700/60 dark:bg-amber-950/20 dark:ring-amber-900/30',
                nd.state === 'rejected' && 'border-red-200 bg-red-50 dark:border-red-900/50 dark:bg-red-950/20',
                nd.state === 'todo' && 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40',
              )}
            >
              <span className="mt-0.5">{dot(nd.state)}</span>
              <div className="min-w-0 text-xs leading-tight">
                <div className={cn('font-semibold', nd.state === 'todo' ? 'text-slate-400' : 'text-slate-800 dark:text-slate-100')}>{nd.label}</div>
                {nd.who && <div className="truncate text-slate-600 dark:text-slate-300">{nd.who}</div>}
                {nd.when && <div className="text-[10px] text-slate-400">{formatDate(nd.when, true)}</div>}
                {nd.extra && <div className={cn('text-[10px] font-medium', nd.state === 'active' ? 'text-amber-600' : 'text-slate-500')}>{nd.extra}</div>}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

// ---------------------------------------------------------------- Kartu angka (KPI)
type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'brand';
const TONES: Record<Tone, string> = {
  neutral: 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900',
  good: 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/50 dark:bg-emerald-950/20',
  warn: 'border-amber-200 bg-amber-50/70 dark:border-amber-900/50 dark:bg-amber-950/20',
  bad: 'border-red-200 bg-red-50/70 dark:border-red-900/50 dark:bg-red-950/20',
  brand: 'border-brand-100 bg-brand-50/60 dark:border-brand-800/40 dark:bg-brand-800/10',
};
const VALUE_TONES: Record<Tone, string> = {
  neutral: 'text-slate-900 dark:text-white',
  good: 'text-emerald-700 dark:text-emerald-400',
  warn: 'text-amber-700 dark:text-amber-400',
  bad: 'text-red-700 dark:text-red-400',
  brand: 'text-brand-700 dark:text-brand-500',
};
const BAR_TONES: Record<Tone, string> = {
  neutral: 'bg-slate-500',
  good: 'bg-emerald-500',
  warn: 'bg-amber-500',
  bad: 'bg-red-500',
  brand: 'bg-brand-600',
};

function Stat({
  label,
  value,
  sub,
  tone = 'neutral',
  bar,
  icon,
  className,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: Tone;
  bar?: number;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('rounded-xl border p-3', TONES[tone], className)}>
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {icon}
        {label}
      </div>
      <div className={cn('mt-1 text-lg font-extrabold tabular-nums leading-tight sm:text-xl', VALUE_TONES[tone])}>{value}</div>
      {bar !== undefined && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-700">
          <div className={cn('h-full rounded-full', BAR_TONES[tone])} style={{ width: `${Math.max(0, Math.min(100, bar))}%` }} />
        </div>
      )}
      {sub && <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{sub}</div>}
    </div>
  );
}

const achTone = (p: number, hasTarget: boolean): Tone => (!hasTarget ? 'neutral' : p >= 100 ? 'good' : p >= 80 ? 'warn' : 'bad');
const achText = (p: number, hasTarget: boolean) =>
  !hasTarget ? 'Target belum diisi' : p >= 100 ? 'Melampaui target' : p >= 80 ? 'Mendekati target' : 'Di bawah target';

function ItemsInfo({ items }: { items: any[] }) {
  const ok = items.filter((it) => it.is_approved === undefined || it.is_approved === null || !!Number(it.is_approved)).length;
  return (
    <>
      {items.length} item{ok !== items.length && <span className="font-semibold text-red-600"> • {items.length - ok} tidak disetujui</span>}
    </>
  );
}

// ---------------------------------------------------------------- Sorotan per modul
export function ModuleHighlights({ mod, data }: { mod: ModuleDef; data: any }) {
  const d = data.doc;
  const items: any[] = data.items || [];

  if (mod.key === 'service_activity') {
    const tRev = n(d.target_revenue);
    const aRev = n(d.actual_revenue);
    const ach = n(d.achievement_rate) || pct(aRev, tRev);
    const tUe = n(d.target_unit_entry);
    const aUe = n(d.actual_unit_entry);
    const uePct = pct(aUe, tUe);
    const biaya = n(d.total_pengeluaran);
    const laba = n(d.laba_operasional);
    const jasa = n(d.pendapatan_jasa);
    const part = n(d.pendapatan_part);
    const ratio = biaya ? aRev / biaya : 0;
    const tone = achTone(ach, tRev > 0);
    return (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {/* Pencapaian revenue (sorotan utama) */}
        <div className={cn('col-span-2 rounded-xl border p-4', TONES[tone])}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Achievement Revenue</div>
              <div className={cn('mt-0.5 flex items-center gap-2 text-4xl font-extrabold tabular-nums', VALUE_TONES[tone])}>
                {formatNumber(ach)}%
                {tRev > 0 && (ach >= 100 ? <TrendingUp className="h-7 w-7" /> : <TrendingDown className="h-7 w-7" />)}
              </div>
              <div className={cn('text-xs font-semibold', VALUE_TONES[tone])}>{achText(ach, tRev > 0)}</div>
            </div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-right text-sm">
              <span className="text-slate-500">Target</span>
              <span className="font-semibold tabular-nums">{formatCurrency(tRev)}</span>
              <span className="text-slate-500">Actual</span>
              <span className="font-bold tabular-nums">{formatCurrency(aRev)}</span>
              <span className="text-slate-500">Selisih</span>
              <span className={cn('font-semibold tabular-nums', aRev - tRev < 0 ? 'text-red-600' : 'text-emerald-600')}>
                {aRev - tRev >= 0 ? '+' : '-'}
                {formatCurrency(Math.abs(aRev - tRev))}
              </span>
            </div>
          </div>
          <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-700">
            <div className={cn('h-full rounded-full', BAR_TONES[tone])} style={{ width: `${Math.max(0, Math.min(100, ach))}%` }} />
          </div>
          {/* Komposisi revenue: jasa vs part */}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-sky-500" /> Jasa <b className="tabular-nums">{formatCurrency(jasa)}</b></span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-violet-500" /> Part <b className="tabular-nums">{formatCurrency(part)}</b></span>
            {aRev > 0 && (
              <div className="flex h-1.5 min-w-24 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div className="bg-sky-500" style={{ width: `${pct(jasa, aRev)}%` }} />
                <div className="bg-violet-500" style={{ width: `${pct(part, aRev)}%` }} />
              </div>
            )}
          </div>
        </div>
        <Stat
          className="col-span-2 lg:col-span-1"
          label="Unit Entry"
          icon={<Users className="h-3.5 w-3.5" />}
          tone={achTone(uePct, tUe > 0)}
          value={
            <>
              {formatNumber(aUe)} <span className="text-sm font-semibold text-slate-400">/ {formatNumber(tUe)} UE</span>
            </>
          }
          bar={tUe ? uePct : undefined}
          sub={
            <>
              <div>{tUe ? `${formatNumber(uePct)}% dari target • ${achText(uePct, true)}` : 'Target belum diisi'}</div>
              {aUe > 0 && (
                <div className="mt-2 flex items-center justify-between border-t border-slate-200/70 pt-2 dark:border-slate-700">
                  <span>Revenue per unit</span>
                  <b className="tabular-nums text-slate-700 dark:text-slate-200">{formatCurrency(Math.round(aRev / aUe))}</b>
                </div>
              )}
            </>
          }
        />
        <Stat
          label="Total Pengeluaran"
          icon={<Wallet className="h-3.5 w-3.5" />}
          tone="brand"
          value={formatCurrency(biaya)}
          sub={<ItemsInfo items={items} />}
        />
        <Stat label="Cost per Unit" icon={<Package className="h-3.5 w-3.5" />} value={formatCurrency(d.cost_per_unit)} sub="Biaya ÷ actual unit entry" />
        <Stat
          className="col-span-2 lg:col-span-1"
          label="Laba Operasional"
          icon={laba < 0 ? <TrendingDown className="h-3.5 w-3.5" /> : <TrendingUp className="h-3.5 w-3.5" />}
          tone={laba < 0 ? 'bad' : 'good'}
          value={formatCurrency(laba)}
          sub={biaya ? `Revenue ${formatNumber(ratio)}× biaya` : 'Actual revenue − pengeluaran'}
        />
      </div>
    );
  }

  if (mod.key === 'workshop') {
    const dates = items.map((it) => String(it.tanggal_transaksi || '').slice(0, 10)).filter(Boolean).sort();
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Grand Total" icon={<Wallet className="h-3.5 w-3.5" />} tone="brand" value={formatCurrency(d.grand_total)} sub="Total item disetujui" />
        <Stat label="Jumlah Item" icon={<FileText className="h-3.5 w-3.5" />} value={items.length} sub={<ItemsInfo items={items} />} />
        <Stat
          label="Periode Transaksi"
          icon={<CalendarDays className="h-3.5 w-3.5" />}
          value={<span className="text-base">{dates.length ? (dates[0] === dates.at(-1) ? formatDate(dates[0]) : `${formatDate(dates[0])} – ${formatDate(dates.at(-1))}`) : '-'}</span>}
        />
      </div>
    );
  }

  if (mod.key === 'third_party' || mod.key === 'sparepart') {
    const beli = n(mod.key === 'sparepart' ? d.grand_total_cost : d.grand_total_beli);
    const jual = n(d.grand_total_jual);
    const margin = jual - beli;
    const mPct = pct(margin, jual);
    const vendors = new Set(items.map((it) => it.nama_vendor || it.supplier).filter(Boolean)).size;
    const qty = items.reduce((s, it) => s + n(it.qty), 0);
    return (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={mod.key === 'sparepart' ? 'Total Cost' : 'Total Beli'} icon={<Wallet className="h-3.5 w-3.5" />} tone="brand" value={formatCurrency(beli)} />
        <Stat label="Total Jual" icon={<Banknote className="h-3.5 w-3.5" />} value={formatCurrency(jual)} />
        <Stat
          label="Margin"
          icon={margin < 0 ? <TrendingDown className="h-3.5 w-3.5" /> : <TrendingUp className="h-3.5 w-3.5" />}
          tone={!jual ? 'neutral' : margin < 0 ? 'bad' : mPct < 10 ? 'warn' : 'good'}
          value={formatCurrency(margin)}
          sub={jual ? `${formatNumber(mPct)}% dari harga jual` : 'Harga jual belum diisi'}
        />
        <Stat
          label={mod.key === 'sparepart' ? 'Jumlah Part' : 'Jumlah Pekerjaan'}
          icon={<Package className="h-3.5 w-3.5" />}
          value={items.length}
          sub={
            <>
              <ItemsInfo items={items} />
              {mod.key === 'sparepart' ? ` • ${formatNumber(qty)} pcs${vendors > 1 ? ` • ${vendors} vendor` : ''}` : vendors ? ` • ${vendors} vendor` : ''}
            </>
          }
        />
      </div>
    );
  }

  if (mod.key === 'promo') {
    const today = todayWIB();
    const mulai = String(d.berlaku_mulai || '').slice(0, 10);
    const selesai = String(d.berlaku_selesai || '').slice(0, 10);
    const fase = !mulai ? '' : today < mulai ? 'Belum dimulai' : selesai && today > selesai ? 'Sudah berakhir' : 'Sedang berlangsung';
    const ok = items.filter((it) => it.is_approved === undefined || it.is_approved === null || !!Number(it.is_approved));
    const maxDisc = ok.reduce((m, it) => Math.max(m, n(it.diskon_persen)), 0);
    const terisi = d.actual_ue !== null && d.actual_ue !== undefined && d.actual_ue !== '';
    return (
      <div className={cn('grid grid-cols-2 gap-3', terisi || fase === 'Sudah berakhir' ? 'lg:grid-cols-4' : 'lg:grid-cols-3')}>
        <Stat
          label="Total Estimasi Biaya"
          icon={<Banknote className="h-3.5 w-3.5" />}
          tone="brand"
          value={formatCurrency(n(d.total_estimasi_biaya))}
          sub={`${formatCurrency(n(d.biaya_per_unit))} / unit × ${formatNumber(n(d.target_ue))} unit`}
          className="col-span-2 lg:col-span-1"
        />
        <Stat
          label="Masa Berlaku"
          icon={<CalendarDays className="h-3.5 w-3.5" />}
          value={<span className="text-base sm:text-lg">{formatDate(mulai)} – {formatDate(selesai)}</span>}
          sub={fase}
          tone={fase === 'Sedang berlangsung' ? 'good' : fase === 'Sudah berakhir' ? 'warn' : 'neutral'}
        />
        <Stat
          label="Part Promo"
          icon={<Package className="h-3.5 w-3.5" />}
          value={ok.length}
          sub={
            <>
              <ItemsInfo items={items} />
              {maxDisc > 0 && <> • diskon s.d. {formatNumber(maxDisc)}%</>}
            </>
          }
        />
        {(terisi || (d.status === 'FINISH' && fase === 'Sudah berakhir')) && (
          <Stat
            label="Actual UE"
            icon={<Users className="h-3.5 w-3.5" />}
            tone={terisi ? 'good' : 'warn'}
            value={terisi ? `${formatNumber(n(d.actual_ue))} unit` : 'Belum diisi'}
            sub={terisi && n(d.target_ue) ? `${formatNumber(Math.round((n(d.actual_ue) / n(d.target_ue)) * 1000) / 10)}% dari target ${formatNumber(n(d.target_ue))} unit` : 'Wajib diisi cabang'}
          />
        )}
      </div>
    );
  }

  if (mod.key === 'sparepart_stock') {
    const qty = items.reduce((s, it) => s + n(it.qty), 0);
    return (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total Harga Jual" icon={<Banknote className="h-3.5 w-3.5" />} tone="brand" value={formatCurrency(n(d.grand_total))} sub="Jumlah Sub Total (Qty × Harga Jual)" />
        <Stat label="Total Harga Beli" icon={<Wallet className="h-3.5 w-3.5" />} value={formatCurrency(n(d.grand_total_beli))} sub={n(d.grand_total_beli) ? 'Jumlah Qty × Harga Beli' : 'Harga beli belum diisi'} />
        <Stat
          label="Jumlah Part"
          icon={<PackagePlus className="h-3.5 w-3.5" />}
          value={items.length}
          sub={
            <>
              <ItemsInfo items={items} /> • {formatNumber(qty)} pcs
            </>
          }
        />
        <Stat
          label="No. Good Received"
          icon={<FileText className="h-3.5 w-3.5" />}
          tone={d.no_good_received ? 'good' : d.status === 'FINISH' ? 'warn' : 'neutral'}
          value={<span className="font-mono text-base">{d.no_good_received || (d.status === 'FINISH' ? 'Belum diisi' : '-')}</span>}
          sub={d.no_good_received ? undefined : d.status === 'FINISH' ? 'Wajib diisi Admin Cabang' : 'Diisi Admin Cabang setelah disetujui'}
        />
      </div>
    );
  }

  if (mod.key === 'mediator') {
    const cash = String(d.payment_method || '').toUpperCase() === 'CASH';
    return (
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <Stat
          label="Grand Total Fee"
          icon={<Wallet className="h-3.5 w-3.5" />}
          tone="brand"
          value={formatCurrency(d.grand_total)}
          sub={`${formatNumber(d.total_unit)} unit × ${formatCurrency(d.fee_perunit)}`}
        />
        <div className={cn('rounded-xl border p-3 lg:col-span-2', cash ? TONES.warn : TONES.neutral)}>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <Banknote className="h-3.5 w-3.5" /> Pembayaran
            <span className={cn('ml-1 rounded-full px-2 py-0.5 text-[10px] font-bold', cash ? 'bg-amber-200 text-amber-900' : 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300')}>
              {cash ? 'CASH' : 'TRANSFER'}
            </span>
            {d.status === 'FINISH' && (
              <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-bold normal-case', d.tanggal_bayar ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200')}>
                {d.tanggal_bayar ? `Dibayar ${formatDate(d.tanggal_bayar)}` : 'Belum dibayar'}
              </span>
            )}
          </div>
          {cash ? (
            <div className="mt-2 flex items-start gap-2 text-sm text-amber-900 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-semibold">Dibayar tunai</div>
                <div className="whitespace-pre-wrap">{d.alasan_cash || '-'}</div>
              </div>
            </div>
          ) : (
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div>
                <div className="text-xs text-slate-500">Bank</div>
                <div className="font-semibold">{d.bank_name || '-'}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">No. Rekening</div>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-base font-bold tracking-wide">{d.bank_account_no || '-'}</span>
                  {d.bank_account_no && <CopyBtn text={String(d.bank_account_no)} label="No. rekening" />}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Atas Nama</div>
                <div className="font-semibold">{d.bank_account_name || '-'}</div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (mod.key === 'cancel_invoice') {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Nominal Invoice" icon={<Wallet className="h-3.5 w-3.5" />} tone="brand" value={formatCurrency(d.amount)} />
        <Stat label="Alasan Cancel" icon={<AlertTriangle className="h-3.5 w-3.5" />} tone="warn" value={<span className="text-base">{d.alasan_cancel || '-'}</span>} />
        <Stat
          label="Invoice Pengganti"
          icon={<FileText className="h-3.5 w-3.5" />}
          tone={d.no_invoice_pengganti ? 'good' : 'neutral'}
          value={<span className="font-mono text-base">{d.no_invoice_pengganti || 'Belum ada'}</span>}
        />
      </div>
    );
  }
  return null;
}

// ---------------------------------------------------------------- Bagian informasi berkelompok
/** Field yang sudah tampil di header/sorotan sehingga tidak diulang di bagian informasi. */
const SHOWN_ELSEWHERE: Record<string, string[]> = {
  workshop: ['no_pengajuan', 'tanggal_deklarasi', 'grand_total'],
  third_party: ['no_pengajuan', 'tanggal_deklarasi', 'grand_total_beli', 'grand_total_jual'],
  sparepart_stock: ['no_pengajuan', 'grand_total', 'grand_total_beli', 'total_qty', 'no_good_received'],
  promo: ['no_pengajuan', 'nama_promo', 'total_estimasi_biaya', 'actual_ue'],
  sparepart: ['no_pengajuan', 'grand_total_cost', 'grand_total_jual', 'supplier', 'supplier_id', 'nomor_apr'],
  mediator: ['no_pengajuan', 'mediator_id', 'nama_mediator', 'grand_total', 'total_unit', 'payment_method', 'alasan_cash', 'bank_name', 'bank_account_no', 'bank_account_name', 'tanggal_bayar'],
  service_activity: [
    'nomor_deklarasi',
    'nama_kegiatan',
    'target_unit_entry',
    'actual_unit_entry',
    'target_revenue',
    'pendapatan_jasa',
    'pendapatan_part',
    'actual_revenue',
    'achievement_rate',
    'total_pengeluaran',
    'cost_per_unit',
    'laba_operasional',
  ],
  cancel_invoice: ['no_pengajuan', 'no_invoice', 'no_invoice_2', 'amount', 'alasan_cancel', 'no_invoice_pengganti'],
};

const SECTION_ICONS: Record<string, ReactNode> = {
  team: <Users className="h-3.5 w-3.5" />,
  when: <MapPin className="h-3.5 w-3.5" />,
  att: <ImageIcon className="h-3.5 w-3.5" />,
  sk: <ImageIcon className="h-3.5 w-3.5" />,
  cost: <Banknote className="h-3.5 w-3.5" />,
  notes: <FileText className="h-3.5 w-3.5" />,
};

function LookupValue({ f, v }: { f: Field; v: any }) {
  const rows = useLookup(f.type === 'lookup' ? f.lookup : undefined);
  return <>{displayValue(f, v, rows)}</>;
}

function Attachments({ urls, title }: { urls: string[]; title?: string }) {
  const lb = useLightbox(title);
  if (!urls.length) return <span className="text-slate-400">Tidak ada lampiran</span>;
  return (
    <div className="flex flex-wrap gap-2">
      {lb.node}
      {urls.map((u, i) =>
        isImage(u) ? (
          <a
            key={u}
            href={u}
            title="Lihat foto"
            onClick={(e) => {
              if (e.ctrlKey || e.metaKey) return;
              e.preventDefault();
              const imgs = urls.filter(isImage);
              lb.show(imgs, imgs.indexOf(u));
            }}
            className="group relative block h-24 w-32 cursor-zoom-in overflow-hidden rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800"
          >
            <img src={u} alt={`Lampiran ${i + 1}`} loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />
            <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 text-[10px] font-medium text-white">Foto {i + 1}</span>
          </a>
        ) : (
          <a key={u} href={u} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50 dark:border-slate-700">
            <FileText className="h-4 w-4" /> {urls.length > 1 ? `Lihat file ${i + 1}` : 'Lihat file'}
          </a>
        ),
      )}
    </div>
  );
}

function FieldValue({ f, v }: { f: Field; v: any }) {
  if (f.type === 'file') return <Attachments urls={fileUrls(v)} title={f.label} />;
  if (f.name === 'tim_peserta') {
    const rows = String(v ?? '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    if (!rows.length) return <>-</>;
    return (
      <div className="flex flex-wrap gap-1.5">
        {rows.map((r, i) => {
          const [nama, ...jab] = r.split(/\s+-\s+/);
          return (
            <span key={i} className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800">
              <User className="h-3 w-3 text-slate-400" />
              <b>{nama}</b>
              {jab.length > 0 && <span className="text-slate-500">• {jab.join(' - ')}</span>}
            </span>
          );
        })}
      </div>
    );
  }
  return <LookupValue f={f} v={v} />;
}

export function InfoSections({ mod, doc }: { mod: ModuleDef; doc: any }) {
  const layout = FORM_LAYOUTS[mod.key];
  const skip = new Set(SHOWN_ELSEWHERE[mod.key] || []);
  const byName = Object.fromEntries(mod.headerFields.map((f) => [f.name, f]));
  const visible = (f: Field) => {
    if (skip.has(f.name)) return false;
    const v = doc[f.name];
    const empty = v === null || v === undefined || v === '';
    if (f.legacy && empty) return false;
    const vw = layout?.visibleWhen?.[f.name];
    if (vw && !vw(doc)) return false;
    return true;
  };
  const used = new Set<string>();
  const groups: { key: string; title: string; fields: Field[] }[] = [];
  for (const s of layout?.sections || []) {
    if (s.items || !s.fields) continue;
    const fs = s.fields.filter((x) => x !== '__cabang' && byName[x]).map((x) => byName[x]);
    fs.forEach((f) => used.add(f.name));
    const shown = fs.filter(visible);
    if (shown.length) groups.push({ key: s.key, title: s.key === 'gate' ? 'Mediator' : s.title, fields: shown });
  }
  const rest = mod.headerFields.filter((f) => !used.has(f.name) && visible(f));
  if (rest.length) groups.push({ key: 'other', title: groups.length ? 'Informasi Lainnya' : 'Informasi Pengajuan', fields: rest });
  if (!groups.length) return null;

  // Bagian dengan field lebar (textarea/file) memakai satu kolom penuh
  const isWide = (g: (typeof groups)[number]) => g.fields.some((f) => f.type === 'textarea' || f.type === 'file' || (f.span || 1) > 1) || g.fields.length > 4;
  // Bagian sempit hanya berdampingan bila ada pasangan sempit di sebelahnya; selain itu dibuat penuh
  const wideSet = new Set<string>();
  for (let i = 0; i < groups.length; i++) {
    if (isWide(groups[i])) wideSet.add(groups[i].key);
    else if (i + 1 < groups.length && !isWide(groups[i + 1])) i++;
    else wideSet.add(groups[i].key);
  }
  const wide = (g: (typeof groups)[number]) => wideSet.has(g.key);

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      {groups.map((g) => (
        <div key={g.key} className={cn('rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900', wide(g) && 'lg:col-span-2')}>
          <div className="mb-2.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {SECTION_ICONS[g.key] || <FileText className="h-3.5 w-3.5" />}
            {g.title}
          </div>
          <dl className={cn('grid grid-cols-2 gap-x-4 gap-y-3', wide(g) && 'md:grid-cols-4')}>
            {g.fields.map((f) => (
              <div key={f.name} className={cn(f.type === 'textarea' || f.type === 'file' || (f.span || 1) > 1 ? 'col-span-2' : '')}>
                {!(g.fields.length === 1 && g.title.toLowerCase() === f.label.replace(/\s*\(.*\)$/, '').toLowerCase()) && (
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{f.label.replace(/\s*\(satu nama.*\)$/i, '')}</dt>
                )}
                <dd className="mt-0.5 whitespace-pre-wrap text-sm font-semibold text-slate-800 dark:text-slate-100">
                  <FieldValue f={f} v={doc[f.name]} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Riwayat persetujuan
const ACTION_STYLE: Record<string, { icon: ReactNode; cls: string }> = {
  CREATE: { icon: <Pencil className="h-3.5 w-3.5" />, cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' },
  SUBMIT: { icon: <Send className="h-3.5 w-3.5" />, cls: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300' },
  APPROVE: { icon: <Check className="h-3.5 w-3.5" />, cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' },
  REJECT: { icon: <X className="h-3.5 w-3.5" />, cls: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300' },
  REVISION: { icon: <RotateCcw className="h-3.5 w-3.5" />, cls: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' },
  ROLLBACK: { icon: <Undo2 className="h-3.5 w-3.5" />, cls: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' },
  REPLACEMENT: { icon: <FileText className="h-3.5 w-3.5" />, cls: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300' },
  AUTO_FINISH: { icon: <Check className="h-3.5 w-3.5" />, cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' },
};

export function HistoryTimeline({ logs, actionLabel }: { logs: any[]; actionLabel: Record<string, string> }) {
  if (!logs.length) return <div className="text-sm text-slate-400">Belum ada riwayat</div>;
  return (
    <ol className="relative space-y-3 before:absolute before:bottom-2 before:left-3 before:top-2 before:w-px before:bg-slate-200 dark:before:bg-slate-700">
      {logs.map((l) => {
        const st = ACTION_STYLE[l.action] || ACTION_STYLE.CREATE;
        return (
          <li key={l.id} className="relative flex gap-3">
            <span className={cn('z-[1] flex h-6 w-6 shrink-0 items-center justify-center rounded-full ring-4 ring-white dark:ring-slate-900', st.cls)}>{st.icon}</span>
            <div className="min-w-0 flex-1 text-sm">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <b>{l.user_name}</b>
                <span className="text-xs text-slate-500">{ROLE_LABELS[l.role as keyof typeof ROLE_LABELS] || l.role}</span>
                <span className="text-slate-600 dark:text-slate-300">{actionLabel[l.action] || l.action}</span>
                {l.status_to && l.status_from !== l.status_to && <StatusBadge status={l.status_to} label={l.status_label} />}
                <span className="ml-auto text-xs text-slate-400">{formatDate(l.created_at, true)}</span>
              </div>
              {l.notes && <div className="mt-1 whitespace-pre-line rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs italic text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">“{l.notes}”</div>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
