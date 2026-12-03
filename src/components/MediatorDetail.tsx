// Detail mediator: profil lengkap (kiri) dan riwayat pengajuan Fee Mediator (kanan),
// plus riwayat perubahan data (siapa mengubah rekening/KTP & kapan).
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownWideNarrow, Check, ChevronLeft, ChevronRight, Copy, History, IdCard, Landmark, MapPin, Phone, ReceiptText } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { cn, formatCurrency, formatDate } from '../lib/utils';
import { Modal, Spinner, StatusBadge, useToast } from './ui';
import { ImageZoom, type Row } from './MediatorKit';

// ------------------------------------------------------------------ bagian kecil yang dipakai ulang
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

export function CopyButton({ text, label, className }: { text: string; label?: string; className?: string }) {
  const toast = useToast();
  const [done, setDone] = useState(false);
  if (!text) return null;
  return (
    <button
      type="button"
      title={label || 'Salin'}
      className={cn('inline-flex items-center gap-1 rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-brand-700 dark:hover:bg-slate-800', className)}
      onClick={async (e) => {
        e.stopPropagation();
        await copyText(text);
        setDone(true);
        toast.success(`${label || 'Teks'} disalin`);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
      {label && <span className="text-xs font-medium">{label}</span>}
    </button>
  );
}

const AVATAR_COLORS = ['bg-sky-600', 'bg-violet-600', 'bg-emerald-600', 'bg-amber-600', 'bg-rose-600', 'bg-indigo-600', 'bg-teal-600', 'bg-fuchsia-600'];
export const initials = (n: string) =>
  String(n || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

export function Avatar({ name, size = 'md' }: { name: string; size?: 'md' | 'lg' }) {
  const h = [...String(name || '')].reduce((a, c) => a + c.charCodeAt(0), 0);
  return (
    <div className={cn('flex shrink-0 items-center justify-center rounded-full font-bold text-white', AVATAR_COLORS[h % AVATAR_COLORS.length], size === 'lg' ? 'h-16 w-16 text-xl' : 'h-9 w-9 text-xs')}>
      {initials(name)}
    </div>
  );
}

export type Tier = { key: 'TOP' | 'AKTIF' | 'TERDAFTAR'; label: string; cls: string };
export function tierOf(unitFinish: number): Tier {
  if (unitFinish >= 10) return { key: 'TOP', label: 'Top Partner', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' };
  if (unitFinish >= 1) return { key: 'AKTIF', label: 'Aktif', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300' };
  return { key: 'TERDAFTAR', label: 'Terdaftar', cls: 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300' };
}

export function TierBadge({ unitFinish, active = true }: { unitFinish: number; active?: boolean }) {
  const t = tierOf(unitFinish);
  return (
    <span className="inline-flex flex-wrap gap-1">
      <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', t.cls)}>{t.label}</span>
      {!active && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-900/40 dark:text-red-300">Nonaktif</span>}
    </span>
  );
}

export const rekeningInfo = (m: Row) => (m.rekening_nomor ? `${m.rekening_bank || '-'} - ${m.rekening_nomor} (A/n: ${m.rekening_nama || '-'})` : '');

// ------------------------------------------------------------------ modal detail
const PER_PAGE = 5;
const monthLabel = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
};

export default function MediatorDetail({ mediator, onClose }: { mediator: Row | null; onClose: () => void }) {
  const toast = useToast();
  const [docs, setDocs] = useState<Row[] | null>(null);
  const [changes, setChanges] = useState<Row[]>([]);
  const [month, setMonth] = useState('ALL');
  const [order, setOrder] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(false);
  const [tab, setTab] = useState<'riwayat' | 'perubahan'>('riwayat');

  useEffect(() => {
    if (!mediator?.id) return;
    setDocs(null);
    setChanges([]);
    setMonth('ALL');
    setOrder('desc');
    setPage(1);
    setTab('riwayat');
    api.get(`/mediators/${mediator.id}/history`).then((r) => setDocs(r.data)).catch((e) => { toast.error(errMsg(e)); setDocs([]); });
    api.get(`/mediators/${mediator.id}/changes`).then((r) => setChanges(r.data)).catch(() => setChanges([]));
  }, [mediator?.id, toast]);

  const months = useMemo(() => [...new Set((docs || []).map((d) => String(d.tanggal || '').slice(0, 7)).filter(Boolean))].sort().reverse(), [docs]);
  const shown = useMemo(() => {
    const list = (docs || []).filter((d) => month === 'ALL' || String(d.tanggal || '').startsWith(month));
    return [...list].sort((a, b) => (order === 'desc' ? -1 : 1) * (String(a.tanggal).localeCompare(String(b.tanggal)) || a.id - b.id));
  }, [docs, month, order]);
  useEffect(() => setPage(1), [month, order]);
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
  const cur = Math.min(page, pages);
  const pageRows = shown.slice((cur - 1) * PER_PAGE, cur * PER_PAGE);
  const feeAll = shown.filter((d) => !['REJECTED', 'DRAFT'].includes(d.status)).reduce((s, d) => s + Number(d.grand_total || 0), 0);
  const feeCair = shown.filter((d) => d.status === 'FINISH').reduce((s, d) => s + Number(d.grand_total || 0), 0);

  const m = mediator;
  return (
    <Modal open={!!m} onClose={onClose} size="xl" title="Detail & Riwayat Mediator">
      {m && (
        <div className="grid gap-5 lg:grid-cols-10">
          {/* Panel kiri: profil */}
          <aside className="space-y-4 lg:col-span-3">
            <div className="flex flex-col items-center gap-2 text-center">
              <Avatar name={m.nama} size="lg" />
              <div className="text-base font-bold leading-tight">{m.nama}</div>
              <div className="flex flex-wrap justify-center gap-1">
                <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700 dark:bg-brand-900/30 dark:text-brand-300">{m.cabang_name || 'Semua cabang'}</span>
                <TierBadge unitFinish={Number(m.unit_finish || 0)} active={!!Number(m.is_active ?? 1)} />
              </div>
              <div className="text-[11px] text-slate-400">ID #{m.id} · terdaftar {formatDate(m.created_at)}</div>
            </div>
            <dl className="space-y-3 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-800">
              <div>
                <dt className="flex items-center gap-1.5 text-xs text-slate-500"><Phone className="h-3.5 w-3.5" /> No. HP / WA</dt>
                <dd className="flex items-center gap-1 font-medium">
                  {m.no_hp ? <a href={`https://wa.me/${m.no_hp}`} target="_blank" rel="noreferrer" className="hover:text-brand-700 hover:underline">{m.no_hp}</a> : '-'}
                  <CopyButton text={m.no_hp || ''} />
                </dd>
              </div>
              <div>
                <dt className="flex items-center gap-1.5 text-xs text-slate-500"><MapPin className="h-3.5 w-3.5" /> Alamat Domisili</dt>
                <dd className="font-medium">{m.alamat || '-'}</dd>
              </div>
              <div>
                <dt className="flex items-center gap-1.5 text-xs text-slate-500"><Landmark className="h-3.5 w-3.5" /> Rekening</dt>
                {m.rekening_nomor ? (
                  <dd>
                    <div className="font-medium">{m.rekening_bank || '-'}</div>
                    <div className="flex items-center gap-1 font-mono">{m.rekening_nomor}<CopyButton text={m.rekening_nomor} label="" /></div>
                    <div className="text-xs text-slate-500">A/n {m.rekening_nama || '-'}</div>
                    <CopyButton text={rekeningInfo(m)} label="Salin Info" className="mt-1 border border-slate-200 px-2 dark:border-slate-700" />
                  </dd>
                ) : (
                  <dd className="text-slate-400">- Tunai (Cash) -</dd>
                )}
              </div>
              <div>
                <dt className="mb-1 flex items-center gap-1.5 text-xs text-slate-500"><IdCard className="h-3.5 w-3.5" /> KTP / SIM</dt>
                <dd>
                  {m.ktp_url ? (
                    <button type="button" onClick={() => setZoom(true)} className="block overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700" title="Perbesar">
                      <img src={m.ktp_url} alt="KTP" className="h-28 w-full object-cover" />
                    </button>
                  ) : (
                    <span className="text-xs text-amber-600">Belum ada foto KTP/SIM</span>
                  )}
                </dd>
              </div>
            </dl>
            <div className="grid grid-cols-2 gap-2 text-center text-xs">
              <div className="rounded-xl bg-emerald-50 p-2 dark:bg-emerald-900/20"><div className="text-lg font-bold text-emerald-700 dark:text-emerald-300">{Number(m.unit_finish || 0)}</div>Unit cair</div>
              <div className="rounded-xl bg-amber-50 p-2 dark:bg-amber-900/20"><div className="text-lg font-bold text-amber-700 dark:text-amber-300">{Number(m.unit_pending || 0)}</div>Unit pending</div>
            </div>
          </aside>

          {/* Panel kanan: riwayat */}
          <section className="min-w-0 lg:col-span-7">
            <div className="mb-3 flex gap-1 border-b border-slate-200 dark:border-slate-800">
              {([['riwayat', 'Riwayat Pengajuan Fee', ReceiptText], ['perubahan', `Perubahan Data (${changes.length})`, History]] as const).map(([k, label, Icon]) => (
                <button key={k} onClick={() => setTab(k)} className={cn('-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium', tab === k ? 'border-brand-700 text-brand-700 dark:text-brand-300' : 'border-transparent text-slate-500 hover:text-slate-700')}>
                  <Icon className="h-4 w-4" /> {label}
                </button>
              ))}
            </div>

            {tab === 'riwayat' ? (
              <>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <select className="input h-8 w-auto py-1 text-sm" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Periode">
                    <option value="ALL">Semua Bulan</option>
                    {months.map((x) => <option key={x} value={x}>{monthLabel(x)}</option>)}
                  </select>
                  <button className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-sm dark:border-slate-700" onClick={() => setOrder((o) => (o === 'desc' ? 'asc' : 'desc'))}>
                    <ArrowDownWideNarrow className={cn('h-4 w-4', order === 'asc' && 'rotate-180')} /> {order === 'desc' ? 'Terbaru' : 'Terlama'}
                  </button>
                  <div className="ml-auto text-right text-xs text-slate-500">
                    Total fee terfilter <b className="text-sm text-slate-800 dark:text-slate-100">{formatCurrency(feeAll)}</b>
                    <div>cair {formatCurrency(feeCair)} · {shown.length} pengajuan</div>
                  </div>
                </div>
                {docs === null ? (
                  <div className="flex justify-center py-10"><Spinner /></div>
                ) : !pageRows.length ? (
                  <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500 dark:border-slate-700">Belum ada pengajuan fee untuk mediator ini</div>
                ) : (
                  <ul className="space-y-2">
                    {pageRows.map((d) => {
                      const plats: string[] = d.plat_nomor || [];
                      return (
                        <li key={d.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <Link to={`/external-incentives?id=${d.id}`} className="font-mono text-sm font-semibold text-brand-700 hover:underline dark:text-brand-300">{d.no_pengajuan}</Link>
                              <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px]">
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium dark:bg-slate-800">{d.cabang_name || '-'}</span>
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium dark:bg-slate-800">{d.payment_method || '-'}</span>
                                <span className="text-slate-500">{formatDate(d.tanggal)}</span>
                              </div>
                            </div>
                            <StatusBadge status={d.status} label={d.status_label} />
                          </div>
                          <div className="mt-2 flex flex-wrap items-end justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1 text-xs">
                              <span className="font-semibold">{Number(d.total_unit || 0)} unit</span>
                              {plats.slice(0, 3).map((p, i) => <span key={i} className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900">{p}</span>)}
                              {plats.length > 3 && <span className="text-slate-500">+{plats.length - 3} lainnya</span>}
                            </div>
                            <div className="text-right">
                              <div className="text-sm font-bold">{formatCurrency(d.grand_total)}</div>
                              <div className="text-[11px] text-slate-500">@ {formatCurrency(d.fee_perunit)} / unit</div>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {pages > 1 && (
                  <div className="mt-3 flex items-center justify-end gap-2 text-sm">
                    <span className="text-xs text-slate-500">Hal. {cur} dari {pages}</span>
                    <button className="rounded-lg border border-slate-300 p-1 disabled:opacity-40 dark:border-slate-700" disabled={cur <= 1} onClick={() => setPage(cur - 1)} aria-label="Sebelumnya"><ChevronLeft className="h-4 w-4" /></button>
                    <button className="rounded-lg border border-slate-300 p-1 disabled:opacity-40 dark:border-slate-700" disabled={cur >= pages} onClick={() => setPage(cur + 1)} aria-label="Berikutnya"><ChevronRight className="h-4 w-4" /></button>
                  </div>
                )}
              </>
            ) : !changes.length ? (
              <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500 dark:border-slate-700">Belum ada perubahan data sejak fitur ini aktif</div>
            ) : (
              <ul className="space-y-2">
                {changes.map((c) => (
                  <li key={c.id} className="rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-800">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">{c.label}</span>
                      <span className="text-xs text-slate-500">{formatDate(c.created_at, true)} · {c.user_name || '-'}</span>
                    </div>
                    {c.field === 'ktp_url' ? (
                      <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">Foto KTP/SIM {c.old_value ? 'diganti' : 'ditambahkan'}{!c.new_value && ' (dihapus)'}</div>
                    ) : (
                      <div className="mt-1 text-xs">
                        <span className="text-slate-500 line-through">{c.old_value || '(kosong)'}</span> <span className="text-slate-400">→</span> <span className="font-medium">{c.new_value || '(kosong)'}</span>
                      </div>
                    )}
                    <div className="mt-1 text-[11px] text-slate-400">
                      {c.source === 'PENGAJUAN' ? `Otomatis dari pengajuan ${c.doc_no || ''}` : 'Diubah di Data Mediator'}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <ImageZoom src={zoom ? m.ktp_url : null} onClose={() => setZoom(false)} />
        </div>
      )}
    </Modal>
  );
}
