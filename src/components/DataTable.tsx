// Tabel SaaS profesional: sorting, pencarian cepat, pagination, pilih kolom,
// kepadatan baris, sticky header & kolom pertama, baris total, ekspor tampilan, seleksi.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Columns3,
  Download,
  Inbox,
  Rows3,
  Rows4,
  Search,
  X,
} from 'lucide-react';
import { cn, formatCurrency } from '../lib/utils';
import { exportExcel } from '../lib/excel';

export interface Column<T> {
  key: string;
  header: string;
  /** Isi sel (default: nilai `value` atau row[key]) */
  render?: (row: T) => ReactNode;
  /** Nilai mentah untuk sort, cari, dan ekspor */
  value?: (row: T) => unknown;
  align?: 'left' | 'right' | 'center';
  sortable?: boolean;
  /** Disembunyikan secara default (bisa ditampilkan dari menu Kolom) */
  hidden?: boolean;
  /** Tidak ikut diekspor (mis. kolom aksi) */
  noExport?: boolean;
  /** Jumlahkan kolom ini di baris total; 'money' untuk format rupiah */
  total?: boolean | 'money';
  className?: string;
  headerClassName?: string;
  minWidth?: number;
}

interface Props<T> {
  /** null = sedang memuat */
  rows: T[] | null;
  columns: Column<T>[];
  rowKey: (row: T) => string | number;
  /** ID unik untuk menyimpan preferensi (kolom, kepadatan, jumlah baris) */
  id: string;
  onRowClick?: (row: T) => void;
  rowClassName?: (row: T) => string | undefined;
  title?: ReactNode;
  subtitle?: ReactNode;
  /** Tombol tambahan di toolbar kanan */
  actions?: ReactNode;
  /** Kontrol filter tambahan di toolbar kiri */
  filters?: ReactNode;
  exportName?: string;
  searchable?: boolean;
  emptyText?: string;
  defaultSort?: { key: string; dir: 'asc' | 'desc' };
  pageSizes?: number[];
  selection?: { selected: (string | number)[]; onChange: (keys: (string | number)[]) => void };
  stickyFirst?: boolean;
  maxHeight?: string;
}

type Density = 'compact' | 'normal' | 'relaxed';

function load<T>(key: string, fb: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fb;
  } catch {
    return fb;
  }
}
function save(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* abaikan */
  }
}

const rawOf = <T,>(c: Column<T>, r: T): unknown => (c.value ? c.value(r) : (r as any)[c.key]);

function compare(a: unknown, b: unknown) {
  if (a === b) return 0;
  if (a === null || a === undefined || a === '') return 1;
  if (b === null || b === undefined || b === '') return -1;
  const na = Number(a);
  const nb = Number(b);
  if (typeof a !== 'boolean' && !isNaN(na) && !isNaN(nb) && String(a).trim() !== '' && String(b).trim() !== '') return na - nb;
  return String(a).localeCompare(String(b), 'id', { numeric: true, sensitivity: 'base' });
}

function useOutside(ref: React.RefObject<HTMLElement | null>, cb: () => void) {
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && cb();
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [ref, cb]);
}

export default function DataTable<T>({
  rows,
  columns,
  rowKey,
  id,
  onRowClick,
  rowClassName,
  title,
  subtitle,
  actions,
  filters,
  exportName,
  searchable = true,
  emptyText = 'Belum ada data',
  defaultSort,
  pageSizes = [10, 25, 50, 100],
  selection,
  stickyFirst = true,
  maxHeight = '70vh',
}: Props<T>) {
  const pref = `bm_dt_${id}`;
  const [hidden, setHidden] = useState<string[]>(() => load(`${pref}_hidden`, columns.filter((c) => c.hidden).map((c) => c.key)));
  const [density, setDensity] = useState<Density>(() => load(`${pref}_density`, 'normal'));
  const [pageSize, setPageSize] = useState<number>(() => load(`${pref}_size`, 25));
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(defaultSort || null);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [colMenu, setColMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useOutside(menuRef, () => setColMenu(false));

  useEffect(() => save(`${pref}_hidden`, hidden), [pref, hidden]);
  useEffect(() => save(`${pref}_density`, density), [pref, density]);
  useEffect(() => save(`${pref}_size`, pageSize), [pref, pageSize]);

  const visible = columns.filter((c) => !hidden.includes(c.key));

  const filtered = useMemo(() => {
    if (!rows) return [];
    const term = q.trim().toLowerCase();
    let list = rows;
    if (term) {
      const words = term.split(/\s+/);
      list = rows.filter((r) => {
        const hay = visible.map((c) => String(rawOf(c, r) ?? '')).join(' ').toLowerCase();
        return words.every((w) => hay.includes(w));
      });
    }
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      if (col) {
        list = [...list].sort((a, b) => {
          const d = compare(rawOf(col, a), rawOf(col, b));
          return sort.dir === 'asc' ? d : -d;
        });
      }
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, sort, columns, hidden]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  useEffect(() => setPage(1), [q, pageSize, rows?.length]);
  const cur = Math.min(page, pages);
  const pageRows = filtered.slice((cur - 1) * pageSize, cur * pageSize);
  const hasTotals = visible.some((c) => c.total);

  const toggleSort = (c: Column<T>) => {
    if (c.sortable === false) return;
    setSort((s) => (!s || s.key !== c.key ? { key: c.key, dir: 'asc' } : s.dir === 'asc' ? { key: c.key, dir: 'desc' } : null));
  };

  const pad = density === 'compact' ? 'px-3 py-1.5 text-xs' : density === 'relaxed' ? 'px-4 py-3.5 text-sm' : 'px-3 py-2.5 text-sm';
  const alignCls = (a?: string) => (a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left');

  const selKeys = selection?.selected || [];
  const pageKeys = pageRows.map(rowKey);
  const allOnPage = pageKeys.length > 0 && pageKeys.every((k) => selKeys.includes(k));

  const doExport = () => {
    const cols = visible.filter((c) => !c.noExport);
    exportExcel(`${exportName || id}_${new Date().toISOString().slice(0, 10)}`, [
      {
        name: (exportName || id).slice(0, 31),
        columns: cols.map((c) => ({ key: c.key, label: c.header, get: (r: any) => rawOf(c, r) as any })),
        rows: filtered,
      },
    ]);
  };

  const pageButtons = () => {
    const out: (number | '…')[] = [];
    for (let i = 1; i <= pages; i++) {
      if (i === 1 || i === pages || Math.abs(i - cur) <= 1) out.push(i);
      else if (out[out.length - 1] !== '…') out.push('…');
    }
    return out;
  };

  return (
    <div className="card overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2.5 dark:border-slate-800">
        {(title || subtitle) && (
          <div className="mr-2 min-w-0">
            {title && <div className="truncate text-sm font-semibold">{title}</div>}
            {subtitle && <div className="truncate text-xs text-slate-500">{subtitle}</div>}
          </div>
        )}
        {searchable && (
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
            <input
              className="input h-8 py-1 pl-8 pr-7 text-sm"
              placeholder="Cari di tabel..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {q && (
              <button className="absolute right-2 top-2 text-slate-400 hover:text-slate-600" onClick={() => setQ('')} aria-label="Hapus pencarian">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
        {filters}
        <div className="ml-auto flex items-center gap-1">
          {selection && selKeys.length > 0 && (
            <span className="mr-1 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700 dark:bg-brand-900/30">{selKeys.length} dipilih</span>
          )}
          {actions}
          <button
            title="Kepadatan baris"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            onClick={() => setDensity((d) => (d === 'compact' ? 'normal' : d === 'normal' ? 'relaxed' : 'compact'))}
          >
            {density === 'compact' ? <Rows4 className="h-4 w-4" /> : <Rows3 className="h-4 w-4" />}
          </button>
          <div className="relative" ref={menuRef}>
            <button title="Pilih kolom" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => setColMenu(!colMenu)}>
              <Columns3 className="h-4 w-4" />
            </button>
            {colMenu && (
              <div className="absolute right-0 z-30 mt-1 max-h-80 w-56 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                <div className="mb-1 flex items-center justify-between px-1 text-[11px] font-semibold uppercase text-slate-400">
                  Kolom
                  <button className="normal-case text-brand-700" onClick={() => setHidden([])}>Tampilkan semua</button>
                </div>
                {columns.map((c) => (
                  <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm hover:bg-slate-50 dark:hover:bg-slate-800">
                    <input
                      type="checkbox"
                      className="accent-brand-700"
                      checked={!hidden.includes(c.key)}
                      onChange={(e) => setHidden((h) => (e.target.checked ? h.filter((k) => k !== c.key) : [...h, c.key]))}
                    />
                    {c.header || c.key}
                  </label>
                ))}
              </div>
            )}
          </div>
          {exportName !== undefined && (
            <button title="Ekspor tampilan ke Excel" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={doExport} disabled={!filtered.length}>
              <Download className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Tabel */}
      <div className="overflow-auto" style={{ maxHeight }}>
        <table className="w-full border-separate border-spacing-0">
          <thead>
            <tr>
              {selection && (
                <th className="sticky left-0 top-0 z-20 w-10 border-b border-slate-200 bg-slate-50 px-3 dark:border-slate-800 dark:bg-slate-800">
                  <input
                    type="checkbox"
                    className="accent-brand-700"
                    checked={allOnPage}
                    onChange={(e) => selection.onChange(e.target.checked ? [...new Set([...selKeys, ...pageKeys])] : selKeys.filter((k) => !pageKeys.includes(k)))}
                    aria-label="Pilih semua di halaman"
                  />
                </th>
              )}
              {visible.map((c, i) => {
                const active = sort?.key === c.key;
                const sticky = stickyFirst && i === 0;
                return (
                  <th
                    key={c.key}
                    onClick={() => toggleSort(c)}
                    style={{ minWidth: c.minWidth }}
                    className={cn(
                      'sticky top-0 z-10 select-none whitespace-nowrap border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-400',
                      density === 'compact' ? 'px-3 py-2' : 'px-3 py-2.5',
                      alignCls(c.align),
                      c.sortable !== false && 'cursor-pointer hover:text-slate-800 dark:hover:text-slate-200',
                      sticky && 'left-0 z-20',
                      sticky && selection && 'left-10',
                      c.headerClassName,
                    )}
                  >
                    <span className={cn('inline-flex items-center gap-1', c.align === 'right' && 'flex-row-reverse')}>
                      {c.header}
                      {c.sortable !== false &&
                        (active ? (
                          sort!.dir === 'asc' ? <ArrowUp className="h-3 w-3 text-brand-700" /> : <ArrowDown className="h-3 w-3 text-brand-700" />
                        ) : (
                          <ArrowUpDown className="h-3 w-3 opacity-30" />
                        ))}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows === null &&
              Array.from({ length: 6 }).map((_, i) => (
                <tr key={i}>
                  {selection && <td className={cn(pad, 'border-b border-slate-100 dark:border-slate-800')} />}
                  {visible.map((c) => (
                    <td key={c.key} className={cn(pad, 'border-b border-slate-100 dark:border-slate-800')}>
                      <div className="h-3.5 animate-pulse rounded bg-slate-200 dark:bg-slate-700" style={{ width: `${40 + ((i * 17 + c.key.length * 7) % 50)}%` }} />
                    </td>
                  ))}
                </tr>
              ))}
            {rows !== null && pageRows.length === 0 && (
              <tr>
                <td colSpan={visible.length + (selection ? 1 : 0)} className="px-3 py-14 text-center">
                  <Inbox className="mx-auto mb-2 h-10 w-10 text-slate-300 dark:text-slate-600" />
                  <div className="text-sm font-medium text-slate-500">{q ? `Tidak ada hasil untuk "${q}"` : emptyText}</div>
                  {q && <button className="mt-1 text-xs text-brand-700 hover:underline" onClick={() => setQ('')}>Hapus pencarian</button>}
                </td>
              </tr>
            )}
            {pageRows.map((r, ri) => {
              const k = rowKey(r);
              const selected = selKeys.includes(k);
              return (
                <tr
                  key={k}
                  onClick={onRowClick ? () => onRowClick(r) : undefined}
                  className={cn(
                    'group transition-colors',
                    ri % 2 === 1 ? 'bg-slate-50/50 dark:bg-slate-800/20' : 'bg-white dark:bg-slate-900',
                    onRowClick && 'cursor-pointer',
                    'hover:bg-brand-50/60 dark:hover:bg-slate-800/60',
                    selected && '!bg-brand-50 dark:!bg-brand-900/20',
                    rowClassName?.(r),
                  )}
                >
                  {selection && (
                    <td className={cn(pad, 'sticky left-0 z-[1] w-10 border-b border-slate-100 bg-inherit dark:border-slate-800')} onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        className="accent-brand-700"
                        checked={selected}
                        onChange={(e) => selection.onChange(e.target.checked ? [...selKeys, k] : selKeys.filter((x) => x !== k))}
                      />
                    </td>
                  )}
                  {visible.map((c, i) => (
                    <td
                      key={c.key}
                      className={cn(
                        pad,
                        'border-b border-slate-100 align-middle dark:border-slate-800',
                        alignCls(c.align),
                        c.align === 'right' && 'whitespace-nowrap tabular-nums',
                        stickyFirst && i === 0 && 'sticky left-0 z-[1] bg-inherit shadow-[1px_0_0_0_rgba(148,163,184,0.15)]',
                        stickyFirst && i === 0 && selection && 'left-10',
                        c.className,
                      )}
                    >
                      {c.render ? c.render(r) : String(rawOf(c, r) ?? '-')}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          {hasTotals && rows !== null && filtered.length > 0 && (
            <tfoot>
              <tr>
                {selection && <td className="sticky bottom-0 border-t-2 border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800" />}
                {visible.map((c, i) => {
                  let content: ReactNode = '';
                  if (c.total) {
                    const sum = filtered.reduce((s, r) => s + (Number(rawOf(c, r)) || 0), 0);
                    content = c.total === 'money' ? formatCurrency(sum) : sum.toLocaleString('id-ID');
                  } else if (i === 0) content = `Total (${filtered.length})`;
                  return (
                    <td
                      key={c.key}
                      className={cn(
                        pad,
                        'sticky bottom-0 whitespace-nowrap border-t-2 border-slate-200 bg-slate-50 font-semibold tabular-nums dark:border-slate-700 dark:bg-slate-800',
                        alignCls(c.align),
                        stickyFirst && i === 0 && 'left-0 z-[2]',
                      )}
                    >
                      {content}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Footer pagination */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-3 py-2 text-xs text-slate-500 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <span>
            {filtered.length ? `${(cur - 1) * pageSize + 1}–${Math.min(cur * pageSize, filtered.length)} dari ${filtered.length.toLocaleString('id-ID')}` : '0 data'}
            {rows && q && filtered.length !== rows.length && ` (disaring dari ${rows.length.toLocaleString('id-ID')})`}
          </span>
          <select className="rounded-md border border-slate-300 bg-white px-1.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-900" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
            {pageSizes.map((n) => <option key={n} value={n}>{n} / halaman</option>)}
          </select>
        </div>
        <div className="flex items-center gap-0.5">
          <PgBtn disabled={cur === 1} onClick={() => setPage(1)} label="Halaman pertama"><ChevronsLeft className="h-4 w-4" /></PgBtn>
          <PgBtn disabled={cur === 1} onClick={() => setPage(cur - 1)} label="Sebelumnya"><ChevronLeft className="h-4 w-4" /></PgBtn>
          {pageButtons().map((p, i) =>
            p === '…' ? (
              <span key={`e${i}`} className="px-1.5">…</span>
            ) : (
              <button
                key={p}
                onClick={() => setPage(p)}
                className={cn('min-w-7 rounded-md px-2 py-1 font-medium', p === cur ? 'bg-brand-700 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800')}
              >
                {p}
              </button>
            ),
          )}
          <PgBtn disabled={cur === pages} onClick={() => setPage(cur + 1)} label="Berikutnya"><ChevronRight className="h-4 w-4" /></PgBtn>
          <PgBtn disabled={cur === pages} onClick={() => setPage(pages)} label="Halaman terakhir"><ChevronsRight className="h-4 w-4" /></PgBtn>
        </div>
      </div>
    </div>
  );
}

function PgBtn({ children, disabled, onClick, label }: { children: ReactNode; disabled: boolean; onClick: () => void; label: string }) {
  return (
    <button aria-label={label} disabled={disabled} onClick={onClick} className="rounded-md p-1 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800">
      {children}
    </button>
  );
}
