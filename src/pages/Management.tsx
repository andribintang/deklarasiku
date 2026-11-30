import { useCallback, useEffect, useState } from 'react';
import { KeyRound, Pencil, Plus, Power, Trash2 } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { cn, formatDate } from '../lib/utils';
import { ROLE_LABELS, ROLES, type Role } from '../../shared/config';
import { useAuth } from '../context/AuthContext';
import { useCabangList } from '../components/DocForm';
import { Button, Modal, PageHeader, useToast } from '../components/ui';
import DataTable, { type Column } from '../components/DataTable';
import MasterPage from './MasterPage';

function Users() {
  const { user: me } = useAuth();
  const toast = useToast();
  const cabang = useCabangList();
  const [rows, setRows] = useState<any[] | null>(null);
  const [edit, setEdit] = useState<any>(null);
  const [pw, setPw] = useState<{ id: number; name: string; password: string } | null>(null);
  const [sel, setSel] = useState<number[]>([]);
  const [roleF, setRoleF] = useState('');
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
  const cabangOf = (u: any) =>
    (u.cabang_ids || []).map((id: number) => cabang.find((c) => c.id === id)?.code).filter(Boolean).join(', ') || (['ADMIN_CABANG', 'KABENG', 'ADH'].includes(u.role) ? '-' : 'Semua (HO)');
  const shown = rows && roleF ? rows.filter((u) => u.role === roleF) : rows;
  const btn = 'rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-brand-700 dark:hover:bg-slate-800';
  const columns: Column<any>[] = [
    {
      key: 'display_name',
      header: 'Nama',
      minWidth: 180,
      render: (u) => (
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-800 dark:bg-brand-900/40 dark:text-brand-200">
            {String(u.display_name || '?').split(/\s+/).slice(0, 2).map((w: string) => w[0]).join('').toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="truncate font-medium">{u.display_name}</div>
            <div className="truncate text-xs text-slate-500">{u.email}</div>
          </div>
        </div>
      ),
    },
    { key: 'email', header: 'Email', hidden: true },
    { key: 'role', header: 'Role', value: (u) => ROLE_LABELS[u.role as Role], render: (u) => <span className="whitespace-nowrap rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">{ROLE_LABELS[u.role as Role]}</span> },
    { key: 'cabang', header: 'Cabang', value: cabangOf, className: 'max-w-xs truncate' },
    { key: 'phone_number', header: 'No. WA', className: 'whitespace-nowrap' },
    {
      key: 'is_active',
      header: 'Status',
      value: (u) => (u.is_active ? 'Aktif' : 'Menunggu / Nonaktif'),
      render: (u) => (
        <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold', u.is_active ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300')}>
          <span className={cn('h-1.5 w-1.5 rounded-full', u.is_active ? 'bg-emerald-500' : 'bg-slate-400')} />
          {u.is_active ? 'Aktif' : 'Nonaktif'}
        </span>
      ),
    },
    { key: 'last_login_at', header: 'Login Terakhir', render: (u) => <span className="whitespace-nowrap text-xs text-slate-500">{u.last_login_at ? formatDate(u.last_login_at, true) : 'Belum pernah'}</span> },
    {
      key: '__aksi',
      header: '',
      sortable: false,
      noExport: true,
      align: 'right',
      render: (u) => (
        <div className="flex justify-end gap-0.5">
          <button title="Ubah" className={btn} onClick={() => setEdit({ ...u, is_active: !!u.is_active })}><Pencil className="h-4 w-4" /></button>
          <button title="Reset password" className={btn} onClick={() => setPw({ id: u.id, name: u.display_name, password: '' })}><KeyRound className="h-4 w-4" /></button>
          <button title="Aktif / nonaktif" className={btn} onClick={() => run(() => api.post(`/users/${u.id}/toggle`))}><Power className="h-4 w-4" /></button>
          <button title="Hapus" className="rounded p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20" onClick={() => confirm('Hapus user?') && run(() => api.delete(`/users/${u.id}`))}><Trash2 className="h-4 w-4" /></button>
        </div>
      ),
    },
  ];
  const roles = ROLES.filter((r) => r !== 'SUPER_ADMIN' || me?.role === 'SUPER_ADMIN');

  return (
    <div>
      <DataTable
        id="users"
        rows={shown}
        columns={columns}
        rowKey={(u) => u.id}
        exportName="Daftar_User"
        selection={{ selected: sel, onChange: (k) => setSel(k as number[]) }}
        filters={
          <select className="input h-8 w-auto py-1 text-sm" value={roleF} onChange={(e) => setRoleF(e.target.value)}>
            <option value="">Semua Role</option>
            {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
        }
        actions={
          <>
            {sel.length > 0 && <Button variant="danger" onClick={() => confirm(`Hapus ${sel.length} user?`) && run(() => api.post('/users/delete-bulk', { ids: sel }).then(() => setSel([])), 'User dihapus')}><Trash2 className="h-4 w-4" /> Hapus {sel.length}</Button>}
            <Button onClick={() => setEdit({ role: 'ADMIN_CABANG', cabang_ids: [], is_active: true })}><Plus className="h-4 w-4" /> Tambah User</Button>
          </>
        }
      />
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
