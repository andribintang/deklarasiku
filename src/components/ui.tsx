import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { CheckCircle2, Eye, EyeOff, Loader2, X, XCircle } from 'lucide-react';
import { cn, statusLabel } from '../lib/utils';

// ---------------------------------------------------------------- Button
type Variant = 'primary' | 'secondary' | 'danger' | 'success' | 'ghost' | 'warning';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brand-700 text-white hover:bg-brand-800',
  secondary: 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800',
  danger: 'bg-red-600 text-white hover:bg-red-700',
  success: 'bg-emerald-600 text-white hover:bg-emerald-700',
  warning: 'bg-amber-500 text-white hover:bg-amber-600',
  ghost: 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
};

export function Button({
  variant = 'primary',
  loading,
  className,
  children,
  size = 'md',
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean; size?: 'sm' | 'md' }) {
  return (
    <button
      {...p}
      disabled={p.disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition disabled:cursor-not-allowed disabled:opacity-60',
        size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-sm',
        VARIANTS[variant],
        className,
      )}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- Modal
export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  size = 'lg',
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
}) {
  useLockScroll(open);
  if (!open) return null;
  const w = { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-4xl', xl: 'max-w-6xl', full: 'max-w-[96vw]' }[size];
  // Di HP tampil sebagai bottom sheet (geser dari bawah, sudut atas membulat); di desktop tetap dialog tengah.
  return (
    <div className="anim-fade fixed inset-0 z-50 flex items-end justify-center overflow-y-auto overscroll-contain bg-black/50 sm:items-start sm:p-6" onMouseDown={onClose}>
      <div
        className={cn('card modal-card anim-sheet flex max-h-[94dvh] w-full flex-col rounded-b-none rounded-t-2xl sm:my-4 sm:block sm:max-h-none sm:rounded-xl', w)}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-5 dark:border-slate-800">
          <h3 className="min-w-0 truncate text-base font-semibold">{title}</h3>
          <button onClick={onClose} className="press -mr-1 rounded-full p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Tutup">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:max-h-[75vh] sm:p-5', !footer && 'pb-safe-4')}>{children}</div>
        {footer && (
          <div className="no-print modal-foot sticky bottom-0 z-10 flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-200 bg-white/95 px-4 pt-3 shadow-[0_-6px_20px_rgba(15,23,42,.08)] backdrop-blur sm:rounded-b-xl sm:px-5 sm:pb-3 dark:border-slate-800 dark:bg-slate-900/95">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

/** Kunci scroll halaman di belakang dialog/sheet (penting di HP agar tidak ikut tergulir). */
export function useLockScroll(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [on]);
}

// ---------------------------------------------------------------- Bottom sheet (khusus menu HP)
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode }) {
  useLockScroll(open);
  if (!open) return null;
  return (
    <div className="no-print anim-fade fixed inset-0 z-50 flex items-end bg-black/45 lg:hidden" onClick={onClose}>
      <div
        className="anim-sheet max-h-[88dvh] w-full overflow-y-auto overscroll-contain rounded-t-3xl bg-white pb-safe shadow-2xl dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="sticky top-0 z-10 bg-white/95 backdrop-blur dark:bg-slate-900/95">
          <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
          {title && (
            <div className="flex items-center justify-between px-5 pb-2 pt-2">
              <h3 className="text-base font-bold">{title}</h3>
              <button onClick={onClose} className="press rounded-full bg-slate-100 p-1.5 dark:bg-slate-800" aria-label="Tutup">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
        <div className="px-4 pb-4">{children}</div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Status badge
const STATUS_COLORS: Record<string, string> = {
  DRAFT: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  FINISH: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  REJECTED: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
};
/** `label`: status_label dari server, mis. "Menunggu Approval (Manajer Operasional dan Manajer Finance)". */
export function StatusBadge({ status, label }: { status: string; label?: string | null }) {
  const text = statusLabel(status, label);
  const long = text.length > 28;
  return (
    <span
      title={text}
      className={cn(
        'inline-flex px-2 py-0.5 text-xs font-semibold',
        long ? 'max-w-[15rem] whitespace-normal rounded-lg leading-snug' : 'whitespace-nowrap rounded-full',
        STATUS_COLORS[status] || 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
      )}
    >
      {text}
    </span>
  );
}

export function ActionBadge() {
  return (
    <span className="inline-flex animate-pulse whitespace-nowrap rounded-full bg-brand-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
      Perlu Tindakan
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center justify-center p-10 text-slate-400', className)}>
      <Loader2 className="h-6 w-6 animate-spin" />
    </div>
  );
}

export function Empty({ text = 'Belum ada data' }: { text?: string }) {
  return <div className="p-10 text-center text-sm text-slate-400">{text}</div>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2 sm:mb-4 sm:gap-3">
      <div>
        <h1 className="text-lg font-bold leading-tight sm:text-xl">{title}</h1>
        {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- Toast
type Toast = { id: number; type: 'success' | 'error'; text: string };
const ToastCtx = createContext<{ success: (t: string) => void; error: (t: string) => void }>({ success: () => {}, error: () => {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const push = useCallback((type: Toast['type'], text: string) => {
    const id = Date.now() + Math.random();
    setList((l) => [...l, { id, type, text }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), 4500);
  }, []);
  // Harus stabil: dipakai sebagai dependensi useEffect pemuat data, agar pesan galat tidak memicu muat ulang terus-menerus
  const value = useMemo(() => ({ success: (t: string) => push('success', t), error: (t: string) => push('error', t) }), [push]);
  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div className="no-print fixed inset-x-3 top-[calc(env(safe-area-inset-top)+12px)] z-[60] flex flex-col gap-2 sm:inset-x-auto sm:right-3 sm:top-3 sm:w-80">
        {list.map((t) => (
          <div
            key={t.id}
            className={cn(
              'anim-fade flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm text-white shadow-lg',
              t.type === 'success' ? 'bg-emerald-600' : 'bg-red-600',
            )}
          >
            {t.type === 'success' ? <CheckCircle2 className="h-5 w-5 shrink-0" /> : <XCircle className="h-5 w-5 shrink-0" />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

// ---------------------------------------------------------------- Konfeti sederhana (merah-putih)
export function confetti() {
  const root = document.createElement('div');
  root.className = 'pointer-events-none fixed inset-0 z-[70] overflow-hidden';
  for (let i = 0; i < 80; i++) {
    const p = document.createElement('div');
    const size = 6 + Math.random() * 6;
    Object.assign(p.style, {
      position: 'absolute',
      left: `${Math.random() * 100}%`,
      top: '-20px',
      width: `${size}px`,
      height: `${size * 0.6}px`,
      background: i % 2 ? '#dc2626' : '#ffffff',
      border: '1px solid #fca5a5',
      transform: `rotate(${Math.random() * 360}deg)`,
      transition: `transform 1.6s ease-out, top 1.6s ease-in, opacity 1.6s`,
    });
    root.appendChild(p);
    requestAnimationFrame(() => {
      p.style.top = `${60 + Math.random() * 50}%`;
      p.style.transform = `rotate(${Math.random() * 720}deg) translateX(${(Math.random() - 0.5) * 200}px)`;
      p.style.opacity = '0';
    });
  }
  document.body.appendChild(root);
  setTimeout(() => root.remove(), 1800);
}

// ---------------------------------------------------------------- PasswordInput
/** Input tersembunyi (seperti password) dengan ikon mata untuk melihat/menyembunyikan isinya. */
export function PasswordInput({ className, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input {...props} type={show ? 'text' : 'password'} className={cn('input pr-11', className)} />
      <button
        type="button"
        tabIndex={-1}
        onClick={() => setShow((v) => !v)}
        onMouseDown={(e) => e.preventDefault()}
        aria-label={show ? 'Sembunyikan' : 'Lihat'}
        title={show ? 'Sembunyikan' : 'Lihat'}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-slate-400 transition hover:text-slate-600 dark:hover:text-slate-200"
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}
