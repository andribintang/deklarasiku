import { useRef, useState } from 'react';
import SignatureCanvas from 'react-signature-canvas';
import { api, errMsg } from '../lib/api';
import { ROLE_LABELS } from '../../shared/config';
import { useAuth } from '../context/AuthContext';
import { Button, PageHeader, PasswordInput, useToast } from '../components/ui';

export default function Profile() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user!.display_name);
  const [phone, setPhone] = useState(user!.phone_number || '');
  const [pw, setPw] = useState({ old_password: '', new_password: '' });
  const sig = useRef<SignatureCanvas>(null);
  const [busy, setBusy] = useState('');
  const run = async (k: string, fn: () => Promise<any>, ok: string) => {
    setBusy(k);
    try { await fn(); toast.success(ok); await refresh(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(''); }
  };
  const uploadSig = (file: File) => {
    const r = new FileReader();
    r.onload = () => run('sig', () => api.put('/auth/me', { signature: r.result }), 'Tanda tangan disimpan');
    r.readAsDataURL(file);
  };
  return (
    <div className="max-w-3xl space-y-5">
      <PageHeader title="Profil Saya" subtitle={`${user!.email} • ${ROLE_LABELS[user!.role]}`} />
      <div className="card grid grid-cols-1 gap-3 p-5 sm:grid-cols-2">
        <div><label className="label">Nama</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><label className="label">No. WhatsApp</label><input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
        <div><Button loading={busy === 'p'} onClick={() => run('p', () => api.put('/auth/me', { display_name: name, phone_number: phone }), 'Profil disimpan')}>Simpan Profil</Button></div>
      </div>
      <div className="card p-5">
        <h3 className="mb-3 font-semibold">Tanda Tangan Digital</h3>
        {user!.signature && <div className="mb-3"><div className="label">Tersimpan</div><img src={user!.signature} alt="ttd" className="h-20 rounded border bg-white p-1" /></div>}
        <div className="rounded-lg border-2 border-dashed border-slate-300 bg-white">
          <SignatureCanvas ref={sig} penColor="#0f172a" canvasProps={{ className: 'h-40 w-full' }} />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => sig.current?.clear()}>Bersihkan</Button>
          <Button loading={busy === 'sig'} onClick={() => { if (sig.current?.isEmpty()) return toast.error('Gambar tanda tangan dulu'); run('sig', () => api.put('/auth/me', { signature: sig.current!.getTrimmedCanvas().toDataURL('image/png') }), 'Tanda tangan disimpan'); }}>Simpan Tanda Tangan</Button>
          <label className="inline-flex cursor-pointer items-center rounded-lg border border-slate-300 px-3.5 py-2 text-sm">Unggah gambar<input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && uploadSig(e.target.files[0])} /></label>
        </div>
      </div>
      <div className="card grid grid-cols-1 gap-3 p-5 sm:grid-cols-2">
        <h3 className="font-semibold sm:col-span-2">Ganti Password</h3>
        <div><label className="label">Password lama</label><PasswordInput autoComplete="current-password" value={pw.old_password} onChange={(e) => setPw({ ...pw, old_password: e.target.value })} /></div>
        <div><label className="label">Password baru</label><PasswordInput autoComplete="new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} /></div>
        <div><Button loading={busy === 'pw'} onClick={() => run('pw', () => api.post('/auth/change-password', pw).then(() => setPw({ old_password: '', new_password: '' })), 'Password diubah')}>Ganti Password</Button></div>
      </div>
    </div>
  );
}
