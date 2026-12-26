import { PASSWORD_MIN, passwordProblem } from '../../shared/password';
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api, errMsg } from '../lib/api';
import { Button, PasswordInput } from '../components/ui';
import { AppIcon, loginBgStyle, useBranding } from '../context/BrandingContext';
import { useForceLight } from '../context/ThemeContext';

export default function Login() {
  const { login, register } = useAuth();
  const { branding } = useBranding();
  useForceLight();
  // Tautan dari email: /reset-password?token=...
  const resetToken = typeof window !== 'undefined' && window.location.pathname.startsWith('/reset-password') ? new URLSearchParams(window.location.search).get('token') || '' : '';
  const [mode, setMode] = useState<'login' | 'register' | 'reset' | 'newpass'>(resetToken ? 'newpass' : 'login');
  const [sent, setSent] = useState<{ email: string; minutes: number } | null>(null);
  const [tokenInfo, setTokenInfo] = useState<{ email?: string; display_name?: string; error?: string } | null>(null);
  const [notice, setNotice] = useState('');
  const [f, setF] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [boot, setBoot] = useState<{ company: any; cabang: any[]; emailReset?: boolean }>({ company: {}, cabang: [] });
  useEffect(() => {
    api.get('/public/bootstrap').then((r) => setBoot(r.data)).catch(() => {});
  }, []);
  useEffect(() => {
    if (!resetToken) return;
    api
      .get(`/auth/reset-password/${encodeURIComponent(resetToken)}`)
      .then((r) => setTokenInfo(r.data))
      .catch((e) => setTokenInfo({ error: errMsg(e) }));
  }, [resetToken]);
  const go = (m: typeof mode) => {
    setErr('');
    setSent(null);
    setMode(m);
  };
  const backToLogin = () => {
    if (resetToken) window.history.replaceState(null, '', '/');
    go('login');
  };

  const sendReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const r = await api.post('/auth/forgot-password', { email: f.email });
      setSent({ email: String(f.email || '').trim(), minutes: r.data?.minutes || 30 });
    } catch (e2) {
      setErr(errMsg(e2));
    } finally {
      setBusy(false);
    }
  };
  const saveNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    const pwErr = passwordProblem(f.new_password || '', tokenInfo?.email);
    if (pwErr) return setErr(pwErr);
    if (f.new_password !== f.confirm_password) return setErr('Konfirmasi password tidak sama');
    setBusy(true);
    try {
      const r = await api.post('/auth/reset-password', { token: resetToken, password: f.new_password });
      window.history.replaceState(null, '', '/');
      setF({ email: r.data?.email || tokenInfo?.email || '' });
      setNotice('Password berhasil diganti. Silakan masuk dengan password baru.');
      go('login');
    } catch (e2) {
      setErr(errMsg(e2));
    } finally {
      setBusy(false);
    }
  };
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      if (mode === 'login') await login(f.email, f.password);
      else if (mode === 'register') await register(f);
    } catch (e2) {
      setErr(errMsg(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-full items-center justify-center p-4" style={loginBgStyle(branding)}>
      <div className="card w-full max-w-sm p-7 shadow-xl">
        <div className="mb-6 text-center">
          {boot.company?.logoUrl ? (
            <img src={boot.company.logoUrl} alt="" className="mx-auto mb-2 h-14" />
          ) : (
            <div className="mb-2 flex justify-center"><AppIcon className="h-14 w-14" textClass="text-xl" /></div>
          )}
          <h1 className="text-lg font-bold">{boot.company?.name || 'Bintang Motor'}</h1>
          <p className="text-xs text-slate-500">System Approval Terpadu H2</p>
        </div>
        {mode === 'newpass' ? (
          <div className="space-y-3 text-sm">
            <h2 className="text-base font-semibold">Buat Password Baru</h2>
            {!tokenInfo ? (
              <p className="text-slate-500">Memeriksa tautan…</p>
            ) : tokenInfo.error ? (
              <>
                <div className="rounded-lg bg-red-50 p-3 text-red-700">{tokenInfo.error}</div>
                {boot.emailReset && <Button className="w-full" onClick={() => { window.history.replaceState(null, '', '/'); go('reset'); }}>Minta Tautan Baru</Button>}
                <Button variant="secondary" className="w-full" onClick={backToLogin}>Kembali ke Login</Button>
              </>
            ) : (
              <form onSubmit={saveNewPassword} className="space-y-3">
                <p className="text-slate-600">Akun: <b>{tokenInfo.email}</b></p>
                <div>
                  <label className="label">Password Baru</label>
                  <PasswordInput required autoFocus autoComplete="new-password" value={f.new_password || ''} onChange={set('new_password')} />
                </div>
                <div>
                  <label className="label">Ulangi Password Baru</label>
                  <PasswordInput required autoComplete="new-password" value={f.confirm_password || ''} onChange={set('confirm_password')} />
                </div>
                <p className="text-xs text-slate-500">Minimal {PASSWORD_MIN} karakter, berisi huruf dan angka.</p>
                {err && <div className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</div>}
                <Button type="submit" className="w-full" loading={busy}>Simpan Password</Button>
                <button type="button" className="w-full text-center text-xs text-slate-500 hover:underline" onClick={backToLogin}>Kembali ke Login</button>
              </form>
            )}
          </div>
        ) : mode === 'reset' ? (
          boot.emailReset ? (
            sent ? (
              <div className="space-y-4 text-sm">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-800">
                  Jika <b>{sent.email}</b> terdaftar dan aktif, tautan reset password sudah dikirim ke email tersebut. Tautan berlaku {sent.minutes} menit.
                </div>
                <p className="text-xs text-slate-500">Tidak menerima email? Cek folder Spam/Promosi, atau tunggu beberapa menit lalu kirim ulang. Bila email Anda di aplikasi salah, hubungi Admin HO / Super Admin.</p>
                <Button variant="secondary" className="w-full" onClick={() => setSent(null)}>Kirim Ulang</Button>
                <Button className="w-full" onClick={backToLogin}>Kembali ke Login</Button>
              </div>
            ) : (
              <form onSubmit={sendReset} className="space-y-3 text-sm">
                <h2 className="text-base font-semibold">Lupa Password</h2>
                <p className="text-slate-600">Masukkan email akun Anda. Kami akan mengirim tautan untuk membuat password baru.</p>
                <div>
                  <label className="label">Email</label>
                  <input className="input" type="email" required autoFocus autoComplete="username" value={f.email || ''} onChange={set('email')} />
                </div>
                {err && <div className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</div>}
                <Button type="submit" className="w-full" loading={busy}>Kirim Tautan Reset</Button>
                <button type="button" className="w-full text-center text-xs text-slate-500 hover:underline" onClick={backToLogin}>Kembali ke Login</button>
              </form>
            )
          ) : (
            <div className="space-y-4 text-sm">
              <p>Untuk reset password, hubungi Admin HO / Super Admin. Admin dapat mengatur password baru melalui menu <b>Manajemen &gt; User</b>.</p>
              <Button variant="secondary" className="w-full" onClick={backToLogin}>Kembali ke Login</Button>
            </div>
          )
        ) : (
          <form onSubmit={submit} className="space-y-3">
            {mode === 'register' && (
              <>
                <div>
                  <label className="label">Nama Lengkap</label>
                  <input className="input" required value={f.display_name || ''} onChange={set('display_name')} />
                </div>
                <div>
                  <label className="label">No. WhatsApp</label>
                  <input className="input" required placeholder="08xxxxxxxxxx" value={f.phone_number || ''} onChange={set('phone_number')} />
                </div>
                <div>
                  <label className="label">Cabang</label>
                  <select className="input" value={f.cabang_id || ''} onChange={set('cabang_id')}>
                    <option value="">- Pilih cabang -</option>
                    {boot.cabang.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </>
            )}
            <div>
              <label className="label">Email</label>
              <input className="input" type="email" required autoComplete="username" value={f.email || ''} onChange={set('email')} />
            </div>
            <div>
              <label className="label">Password</label>
              <PasswordInput required autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={f.password || ''} onChange={set('password')} />
              {mode === 'register' && <p className="mt-1 text-xs text-slate-500">Minimal {PASSWORD_MIN} karakter, berisi huruf dan angka.</p>}
            </div>
            {notice && mode === 'login' && <div className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800">{notice}</div>}
            {err && <div className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</div>}
            <Button type="submit" className="w-full" loading={busy}>
              {mode === 'login' ? 'Masuk' : 'Daftar'}
            </Button>
            <div className="flex justify-between text-xs">
              <button type="button" className="text-brand-700 hover:underline" onClick={() => { setNotice(''); go(mode === 'login' ? 'register' : 'login'); }}>
                {mode === 'login' ? 'Daftar akun baru' : 'Sudah punya akun? Masuk'}
              </button>
              <button type="button" className="text-slate-500 hover:underline" onClick={() => { setNotice(''); go('reset'); }}>Lupa password?</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
