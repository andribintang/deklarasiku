import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Fuse from 'fuse.js';
import { Check, Paperclip, Plus, Search, Upload } from 'lucide-react';
import { api, errMsg, uploadAttachment } from '../lib/api';
import { cn, formatCurrency, formatNumber } from '../lib/utils';
import { LOOKUPS, multiValues, type Field, type LookupKey } from '../../shared/config';
import { useToast } from './ui';
import MultiPicker from './MultiPicker';
import { APP_PAGES, pageLabel, splitPages } from '../../shared/pages';
import { AttachmentLink } from './Lightbox';

const PAGE_ITEMS = APP_PAGES.map((p) => ({ value: p.path, label: p.label, sub: p.path, group: p.group }));

// cache lookup per sesi halaman
const cache = new Map<string, Promise<any[]>>();
export function useLookup(key?: LookupKey) {
  const [rows, setRows] = useState<any[]>([]);
  const [ver, setVer] = useState(0);
  useEffect(() => {
    const h = () => setVer((v) => v + 1);
    window.addEventListener('lookup-refresh', h);
    return () => window.removeEventListener('lookup-refresh', h);
  }, []);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    if (!cache.has(key)) cache.set(key, api.get(`/master/_lookup/${key}`).then((r) => r.data).catch(() => []));
    cache.get(key)!.then((r) => alive && setRows(r));
    return () => {
      alive = false;
    };
  }, [key, ver]);
  return rows;
}
/** Kosongkan cache lookup & muat ulang semua dropdown yang sedang tampil (mis. setelah tambah vendor baru) */
export const clearLookupCache = () => {
  cache.clear();
  window.dispatchEvent(new Event('lookup-refresh'));
};

export function lookupLabel(key: LookupKey | undefined, rows: any[], value: unknown) {
  if (!key || value === null || value === undefined || value === '') return '';
  const src = LOOKUPS[key];
  const r = rows.find((x) => String(x[src.value]) === String(value));
  return r ? r[src.label] : String(value);
}

function LookupInput({
  field,
  value,
  onChange,
  onPick,
  disabled,
  invalid,
  onCreate,
  createLabel,
  createIfMissing,
}: {
  field: Field;
  value: any;
  onChange: (v: any) => void;
  onPick?: (row: any) => void;
  disabled?: boolean;
  invalid?: boolean;
  onCreate?: (text: string) => void;
  createLabel?: string;
  createIfMissing?: boolean;
}) {
  const src = LOOKUPS[field.lookup!];
  const rows = useLookup(field.lookup);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => setText(lookupLabel(field.lookup, rows, value)), [value, rows, field.lookup]);
  const menuRef = useRef<HTMLDivElement>(null);
  const [hi, setHi] = useState(-1);
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number; maxH: number } | null>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  // Dropdown dirender di <body> (portal) dengan posisi fixed agar tidak terpotong tabel/kartu yang ber-overflow
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = ref.current?.getBoundingClientRect();
      if (!r) return;
      const below = window.innerHeight - r.bottom - 8;
      const above = r.top - 8;
      const up = below < 200 && above > below;
      const maxH = Math.max(120, Math.min(256, up ? above : below));
      const width = Math.max(r.width, 224);
      const left = Math.min(r.left, window.innerWidth - width - 8);
      setPos(up ? { left, width, bottom: window.innerHeight - r.top + 4, maxH } : { left, width, top: r.bottom + 4, maxH });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open]);

  const fuse = useMemo(() => new Fuse(rows, { keys: [src.label, ...(src.sub ? [src.sub] : [])], threshold: 0.35 }), [rows, src]);
  const results = text && open ? fuse.search(text).slice(0, 30).map((r) => r.item) : rows.slice(0, 30);
  /** Tombol tambah baru: selalu tampil, atau (createIfMissing) hanya bila teks yang diketik tidak persis ada di data */
  const norm = (x: unknown) => String(x ?? '').toUpperCase().replace(/\s+/g, '');
  const showCreate =
    !!onCreate && (!createIfMissing || (!!norm(text) && !rows.some((r) => norm(r[src.label]) === norm(text))));
  const choose = (r: any) => {
    onChange(r[src.value]);
    setText(r[src.label]);
    onPick?.(r);
    setOpen(false);
    setHi(-1);
  };

  return (
    <div className="relative" ref={ref}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        className={cn('input pl-8', invalid && '!border-red-400 ring-2 ring-red-100 dark:ring-red-900/40')}
        disabled={disabled}
        value={text}
        placeholder={field.placeholder || 'Ketik untuk mencari...'}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' || e.key === 'Tab') return setOpen(false);
          if (!results.length) return;
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
            setHi((h) => (e.key === 'ArrowDown' ? Math.min(h + 1, results.length - 1) : Math.max(h - 1, 0)));
          } else if (e.key === 'Enter' && open && hi >= 0 && results[hi]) {
            e.preventDefault();
            e.stopPropagation();
            choose(results[hi]);
          }
        }}
        onChange={(e) => {
          const v = field.uppercase ? e.target.value.toUpperCase() : e.target.value;
          setText(v);
          setHi(-1);
          setOpen(true);
          if (src.freeText) onChange(v);
        }}
        onBlur={() => {
          if (!src.freeText && text !== lookupLabel(field.lookup, rows, value)) setText(lookupLabel(field.lookup, rows, value));
        }}
      />
      {open && !disabled && (results.length > 0 || showCreate) && pos && createPortal(
        <div
          ref={menuRef}
          style={{ position: 'fixed', left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxH }}
          className="z-[70] overflow-y-auto rounded-lg border border-slate-200 bg-white text-sm shadow-xl dark:border-slate-700 dark:bg-slate-900"
        >
          {results.map((r, i) => (
            <button
              type="button"
              key={r.id ?? r[src.value]}
              className={cn('block w-full px-3 py-2 text-left text-sm', i === hi ? 'bg-brand-50 dark:bg-slate-800' : 'hover:bg-brand-50 dark:hover:bg-slate-800')}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setHi(i)}
              onClick={() => choose(r)}
            >
              <div className="font-medium">{r[src.label]}</div>
              {src.sub && r[src.sub] && <div className="text-xs text-slate-500">{r[src.sub]}</div>}
            </button>
          ))}
          {showCreate && onCreate && (
            <div className="sticky bottom-0 border-t border-slate-200 bg-white p-1.5 dark:border-slate-700 dark:bg-slate-900">
              {(createIfMissing || !results.length) && text.trim() && (
                <div className="px-2 pb-1.5 pt-0.5 text-xs text-slate-500">
                  “{text.trim()}” belum terdaftar{createIfMissing && results.length ? ' (hasil di atas hanya mirip)' : ''}.
                </div>
              )}
              <button
                type="button"
                className="flex w-full items-center justify-center gap-1.5 rounded-md bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-100 dark:bg-slate-800 dark:text-brand-300 dark:hover:bg-slate-700"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setOpen(false);
                  onCreate(createIfMissing ? text.trim() : text.trim() && text !== lookupLabel(field.lookup, rows, value) ? text.trim() : '');
                }}
              >
                <Plus className="h-4 w-4" /> {createLabel || 'Tambah baru'}
              </button>
            </div>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}

function MoneyInput({ value, onChange, disabled, invalid, digits }: { value: any; onChange: (v: any) => void; disabled?: boolean; invalid?: boolean; digits?: boolean }) {
  const shown = value === '' || value === null || value === undefined ? '' : Number(value).toLocaleString('id-ID', { maximumFractionDigits: 2 });
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">Rp</span>
      <input
        inputMode="numeric"
        className={cn('input pl-9 text-right tabular-nums', invalid && '!border-red-400 ring-2 ring-red-100 dark:ring-red-900/40')}
        disabled={disabled}
        value={shown}
        placeholder="0"
        onChange={(e) => {
          const raw = digits ? e.target.value.replace(/\D/g, '') : e.target.value.replace(/\./g, '').replace(',', '.').replace(/[^0-9.]/g, '');
          onChange(raw === '' ? '' : Number(raw));
        }}
      />
    </div>
  );
}

function FileInput({ value, onChange, disabled }: { value: any; onChange: (v: any) => void; disabled?: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex items-center gap-2">
      {value && (
        <AttachmentLink href={value} className="inline-flex items-center gap-1 text-sm text-brand-700 underline">
          <Paperclip className="h-4 w-4" /> Lihat file
        </AttachmentLink>
      )}
      {!disabled && (
        <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
          <Upload className="h-4 w-4" /> {busy ? 'Mengunggah...' : value ? 'Ganti' : 'Unggah'}
          <input
            type="file"
            accept="image/*,application/pdf"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setBusy(true);
              try {
                onChange(await uploadAttachment(f));
              } catch (err) {
                toast.error(errMsg(err));
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>
      )}
    </div>
  );
}

export function FieldInput({
  field,
  value,
  onChange,
  onPick,
  disabled,
  options,
  invalid,
  onCreate,
  createLabel,
  createIfMissing,
}: {
  field: Field;
  value: any;
  onChange: (v: any) => void;
  onPick?: (row: any) => void;
  /** Untuk lookup: tampilkan tombol "tambah baru" di dropdown (dipanggil dengan teks yang diketik) */
  onCreate?: (text: string) => void;
  createLabel?: string;
  /** Tombol "tambah baru" hanya muncul bila teks yang diketik belum ada di data lookup */
  createIfMissing?: boolean;
  disabled?: boolean;
  /** tandai merah (validasi gagal) */
  invalid?: boolean;
  /** opsi custom untuk select (mis. daftar cabang) */
  options?: { value: string | number; label: string }[];
}) {
  const ro = disabled || field.computed;
  const inv = invalid ? '!border-red-400 ring-2 ring-red-100 dark:ring-red-900/40' : '';
  if (field.computed && ['money', 'number', 'percent'].includes(field.type)) {
    return (
      <div className="input truncate bg-slate-50 text-right font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200">
        {field.type === 'money' ? formatCurrency(value) : field.type === 'percent' ? `${formatNumber(value)}%` : formatNumber(value)}
      </div>
    );
  }
  switch (field.type) {
    case 'lookup':
      return <LookupInput field={field} value={value} onChange={onChange} onPick={onPick} disabled={ro} invalid={invalid} onCreate={onCreate} createLabel={createLabel} createIfMissing={createIfMissing} />;
    case 'textarea':
      return <textarea className={cn('input min-h-20', inv)} disabled={ro} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />;
    case 'select': {
      const opts = options || (field.options || []).map((o) => ({ value: o, label: o === '1' ? 'Ya' : o === '0' ? 'Tidak' : o }));
      return (
        <select className={cn('input', inv)} disabled={ro} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
          <option value="">- Pilih -</option>
          {opts.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
    }
    case 'pages':
      return (
        <div>
          <MultiPicker
            items={PAGE_ITEMS}
            value={splitPages(value)}
            onChange={(v) => onChange(v.join(','))}
            placeholder="Cari halaman, mis. dashboard, fee mediator…"
            emptySelected="Belum dipilih: popup tampil di semua halaman"
            disabled={ro}
            showSub={false}
          />
        </div>
      );
    case 'multiselect': {
      // Pilihan ganda berbentuk chip (disimpan dipisah koma, urutan mengikuti daftar opsi)
      const sel = multiValues(value);
      const opts = field.options || [];
      const toggle = (o: string) => {
        const next = sel.includes(o) ? sel.filter((x) => x !== o) : [...sel, o];
        onChange(opts.filter((x) => next.includes(x)).join(', '));
      };
      return (
        <div className={cn('flex flex-wrap gap-2 rounded-lg', invalid && 'ring-2 ring-red-100 dark:ring-red-900/40')}>
          {opts.map((o) => {
            const on = sel.includes(o);
            return (
              <button
                key={o}
                type="button"
                disabled={ro}
                aria-pressed={on}
                onClick={() => toggle(o)}
                className={cn(
                  'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition',
                  on
                    ? 'border-brand-600 bg-brand-600 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-brand-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200',
                  invalid && !on && '!border-red-400',
                  ro && 'opacity-60',
                )}
              >
                {on && <Check className="h-3.5 w-3.5" />}
                {o}
              </button>
            );
          })}
        </div>
      );
    }
    case 'file':
      return <FileInput value={value} onChange={onChange} disabled={ro} />;
    case 'date':
      return <input type="date" className={cn('input', inv)} disabled={ro} value={value ? String(value).slice(0, 10) : ''} onChange={(e) => onChange(e.target.value)} />;
    case 'money':
      return <MoneyInput value={value} onChange={onChange} disabled={ro} invalid={invalid} digits={field.digits} />;
    case 'number':
    case 'percent':
      if (field.digits)
        return (
          <input
            inputMode="numeric"
            pattern="[0-9]*"
            className={cn('input text-right tabular-nums', inv)}
            disabled={ro}
            value={value ?? ''}
            placeholder="0"
            onChange={(e) => {
              const d = e.target.value.replace(/\D/g, '');
              onChange(d === '' ? '' : Number(d));
            }}
          />
        );
      return (
        <div className="relative">
          <input
            type="number"
            step="any"
            inputMode="decimal"
            className={cn('input text-right tabular-nums', field.type === 'percent' && 'pr-8', inv)}
            disabled={ro}
            value={value ?? ''}
            onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
          />
          {field.type === 'percent' && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">%</span>}
        </div>
      );
    default:
      return (
        <input
          className={cn('input', ro && 'bg-slate-50 text-slate-600 dark:bg-slate-800', inv)}
          disabled={ro}
          inputMode={field.digits ? 'numeric' : field.type === 'phone' ? 'tel' : undefined}
          placeholder={field.placeholder}
          value={value ?? ''}
          onChange={(e) => onChange(field.digits ? e.target.value.replace(/\D/g, '') : field.uppercase ? e.target.value.toUpperCase() : e.target.value)}
        />
      );
  }
}

export function displayValue(field: Field, value: any, lookupRows?: any[]) {
  if (field.type === 'pages') {
    const ps = splitPages(value);
    return ps.length ? ps.map(pageLabel).join(', ') : 'Semua halaman';
  }
  if (value === null || value === undefined || value === '') return '-';
  if (field.type === 'money') return formatCurrency(value);
  if (field.type === 'percent') return `${formatNumber(value)}%`;
  if (field.type === 'number') return formatNumber(value);
  if (field.type === 'lookup' && lookupRows) return lookupLabel(field.lookup, lookupRows, value);
  if (field.type === 'date') return new Date(String(value).slice(0, 10) + 'T00:00:00').toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  return String(value);
}
