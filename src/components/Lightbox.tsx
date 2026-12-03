// Lightbox foto lampiran: lihat foto di dalam aplikasi (bukan tab baru).
// Fitur: zoom (tombol, scroll mouse, klik ganda, cubit 2 jari), geser saat diperbesar,
// sebelumnya/berikutnya (tombol, panah keyboard, usap kiri/kanan di HP), tutup via Esc / klik latar / tombol X.
// PDF & file lain tetap dibuka di tab baru (lihat <AttachmentLink>).
import { ChevronLeft, ChevronRight, Download, RotateCw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../lib/utils';
import { useLockScroll } from './ui';

/** True bila URL mengarah ke file gambar (bukan PDF/dokumen). */
export function isImageUrl(u: unknown): boolean {
  const s = String(u ?? '');
  return /^data:image\//i.test(s) || /\.(jpe?g|png|webp|gif|bmp|avif|heic|svg)(\?|#|$)/i.test(s);
}

const MIN = 1;
const MAX = 5;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function Lightbox({
  urls,
  index = 0,
  open,
  onClose,
  title,
}: {
  urls: string[];
  index?: number;
  open: boolean;
  onClose: () => void;
  title?: string;
}) {
  const [i, setI] = useState(index);
  const [scale, setScale] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [rot, setRot] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const drag = useRef<{ x: number; y: number; px: number; py: number; moved: boolean } | null>(null);
  const pinch = useRef<{ d: number; s: number } | null>(null);
  const swipe = useRef<{ x: number; y: number; t: number } | null>(null);
  useLockScroll(open);

  const n = urls.length;
  const reset = useCallback(() => {
    setScale(1);
    setPos({ x: 0, y: 0 });
    setRot(0);
  }, []);

  useEffect(() => {
    if (open) {
      setI(clamp(index, 0, Math.max(0, n - 1)));
      reset();
    }
  }, [open, index, n, reset]);

  useEffect(() => setLoaded(false), [i, open]);

  const go = useCallback(
    (d: number) => {
      if (n < 2) return;
      setI((x) => (x + d + n) % n);
      reset();
    },
    [n, reset],
  );
  const zoom = useCallback((f: number) => {
    setScale((s) => {
      const ns = clamp(s * f, MIN, MAX);
      if (ns === 1) setPos({ x: 0, y: 0 });
      return ns;
    });
  }, []);

  // Keyboard ditangkap lebih dulu (capture) agar Esc tidak ikut menutup dialog di belakangnya.
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => {
      const k = e.key;
      if (!['Escape', 'ArrowLeft', 'ArrowRight', '+', '=', '-', '0'].includes(k)) return;
      e.preventDefault();
      e.stopPropagation();
      if (k === 'Escape') onClose();
      else if (k === 'ArrowLeft') go(-1);
      else if (k === 'ArrowRight') go(1);
      else if (k === '+' || k === '=') zoom(1.4);
      else if (k === '-') zoom(1 / 1.4);
      else reset();
    };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [open, onClose, go, zoom, reset]);

  if (!open || !n) return null;
  const url = urls[i];

  const onWheel = (e: React.WheelEvent) => {
    zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15);
  };
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return; // sentuh ditangani onTouch*
    drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y, moved: false };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || scale === 1) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    setPos({ x: d.px + dx, y: d.py + dy });
  };
  const onPointerUp = () => {
    setTimeout(() => (drag.current = null), 0);
  };

  const dist = (t: React.TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      pinch.current = { d: dist(e.touches), s: scale };
      swipe.current = null;
    } else if (e.touches.length === 1) {
      const t = e.touches[0];
      swipe.current = { x: t.clientX, y: t.clientY, t: Date.now() };
      drag.current = { x: t.clientX, y: t.clientY, px: pos.x, py: pos.y, moved: false };
    }
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinch.current) {
      const ns = clamp((pinch.current.s * dist(e.touches)) / pinch.current.d, MIN, MAX);
      setScale(ns);
      if (ns === 1) setPos({ x: 0, y: 0 });
    } else if (e.touches.length === 1 && drag.current && scale > 1) {
      const t = e.touches[0];
      drag.current.moved = true;
      setPos({ x: drag.current.px + t.clientX - drag.current.x, y: drag.current.py + t.clientY - drag.current.y });
    }
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (e.touches.length < 2) pinch.current = null;
    const s = swipe.current;
    if (s && e.touches.length === 0 && scale === 1) {
      const t = e.changedTouches[0];
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      if (Date.now() - s.t < 600 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
      else if (Date.now() - s.t < 600 && dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.5) onClose(); // usap ke bawah = tutup
    }
    swipe.current = null;
    if (e.touches.length === 0) drag.current = null;
  };
  // Klik di area kosong (bukan di foto) menutup lightbox.
  const onBackdrop = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) onClose();
  };

  const name = decodeURIComponent(url.split('/').pop()?.split('?')[0] || '');
  const imgStyle: CSSProperties = {
    transform: `translate(${pos.x}px, ${pos.y}px) scale(${scale}) rotate(${rot}deg)`,
    transition: drag.current || pinch.current ? 'none' : 'transform .18s ease-out',
    cursor: scale > 1 ? 'grab' : 'zoom-in',
    touchAction: 'none',
  };
  const btn = 'press flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur hover:bg-white/20 disabled:opacity-40';

  return createPortal(
    <div className="no-print anim-fade fixed inset-0 z-[100] flex flex-col bg-black/95 text-white" role="dialog" aria-modal="true" aria-label={title || 'Lihat foto'}>
      {/* Bar atas */}
      <div className="flex shrink-0 items-center gap-2 px-3 py-2 pt-[max(.5rem,env(safe-area-inset-top))] sm:px-4">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{title || 'Foto Lampiran'}{n > 1 && <span className="ml-2 font-normal text-white/70">{i + 1} / {n}</span>}</div>
          <div className="truncate text-[11px] text-white/50">{name}</div>
        </div>
        <button type="button" className={cn(btn, 'hidden sm:flex')} title="Perkecil (-)" onClick={() => zoom(1 / 1.4)} disabled={scale <= MIN}>
          <ZoomOut className="h-5 w-5" />
        </button>
        <button type="button" className="hidden min-w-[3.5rem] rounded-full px-2 text-center text-xs tabular-nums text-white/80 hover:bg-white/10 sm:block" title="Ukuran asli (0)" onClick={reset}>
          {Math.round(scale * 100)}%
        </button>
        <button type="button" className={cn(btn, 'hidden sm:flex')} title="Perbesar (+)" onClick={() => zoom(1.4)} disabled={scale >= MAX}>
          <ZoomIn className="h-5 w-5" />
        </button>
        <button type="button" className={btn} title="Putar" onClick={() => setRot((r) => (r + 90) % 360)}>
          <RotateCw className="h-5 w-5" />
        </button>
        <a className={btn} href={url} download target="_blank" rel="noreferrer" title="Unduh / buka file asli">
          <Download className="h-5 w-5" />
        </a>
        <button type="button" className={btn} title="Tutup (Esc)" onClick={onClose} aria-label="Tutup">
          <X className="h-6 w-6" />
        </button>
      </div>

      {/* Area foto */}
      <div
        className="relative flex min-h-0 flex-1 touch-none select-none items-center justify-center overflow-hidden"
        onClick={onBackdrop}
        onWheel={onWheel}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        {!loaded && <div className="pointer-events-none absolute h-10 w-10 animate-spin rounded-full border-4 border-white/20 border-t-white" />}
        <img
          key={url}
          src={url}
          alt={name}
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => setLoaded(true)}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onDoubleClick={() => (scale > 1 ? reset() : zoom(2.5))}
          className={cn('max-h-full max-w-full object-contain will-change-transform sm:max-h-[calc(100%-1rem)] sm:max-w-[calc(100%-7rem)]', !loaded && 'opacity-0')}
          style={imgStyle}
        />
        {n > 1 && (
          <>
            <button type="button" className={cn(btn, 'absolute left-2 top-1/2 h-12 w-12 -translate-y-1/2 sm:left-4')} title="Sebelumnya (←)" onClick={() => go(-1)}>
              <ChevronLeft className="h-7 w-7" />
            </button>
            <button type="button" className={cn(btn, 'absolute right-2 top-1/2 h-12 w-12 -translate-y-1/2 sm:right-4')} title="Berikutnya (→)" onClick={() => go(1)}>
              <ChevronRight className="h-7 w-7" />
            </button>
          </>
        )}
      </div>

      {/* Thumbnail / petunjuk */}
      <div className="shrink-0 px-3 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-2" onClick={onBackdrop}>
        {n > 1 && (
          <div className="mx-auto flex max-w-full justify-center gap-2 overflow-x-auto pb-1">
            {urls.map((u, k) => (
              <button
                type="button"
                key={u + k}
                onClick={() => {
                  setI(k);
                  reset();
                }}
                className={cn('h-12 w-16 shrink-0 overflow-hidden rounded-md border-2 transition', k === i ? 'border-white' : 'border-transparent opacity-50 hover:opacity-90')}
                title={`Foto ${k + 1}`}
              >
                {isImageUrl(u) ? <img src={u} alt="" className="h-full w-full object-cover" /> : <span className="text-[10px]">File</span>}
              </button>
            ))}
          </div>
        )}
        <p className="mt-1 text-center text-[11px] text-white/45">
          <span className="hidden sm:inline">Scroll / klik ganda untuk zoom • seret untuk menggeser • ← → ganti foto • Esc tutup</span>
          <span className="sm:hidden">Cubit untuk zoom • usap kiri/kanan ganti foto • usap ke bawah tutup</span>
        </p>
      </div>
    </div>,
    document.body,
  );
}

/** Hook: `const lb = useLightbox(); lb.show(urls, i)` lalu render `{lb.node}`. */
export function useLightbox(title?: string) {
  const [st, setSt] = useState<{ urls: string[]; index: number } | null>(null);
  const close = useCallback(() => setSt(null), []);
  const show = useCallback((urls: string[] | string, index = 0) => {
    const list = (Array.isArray(urls) ? urls : [urls]).filter(Boolean);
    if (list.length) setSt({ urls: list, index });
  }, []);
  const node = <Lightbox open={!!st} urls={st?.urls || []} index={st?.index || 0} onClose={close} title={title} />;
  return { show, close, node };
}

/**
 * Tautan lampiran: foto dibuka di lightbox, file lain (PDF) tetap di tab baru.
 * `group` = semua lampiran dalam satu kelompok agar bisa next/prev (non-foto otomatis dilewati).
 */
export function AttachmentLink({
  href,
  group,
  title,
  className,
  children,
  linkTitle,
}: {
  href: string;
  group?: string[];
  title?: string;
  className?: string;
  children: ReactNode;
  linkTitle?: string;
}) {
  const lb = useLightbox(title);
  if (!href) return null;
  if (!isImageUrl(href)) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className={className} title={linkTitle}>
        {children}
      </a>
    );
  }
  const imgs = (group || [href]).filter(isImageUrl);
  return (
    <>
      <a
        href={href}
        className={className}
        title={linkTitle || 'Lihat foto'}
        onClick={(e) => {
          if (e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1) return; // biarkan Ctrl+klik membuka tab baru
          e.preventDefault();
          e.stopPropagation();
          lb.show(imgs, Math.max(0, imgs.indexOf(href)));
        }}
      >
        {children}
      </a>
      {lb.node}
    </>
  );
}
