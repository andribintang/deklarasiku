import { useEffect, useRef, useState } from 'react';
import SignatureCanvas from 'react-signature-canvas';
import { Check, KeyRound, PenLine, Phone } from 'lucide-react';
import { useAuth, type User } from '../context/AuthContext';
import { api, errMsg } from '../lib/api';
import { cn } from '../lib/utils';
import { Button, PasswordInput } from '../components/ui';
import { PASSWORD_MIN, passwordProblem } from '../../shared/password';

type Step = 'password' | 'phone' | 'signature';

const BRANCH_ROLES = ['ADMIN_CABANG', 'KABENG', 'ADH'];
const needsBranch = (u: User) => BRANCH_ROLES.includes(u.role) && !u.cabang_ids.length;

/** Langkah onboarding yang masih harus dilalui user setelah login (urut). Kosong = boleh masuk aplikasi. */
export function profileGaps(u: User, offerPw: boolean): Step[] {
  const s: Step[] = [];
  if (offerPw) s.push('password');
  if (!u.phone_number || needsBranch(u)) s.push('phone');
  if (!u.signature) s.push('signature');
  return s;
}

const STEP_META: Record<Step, { label: string; icon: typeof Phone; optional?: boolean }> = {
  password: { label: 'Ganti Password', icon: KeyRound },
  phone: { label: 'No. WhatsApp', icon: Phone },
  signature: { label: 'Tanda Tangan', icon: PenLine },
};

export default function CompleteProfile() {
  const { user, offerPwChange, logout } = useAuth();
  // Daftar langkah dikunci saat halaman dibuka agar indikator tetap utuh walau langkah sudah selesai
  const [steps] = useState<Step[]>(() => profileGaps(user!, offerPwChange));
  const pending = profileGaps(user!, offerPwChange);
  const current = steps.find((s) => pending.includes(s)) ?? pending[0];

  return (
    <div className="flex min-h-full items-center justify-center bg-slate-50 p-4 dark:bg-slate-950">
      <div className="w-full max-w-md space-y-4">
        <div className="text-center">
          <h2 className="text-lg font-bold">Selamat datang, {user!.display_name}</h2>
          <p className="text-sm text-slate-500">Lengkapi data berikut sebelum mulai memakai aplikasi.</p>
        </div>
        {steps.length > 1 && (
          <ol className="flex flex-wrap items-center justify-center gap-1.5">
            {steps.map((s, i) => {
              const done = !pending.includes(s);
              const active = s === current;
              const Icon = done ? Check : STEP_META[s].icon;
              return (
                <li key={s} className="flex items-center gap-1.5">
                  {i > 0 && <span className="h-px w-3 bg-slate-300" />}
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium',
                      done && 'bg-emerald-100 text-emerald-700',
                      active && 'bg-brand-700 text-white',
                      !done && !active && 'bg-slate-200 text-slate-500',
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {STEP_META[s].label}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        <div className="card p-6">
          {current === 'password' && <PasswordStep />}
          {current === 'phone' && <PhoneStep />}
          {current === 'signature' && <SignatureStep />}
        </div>
        <button type="button" onClick={logout} className="block w-full text-center text-xs text-slate-500 underline">
          Keluar
        </button>
      </div>
    </div>
  );
}

function ErrorBox({ msg }: { msg: string }) {
  return msg ? <div className="rounded bg-red-50 p-2 text-sm text-red-700">{msg}</div> : null;
}

function PasswordStep() {
  const { user, setSession } = useAuth();
  const [f, setF] = useState({ old_password: '', new_password: '', confirm: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    const problem = passwordProblem(f.new_password, user?.email);
    if (problem) return setErr(problem);
    if (f.new_password !== f.confirm) return setErr('Konfirmasi password baru tidak sama');
    setBusy(true);
    try {
      const r = await api.post('/auth/change-password', { old_password: f.old_password, new_password: f.new_password });
      // Token lama tidak berlaku lagi setelah ganti password → pakai token baru dari server
      await setSession(r.data.token);
    } catch (e2) {
      setErr(errMsg(e2));
      setBusy(false);
    }
  };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form onSubmit={save} className="space-y-3">
      <div>
        <h3 className="font-semibold">Ganti Password <span className="text-xs font-normal text-red-500">(wajib)</span></h3>
        <p className="text-sm text-slate-500">
          Anda masih memakai password awal / password dari admin. Demi keamanan akun, buat password baru minimal {PASSWORD_MIN} karakter
          berisi huruf dan angka.
        </p>
      </div>
      <div>
        <label className="label">Password lama</label>
        <PasswordInput required autoComplete="current-password" value={f.old_password} onChange={set('old_password')} />
      </div>
      <div>
        <label className="label">Password baru</label>
        <PasswordInput required minLength={PASSWORD_MIN} autoComplete="new-password" value={f.new_password} onChange={set('new_password')} />
      </div>
      <div>
        <label className="label">Ulangi password baru</label>
        <PasswordInput required autoComplete="new-password" value={f.confirm} onChange={set('confirm')} />
      </div>
      <ErrorBox msg={err} />
      <Button type="submit" className="w-full" loading={busy}>Ganti Password</Button>
    </form>
  );
}

function PhoneStep() {
  const { user, refresh } = useAuth();
  const branch = needsBranch(user!);
  const [phone, setPhone] = useState(user!.phone_number || '');
  const [cabang, setCabang] = useState('');
  const [list, setList] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (branch) api.get('/public/bootstrap').then((r) => setList(r.data.cabang)).catch(() => {});
  }, [branch]);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (phone.replace(/\D/g, '').length < 10) return setErr('Nomor WhatsApp minimal 10 digit');
    setBusy(true);
    try {
      await api.put('/auth/me', { phone_number: phone, ...(branch ? { cabang_id: cabang } : {}) });
      await refresh();
    } catch (e2) {
      setErr(errMsg(e2));
      setBusy(false);
    }
  };
  return (
    <form onSubmit={save} className="space-y-3">
      <div>
        <h3 className="font-semibold">No. WhatsApp {branch && '& Cabang'} <span className="text-xs font-normal text-red-500">(wajib)</span></h3>
        <p className="text-sm text-slate-500">Dipakai untuk mengirim notifikasi approval ke Anda.</p>
      </div>
      <div>
        <label className="label">No. WhatsApp</label>
        <input className="input" required inputMode="tel" placeholder="08xxxxxxxxxx" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </div>
      {branch && (
        <div>
          <label className="label">Cabang</label>
          <select className="input" required value={cabang} onChange={(e) => setCabang(e.target.value)}>
            <option value="">- Pilih cabang -</option>
            {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      )}
      <ErrorBox msg={err} />
      <Button type="submit" className="w-full" loading={busy}>Simpan & Lanjutkan</Button>
    </form>
  );
}


function SignatureStep() {
  const { refresh } = useAuth();
  const sig = useRef<SignatureCanvas>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setErr('');
    if (!sig.current || sig.current.isEmpty()) return setErr('Silakan gambar tanda tangan Anda terlebih dahulu');
    const data = sig.current.getTrimmedCanvas().toDataURL('image/png');
    setBusy(true);
    try {
      await api.put('/auth/me', { signature: data });
      await refresh();
    } catch (e2) {
      setErr(errMsg(e2));
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3">
      <div>
        <h3 className="font-semibold">Tanda Tangan Digital <span className="text-xs font-normal text-red-500">(wajib)</span></h3>
        <p className="text-sm text-slate-500">Tanda tangan ini tampil di print out pengajuan yang Anda buat atau setujui.</p>
      </div>
      <div className="rounded-lg border-2 border-dashed border-slate-300 bg-white">
        <SignatureCanvas ref={sig} penColor="#0f172a" canvasProps={{ className: 'h-40 w-full touch-none' }} />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Button type="button" variant="secondary" size="sm" onClick={() => sig.current?.clear()}>Bersihkan</Button>
        <span className="text-xs text-slate-500">Tanda tangani langsung di papan menggunakan jari atau mouse.</span>
      </div>
      <ErrorBox msg={err} />
      <Button type="button" className="w-full" loading={busy} onClick={save}>Simpan & Masuk</Button>
    </div>
  );
}
