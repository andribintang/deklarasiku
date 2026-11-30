import { useEffect, useMemo, useRef, useState } from 'react';
import Fuse from 'fuse.js';
import { Paperclip, Search, Upload } from 'lucide-react';
import { api, errMsg, uploadFile } from '../lib/api';
import { cn, formatCurrency, formatNumber } from '../lib/utils';
import { LOOKUPS, type Field, type LookupKey } from '../../shared/config';
import { useToast } from './ui';

// cache lookup per sesi halaman
const cache = new Map<string, Promise<any[]>>();
export function useLookup(key?: LookupKey) {
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => {
    if (!key) return;
    if (!cache.has(key)) cache.set(key, api.get(`/master/_lookup/${key}`).then((r) => r.data).catch(() => []));
    cache.get(key)!.then(setRows);
  }, [key]);
  return rows;
}
export const clearLookupCache = () => cache.clear();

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
}: {
  field: Field;
  value: any;
  onChange: (v: any) => void;
  onPick?: (row: any) => void;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const src = LOOKUPS[field.lookup!];
  const rows = useLookup(field.lookup);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => setText(lookupLabel(field.lookup, rows, value)), [value, rows, field.lookup]);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const fuse = useMemo(() => new Fuse(rows, { keys: [src.label, ...(src.sub ? [src.sub] : [])], threshold: 0.35 }), [rows, src]);
  const results = text && open ? fuse.search(text).slice(0, 30).map((r) => r.item) : rows.slice(0, 30);

  return (
    <div className="relative" ref={ref}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        className={cn('input pl-8', invalid && '!border-red-400 ring-2 ring-red-100 dark:ring-red-900/40')}
        disabled={disabled}
        value={text}
        placeholder={field.placeholder || 'Ketik untuk mencari...'}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          const v = field.uppercase ? e.target.value.toUpperCase() : e.target.value;
          setText(v);
          setOpen(true);
          if (src.freeText) onChange(v);
        }}
        onBlur={() => {
          if (!src.freeText && text !== lookupLabel(field.lookup, rows, value)) setText(lookupLabel(field.lookup, rows, value));
        }}
      />
      {open && !disabled && results.length > 0 && (
        <div className="absolute z-30 mt-1 max-h-64 w-full min-w-56 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
          {results.map((r) => (
            <button
              type="button"
              key={r.id ?? r[src.value]}
              className="block w-full px-3 py-2 text-left text-sm hover:bg-brand-50 dark:hover:bg-slate-800"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange(r[src.value]);
                setText(r[src.label]);
                onPick?.(r);
                setOpen(false);
              }}
            >
              <div className="font-medium">{r[src.label]}</div>
              {src.sub && r[src.sub] && <div className="text-xs text-slate-500">{r[src.sub]}</div>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function MoneyInput({ value, onChange, disabled, invalid }: { value: any; onChange: (v: any) => void; disabled?: boolean; invalid?: boolean }) {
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
          const raw = e.target.value.replace(/\./g, '').replace(',', '.').replace(/[^0-9.]/g, '');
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
        <a href={value} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-brand-700 underline">
          <Paperclip className="h-4 w-4" /> Lihat file
        </a>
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
                onChange(await uploadFile(f));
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
}: {
  field: Field;
  value: any;
  onChange: (v: any) => void;
  onPick?: (row: any) => void;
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
      return <LookupInput field={field} value={value} onChange={onChange} onPick={onPick} disabled={ro} invalid={invalid} />;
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
    case 'file':
      return <FileInput value={value} onChange={onChange} disabled={ro} />;
    case 'date':
      return <input type="date" className={cn('input', inv)} disabled={ro} value={value ? String(value).slice(0, 10) : ''} onChange={(e) => onChange(e.target.value)} />;
    case 'money':
      return <MoneyInput value={value} onChange={onChange} disabled={ro} invalid={invalid} />;
    case 'number':
    case 'percent':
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
          inputMode={field.type === 'phone' ? 'tel' : undefined}
          placeholder={field.placeholder}
          value={value ?? ''}
          onChange={(e) => onChange(field.uppercase ? e.target.value.toUpperCase() : e.target.value)}
        />
      );
  }
}

export function displayValue(field: Field, value: any, lookupRows?: any[]) {
  if (value === null || value === undefined || value === '') return '-';
  if (field.type === 'money') return formatCurrency(value);
  if (field.type === 'percent') return `${formatNumber(value)}%`;
  if (field.type === 'number') return formatNumber(value);
  if (field.type === 'lookup' && lookupRows) return lookupLabel(field.lookup, lookupRows, value);
  if (field.type === 'date') return new Date(String(value).slice(0, 10) + 'T00:00:00').toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  return String(value);
}
