import { useEffect, useRef, useState } from 'react';
import SignatureCanvas from 'react-signature-canvas';
import { Check, KeyRound, PenLine, Phone } from 'lucide-react';
import { useAuth, type User } from '../context/AuthContext';
import { api, errMsg } from '../lib/api';
import { cn } from '../lib/utils';
import { Button } from '../components/ui';
import { compressImage } from '../components/MediatorKit';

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
  password: { label: 'Ganti Password', icon: KeyRound, optional: true },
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
  const { dismissPwOffer, refresh } = useAuth();
  const [f, setF] = useState({ old_password: '', new_password: '', confirm: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (f.new_password.length < 6) return setErr('Password baru minimal 6 karakter');
    if (f.new_password !== f.confirm) return setErr('Konfirmasi password baru tidak sama');
    setBusy(true);
    try {
      await api.post('/auth/change-password', { old_password: f.old_password, new_password: f.new_password });
      await refresh();
      dismissPwOffer();
    } catch (e2) {
      setErr(errMsg(e2));
      setBusy(false);
    }
  };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form onSubmit={save} className="space-y-3">
      <div>
        <h3 className="font-semibold">Ganti Password <span className="text-xs font-normal text-slate-400">(opsional)</span></h3>
        <p className="text-sm text-slate-500">Anda masih memakai password awal. Demi keamanan, disarankan menggantinya sekarang.</p>
      </div>
      <div>
        <label className="label">Password lama</label>
        <input type="password" className="input" required autoComplete="current-password" value={f.old_password} onChange={set('old_password')} />
      </div>
      <div>
        <label className="label">Password baru</label>
        <input type="password" className="input" required minLength={6} autoComplete="new-password" value={f.new_password} onChange={set('new_password')} />
      </div>
      <div>
        <label className="label">Ulangi password baru</label>
        <input type="password" className="input" required autoComplete="new-password" value={f.confirm} onChange={set('confirm')} />
      </div>
      <ErrorBox msg={err} />
      <div className="flex flex-col gap-2 sm:flex-row-reverse">
        <Button type="submit" className="flex-1" loading={busy}>Ganti Password</Button>
        <Button type="button" variant="secondary" className="flex-1" onClick={dismissPwOffer} disabled={busy}>Lewati, nanti saja</Button>
      </div>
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

const fileToDataUrl = (f: Blob) =>
  new Promise<string>((ok, bad) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => bad(new Error('File tidak dapat dibaca'));
    r.readAsDataURL(f);
  });

function SignatureStep() {
  const { refresh } = useAuth();
  const sig = useRef<SignatureCanvas>(null);
  const [preview, setPreview] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const pickFile = async (f?: File) => {
    if (!f) return;
    setErr('');
    try {
      setPreview(await fileToDataUrl(await compressImage(f, 150 * 1024)));
    } catch (e) {
      setErr(errMsg(e));
    }
  };
  const save = async () => {
    setErr('');
    let data = preview;
    if (!data) {
      if (!sig.current || sig.current.isEmpty()) return setErr('Silakan gambar tanda tangan Anda terlebih dahulu');
      data = sig.current.getTrimmedCanvas().toDataURL('image/png');
    }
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
      {preview ? (
        <div className="flex h-40 items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-white p-2">
          <img src={preview} alt="Tanda tangan" className="max-h-full max-w-full object-contain" />
        </div>
      ) : (
        <div className="rounded-lg border-2 border-dashed border-slate-300 bg-white">
          <SignatureCanvas ref={sig} penColor="#0f172a" canvasProps={{ className: 'h-40 w-full touch-none' }} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Button type="button" variant="secondary" size="sm" onClick={() => { setPreview(''); sig.current?.clear(); }}>Bersihkan</Button>
        <label className="inline-flex cursor-pointer items-center rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
          Unggah foto tanda tangan
          <input type="file" accept="image/*" className="hidden" onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      </div>
      <ErrorBox msg={err} />
      <Button type="button" className="w-full" loading={busy} onClick={save}>Simpan & Masuk</Button>
    </div>
  );
}
