import { useEffect, useState } from 'react';
import { api, errMsg } from '../lib/api';
import { Button, PasswordInput, useToast } from './ui';

/** Pengaturan > Email (SMTP) untuk fitur Lupa Password. Hanya Super Admin. */
export default function SmtpSettings() {
  const toast = useToast();
  const [s, setS] = useState<any>({ port: 587, secure: false });
  const [testTo, setTestTo] = useState('');
  const [busy, setBusy] = useState('');
  const load = () => api.get('/settings/smtp').then((r) => setS(r.data)).catch(() => {});
  useEffect(() => {
    load();
  }, []);
  const set = (k: string, v: any) => setS((p: any) => ({ ...p, [k]: v }));
  const run = async (k: string, fn: () => Promise<any>, ok: string) => {
    setBusy(k);
    try {
      await fn();
      toast.success(ok);
      load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy('');
    }
  };
  return (
    <div className="card p-5">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">Email (SMTP) untuk Lupa Password</h3>
        <span className={s.ready ? 'rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800' : 'rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800'}>
          {s.ready ? 'Aktif' : 'Belum aktif'}
        </span>
      </div>
      <p className="mb-3 text-xs text-slate-500">
        Bila diisi, tombol <b>Lupa password?</b> di halaman login mengirim tautan reset (berlaku 30 menit) ke email user. Untuk Gmail: host <b>smtp.gmail.com</b>, port <b>465</b> + SSL (atau 587 tanpa SSL), username = alamat Gmail, password = <b>App Password</b> 16 huruf (Akun Google &gt; Keamanan &gt; Verifikasi 2 Langkah &gt; Sandi aplikasi), bukan password Gmail biasa.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div><label className="label">Host SMTP</label><input className="input" placeholder="smtp.gmail.com" value={s.host || ''} onChange={(e) => set('host', e.target.value)} /></div>
        <div className="flex gap-3">
          <div className="w-28"><label className="label">Port</label><input type="number" className="input" value={s.port ?? 587} onChange={(e) => set('port', Number(e.target.value))} /></div>
          <label className="mt-6 flex items-center gap-2 text-sm"><input type="checkbox" checked={!!s.secure} onChange={(e) => set('secure', e.target.checked)} /> SSL (port 465)</label>
        </div>
        <div><label className="label">Username</label><input className="input" autoComplete="off" value={s.user || ''} onChange={(e) => set('user', e.target.value)} /></div>
        <div><label className="label">Password / App Password {s.passSet && <span className="normal-case text-emerald-600">(tersimpan)</span>}</label>
          <PasswordInput autoComplete="new-password" data-lpignore="true" data-1p-ignore value={s.pass || ''} onChange={(e) => set('pass', e.target.value)} onFocus={() => s.pass === '********' && set('pass', '')} /></div>
        <div><label className="label">Nama Pengirim</label><input className="input" placeholder="System Approval Bintang Motor" value={s.fromName || ''} onChange={(e) => set('fromName', e.target.value)} /></div>
        <div><label className="label">Email Pengirim</label><input className="input" type="email" placeholder="sama dengan username Gmail" value={s.fromEmail || ''} onChange={(e) => set('fromEmail', e.target.value)} /></div>
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <Button loading={busy === 's'} onClick={() => run('s', () => api.post('/settings/smtp', s), 'Tersimpan')}>Simpan</Button>
        <div className="flex items-end gap-2">
          <div><label className="label">Kirim email tes ke</label><input className="input" type="email" placeholder="email Anda" value={testTo} onChange={(e) => setTestTo(e.target.value)} /></div>
          <Button variant="secondary" loading={busy === 't'} onClick={() => run('t', () => api.post('/settings/smtp/test', { ...s, to: testTo || undefined }), 'Email tes terkirim')}>Kirim Tes</Button>
        </div>
        {s.ready && <Button variant="secondary" loading={busy === 'x'} onClick={() => run('x', () => api.post('/settings/smtp', { clear: true }), 'Pengaturan email dihapus')}>Nonaktifkan</Button>}
      </div>
    </div>
  );
}
