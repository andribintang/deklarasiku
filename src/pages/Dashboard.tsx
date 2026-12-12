import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarCheck,
  CheckCircle2,
  Clock,
  FileText,
  FileX,
  HandCoins,
  Hourglass,
  Inbox,
  Megaphone,
  Package,
  PackagePlus,
  Plus,
  RefreshCw,
  Timer,
  Truck,
  Wrench,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import { api } from '../lib/api';
import { cn, formatCurrency, formatDate, periodRange } from '../lib/utils';
import { MODULE_LIST, MODULES, ROLE_LABELS, isBranchRole, type ModuleDef, type ModuleKey } from '../../shared/config';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { Spinner, StatusBadge } from '../components/ui';
import DocDetail from '../components/DocDetail';

// Warna identitas modul (urutan tetap, lolos uji buta warna untuk latar terang & gelap)
const COLORS_LIGHT: Record<ModuleKey, string> = {
  workshop: '#b91c1c',
  third_party: '#d97706',
  sparepart: '#2563eb',
  mediator: '#059669',
  service_activity: '#7c3aed',
  cancel_invoice: '#0891b2',
  sparepart_stock: '#475569',
  promo: '#ea580c',
};
const COLORS_DARK: Record<ModuleKey, string> = {
  workshop: '#e11d48',
  third_party: '#d97706',
  sparepart: '#3b82f6',
  mediator: '#059669',
  service_activity: '#8b5cf6',
  cancel_invoice: '#0891b2',
  sparepart_stock: '#94a3b8',
  promo: '#fb923c',
};
const ICONS: Record<ModuleKey, LucideIcon> = {
  workshop: Wrench,
  third_party: Truck,
  sparepart: Package,
  mediator: HandCoins,
  service_activity: CalendarCheck,
  cancel_invoice: FileX,
  sparepart_stock: PackagePlus,
  promo: Megaphone,
};

const PERIODS: [string, string][] = [
  ['THIS_MONTH', 'Bulan Ini'],
  ['LAST_MONTH', 'Bulan Lalu'],
  ['THIS_YEAR', 'Tahun Ini'],
  ['ALL', 'Semua'],
];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const ymLabel = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`;

/** Rp 1,2 jt / Rp 350 rb - ringkas untuk kartu & sumbu. */
function shortMoney(v: number) {
  const a = Math.abs(v);
  if (a >= 1e9) return `Rp ${(v / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 })} M`;
  if (a >= 1e6) return `Rp ${(v / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`;
  if (a >= 1e3) return `Rp ${(v / 1e3).toLocaleString('id-ID', { maximumFractionDigits: 0 })} rb`;
  return `Rp ${v.toLocaleString('id-ID')}`;
}
const axisMoney = (v: number) => (v >= 1e9 ? `${v / 1e9}M` : v >= 1e6 ? `${v / 1e6}jt` : v >= 1e3 ? `${v / 1e3}rb` : String(v));
function duration(hours: number | null) {
  if (hours == null) return '-';
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} mnt`;
  if (hours < 48) return `${hours.toLocaleString('id-ID', { maximumFractionDigits: 1 })} jam`;
  return `${(hours / 24).toLocaleString('id-ID', { maximumFractionDigits: 1 })} hari`;
}
function ageDays(d?: string) {
  if (!d) return 0;
  return Math.max(0, (Date.now() - new Date(d).getTime()) / 86400000);
}
function ageText(d?: string) {
  const days = ageDays(d);
  if (days < 1 / 24) return 'baru saja';
  if (days < 1) return `${Math.floor(days * 24)} jam`;
  return `${Math.floor(days)} hari`;
}
function greeting() {
  const h = new Date().getHours();
  return h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 18 ? 'Selamat sore' : 'Selamat malam';
}
const legendText = (v: string) => <span className="text-slate-600 dark:text-slate-300">{v}</span>;
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

type ModStat = {
  byStatus: { status: string; n: number; total: number }[];
  avgHours: number | null;
  running: number;
  waitingKabeng: number;
  waitingParallel: number;
  parallel: { label: string; n: number }[];
};

function summarize(s?: ModStat) {
  const r = { n: 0, total: 0, waiting: 0, waitingTotal: 0, finish: 0, finishTotal: 0, rejected: 0, rejectedTotal: 0 };
  for (const x of s?.byStatus || []) {
    r.n += x.n;
    r.total += x.total;
    if (x.status.startsWith('WAITING')) {
      r.waiting += x.n;
      r.waitingTotal += x.total;
    } else if (x.status === 'FINISH') {
      r.finish += x.n;
      r.finishTotal += x.total;
    } else if (x.status === 'REJECTED') {
      r.rejected += x.n;
      r.rejectedTotal += x.total;
    }
  }
  return r;
}

export default function Dashboard() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const navigate = useNavigate();
  const COLORS = theme === 'dark' ? COLORS_DARK : COLORS_LIGHT;
  const [period, setPeriod] = useState('THIS_MONTH');
  const [cabang, setCabang] = useState('ALL');
  const [cabangList, setCabangList] = useState<{ id: number; name: string }[]>([]);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<{ mod: ModuleDef; id: number } | null>(null);
  const branchUser = isBranchRole(user!.role);
  const isApprover = user!.role !== 'ADMIN_CABANG';

  const load = useCallback(() => {
    setLoading(true);
    api
      .get('/reports/dashboard', { params: { ...periodRange(period), cabang_id: cabang } })
      .then((r) => setData(r.data))
      .finally(() => setLoading(false));
  }, [period, cabang]);
  useEffect(() => {
    setData(null);
    load();
  }, [load]);
  useEffect(() => {
    if (!branchUser) api.get('/master/cabang').then((r) => setCabangList(r.data)).catch(() => {});
  }, [branchUser]);
  // Segarkan otomatis tiap 60 detik
  useEffect(() => {
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  const mods = useMemo(() => MODULE_LIST.filter((m) => data?.modules?.[m.key]), [data]);
  const totals = useMemo(() => {
    const t = { n: 0, waiting: 0, waitingTotal: 0, finish: 0, finishTotal: 0, rejected: 0, rejectedTotal: 0, total: 0, hoursSum: 0, hoursN: 0 };
    for (const m of mods) {
      const s = summarize(data.modules[m.key]);
      t.n += s.n;
      t.waiting += s.waiting;
      t.finish += s.finish;
      t.rejected += s.rejected;
      // Nominal biaya: Cancel Invoice bukan pengeluaran, dihitung terpisah
      if (m.key !== 'cancel_invoice') {
        t.total += s.total;
        t.waitingTotal += s.waitingTotal;
        t.finishTotal += s.finishTotal;
        t.rejectedTotal += s.rejectedTotal;
      }
      const h = data.modules[m.key].avgHours;
      if (h != null && s.finish) {
        t.hoursSum += h * s.finish;
        t.hoursN += s.finish;
      }
    }
    return t;
  }, [data, mods]);

  const creatable = MODULE_LIST.filter((m) => !m.deniedRoles?.includes(user!.role) && (!m.createRoles || m.createRoles.includes(user!.role)));
  const periodLabel = PERIODS.find((p) => p[0] === period)?.[1];
  const scopeLabel = branchUser
    ? data?.branches?.map((b: any) => b.name).join(', ') || 'Cabang Anda'
    : cabang === 'ALL'
      ? 'Semua cabang'
      : cabangList.find((c) => String(c.id) === cabang)?.name || 'Cabang';

  return (
    <div className="space-y-4">
      {/* ------------------------------------------------ hero */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-800 via-brand-700 to-slate-900 p-4 text-white shadow-lg sm:p-6">
        <div className="pointer-events-none absolute -top-24 -right-16 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-28 left-1/3 h-56 w-56 rounded-full bg-amber-400/10 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-medium uppercase tracking-widest text-white/60">
              {new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </div>
            <h1 className="mt-1 truncate text-xl font-bold sm:text-2xl">
              {greeting()}, {user?.display_name}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-white/75">
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold">{ROLE_LABELS[user!.role]}</span>
              <span className="inline-flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5" />
                <span className="line-clamp-1">{scopeLabel}</span>
              </span>
            </div>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="flex flex-1 rounded-xl bg-white/10 p-1 backdrop-blur sm:flex-none">
              {PERIODS.map(([k, l]) => (
                <button
                  key={k}
                  onClick={() => setPeriod(k)}
                  className={cn(
                    'flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:flex-none',
                    period === k ? 'bg-white text-brand-800 shadow' : 'text-white/80 hover:bg-white/10',
                  )}
                >
                  {l}
                </button>
              ))}
            </div>
            {cabangList.length > 1 && (
              <select
                value={cabang}
                onChange={(e) => setCabang(e.target.value)}
                className="h-9 flex-1 rounded-xl border-0 bg-white/10 px-3 text-xs font-semibold text-white outline-none backdrop-blur sm:w-48 sm:flex-none [&>option]:text-slate-800"
                aria-label="Filter cabang"
              >
                <option value="ALL">Semua Cabang</option>
                {cabangList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
            <button
              onClick={load}
              className="grid h-9 w-9 place-items-center rounded-xl bg-white/10 transition hover:bg-white/20"
              title="Muat ulang"
              aria-label="Muat ulang"
            >
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
            </button>
          </div>
        </div>

        <div className="relative mt-5 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
          <HeroKpi icon={FileText} label="Total Pengajuan" value={data ? totals.n.toLocaleString('id-ID') : '…'} sub={data ? `${shortMoney(totals.total)} · ${periodLabel}` : ''} />
          <HeroKpi
            icon={Hourglass}
            label="Dalam Proses"
            value={data ? totals.waiting.toLocaleString('id-ID') : '…'}
            sub={data ? shortMoney(totals.waitingTotal) : ''}
            accent="text-amber-300"
          />
          <HeroKpi
            icon={CheckCircle2}
            label="Disetujui"
            value={data ? shortMoney(totals.finishTotal) : '…'}
            sub={data ? `${totals.finish} dokumen · ${pct(totals.finish, totals.finish + totals.rejected)}% approval rate` : ''}
            accent="text-emerald-300"
          />
          <HeroKpi
            icon={Timer}
            label="Rata-rata Selesai"
            value={data ? duration(totals.hoursN ? totals.hoursSum / totals.hoursN : null) : '…'}
            sub={data ? `${totals.rejected} ditolak (${pct(totals.rejected, totals.finish + totals.rejected)}%)` : ''}
            accent="text-sky-300"
          />
        </div>
      </section>

      {!data ? (
        <Spinner />
      ) : (
        <>
          {/* ------------------------------------------------ antrean + status paralel */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            {isApprover ? (
              <Panel
                className="xl:col-span-2"
                icon={Inbox}
                title="Menunggu Tindakan Saya"
                badge={data.queue.total ? `${data.queue.total} dokumen` : undefined}
                action={
                  data.queue.total > 0 && (
                    <Link to="/approval-center" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline dark:text-brand-500">
                      Approval Center <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )
                }
              >
                {data.queue.items.length ? (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.queue.items.map((r: any) => (
                      <QueueRow key={`${r.module}-${r.id}`} r={r} color={COLORS[r.module as ModuleKey]} onOpen={() => setOpen({ mod: MODULES[r.module as ModuleKey], id: r.id })} />
                    ))}
                  </ul>
                ) : (
                  <AllClear />
                )}
              </Panel>
            ) : (
              <Panel className="xl:col-span-2" icon={FileText} title="Pengajuan Saya" badge="semua waktu">
                <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-4">
                  <MiniStat label="Dalam proses" value={data.mine.WAITING} tone="amber" icon={Hourglass} />
                  <MiniStat label="Selesai" value={data.mine.FINISH} tone="emerald" icon={CheckCircle2} />
                  <MiniStat label="Ditolak / revisi" value={data.mine.REJECTED} tone="red" icon={XCircle} />
                  <MiniStat label="Draft" value={data.mine.DRAFT} tone="slate" icon={FileText} />
                </div>
                {creatable.length > 0 && (
                  <div className="border-t border-slate-100 p-4 dark:border-slate-800">
                    <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Buat pengajuan baru</div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {creatable.map((m) => {
                        const Icon = ICONS[m.key];
                        return (
                          <Link
                            key={m.key}
                            to={`${m.path}/new`}
                            className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium transition hover:border-brand-500 hover:bg-brand-50 dark:border-slate-700 dark:hover:bg-slate-800"
                          >
                            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-white" style={{ background: COLORS[m.key] }}>
                              <Icon className="h-4 w-4" />
                            </span>
                            <span className="min-w-0 flex-1 truncate">{m.shortTitle}</span>
                            <Plus className="h-4 w-4 shrink-0 text-slate-400" />
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                )}
              </Panel>
            )}

            <Panel icon={Clock} title="Status Approval" badge="saat ini">
              <div className="p-4">
                <Aging aging={data.aging} />
                <div className="mt-5 mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Menunggu persetujuan dari</div>
                {data.bottleneck.length ? (
                  <ul className="space-y-2.5">
                    {data.bottleneck.slice(0, 7).map((b: any) => (
                      <BottleneckRow key={b.label} b={b} max={data.bottleneck[0].n} />
                    ))}
                  </ul>
                ) : (
                  <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-900/20 dark:text-emerald-300">Tidak ada pengajuan yang tertahan.</div>
                )}
              </div>
            </Panel>
          </div>

          {/* ------------------------------------------------ kartu modul */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {mods.map((m) => (
              <ModuleCard key={m.key} m={m} s={data.modules[m.key]} color={COLORS[m.key]} queue={data.queue} />
            ))}
          </div>

          {/* ------------------------------------------------ tren */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
            <Panel className="xl:col-span-3" title="Nominal Disetujui per Modul" badge="6 bulan terakhir">
              <div className="h-72 p-2 pr-4">
                <ResponsiveContainer>
                  <BarChart data={data.trend} margin={{ top: 12, left: 0, right: 0, bottom: 0 }} barCategoryGap="28%">
                    <CartesianGrid vertical={false} strokeOpacity={0.15} />
                    <XAxis dataKey="ym" tickFormatter={ymLabel} fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis fontSize={11} tickFormatter={axisMoney} tickLine={false} axisLine={false} width={44} />
                    <Tooltip content={<MoneyTip />} cursor={{ fill: 'rgba(148,163,184,.12)' }} />
                    <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} formatter={legendText} />
                    {mods
                      .filter((m) => m.key !== 'cancel_invoice')
                      .map((m, i, arr) => (
                        <Bar
                          key={m.key}
                          dataKey={m.key}
                          name={m.shortTitle}
                          stackId="a"
                          fill={COLORS[m.key]}
                          stroke={theme === 'dark' ? '#0f172a' : '#fff'}
                          strokeWidth={1}
                          radius={i === arr.length - 1 ? [4, 4, 0, 0] : 0}
                        />
                      ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
            <Panel className="xl:col-span-2" title="Volume Pengajuan" badge="6 bulan terakhir">
              <div className="h-72 p-2 pr-4">
                <ResponsiveContainer>
                  <AreaChart data={data.trend} margin={{ top: 12, left: 0, right: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="gSub" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor="#64748b" stopOpacity={0.25} />
                        <stop offset="100%" stopColor="#64748b" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="gFin" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor="#059669" stopOpacity={0.3} />
                        <stop offset="100%" stopColor="#059669" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} strokeOpacity={0.15} />
                    <XAxis dataKey="ym" tickFormatter={ymLabel} fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis fontSize={11} allowDecimals={false} tickLine={false} axisLine={false} width={32} />
                    <Tooltip content={<CountTip />} />
                    <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} formatter={legendText} />
                    <Area type="monotone" dataKey="submitted" name="Diajukan" stroke="#64748b" strokeWidth={2} fill="url(#gSub)" dot={{ r: 3 }} />
                    <Area type="monotone" dataKey="finished" name="Selesai" stroke="#059669" strokeWidth={2} fill="url(#gFin)" dot={{ r: 3 }} />
                    <Area type="monotone" dataKey="rejected" name="Ditolak" stroke="#dc2626" strokeWidth={2} fill="none" strokeDasharray="4 3" dot={{ r: 3 }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>

          {/* ------------------------------------------------ cabang + aktivitas */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
            {data.branches.length > 1 && (
              <Panel className="xl:col-span-3" icon={Building2} title="Kinerja per Cabang" badge={periodLabel}>
                <BranchTable rows={data.branches} />
              </Panel>
            )}
            <Panel className={data.branches.length > 1 ? 'xl:col-span-2' : 'xl:col-span-5'} icon={Clock} title="Aktivitas Terbaru">
              {data.recent.length ? (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.recent.map((r: any) => {
                    const m = MODULES[r.module as ModuleKey];
                    const Icon = ICONS[m.key];
                    return (
                      <li key={`${r.module}-${r.id}`}>
                        <button onClick={() => setOpen({ mod: m, id: r.id })} className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/50">
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white" style={{ background: COLORS[m.key] }}>
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold">{r.doc_number || `#${r.id}`}</span>
                            <span className="block truncate text-xs text-slate-500">
                              {m.shortTitle} · {r.cabang_name} · {formatDate(r.at, true)}
                            </span>
                          </span>
                          <StatusBadge status={r.status} label={r.status_label} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="p-8 text-center text-sm text-slate-400">Belum ada aktivitas</div>
              )}
            </Panel>
          </div>
          <div className="pb-2 text-center text-[11px] text-slate-400">
            Diperbarui {new Date(data.generated_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} · otomatis tiap 1 menit
          </div>
        </>
      )}

      <DocDetail
        mod={open?.mod || MODULE_LIST[0]}
        id={open?.id ?? null}
        onClose={() => setOpen(null)}
        onEdit={(id) => open && navigate(`${open.mod.path}/${id}/edit`)}
        onChanged={load}
      />
    </div>
  );
}

// ==================================================================== komponen kecil

function HeroKpi({ icon: Icon, label, value, sub, accent }: { icon: LucideIcon; label: string; value: string; sub?: string; accent?: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/10 p-3 backdrop-blur-sm sm:p-4">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-white/70">
        <Icon className={cn('h-3.5 w-3.5', accent || 'text-white')} />
        {label}
      </div>
      <div className="mt-1 truncate text-lg font-bold tabular-nums sm:text-2xl">{value}</div>
      <div className="mt-0.5 truncate text-[11px] text-white/65 sm:text-xs">{sub}</div>
    </div>
  );
}

function Panel({ title, icon: Icon, badge, action, className, children }: { title: string; icon?: LucideIcon; badge?: string; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={cn('card flex min-w-0 flex-col overflow-hidden', className)}>
      <header className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
        {Icon && <Icon className="h-4 w-4 text-brand-700 dark:text-brand-500" />}
        <h3 className="text-sm font-semibold">{title}</h3>
        {badge && <span className="hidden rounded-full sm:inline bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">{badge}</span>}
        <div className="ml-auto">{action}</div>
      </header>
      <div className="flex-1">{children}</div>
    </section>
  );
}

function QueueRow({ r, color, onOpen }: { r: any; color: string; onOpen: () => void }) {
  const m = MODULES[r.module as ModuleKey];
  const Icon = ICONS[m.key];
  const days = ageDays(r.submitted_at);
  const tone = days >= 3 ? 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300' : days >= 1 ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
  return (
    <li>
      <button onClick={onOpen} className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/50">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white" style={{ background: color }}>
          <Icon className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold">{r.doc_number || `#${r.id}`}</span>
            <span className="hidden text-xs text-slate-400 sm:inline">{m.shortTitle}</span>
          </span>
          <span className="block truncate text-xs text-slate-500">
            {r.cabang_name}
            {r.nama_admin ? ` · ${r.nama_admin}` : ''}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-sm font-semibold tabular-nums">{shortMoney(r.total)}</span>
          <span className={cn('mt-0.5 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold', tone)}>
            {days >= 3 && <AlertTriangle className="h-3 w-3" />}
            {ageText(r.submitted_at)}
          </span>
        </span>
      </button>
    </li>
  );
}

function AllClear() {
  return (
    <div className="flex flex-col items-center justify-center gap-2 p-10 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30">
        <CheckCircle2 className="h-6 w-6" />
      </span>
      <div className="font-semibold">Semua beres</div>
      <div className="text-sm text-slate-500">Tidak ada pengajuan yang menunggu persetujuan Anda.</div>
    </div>
  );
}

const TONES = {
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-300',
  emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-300',
  red: 'bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-300',
  slate: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
};
function MiniStat({ label, value, tone, icon: Icon }: { label: string; value: number; tone: keyof typeof TONES; icon: LucideIcon }) {
  return (
    <div className={cn('rounded-xl p-3', TONES[tone])}>
      <Icon className="h-4 w-4" />
      <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
      <div className="text-xs font-medium opacity-80">{label}</div>
    </div>
  );
}

function Aging({ aging }: { aging: { d0: number; d1: number; d3: number; d7: number } }) {
  const items = [
    { k: 'd0', label: '< 1 hari', cls: 'bg-emerald-500' },
    { k: 'd1', label: '1–3 hari', cls: 'bg-amber-400' },
    { k: 'd3', label: '3–7 hari', cls: 'bg-orange-500' },
    { k: 'd7', label: '> 7 hari', cls: 'bg-red-600' },
  ] as const;
  const total = items.reduce((a, i) => a + aging[i.k], 0);
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Umur pengajuan berjalan</div>
        <div className="text-sm font-bold tabular-nums">{total} dok</div>
      </div>
      <div className="mt-2 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        {items.map((i) => (aging[i.k] ? <div key={i.k} className={cn(i.cls, 'first:rounded-l-full last:rounded-r-full')} style={{ width: `${(aging[i.k] / total) * 100}%` }} title={`${i.label}: ${aging[i.k]}`} /> : null))}
      </div>
      <div className="mt-2 grid grid-cols-4 gap-1 text-center">
        {items.map((i) => (
          <div key={i.k}>
            <div className="text-sm font-bold tabular-nums">{aging[i.k]}</div>
            <div className="flex items-center justify-center gap-1 text-[10px] text-slate-500">
              <span className={cn('h-1.5 w-1.5 rounded-full', i.cls)} />
              {i.label}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function BottleneckRow({ b, max }: { b: { label: string; n: number; modules: Record<string, number> }; max: number }) {
  const detail = Object.entries(b.modules)
    .map(([k, n]) => `${MODULES[k as ModuleKey].shortTitle} ${n}`)
    .join(' · ');
  return (
    <li title={detail}>
      <div className="flex items-center justify-between text-sm">
        <span className="truncate font-medium">{b.label}</span>
        <span className="ml-2 font-bold tabular-nums">{b.n}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.max(4, (b.n / max) * 100)}%` }} />
      </div>
      <div className="mt-0.5 truncate text-[10px] text-slate-400">{detail}</div>
    </li>
  );
}

function ModuleCard({ m, s, color, queue }: { m: ModuleDef; s: ModStat; color: string; queue: { items: any[]; total: number } }) {
  const sum = summarize(s);
  const Icon = ICONS[m.key];
  const decided = sum.finish + sum.rejected;
  const isCancel = m.key === 'cancel_invoice';
  const segs = [
    { n: sum.waiting, cls: 'bg-amber-400', label: 'Proses' },
    { n: sum.finish, cls: 'bg-emerald-500', label: 'Selesai' },
    { n: sum.rejected, cls: 'bg-red-500', label: 'Ditolak' },
  ];
  const mineHere = queue.items.filter((x) => x.module === m.key).length;
  return (
    <Link to={m.path} className="card group relative overflow-hidden p-4 transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="absolute inset-x-0 top-0 h-1" style={{ background: color }} />
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white shadow-sm" style={{ background: color }}>
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{m.title}</div>
          <div className="text-xs text-slate-500">
            {sum.n} pengajuan · rata-rata selesai {duration(s.avgHours)}
          </div>
        </div>
        {mineHere > 0 && <span className="shrink-0 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-slate-900">{mineHere} untuk Anda</span>}
      </div>

      <div className="mt-4 flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-xl font-bold tabular-nums">{formatCurrency(sum.finishTotal)}</div>
          <div className="text-xs text-slate-500">{isCancel ? 'nilai invoice dibatalkan (selesai)' : 'total disetujui'}</div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-lg font-bold tabular-nums">{pct(sum.finish, decided)}%</div>
          <div className="text-[10px] text-slate-500">approval rate</div>
        </div>
      </div>

      <div className="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        {segs.map((g) => (g.n ? <div key={g.label} className={g.cls} style={{ width: `${(g.n / sum.n) * 100}%` }} /> : null))}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1 text-xs">
        {segs.map((g) => (
          <div key={g.label} className="flex items-center gap-1.5">
            <span className={cn('h-2 w-2 rounded-full', g.cls)} />
            <span className="text-slate-500">{g.label}</span>
            <b className="tabular-nums">{g.n}</b>
          </div>
        ))}
      </div>

      {s.running > 0 && (
        <div className="mt-3 rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Berjalan saat ini: {s.running}</div>
          <div className="mt-1 flex flex-wrap gap-1">
            {s.waitingKabeng > 0 && <Chip>Kabeng {s.waitingKabeng}</Chip>}
            {s.parallel.map((p) => (
              <Chip key={p.label}>
                {p.label} {p.n}
              </Chip>
            ))}
          </div>
        </div>
      )}
    </Link>
  );
}

function Chip({ children }: { children: ReactNode }) {
  return <span className="rounded-md bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-600 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">{children}</span>;
}

function BranchTable({ rows }: { rows: any[] }) {
  const [sort, setSort] = useState<'total' | 'n' | 'waiting'>('total');
  const [all, setAll] = useState(false);
  const sorted = [...rows].sort((a, b) => b[sort] - a[sort]);
  const shown = all ? sorted : sorted.slice(0, 10);
  const max = Math.max(1, ...rows.map((r) => r.total));
  return (
    <div>
      {rows.length > 1 && (
        <div className="flex gap-1 px-4 pt-3">
          {(
            [
              ['total', 'Nominal'],
              ['n', 'Jumlah'],
              ['waiting', 'Dalam proses'],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              onClick={() => setSort(k)}
              className={cn('rounded-lg px-2.5 py-1 text-xs font-semibold transition', sort === k ? 'bg-brand-700 text-white' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800')}
            >
              {l}
            </button>
          ))}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
              <th className="px-4 py-2 font-semibold">Cabang</th>
              <th className="px-2 py-2 text-right font-semibold">Dok</th>
              <th className="hidden px-2 py-2 text-right font-semibold sm:table-cell">Proses</th>
              <th className="hidden px-2 py-2 text-right font-semibold sm:table-cell">Ditolak</th>
              <th className="px-4 py-2 text-right font-semibold">Nominal biaya</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={r.cabang_id} className="border-t border-slate-100 dark:border-slate-800">
                <td className="px-4 py-2">
                  <div className="flex items-center gap-2">
                    <span className="w-5 shrink-0 text-xs font-bold text-slate-400 tabular-nums">{i + 1}</span>
                    <span className="truncate font-medium">{r.name}</span>
                  </div>
                </td>
                <td className="px-2 py-2 text-right tabular-nums">{r.n}</td>
                <td className="hidden px-2 py-2 text-right tabular-nums sm:table-cell">{r.waiting ? <span className="font-semibold text-amber-600">{r.waiting}</span> : <span className="text-slate-400">0</span>}</td>
                <td className="hidden px-2 py-2 text-right tabular-nums sm:table-cell">{r.rejected ? <span className="font-semibold text-red-600">{r.rejected}</span> : <span className="text-slate-400">0</span>}</td>
                <td className="px-4 py-2 text-right">
                  <div className="font-semibold tabular-nums">{shortMoney(r.total)}</div>
                  <div className="ml-auto mt-1 h-1 w-24 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className="h-full rounded-full bg-brand-600" style={{ width: `${(r.total / max) * 100}%` }} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 10 && (
        <button onClick={() => setAll((v) => !v)} className="w-full border-t border-slate-100 py-2 text-xs font-semibold text-brand-700 hover:bg-slate-50 dark:border-slate-800 dark:text-brand-500 dark:hover:bg-slate-800/50">
          {all ? 'Tampilkan 10 teratas' : `Tampilkan semua ${rows.length} cabang`}
        </button>
      )}
    </div>
  );
}

function TipBox({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white/95 px-3 py-2 text-xs shadow-lg backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
      <div className="mb-1 font-semibold">{title}</div>
      {children}
    </div>
  );
}
function MoneyTip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  const total = payload.reduce((a: number, p: any) => a + Number(p.value || 0), 0);
  return (
    <TipBox title={ymLabel(label)}>
      {[...payload].reverse().map((p: any) => (
        <div key={p.dataKey} className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          <span className="text-slate-500">{p.name}</span>
          <span className="ml-auto pl-3 font-semibold tabular-nums">{formatCurrency(p.value)}</span>
        </div>
      ))}
      <div className="mt-1 flex border-t border-slate-200 pt-1 font-semibold dark:border-slate-700">
        Total <span className="ml-auto pl-3 tabular-nums">{formatCurrency(total)}</span>
      </div>
    </TipBox>
  );
}
function CountTip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <TipBox title={ymLabel(label)}>
      {payload.map((p: any) => (
        <div key={p.dataKey} className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full" style={{ background: p.stroke }} />
          <span className="text-slate-500">{p.name}</span>
          <span className="ml-auto pl-3 font-semibold tabular-nums">{p.value}</span>
        </div>
      ))}
    </TipBox>
  );
}
