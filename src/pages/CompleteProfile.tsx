import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api, errMsg } from '../lib/api';
import { Button } from '../components/ui';

export default function CompleteProfile() {
  const { user, refresh, logout } = useAuth();
  const [phone, setPhone] = useState(user?.phone_number || '');
  const [cabang, setCabang] = useState('');
  const [list, setList] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const needBranch = !!user && ['ADMIN_CABANG', 'KABENG', 'ADH'].includes(user.role) && !user.cabang_ids.length;
  useEffect(() => {
    api.get('/public/bootstrap').then((r) => setList(r.data.cabang));
  }, []);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await api.put('/auth/me', { phone_number: phone, ...(needBranch ? { cabang_id: cabang } : {}) });
      await refresh();
    } catch (e2) {
      setErr(errMsg(e2));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex min-h-full items-center justify-center p-4">
      <form onSubmit={save} className="card w-full max-w-sm space-y-3 p-6">
        <h2 className="text-lg font-bold">Lengkapi Profil</h2>
        <p className="text-sm text-slate-500">Nomor WhatsApp {needBranch && 'dan cabang '}wajib diisi untuk menerima notifikasi approval.</p>
        <div>
          <label className="label">No. WhatsApp</label>
          <input className="input" required placeholder="08xxxxxxxxxx" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        {needBranch && (
          <div>
            <label className="label">Cabang</label>
            <select className="input" required value={cabang} onChange={(e) => setCabang(e.target.value)}>
              <option value="">- Pilih cabang -</option>
              {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        )}
        {err && <div className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</div>}
        <Button type="submit" className="w-full" loading={busy}>Simpan & Lanjutkan</Button>
        <button type="button" onClick={logout} className="w-full text-xs text-slate-500 underline">Keluar</button>
      </form>
    </div>
  );
}
