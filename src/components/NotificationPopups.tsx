// Popup notifikasi ala WhatsApp Web + bunyi, saat ada notifikasi baru (approval masuk,
// disetujui, ditolak, dll). Memakai pengecekan lonceng yang sudah berjalan (/tx/_badges),
// jadi tidak menambah beban server. Juga menampilkan ajakan "Aktifkan notifikasi" sekali.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellRing, X } from 'lucide-react';
import { api } from '../lib/api';
import { cn } from '../lib/utils';
import { enablePush, getPushState, playSound, syncPush, unlockAudioOnFirstGesture, useNotifPrefs, type PushState } from '../lib/notify';
import { useToast } from './ui';

type Notif = { id: number; title: string; message?: string | null; link?: string | null; created_at?: string };
type Pop = Notif & { key: number; leaving?: boolean };

const SHOW_MS = 9000;

export default function NotificationPopups({ userId, lastId, impersonating, onNew }: { userId: number; lastId?: number; impersonating?: boolean; onNew?: () => void }) {
  const nav = useNavigate();
  const [prefs] = useNotifPrefs(userId);
  const [pops, setPops] = useState<Pop[]>([]);
  const seen = useRef<number | null>(null);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const pushOn = useRef(false);

  useEffect(() => unlockAudioOnFirstGesture(), []);
  // Ganti user (impersonasi / logout-login): mulai hitung dari notifikasi terakhir user tsb
  useEffect(() => {
    seen.current = null;
    setPops([]);
  }, [userId]);

  useEffect(() => {
    if (!impersonating) syncPush(userId).finally(() => getPushState().then((s) => (pushOn.current = s === 'on')));
  }, [userId, impersonating]);

  // Pesan dari service worker: push masuk saat aplikasi terbuka → segarkan lonceng sekarang juga;
  // notifikasi sistem diklik → buka dokumennya di tab ini
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const h = (e: MessageEvent) => {
      if (e.data?.type === 'bm-push') onNew?.();
      if (e.data?.type === 'bm-open' && e.data.link) nav(e.data.link);
    };
    navigator.serviceWorker.addEventListener('message', h);
    return () => navigator.serviceWorker.removeEventListener('message', h);
  }, [nav, onNew]);

  useEffect(() => {
    if (lastId === undefined) return;
    if (seen.current === null) {
      seen.current = lastId; // saat aplikasi baru dibuka: jangan munculkan notifikasi lama
      return;
    }
    if (lastId <= seen.current) {
      seen.current = Math.min(seen.current, lastId);
      return;
    }
    const since = seen.current;
    seen.current = lastId;
    api
      .get<Notif[]>('/notifications', { params: { since } })
      .then(({ data }) => {
        if (!data.length) return;
        const p = prefsRef.current;
        // Tab tersembunyi + push aktif: HP/laptop sudah berbunyi lewat notifikasi sistem
        const systemHandled = document.hidden && pushOn.current;
        if (p.sound && !systemHandled) playSound(p.soundKind, p.volume);
        if (p.popup) setPops((l) => [...l, ...data.slice(-3).map((n) => ({ ...n, key: n.id }))].slice(-3));
      })
      .catch(() => {});
  }, [lastId]);

  const close = (key: number) => {
    setPops((l) => l.map((x) => (x.key === key ? { ...x, leaving: true } : x)));
    setTimeout(() => setPops((l) => l.filter((x) => x.key !== key)), 220);
  };

  return (
    <>
      <div className="no-print pointer-events-none fixed inset-x-3 top-[calc(env(safe-area-inset-top)+10px)] z-[70] flex flex-col gap-2 sm:inset-x-auto sm:right-4 sm:top-16 sm:w-[360px]">
        {pops.map((n) => (
          <PopCard
            key={n.key}
            n={n}
            onClose={() => close(n.key)}
            onOpen={() => {
              close(n.key);
              if (n.link) nav(n.link);
            }}
          />
        ))}
      </div>
      {!impersonating && <EnablePushBanner userId={userId} />}
    </>
  );
}

function PopCard({ n, onClose, onOpen }: { n: Pop; onClose: () => void; onOpen: () => void }) {
  const [hover, setHover] = useState(false);
  useEffect(() => {
    if (hover) return;
    const t = setTimeout(onClose, SHOW_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hover]);
  const msg = String(n.message || '')
    .split('\n')
    .map((s) => s.replace(/[*_~]/g, '').trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(' • ');
  return (
    <div
      role="alert"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className={cn(
        'pointer-events-auto overflow-hidden rounded-2xl border border-slate-200 bg-white/95 shadow-2xl ring-1 ring-black/5 backdrop-blur dark:border-slate-700 dark:bg-slate-900/95',
        n.leaving ? 'notif-out' : 'notif-in',
      )}
    >
      <div className="flex gap-3 p-3">
        <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white shadow">
          <BellRing className="h-5 w-5" />
        </div>
        <button className="min-w-0 flex-1 text-left" onClick={onOpen}>
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">{n.title}</span>
            <span className="shrink-0 text-[10px] text-slate-400">baru saja</span>
          </div>
          {msg && <div className="mt-0.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">{msg}</div>}
        </button>
        <button onClick={onClose} aria-label="Tutup" className="-mr-1 -mt-1 self-start rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800">
          <X className="h-4 w-4" />
        </button>
      </div>
      {n.link && (
        <div className="flex border-t border-slate-100 dark:border-slate-800">
          <button onClick={onOpen} className="flex-1 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-900/20">
            Buka
          </button>
        </div>
      )}
      {!hover && <div className="notif-timer h-0.5 bg-emerald-500/70" style={{ animationDuration: `${SHOW_MS}ms` }} />}
    </div>
  );
}

const ASK_KEY = (uid: number) => `bm_push_ask_${uid}`;

/** Ajakan satu kali: "Aktifkan notifikasi" (izin browser harus diminta dari klik user). */
function EnablePushBanner({ userId }: { userId: number }) {
  const toast = useToast();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(() => {
    try {
      const v = Number(localStorage.getItem(ASK_KEY(userId)) || 0);
      return Date.now() < v; // "Nanti": tanya lagi 3 hari kemudian
    } catch {
      return false;
    }
  });
  useEffect(() => {
    const t = setTimeout(() => getPushState().then(setState), 2500);
    return () => clearTimeout(t);
  }, []);
  if (hidden || state !== 'off' || Notification.permission !== 'default') return null;
  const later = () => {
    try {
      localStorage.setItem(ASK_KEY(userId), String(Date.now() + 3 * 864e5));
    } catch {
      /* abaikan */
    }
    setHidden(true);
  };
  return (
    <div className="no-print notif-in fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+76px)] z-[65] rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-slate-700 dark:bg-slate-900 md:inset-x-auto md:bottom-5 md:right-5 md:w-[380px]">
      <div className="flex gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300">
          <Bell className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">Aktifkan notifikasi?</div>
          <p className="mt-0.5 text-xs text-slate-500">Dapat pemberitahuan seperti pesan WhatsApp saat ada approval baru, disetujui atau ditolak, walau aplikasi sedang ditutup.</p>
          <div className="mt-3 flex gap-2">
            <button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const s = await enablePush();
                  setState(s);
                  if (s === 'on') toast.success('Notifikasi aktif di perangkat ini');
                  else if (s === 'denied') toast.error('Izin notifikasi ditolak. Bisa diaktifkan lagi dari pengaturan browser.');
                } catch {
                  toast.error('Gagal mengaktifkan notifikasi');
                } finally {
                  setBusy(false);
                  later();
                }
              }}
              className="press rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              {busy ? 'Memproses...' : 'Izinkan notifikasi'}
            </button>
            <button onClick={later} className="press rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
              Nanti
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
