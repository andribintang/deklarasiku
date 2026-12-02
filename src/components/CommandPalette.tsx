import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CornerDownLeft, FileText, Loader2, Search, type LucideIcon } from 'lucide-react';
import { api } from '../lib/api';
import { cn } from '../lib/utils';
import type { ModuleDef } from '../../shared/config';
import { StatusBadge } from './ui';

export interface PaletteLink {
  to: string;
  label: string;
  group: string;
  icon: LucideIcon;
}

interface DocHit {
  key: string;
  to: string;
  number: string;
  module: string;
  cabang: string;
  status: string;
  status_label?: string;
  icon: LucideIcon;
}

/**
 * Pencarian cepat (Ctrl+K): lompat ke halaman/menu, atau cari dokumen berdasarkan
 * no. pengajuan, no. invoice, nama, dll. di semua modul yang boleh dibuka user.
 */
export default function CommandPalette({
  open,
  onClose,
  links,
  modules,
  iconOf,
}: {
  open: boolean;
  onClose: () => void;
  links: PaletteLink[];
  modules: ModuleDef[];
  iconOf: (path: string) => LucideIcon;
}) {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [docs, setDocs] = useState<DocHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // Disimpan di ref agar re-render Shell (polling badge) tidak memicu pencarian ulang
  const ctx = useRef({ modules, iconOf });
  ctx.current = { modules, iconOf };

  useEffect(() => {
    if (!open) return;
    setQ('');
    setDocs([]);
    setSel(0);
    const t = setTimeout(() => inputRef.current?.focus(), 10);
    return () => clearTimeout(t);
  }, [open]);

  const term = q.trim().toLowerCase();
  const pages = useMemo(
    () => (term ? links.filter((l) => l.label.toLowerCase().includes(term) || l.group.toLowerCase().includes(term)) : links).slice(0, term ? 8 : 6),
    [links, term],
  );

  // Cari dokumen (min. 3 karakter), debounce 300 ms
  useEffect(() => {
    if (!open || q.trim().length < 3) {
      setDocs([]);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    const t = setTimeout(async () => {
      const { modules, iconOf } = ctx.current;
      const res = await Promise.all(
        modules.map((m) =>
          api
            .get(`/tx/${m.key}`, { params: { search: q.trim(), limit: 5 } })
            .then((r) =>
              (r.data as any[]).slice(0, 5).map<DocHit>((d) => ({
                key: `${m.key}-${d.id}`,
                to: `${m.path}?id=${d.id}`,
                number: String(d[m.numberField] || `#${d.id}`),
                module: m.shortTitle,
                cabang: d.cabang_name || 'Kantor Pusat',
                status: d.status,
                status_label: d.status_label,
                icon: iconOf(m.path),
              })),
            )
            .catch(() => [] as DocHit[]),
        ),
      );
      if (!alive) return;
      setDocs(res.flat().slice(0, 12));
      setLoading(false);
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, open]);

  const items = [...pages.map((p) => ({ kind: 'page' as const, to: p.to })), ...docs.map((d) => ({ kind: 'doc' as const, to: d.to }))];
  useEffect(() => setSel(0), [term, docs.length]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${sel}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  if (!open) return null;
  const go = (to: string) => {
    onClose();
    nav(to);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSel((s) => Math.min(s + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSel((s) => Math.max(s - 1, 0));
    } else if (e.key === 'Enter' && items[sel]) {
      e.preventDefault();
      go(items[sel].to);
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  const rowCls = (i: number) =>
    cn(
      'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm',
      i === sel ? 'bg-brand-50 text-brand-800 dark:bg-brand-500/15 dark:text-brand-200' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60',
    );

  return (
    <div className="anim-fade fixed inset-0 z-[60] flex items-start justify-center bg-slate-950/50 p-3 pt-[12vh] backdrop-blur-[2px]" onMouseDown={onClose}>
      <div
        className="card w-full max-w-xl overflow-hidden shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Pencarian cepat"
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 dark:border-slate-800">
          <Search className="h-5 w-5 shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder="Cari menu, no. pengajuan, no. invoice, nama…"
            className="h-14 w-full bg-transparent text-[15px] outline-none placeholder:text-slate-400"
          />
          {loading && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-slate-400" />}
          <kbd className="hidden shrink-0 rounded border border-slate-200 px-1.5 text-[10px] font-semibold text-slate-400 sm:block dark:border-slate-700">Esc</kbd>
        </div>
        <div ref={listRef} className="max-h-[60vh] overflow-y-auto p-2">
          {pages.length > 0 && <div className="px-3 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">Halaman</div>}
          {pages.map((p, i) => (
            <button key={p.to} data-idx={i} className={rowCls(i)} onMouseEnter={() => setSel(i)} onClick={() => go(p.to)}>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <p.icon className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">{p.label}</span>
              <span className="shrink-0 text-xs text-slate-400">{p.group}</span>
            </button>
          ))}
          {docs.length > 0 && <div className="px-3 pb-1 pt-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">Dokumen</div>}
          {docs.map((d, j) => {
            const i = pages.length + j;
            return (
              <button key={d.key} data-idx={i} className={rowCls(i)} onMouseEnter={() => setSel(i)} onClick={() => go(d.to)}>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <d.icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono text-[13px] font-semibold">{d.number}</span>
                  <span className="block truncate text-xs text-slate-500">
                    {d.module} • {d.cabang}
                  </span>
                </span>
                <StatusBadge status={d.status} label={d.status_label} />
              </button>
            );
          })}
          {term.length >= 3 && !loading && docs.length === 0 && pages.length === 0 && (
            <div className="px-3 py-10 text-center text-sm text-slate-400">
              <FileText className="mx-auto mb-2 h-8 w-8 text-slate-300 dark:text-slate-600" />
              Tidak ada menu atau dokumen yang cocok dengan “{q.trim()}”.
            </div>
          )}
          {term.length > 0 && term.length < 3 && <div className="px-3 py-2 text-xs text-slate-400">Ketik minimal 3 karakter untuk mencari dokumen.</div>}
        </div>
        <div className="hidden items-center gap-4 border-t border-slate-200 px-4 py-2 text-[11px] text-slate-400 sm:flex dark:border-slate-800">
          <span>↑ ↓ pilih</span>
          <span className="inline-flex items-center gap-1">
            <CornerDownLeft className="h-3 w-3" /> buka
          </span>
          <span>Ctrl K buka/tutup</span>
        </div>
      </div>
    </div>
  );
}
