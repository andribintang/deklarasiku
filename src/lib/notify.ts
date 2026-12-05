// Notifikasi seperti WhatsApp: bunyi + popup di dalam aplikasi, dan push notification
// (muncul di bar notifikasi HP/laptop saat aplikasi tertutup) lewat service worker /sw.js.
import { useEffect, useState } from 'react';
import { api, TOKEN_KEY } from './api';
import { isIOS, isStandalone } from './pwa';

// ------------------------------------------------------------------ preferensi (per user, per perangkat)
export type SoundKind = 'ting' | 'dingdong' | 'pop' | 'chime';
export const SOUNDS: { value: SoundKind; label: string }[] = [
  { value: 'ting', label: 'Ting (bawaan)' },
  { value: 'dingdong', label: 'Ding-dong' },
  { value: 'chime', label: 'Lonceng 3 nada' },
  { value: 'pop', label: 'Pop pendek' },
];
export type NotifPrefs = { sound: boolean; soundKind: SoundKind; volume: number; popup: boolean; push?: 'on' | 'off' };
const DEFAULT_PREFS: NotifPrefs = { sound: true, soundKind: 'ting', volume: 0.8, popup: true };
const prefKey = (uid: number | string) => `bm_notif_prefs_${uid}`;
const EVT = 'bm:notif-prefs';

export function readPrefs(uid: number | string): NotifPrefs {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(prefKey(uid)) || '{}') };
  } catch {
    return DEFAULT_PREFS;
  }
}
export function writePrefs(uid: number | string, p: Partial<NotifPrefs>) {
  const next = { ...readPrefs(uid), ...p };
  try {
    localStorage.setItem(prefKey(uid), JSON.stringify(next));
  } catch {
    /* abaikan */
  }
  window.dispatchEvent(new Event(EVT));
  return next;
}
export function useNotifPrefs(uid: number | string) {
  const [p, setP] = useState(() => readPrefs(uid));
  useEffect(() => {
    const h = () => setP(readPrefs(uid));
    h();
    window.addEventListener(EVT, h);
    window.addEventListener('storage', h);
    return () => {
      window.removeEventListener(EVT, h);
      window.removeEventListener('storage', h);
    };
  }, [uid]);
  return [p, (x: Partial<NotifPrefs>) => setP(writePrefs(uid, x))] as const;
}

// ------------------------------------------------------------------ suara (dibuat dengan Web Audio, tanpa file)
let ctx: AudioContext | null = null;
const audio = () => {
  if (!ctx) {
    const C = window.AudioContext || (window as any).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  return ctx;
};
/** Browser baru mengizinkan suara setelah user menyentuh/klik halaman: siapkan audio di interaksi pertama. */
export function unlockAudioOnFirstGesture() {
  const go = () => {
    const a = audio();
    if (a && a.state === 'suspended') a.resume().catch(() => {});
    window.removeEventListener('pointerdown', go);
    window.removeEventListener('keydown', go);
  };
  window.addEventListener('pointerdown', go);
  window.addEventListener('keydown', go);
}

const NOTES: Record<SoundKind, [number, number, number][]> = {
  // [frekuensi Hz, mulai (detik), durasi]
  ting: [[1318.5, 0, 0.55], [1975.5, 0.09, 0.6]],
  dingdong: [[1046.5, 0, 0.5], [784, 0.22, 0.75]],
  chime: [[880, 0, 0.35], [1108.7, 0.12, 0.4], [1318.5, 0.24, 0.7]],
  pop: [[988, 0, 0.16], [1480, 0.05, 0.14]],
};
export function playSound(kind: SoundKind = 'ting', volume = 0.8) {
  const a = audio();
  if (!a) return;
  if (a.state === 'suspended') a.resume().catch(() => {});
  const t0 = a.currentTime + 0.02;
  const master = a.createGain();
  master.gain.value = Math.max(0, Math.min(1, volume)) * 0.35;
  master.connect(a.destination);
  for (const [f, start, dur] of NOTES[kind] || NOTES.ting) {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    const s = t0 + start;
    g.gain.setValueAtTime(0.0001, s);
    g.gain.exponentialRampToValueAtTime(1, s + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
    o.connect(g).connect(master);
    o.start(s);
    o.stop(s + dur + 0.05);
  }
}

// ------------------------------------------------------------------ push notification
export type PushState = 'unsupported' | 'ios-install' | 'denied' | 'on' | 'off';

const pushCapable = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function registration() {
  if (!('serviceWorker' in navigator)) return null;
  // Service worker hanya terdaftar di build produksi
  const r = await navigator.serviceWorker.getRegistration();
  return r ? navigator.serviceWorker.ready : null;
}

export async function getPushState(): Promise<PushState> {
  if (isIOS() && !isStandalone()) return 'ios-install';
  if (!pushCapable()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await registration();
  if (!reg) return 'unsupported';
  const sub = await reg.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

function b64ToBytes(b64: string) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Minta izin (harus dari klik user) lalu daftarkan perangkat ini ke server. */
export async function enablePush(): Promise<PushState> {
  if (!pushCapable()) return 'unsupported';
  const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'off';
  const reg = await registration();
  if (!reg) return 'unsupported';
  const { data } = await api.get('/push/key');
  let sub = await reg.pushManager.getSubscription();
  // Kunci server berubah (mis. database baru): langganan lama tidak berlaku lagi
  const cur = sub?.options?.applicationServerKey;
  if (sub && cur && btoa(String.fromCharCode(...new Uint8Array(cur))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== data.publicKey) {
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(data.publicKey) });
  await api.post('/push/subscribe', sub.toJSON());
  return 'on';
}

export async function disablePush(): Promise<PushState> {
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await api.post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  return getPushState();
}

/** Saat aplikasi dibuka: kalau izin sudah diberikan, pastikan perangkat ini terdaftar atas user yang login. */
export async function syncPush(uid: number) {
  try {
    if (!pushCapable() || Notification.permission !== 'granted' || readPrefs(uid).push === 'off') return;
    if (isIOS() && !isStandalone()) return;
    await enablePush();
  } catch {
    /* abaikan: tetap ada popup di dalam aplikasi */
  }
}

/** Dipanggil saat logout: perangkat ini berhenti menerima notifikasi untuk akun tersebut. */
export async function pushLogout() {
  try {
    const reg = await Promise.race([registration(), new Promise<null>((r) => setTimeout(() => r(null), 800))]);
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    const token = localStorage.getItem(TOKEN_KEY);
    await Promise.race([
      fetch('/api/push/unsubscribe', {
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      }),
      new Promise((r) => setTimeout(r, 1200)),
    ]);
    await sub.unsubscribe().catch(() => {});
  } catch {
    /* abaikan */
  }
}
