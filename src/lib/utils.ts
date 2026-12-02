import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { STATUS_LABELS } from '../../shared/config';

export const cn = (...c: ClassValue[]) => twMerge(clsx(c));

export const formatCurrency = (n: unknown) =>
  'Rp ' + Number(n || 0).toLocaleString('id-ID', { maximumFractionDigits: 2 });

export const formatNumber = (n: unknown) => Number(n || 0).toLocaleString('id-ID', { maximumFractionDigits: 2 });

export function formatDate(d?: string | null, withTime = false) {
  if (!d) return '-';
  const dt = new Date(d.length <= 10 ? d + 'T00:00:00' : d.replace(' ', 'T'));
  if (isNaN(dt.getTime())) return d;
  return dt.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

/** `label` = status_label dari server (approval paralel dirinci per approver yang belum menyetujui). */
export const statusLabel = (s: string, label?: string | null) => label || STATUS_LABELS[s] || s;

/** Tanggal lokal YYYY-MM-DD (bukan UTC: toISOString di WIB menggeser tanggal mundur 1 hari sebelum jam 07:00) */
export const localISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const today = () => localISO(new Date());

export function periodRange(p: string): { from?: string; to?: string } {
  const now = new Date();
  const iso = localISO;
  if (p === 'THIS_MONTH') return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: iso(new Date(now.getFullYear(), now.getMonth() + 1, 0)) };
  if (p === 'LAST_MONTH') return { from: iso(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: iso(new Date(now.getFullYear(), now.getMonth(), 0)) };
  if (p === 'THIS_YEAR') return { from: `${now.getFullYear()}-01-01`, to: `${now.getFullYear()}-12-31` };
  if (p === 'LAST_30') return { from: iso(new Date(Date.now() - 30 * 86400000)), to: iso(now) };
  return {};
}

export const PERIODS = [
  ['ALL', 'Semua Waktu'],
  ['THIS_MONTH', 'Bulan Ini'],
  ['LAST_MONTH', 'Bulan Lalu'],
  ['LAST_30', '30 Hari Terakhir'],
  ['THIS_YEAR', 'Tahun Ini'],
  ['CUSTOM', 'Pilih Tanggal'],
];

/** Angka ke kata Bahasa Indonesia (untuk kwitansi), mis. 1500000 -> "satu juta lima ratus ribu" */
export function terbilang(n: number): string {
  const s = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
  const f = (x: number): string => {
    x = Math.floor(x);
    if (x < 12) return s[x];
    if (x < 20) return `${f(x - 10)} belas`;
    if (x < 100) return `${f(x / 10)} puluh ${f(x % 10)}`;
    if (x < 200) return `seratus ${f(x - 100)}`;
    if (x < 1000) return `${f(x / 100)} ratus ${f(x % 100)}`;
    if (x < 2000) return `seribu ${f(x - 1000)}`;
    if (x < 1e6) return `${f(x / 1000)} ribu ${f(x % 1000)}`;
    if (x < 1e9) return `${f(x / 1e6)} juta ${f(x % 1e6)}`;
    if (x < 1e12) return `${f(x / 1e9)} miliar ${f(x % 1e9)}`;
    return `${f(x / 1e12)} triliun ${f(x % 1e12)}`;
  };
  const v = Math.round(Math.abs(Number(n) || 0));
  return v === 0 ? 'nol' : f(v).replace(/\s+/g, ' ').trim();
}
