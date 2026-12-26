// Popup Deklarasi Pengeluaran Bengkel: Item + Kategori yang sama diinput lebih dari satu baris.
// Admin diarahkan menjumlahkan nominal semua nota ke dalam 1 baris (bisa digabung otomatis).
import { AlertTriangle, Combine } from 'lucide-react';
import type { Field } from '../../shared/config';
import { formatCurrency } from '../lib/utils';
import { FieldInput, lookupLabel, useLookup } from './FieldInput';
import { Button, Modal } from './ui';

type Row = Record<string, any>;
const n = (v: unknown) => Number(v) || 0;
const has = (v: unknown) => v !== null && v !== undefined && v !== '';
const r2 = (v: number) => Math.round(v * 100) / 100;
const totalOf = (list: Row[]) => r2(list.reduce((s, it) => s + r2(n(it.qty) * n(it.harga)), 0));

/**
 * Gabungkan baris `rows` ke baris pertamanya: Qty 1 dengan Harga = total semua nota,
 * tanggal nota terakhir, dan catatan yang berbeda disatukan (maks 255 karakter, sesuai kolom database).
 */
export function mergeDuplicateItems(items: Row[], rows: number[]): Row[] {
  const src = rows.map((i) => items[i]);
  const dates = src.map((it) => String(it.tanggal_transaksi || '').slice(0, 10)).filter(Boolean).sort();
  const notes = [...new Set(src.map((it) => String(it.catatan ?? '').trim()).filter(Boolean))];
  const merged: Row = {
    ...src[0],
    is_approved: 1,
    tanggal_transaksi: dates[dates.length - 1] || src[0].tanggal_transaksi,
    qty: 1,
    harga: totalOf(src),
    catatan: notes.join('; ').slice(0, 255),
  };
  return items.flatMap((it, i) => (i === rows[0] ? [merged] : rows.includes(i) ? [] : [it]));
}

export function DuplicateItemModal({
  rows,
  items,
  itemFields,
  onChange,
  onClose,
  onMerge,
}: {
  /** Indeks baris yang ganda; null = popup tertutup */
  rows: number[] | null;
  items: Row[];
  itemFields: Field[];
  onChange: (idx: number, patch: Row) => void;
  onClose: () => void;
  onMerge: () => void;
}) {
  const kategori = itemFields.find((f) => f.name === 'kategori_id');
  const lookup = useLookup(kategori?.lookup);
  const list = (rows || []).map((i) => ({ i, it: items[i] || {} }));
  const first = list[0]?.it || {};
  const incomplete = list.some(({ it }) => !has(it.qty) || !has(it.harga));
  const input = (i: number, it: Row, name: string) => {
    const f = itemFields.find((x) => x.name === name)!;
    return (
      <label className="block min-w-0">
        <span className="mb-0.5 block text-[11px] text-slate-500">{f.label}</span>
        <FieldInput field={f} value={it[name]} invalid={!has(it[name])} onChange={(v) => onChange(i, { [name]: v })} />
      </label>
    );
  };
  return (
    <Modal
      open={!!rows}
      onClose={onClose}
      size="md"
      title={
        <span className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
          <AlertTriangle className="h-5 w-5 shrink-0" /> Item dan Kategori sama
        </span>
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Perbaiki sendiri
          </Button>
          <Button onClick={onMerge} disabled={incomplete}>
            <Combine className="h-4 w-4" /> Gabungkan jadi 1 baris
          </Button>
        </>
      }
    >
      <p className="text-sm text-slate-600 dark:text-slate-300">
        <b className="text-slate-900 dark:text-white">{first.item_keterangan}</b> dengan kategori{' '}
        <b className="text-slate-900 dark:text-white">{lookupLabel(kategori?.lookup, lookup, first.kategori_id)}</b> diinput di {list.length} baris. Jumlahkan nominal semua nota dan masukkan dalam{' '}
        <b>1 baris saja</b>.
      </p>
      <div className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
        {list.map(({ i, it }) => (
          <div key={i} className="grid grid-cols-[4.5rem_1fr] items-end gap-x-3 gap-y-1 px-3 py-2 sm:grid-cols-[4.5rem_5rem_1fr_8rem]">
            <div className="col-span-2 self-center text-xs font-semibold text-slate-500 sm:col-span-1">Baris {i + 1}</div>
            {input(i, it, 'qty')}
            {input(i, it, 'harga')}
            <div className="col-span-2 text-right text-sm font-semibold tabular-nums sm:col-span-1 sm:pb-2">{formatCurrency(r2(n(it.qty) * n(it.harga)))}</div>
          </div>
        ))}
        <div className="flex items-center justify-between bg-slate-50 px-3 py-2.5 text-sm font-bold dark:bg-slate-800">
          <span>Total 1 baris</span>
          <span className="tabular-nums text-brand-700 dark:text-brand-200">{formatCurrency(totalOf(list.map((x) => x.it)))}</span>
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {incomplete
          ? 'Isi Qty dan Harga yang masih kosong agar baris bisa digabung.'
          : 'Hasil gabungan: Qty 1, Harga = total di atas, tanggal nota terakhir, dan catatan disatukan. Masih bisa diubah setelahnya.'}
      </p>
    </Modal>
  );
}
