// Kartu "Notifikasi" di Profil: suara, popup, dan push notification di perangkat ini.
import { useEffect, useState } from 'react';
import { Bell, BellOff, Play, Smartphone, Volume2 } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { cn } from '../lib/utils';
import { isIOS } from '../lib/pwa';
import { disablePush, enablePush, getPushState, playSound, SOUNDS, useNotifPrefs, type PushState, type SoundKind } from '../lib/notify';
import { useAuth } from '../context/AuthContext';
import { Button, useToast } from './ui';

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={cn('relative h-6 w-11 shrink-0 rounded-full transition-colors', on ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600')}
    >
      <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', on ? 'left-[22px]' : 'left-0.5')} />
    </button>
  );
}

const PUSH_TEXT: Record<PushState, { label: string; tone: string; hint: string }> = {
  on: { label: 'Aktif', tone: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300', hint: 'Perangkat ini akan menerima notifikasi walau aplikasi ditutup atau HP terkunci.' },
  off: { label: 'Belum aktif', tone: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300', hint: 'Tekan "Izinkan notifikasi", lalu pilih Izinkan/Allow pada jendela yang muncul.' },
  denied: {
    label: 'Diblokir',
    tone: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300',
    hint: 'Izin notifikasi pernah ditolak. Buka pengaturan situs di browser (ikon gembok di sebelah alamat) → Notifikasi → Izinkan, lalu muat ulang halaman.',
  },
  'ios-install': {
    label: 'Perlu dipasang',
    tone: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300',
    hint: 'Di iPhone/iPad, notifikasi hanya bisa setelah aplikasi dipasang ke layar utama: tekan tombol Bagikan di Safari → "Tambah ke Layar Utama", lalu buka aplikasi dari ikon tersebut (iOS 16.4 ke atas).',
  },
  unsupported: { label: 'Tidak didukung', tone: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300', hint: 'Browser ini belum mendukung push notification. Gunakan Chrome, Edge atau Firefox versi terbaru.' },
};

export default function NotificationSettings() {
  const { user } = useAuth();
  const toast = useToast();
  const [prefs, setPrefs] = useNotifPrefs(user!.id);
  const [push, setPush] = useState<PushState | null>(null);
  const [busy, setBusy] = useState('');
  useEffect(() => {
    getPushState().then(setPush);
  }, []);
  const imp = !!user!.impersonated_by;
  const info = push ? PUSH_TEXT[push] : null;

  const togglePush = async (on: boolean) => {
    setBusy('push');
    try {
      const s = on ? await enablePush() : await disablePush();
      setPrefs({ push: on ? 'on' : 'off' });
      setPush(s);
      if (on && s === 'on') toast.success('Notifikasi aktif di perangkat ini');
      if (on && s === 'denied') toast.error('Izin notifikasi ditolak oleh browser');
      if (!on) toast.success('Notifikasi di perangkat ini dimatikan');
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="card p-5">
      <h3 className="mb-1 flex items-center gap-2 font-semibold">
        <Bell className="h-4 w-4" /> Notifikasi
      </h3>
      <p className="mb-4 text-xs text-slate-500">Pengaturan ini berlaku untuk perangkat dan browser yang sedang Anda pakai.</p>

      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
        <div className="flex items-center gap-3 p-3">
          <Volume2 className="h-5 w-5 shrink-0 text-slate-400" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium">Suara notifikasi</div>
            <div className="text-xs text-slate-500">Bunyi saat ada notifikasi baru ketika aplikasi terbuka.</div>
          </div>
          <Switch label="Suara notifikasi" on={prefs.sound} onChange={(v) => setPrefs({ sound: v })} />
        </div>
        {prefs.sound && (
          <div className="grid grid-cols-1 gap-3 bg-slate-50/60 p-3 dark:bg-slate-800/30 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <div>
              <label className="label">Pilihan suara</label>
              <select
                className="input"
                value={prefs.soundKind}
                onChange={(e) => {
                  setPrefs({ soundKind: e.target.value as SoundKind });
                  playSound(e.target.value as SoundKind, prefs.volume);
                }}
              >
                {SOUNDS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Volume ({Math.round(prefs.volume * 100)}%)</label>
              <input type="range" min={0.1} max={1} step={0.1} value={prefs.volume} onChange={(e) => setPrefs({ volume: Number(e.target.value) })} onMouseUp={() => playSound(prefs.soundKind, prefs.volume)} onTouchEnd={() => playSound(prefs.soundKind, prefs.volume)} className="w-full accent-emerald-600" />
            </div>
            <Button variant="secondary" onClick={() => playSound(prefs.soundKind, prefs.volume)}>
              <Play className="h-4 w-4" /> Coba
            </Button>
          </div>
        )}
        <div className="flex items-center gap-3 p-3">
          <Bell className="h-5 w-5 shrink-0 text-slate-400" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium">Popup di layar</div>
            <div className="text-xs text-slate-500">Kotak pesan kecil di pojok layar, seperti WhatsApp Web, dengan tombol Buka.</div>
          </div>
          <Switch label="Popup di layar" on={prefs.popup} onChange={(v) => setPrefs({ popup: v })} />
        </div>
        <div className="p-3">
          <div className="flex items-center gap-3">
            <Smartphone className="h-5 w-5 shrink-0 text-slate-400" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                Notifikasi saat aplikasi ditutup
                {info && <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-semibold', info.tone)}>{info.label}</span>}
              </div>
              <div className="text-xs text-slate-500">Muncul di bar notifikasi HP/laptop seperti pesan WA masuk, memakai nada notifikasi bawaan perangkat.</div>
            </div>
          </div>
          {info && <p className={cn('mt-2 rounded-lg p-2 text-xs', push === 'on' ? 'text-slate-500' : 'bg-amber-50 text-amber-800 dark:bg-amber-900/20 dark:text-amber-200')}>{imp ? 'Tidak bisa diatur saat sedang login sebagai user lain.' : info.hint}</p>}
          {!imp && (
            <div className="mt-3 flex flex-wrap gap-2">
              {push === 'off' && (
                <Button loading={busy === 'push'} onClick={() => togglePush(true)}>
                  <Bell className="h-4 w-4" /> Izinkan notifikasi
                </Button>
              )}
              {push === 'on' && (
                <Button
                  variant="secondary"
                  loading={busy === 'test'}
                  onClick={async () => {
                    setBusy('test');
                    try {
                      await api.post('/push/test');
                      toast.success('Notifikasi tes dikirim. Kunci layar/tutup aplikasi untuk melihat di bar notifikasi.');
                    } catch (e) {
                      toast.error(errMsg(e));
                    } finally {
                      setBusy('');
                    }
                  }}
                >
                  Kirim notifikasi tes
                </Button>
              )}
              {push === 'on' && (
                <Button variant="ghost" loading={busy === 'push'} onClick={() => togglePush(false)}>
                  <BellOff className="h-4 w-4" /> Matikan di perangkat ini
                </Button>
              )}
            </div>
          )}
          {isIOS() && push !== 'ios-install' && <p className="mt-2 text-[11px] text-slate-400">iPhone: pastikan iOS 16.4 ke atas.</p>}
        </div>
      </div>
    </div>
  );
}
