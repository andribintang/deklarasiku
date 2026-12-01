import { useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { cn } from '../lib/utils';

export interface PickItem {
  value: string | number;
  label: string;
  /** teks kecil tambahan (mis. kode cabang / path halaman), ikut dicari */
  sub?: string;
  group?: string;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * Pilihan ganda dengan pencarian cepat. Item terpilih tampil sebagai chip di atas daftar,
 * sehingga mudah dilihat & dihapus; daftar di bawahnya hanya berisi item yang belum dipilih.
 */
export default function MultiPicker({
  items,
  value,
  onChange,
  placeholder = 'Cari…',
  emptySelected = 'Belum ada yang dipilih',
  disabled,
  maxListHeight = 'max-h-52',
  showSub = true,
}: {
  items: PickItem[];
  value: (string | number)[];
  onChange: (v: (string | number)[]) => void;
  placeholder?: string;
  emptySelected?: string;
  disabled?: boolean;
  maxListHeight?: string;
  /** tampilkan teks sub di daftar (selalu tetap ikut dicari & muncul di tooltip) */
  showSub?: boolean;
}) {
  const [q, setQ] = useState('');
  const selSet = useMemo(() => new Set(value.map(String)), [value]);
  const byKey = useMemo(() => new Map(items.map((i) => [String(i.value), i])), [items]);
  const selected = value.map((v) => byKey.get(String(v)) || { value: v, label: String(v) });
  const terms = norm(q).split(/\s+/).filter(Boolean);
  const rest = items.filter((i) => {
    if (selSet.has(String(i.value))) return false;
    if (!terms.length) return true;
    const hay = norm(`${i.label} ${i.sub || ''} ${i.group || ''}`);
    return terms.every((t) => hay.includes(t));
  });
  const add = (v: string | number) => onChange([...value, v]);
  const remove = (v: string | number) => onChange(value.filter((x) => String(x) !== String(v)));

  let lastGroup: string | undefined;
  return (
    <div className={cn('rounded-lg border border-slate-200 dark:border-slate-700', disabled && 'pointer-events-none opacity-60')}>
      {/* terpilih */}
      <div className="border-b border-slate-200 bg-brand-50/40 p-2 dark:border-slate-700 dark:bg-brand-900/10">
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-600 dark:text-slate-300">
            Terpilih <span className="rounded-full bg-brand-600 px-1.5 py-px text-[10px] font-bold text-white">{value.length}</span>
          </span>
          {value.length > 0 && (
            <button type="button" className="text-slate-500 hover:text-red-600" onClick={() => onChange([])}>
              Hapus semua
            </button>
          )}
        </div>
        {selected.length ? (
          <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
            {selected.map((s) => (
              <span
                key={String(s.value)}
                className="inline-flex max-w-full items-center gap-1 rounded-full bg-brand-600 py-0.5 pl-2.5 pr-1 text-xs font-medium text-white shadow-sm"
                title={s.sub ? `${s.label} (${s.sub})` : s.label}
              >
                <Check className="h-3 w-3 shrink-0" />
                <span className="truncate">{s.label}</span>
                <button type="button" aria-label={`Hapus ${s.label}`} className="rounded-full p-0.5 hover:bg-white/20" onClick={() => remove(s.value)}>
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        ) : (
          <div className="text-xs italic text-slate-400">{emptySelected}</div>
        )}
      </div>
      {/* pencarian */}
      <div className="relative border-b border-slate-200 dark:border-slate-700">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          className="w-full bg-transparent py-2 pl-8 pr-24 text-sm outline-none placeholder:text-slate-400"
          placeholder={placeholder}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (rest[0]) add(rest[0].value);
            }
          }}
        />
        {terms.length > 0 && rest.length > 0 && (
          <button
            type="button"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-1.5 py-0.5 text-xs font-medium text-brand-700 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-900/30"
            onClick={() => onChange([...value, ...rest.map((r) => r.value)])}
          >
            Pilih {rest.length} hasil
          </button>
        )}
      </div>
      {/* daftar belum terpilih */}
      <div className={cn('overflow-y-auto p-1', maxListHeight)}>
        {rest.length === 0 ? (
          <div className="p-3 text-center text-xs text-slate-400">{terms.length ? 'Tidak ditemukan' : 'Semua sudah dipilih'}</div>
        ) : (
          <div className="grid grid-cols-1 gap-x-1 sm:grid-cols-2">
            {rest.map((i) => {
              const head = i.group && i.group !== lastGroup ? i.group : null;
              lastGroup = i.group;
              return (
                <div key={String(i.value)} className="contents">
                  {head && <div className="col-span-full px-2 pb-0.5 pt-2 text-[10px] font-bold uppercase tracking-wide text-slate-400">{head}</div>}
                  <button
                    type="button"
                    className="flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
                    onClick={() => add(i.value)}
                    title={i.sub ? `${i.label} (${i.sub})` : i.label}
                  >
                    <span className="h-4 w-4 shrink-0 rounded border border-slate-300 dark:border-slate-600" />
                    <span className="min-w-0 flex-1 truncate">{i.label}</span>
                    {showSub && i.sub && <span className="shrink-0 font-mono text-[10px] text-slate-400">{i.sub}</span>}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
