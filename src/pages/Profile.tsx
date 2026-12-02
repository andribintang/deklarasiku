import { useEffect, useRef, useState } from 'react';
import SignatureCanvas from 'react-signature-canvas';
import { ATTACHMENT_MAX_BYTES, compressImage, fileToDataUrl } from '../lib/image';
import { api, errMsg } from '../lib/api';
import { ADMIN_ROLES, isBranchRole, ROLE_LABELS } from '../../shared/config';
import { useAuth } from '../context/AuthContext';
import { Button, PageHeader, PasswordInput, useToast } from '../components/ui';

export default function Profile() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user!.display_name);
  const [phone, setPhone] = useState(user!.phone_number || '');
  const [email, setEmail] = useState(user!.email);
  const [cabangId, setCabangId] = useState(user!.cabang_id ? String(user!.cabang_id) : '');
  const [cabangList, setCabangList] = useState<{ id: number; name: string; code?: string }[]>([]);
  useEffect(() => {
    api.get('/public/bootstrap').then((r) => setCabangList(r.data.cabang || [])).catch(() => {});
  }, []);
  const branchRole = isBranchRole(user!.role);
  const canEditCabang = ADMIN_ROLES.includes(user!.role) || !user!.cabang_ids.length;
  const others = (user!.cabang_names || []).filter((n) => n !== user!.cabang_name);
  const saveProfile = () => {
    if (!email.trim()) return toast.error('Email wajib diisi');
    if (canEditCabang && branchRole && !cabangId) return toast.error('Cabang wajib dipilih');
    run('p', () => api.put('/auth/me', { display_name: name, phone_number: phone, email: email.trim(), ...(canEditCabang ? { cabang_id: cabangId ? Number(cabangId) : null } : {}) }), 'Profil disimpan');
  };
  const [pw, setPw] = useState({ old_password: '', new_password: '' });
  const sig = useRef<SignatureCanvas>(null);
  const [busy, setBusy] = useState('');
  const run = async (k: string, fn: () => Promise<any>, ok: string) => {
    setBusy(k);
    try { await fn(); toast.success(ok); await refresh(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(''); }
  };
  // Gambar tanda tangan dikompres < 150 KB sebelum disimpan (disimpan base64 di database).
  const uploadSig = (file: File) =>
    run('sig', async () => api.put('/auth/me', { signature: await fileToDataUrl(await compressImage(file, ATTACHMENT_MAX_BYTES)) }), 'Tanda tangan disimpan');
  return (
    <div className="max-w-3xl space-y-5">
      <PageHeader title="Profil Saya" subtitle={`${user!.display_name} • ${ROLE_LABELS[user!.role]} • ${user!.cabang_name || 'Kantor Pusat'}`} />
      <div className="card grid grid-cols-1 gap-3 p-5 sm:grid-cols-2">
        <div><label className="label">Nama</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><label className="label">No. WhatsApp</label><input className="input" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
        <div>
          <label className="label">Email (untuk login)</label>
          <input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          {email.trim().toLowerCase() !== user!.email && <p className="mt-1 text-xs text-amber-600">Setelah disimpan, login berikutnya memakai email baru ini.</p>}
        </div>
        <div>
          <label className="label">Cabang{branchRole ? '' : ' (opsional)'}</label>
          <select className="input disabled:cursor-not-allowed disabled:opacity-70" disabled={!canEditCabang} value={cabangId} onChange={(e) => setCabangId(e.target.value)}>
            <option value="">{branchRole ? '- Pilih cabang -' : 'Kantor Pusat / tanpa cabang'}</option>
            {cabangList.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            {user!.cabang_id && !cabangList.some((c) => c.id === user!.cabang_id) && <option value={user!.cabang_id}>{user!.cabang_name || `Cabang #${user!.cabang_id}`}</option>}
          </select>
          {!canEditCabang && <p className="mt-1 text-xs text-slate-500">Cabang hanya bisa diubah oleh admin. Hubungi admin jika perlu pindah cabang.</p>}
          {others.length > 0 && <p className="mt-1 text-xs text-slate-500">Cabang tambahan (diatur admin): {others.join(', ')}</p>}
        </div>
        <div className="sm:col-span-2"><Button loading={busy === 'p'} onClick={saveProfile}>Simpan Profil</Button></div>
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
