import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api, errMsg } from '../lib/api';
import { Button, PasswordInput } from '../components/ui';
import { AppIcon, loginBgStyle, useBranding } from '../context/BrandingContext';
import { useForceLight } from '../context/ThemeContext';
import { Info } from 'lucide-react';

export default function Login() {
  const { login, register } = useAuth();
  const { branding } = useBranding();
  useForceLight();
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [f, setF] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [boot, setBoot] = useState<{ company: any; cabang: any[] }>({ company: {}, cabang: [] });
  useEffect(() => {
    api.get('/public/bootstrap').then((r) => setBoot(r.data)).catch(() => {});
  }, []);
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
        {mode === 'reset' ? (
          <div className="space-y-4 text-sm">
            <p>Untuk reset password, hubungi Admin HO / Super Admin. Admin dapat mengatur password baru melalui menu <b>Manajemen &gt; User</b>.</p>
            <Button variant="secondary" className="w-full" onClick={() => setMode('login')}>Kembali ke Login</Button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            {mode === 'login' && (
              <div className="flex gap-2 rounded-lg border border-sky-200 bg-sky-50 p-2.5 text-xs leading-relaxed text-sky-800">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Untuk user lama silahkan gunakan email yang pernah digunakan dan password: <b className="font-mono">bintang123</b>
                </span>
              </div>
            )}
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
            </div>
            {err && <div className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</div>}
            <Button type="submit" className="w-full" loading={busy}>
              {mode === 'login' ? 'Masuk' : 'Daftar'}
            </Button>
            <div className="flex justify-between text-xs">
              <button type="button" className="text-brand-700 hover:underline" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
                {mode === 'login' ? 'Daftar akun baru' : 'Sudah punya akun? Masuk'}
              </button>
              <button type="button" className="text-slate-500 hover:underline" onClick={() => setMode('reset')}>Lupa password?</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
