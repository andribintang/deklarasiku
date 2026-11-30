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

export const statusLabel = (s: string) => STATUS_LABELS[s] || s;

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
