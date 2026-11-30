import { useCallback, useEffect, useState } from 'react';
import { KeyRound, Pencil, Plus, Power, Trash2 } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { cn, formatDate } from '../lib/utils';
import { ROLE_LABELS, ROLES, type Role } from '../../shared/config';
import { useAuth } from '../context/AuthContext';
import { useCabangList } from '../components/DocForm';
import { Button, Empty, Modal, PageHeader, Spinner, useToast } from '../components/ui';
import MasterPage from './MasterPage';

function Users() {
  const { user: me } = useAuth();
  const toast = useToast();
  const cabang = useCabangList();
  const [rows, setRows] = useState<any[] | null>(null);
  const [edit, setEdit] = useState<any>(null);
  const [pw, setPw] = useState<{ id: number; name: string; password: string } | null>(null);
  const [sel, setSel] = useState<number[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.get('/users').then((r) => setRows(r.data)), []);
  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<any>, ok = 'Berhasil') => {
    setBusy(true);
    try { await fn(); toast.success(ok); load(); return true; } catch (e) { toast.error(errMsg(e)); return false; } finally { setBusy(false); }
  };
  const save = async () => {
    const ok = await run(() => (edit.id ? api.put(`/users/${edit.id}`, edit) : api.post('/users', edit)), 'User tersimpan');
    if (ok) setEdit(null);
  };
  const shown = (rows || []).filter((u) => `${u.display_name} ${u.email} ${u.role} ${u.cabang_name}`.toLowerCase().includes(q.toLowerCase()));
  const roles = ROLES.filter((r) => r !== 'SUPER_ADMIN' || me?.role === 'SUPER_ADMIN');

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        <input className="input max-w-xs" placeholder="Cari user..." value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="flex-1" />
        {sel.length > 0 && <Button variant="danger" onClick={() => confirm(`Hapus ${sel.length} user?`) && run(() => api.post('/users/delete-bulk', { ids: sel }).then(() => setSel([])), 'User dihapus')}><Trash2 className="h-4 w-4" /> Hapus {sel.length}</Button>}
        <Button onClick={() => setEdit({ role: 'ADMIN_CABANG', cabang_ids: [], is_active: true })}><Plus className="h-4 w-4" /> Tambah User</Button>
      </div>
      <div className="card overflow-x-auto">
        {!rows ? <Spinner /> : shown.length === 0 ? <Empty /> : (
          <table className="tbl">
            <thead><tr><th /><th>Nama</th><th>Email</th><th>Role</th><th>Cabang</th><th>No. WA</th><th>Status</th><th>Login Terakhir</th><th /></tr></thead>
            <tbody>
              {shown.map((u) => (
                <tr key={u.id}>
                  <td><input type="checkbox" checked={sel.includes(u.id)} onChange={(e) => setSel(e.target.checked ? [...sel, u.id] : sel.filter((x) => x !== u.id))} /></td>
                  <td className="font-medium">{u.display_name}</td>
                  <td>{u.email}</td>
                  <td className="whitespace-nowrap">{ROLE_LABELS[u.role as Role]}</td>
                  <td>{(u.cabang_ids || []).map((id: number) => cabang.find((c) => c.id === id)?.code).filter(Boolean).join(', ') || (['ADMIN_CABANG', 'KABENG', 'ADH'].includes(u.role) ? '-' : 'Semua (HO)')}</td>
                  <td>{u.phone_number}</td>
                  <td><span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', u.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600')}>{u.is_active ? 'Aktif' : 'Menunggu / Nonaktif'}</span></td>
                  <td className="whitespace-nowrap text-xs">{formatDate(u.last_login_at, true)}</td>
                  <td className="whitespace-nowrap">
                    <button title="Ubah" className="rounded p-1.5 hover:bg-slate-100" onClick={() => setEdit({ ...u, is_active: !!u.is_active })}><Pencil className="h-4 w-4" /></button>
                    <button title="Reset password" className="rounded p-1.5 hover:bg-slate-100" onClick={() => setPw({ id: u.id, name: u.display_name, password: '' })}><KeyRound className="h-4 w-4" /></button>
                    <button title="Aktif / nonaktif" className="rounded p-1.5 hover:bg-slate-100" onClick={() => run(() => api.post(`/users/${u.id}/toggle`))}><Power className="h-4 w-4" /></button>
                    <button title="Hapus" className="rounded p-1.5 text-red-500 hover:bg-red-50" onClick={() => confirm('Hapus user?') && run(() => api.delete(`/users/${u.id}`))}><Trash2 className="h-4 w-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Ubah User' : 'Tambah User'} size="md"
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Batal</Button><Button loading={busy} onClick={save}>Simpan</Button></>}>
        {edit && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div><label className="label">Nama</label><input className="input" value={edit.display_name || ''} onChange={(e) => setEdit({ ...edit, display_name: e.target.value })} /></div>
            <div><label className="label">Email</label><input className="input" value={edit.email || ''} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></div>
            {!edit.id && <div><label className="label">Password</label><input className="input" type="text" value={edit.password || ''} onChange={(e) => setEdit({ ...edit, password: e.target.value })} /></div>}
            <div><label className="label">No. WhatsApp</label><input className="input" value={edit.phone_number || ''} onChange={(e) => setEdit({ ...edit, phone_number: e.target.value })} /></div>
            <div><label className="label">Role</label>
              <select className="input" value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })}>
                {roles.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
              </select>
            </div>
            <div><label className="label">Area Operasional</label>
              <select className="input" value={edit.area_operasional || ''} onChange={(e) => setEdit({ ...edit, area_operasional: e.target.value })}>
                <option value="">-</option><option>Jawa</option><option>Luar Jawa</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="label">Cabang (bisa lebih dari satu untuk Kabeng multi-cabang)</label>
              <div className="grid max-h-40 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-slate-200 p-2 dark:border-slate-700">
                {cabang.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={(edit.cabang_ids || []).includes(c.id)} onChange={(e) => setEdit({ ...edit, cabang_ids: e.target.checked ? [...(edit.cabang_ids || []), c.id] : edit.cabang_ids.filter((x: number) => x !== c.id) })} />
                    {c.name}
                  </label>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!edit.is_active} onChange={(e) => setEdit({ ...edit, is_active: e.target.checked })} /> Akun aktif</label>
          </div>
        )}
      </Modal>
      <Modal open={!!pw} onClose={() => setPw(null)} title={`Reset Password: ${pw?.name}`} size="sm"
        footer={<Button loading={busy} onClick={async () => { if (await run(() => api.post(`/users/${pw!.id}/password`, { password: pw!.password }), 'Password diubah')) setPw(null); }}>Simpan</Button>}>
        <label className="label">Password baru</label>
        <input className="input" value={pw?.password || ''} onChange={(e) => setPw({ ...pw!, password: e.target.value })} />
      </Modal>
    </div>
  );
}

const TABS = [
  ['users', 'User'],
  ['cabang', 'Cabang'],
  ['popup_messages', 'Popup'],
  ['header_messages', 'Banner Header'],
];

export default function Management() {
  const [tab, setTab] = useState('users');
  return (
    <div>
      <PageHeader title="Manajemen" subtitle="User, cabang, dan pengumuman" />
      <div className="mb-4 flex gap-1">
        {TABS.map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={cn('rounded-lg px-3 py-2 text-sm font-medium', tab === k ? 'bg-brand-700 text-white' : 'bg-white dark:bg-slate-900')}>{l}</button>
        ))}
      </div>
      {tab === 'users' ? <Users /> : <MasterPage key={tab} masterKey={tab} />}
    </div>
  );
}
