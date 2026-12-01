// Dialog impersonasi (Super Admin): tabel user dengan filter role, cabang, dan pencarian.
import { useEffect, useMemo, useState } from 'react';
import { LogIn, Search } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { cn } from '../lib/utils';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS, ROLES, type Role } from '../../shared/config';
import { Modal, useToast } from './ui';
import DataTable, { type Column } from './DataTable';

interface LiteUser {
  id: number;
  display_name: string;
  email: string;
  role: Role;
  cabang_name: string | null;
}

/** `currentUserId` diisi saat sedang impersonasi: dialog jadi "Ganti User" tanpa perlu kembali ke super admin dulu. */
export default function ImpersonateDialog({ open, onClose, currentUserId }: { open: boolean; onClose: () => void; currentUserId?: number }) {
  const { setSession } = useAuth();
  const toast = useToast();
  const [users, setUsers] = useState<LiteUser[] | null>(null);
  const [role, setRole] = useState<Role | 'ALL'>('ALL');
  const [cabang, setCabang] = useState('ALL');
  const [q, setQ] = useState('');

  useEffect(() => {
    if (!open) return;
    setUsers(null);
    api.get('/users-lite').then((r) => setUsers(r.data)).catch((e) => { toast.error(errMsg(e)); setUsers([]); });
  }, [open, toast]);

  const go = async (u: LiteUser) => {
    if (u.id === currentUserId) return onClose();
    try {
      const r = await api.post('/auth/impersonate', { user_id: u.id });
      sessionStorage.setItem('bm_imp', '1');
      await setSession(r.data.token);
      location.href = '/';
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const all = users || [];
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const u of all) c[u.role] = (c[u.role] || 0) + 1;
    return c;
  }, [all]);
  const cabangList = useMemo(() => [...new Set(all.map((u) => u.cabang_name).filter(Boolean) as string[])].sort(), [all]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return all.filter(
      (u) =>
        (role === 'ALL' || u.role === role) &&
        (cabang === 'ALL' || (cabang === '__none' ? !u.cabang_name : u.cabang_name === cabang)) &&
        (!s || `${u.display_name} ${u.email} ${ROLE_LABELS[u.role]} ${u.cabang_name || ''}`.toLowerCase().includes(s)),
    );
  }, [all, role, cabang, q]);

  const columns = useMemo<Column<LiteUser>[]>(
    () => [
      { key: 'display_name', header: 'Nama', className: 'font-medium' },
      { key: 'email', header: 'Email', className: 'text-slate-500' },
      {
        key: 'role',
        header: 'Role',
        value: (u) => ROLE_LABELS[u.role] || u.role,
        render: (u) => (
          <span className="whitespace-nowrap rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700 dark:bg-brand-900/30 dark:text-brand-300">
            {ROLE_LABELS[u.role] || u.role}
          </span>
        ),
      },
      { key: 'cabang_name', header: 'Cabang', value: (u) => u.cabang_name || '-' },
      {
        key: '__go',
        header: '',
        sortable: false,
        noExport: true,
        align: 'right',
        render: (u) =>
          u.id === currentUserId ? (
            <span className="rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">Sedang aktif</span>
          ) : (
          <button
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50 dark:border-slate-700 dark:hover:bg-slate-800"
            onClick={(e) => { e.stopPropagation(); go(u); }}
          >
            <LogIn className="h-3.5 w-3.5" /> {currentUserId ? 'Ganti' : 'Masuk'}
          </button>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentUserId],
  );

  const chip = (key: Role | 'ALL', label: string, n: number) => (
    <button
      key={key}
      onClick={() => setRole(key)}
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition',
        role === key
          ? 'border-brand-700 bg-brand-700 text-white'
          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300',
      )}
    >
      {label}
      <span className={cn('rounded-full px-1.5 text-[10px] font-semibold', role === key ? 'bg-white/20' : 'bg-slate-100 dark:bg-slate-800')}>{n}</span>
    </button>
  );

  return (
    <Modal open={open} onClose={onClose} title={currentUserId ? 'Ganti User Impersonasi' : 'Impersonasi User (Simulasi Akun)'} size="xl">
      <p className="mb-3 text-sm text-slate-500">
        {currentUserId
          ? 'Pilih user lain untuk langsung pindah akun, tanpa perlu kembali ke Super Admin dulu. Klik baris atau tombol Ganti.'
          : 'Pilih user untuk masuk sebagai user tersebut. Klik baris atau tombol Masuk.'}
      </p>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {chip('ALL', 'Semua Role', all.length)}
        {ROLES.filter((r) => counts[r]).map((r) => chip(r, ROLE_LABELS[r], counts[r]))}
      </div>
      <DataTable
        id="impersonate_users"
        rows={users === null ? null : shown}
        columns={columns}
        rowKey={(u) => u.id}
        searchable={false}
        exportName="daftar_user"
        maxHeight="calc(100vh - 430px)"
        onRowClick={go}
        emptyText="Tidak ada user yang cocok"
        filters={
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
              <input autoFocus className="input h-8 py-1 pl-8 text-sm" placeholder="Cari nama / email / cabang..." value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <select className="input h-8 w-full py-1 text-sm sm:w-52" value={cabang} onChange={(e) => setCabang(e.target.value)}>
              <option value="ALL">Semua Cabang</option>
              <option value="__none">Tanpa cabang (pusat)</option>
              {cabangList.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        }
      />
    </Modal>
  );
}
