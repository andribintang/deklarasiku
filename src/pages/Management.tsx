import { PASSWORD_MIN } from '../../shared/password';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { KeyRound, Pencil, Plus, Power, Trash2, UserCheck } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { cn, formatDate } from '../lib/utils';
import { ROLE_LABELS, ROLES, type Role } from '../../shared/config';
import { useAuth } from '../context/AuthContext';
import { useCabangList } from '../components/DocForm';
import { Button, Modal, PageHeader, useToast } from '../components/ui';
import DataTable, { type Column } from '../components/DataTable';
import MasterPage from './MasterPage';
import MultiPicker from '../components/MultiPicker';
import { refreshBadges } from '../components/Shell';

const BRANCH_ROLES = ['ADMIN_CABANG', 'KABENG', 'ADH'];

function Users() {
  const { user: me } = useAuth();
  const toast = useToast();
  const cabang = useCabangList();
  const [rows, setRows] = useState<any[] | null>(null);
  const [edit, setEdit] = useState<any>(null);
  const [pw, setPw] = useState<{ id: number; name: string; password: string } | null>(null);
  const [sel, setSel] = useState<number[]>([]);
  const [params, setParams] = useSearchParams();
  const [roleF, setRoleF] = useState('');
  const [cabangF, setCabangF] = useState('');
  const statusF = params.get('status') || '';
  const setStatusF = (v: string) => {
    const p = new URLSearchParams(params);
    if (v) p.set('status', v);
    else p.delete('status');
    setParams(p, { replace: true });
  };
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.get('/users').then((r) => setRows(r.data)), []);
  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<any>, ok = 'Berhasil') => {
    setBusy(true);
    try { await fn(); toast.success(ok); load(); refreshBadges(); return true; } catch (e) { toast.error(errMsg(e)); return false; } finally { setBusy(false); }
  };
  const save = async () => {
    const ok = await run(() => (edit.id ? api.put(`/users/${edit.id}`, edit) : api.post('/users', edit)), 'User tersimpan');
    if (ok) setEdit(null);
  };
  const cabangById = useMemo(() => new Map(cabang.map((c) => [Number(c.id), c])), [cabang]);
  const cabangNames = (u: any): string[] => (u.cabang_ids || []).map((id: number) => cabangById.get(Number(id))?.name).filter(Boolean);
  const cabangOf = (u: any) => cabangNames(u).join(', ') || (BRANCH_ROLES.includes(u.role) ? '-' : 'Semua (HO)');
  const statusOf = (u: any) => (u.is_pending ? 'pending' : u.is_active ? 'active' : 'inactive');
  const pendingCount = rows?.filter((u) => u.is_pending).length || 0;
  const shown = rows?.filter(
    (u) =>
      (!roleF || u.role === roleF) &&
      (!statusF || statusOf(u) === statusF) &&
      (!cabangF || (cabangF === 'HO' ? !(u.cabang_ids || []).length : (u.cabang_ids || []).map(Number).includes(Number(cabangF)))),
  ) ?? null;
  const cabangItems = useMemo(() => cabang.map((c) => ({ value: Number(c.id), label: c.name, sub: c.code })), [cabang]);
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
    {
      key: 'cabang',
      header: 'Cabang',
      value: cabangOf,
      minWidth: 170,
      render: (u) => {
        const names = cabangNames(u);
        if (!names.length) return <span className="text-xs text-slate-400">{BRANCH_ROLES.includes(u.role) ? '-' : 'Semua (HO)'}</span>;
        const more = names.length > 2 ? names.length - 2 : 0;
        return (
          <div className="max-w-[260px] leading-tight" title={names.join(', ')}>
            {names.slice(0, 2).map((n) => <div key={n} className="truncate">{n}</div>)}
            {more > 0 && <div className="text-[11px] font-medium text-brand-600 dark:text-brand-400">+{more} cabang lainnya</div>}
          </div>
        );
      },
    },
    { key: 'phone_number', header: 'No. WA', className: 'whitespace-nowrap' },
    {
      key: 'is_active',
      header: 'Status',
      value: (u) => (u.is_pending ? 'Menunggu Persetujuan' : u.is_active ? 'Aktif' : 'Nonaktif'),
      render: (u) => u.is_pending ? (
        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />
          Menunggu Persetujuan
        </span>
      ) : (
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
          {u.is_pending && (
            <button title="Setujui & aktifkan" className="rounded p-1.5 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/20" onClick={() => run(() => api.put(`/users/${u.id}`, { is_active: true }), `${u.display_name} disetujui`)}>
              <UserCheck className="h-4 w-4" />
            </button>
          )}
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
          <>
            <select className="input h-8 w-auto py-1 text-sm" value={roleF} onChange={(e) => setRoleF(e.target.value)}>
              <option value="">Semua Role</option>
              {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </select>
            <select className="input h-8 w-auto max-w-[200px] py-1 text-sm" value={cabangF} onChange={(e) => setCabangF(e.target.value)}>
              <option value="">Semua Cabang</option>
              <option value="HO">Tanpa cabang (HO)</option>
              {cabang.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select className={cn('input h-8 w-auto py-1 text-sm', statusF === 'pending' && '!border-amber-400 bg-amber-50 dark:bg-amber-900/20')} value={statusF} onChange={(e) => setStatusF(e.target.value)}>
              <option value="">Semua Status</option>
              <option value="active">Aktif</option>
              <option value="pending">Menunggu Persetujuan{pendingCount ? ` (${pendingCount})` : ''}</option>
              <option value="inactive">Nonaktif</option>
            </select>
          </>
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
            {!edit.id && <div><label className="label">Password sementara</label><input className="input" type="text" value={edit.password || ''} onChange={(e) => setEdit({ ...edit, password: e.target.value })} /><p className="mt-1 text-xs text-slate-500">{PW_HINT}</p></div>}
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
              <MultiPicker
                items={cabangItems}
                value={(edit.cabang_ids || []).map(Number)}
                onChange={(v) => setEdit({ ...edit, cabang_ids: v.map(Number) })}
                placeholder="Cari cabang (nama atau kode), Enter untuk pilih…"
                emptySelected={BRANCH_ROLES.includes(edit.role) ? 'Belum ada cabang dipilih' : 'Kosong = Semua cabang (HO)'}
                maxListHeight="max-h-44"
              />
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!edit.is_active} onChange={(e) => setEdit({ ...edit, is_active: e.target.checked })} /> Akun aktif</label>
          </div>
        )}
      </Modal>
      <Modal open={!!pw} onClose={() => setPw(null)} title={`Reset Password: ${pw?.name}`} size="sm"
        footer={<Button loading={busy} onClick={async () => { if (await run(() => api.post(`/users/${pw!.id}/password`, { password: pw!.password }), 'Password diubah')) setPw(null); }}>Simpan</Button>}>
        <label className="label">Password baru</label>
        <input className="input" value={pw?.password || ''} onChange={(e) => setPw({ ...pw!, password: e.target.value })} />
        <p className="mt-1 text-xs text-slate-500">{PW_HINT} Semua sesi login user ini langsung berakhir.</p>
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

/** Password dari admin bersifat sementara: user wajib menggantinya saat login berikutnya. */
const PW_HINT = `Minimal ${PASSWORD_MIN} karakter berisi huruf dan angka. User wajib menggantinya saat login berikutnya.`;

export default function Management() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab')! : 'users';
  const setTab = (k: string) => setParams(k === 'users' ? {} : { tab: k }, { replace: true });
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
