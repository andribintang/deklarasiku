import { formatCurrency } from '../../lib/utils';
import { countsInTotal } from '../../../shared/reports';

/** Teks total laporan: tanpa filter status hanya pengajuan Selesai; nilai yang masih menunggu disebut terpisah. */
export function totalText(rows: any[], field: string, status: string) {
  const sum = (list: any[]) => formatCurrency(list.reduce((s, r) => s + Number(r[field] || 0), 0));
  if (status !== 'ALL') return `Total ${sum(rows)}`;
  const waiting = rows.filter((r) => String(r.status).startsWith('WAITING'));
  return `Total Selesai ${sum(rows.filter((r) => countsInTotal(r)))}${waiting.length ? ` • Menunggu ${sum(waiting)}` : ''}`;
}
