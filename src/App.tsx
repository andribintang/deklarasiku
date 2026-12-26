import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { Spinner } from './components/ui';
import Shell from './components/Shell';
import Login from './pages/Login';
import CompleteProfile, { profileGaps } from './pages/CompleteProfile';
import { ADMIN_ROLES, HO_ROLES, MASTER_ROLES, MODULES, ROLES, type Role } from '../shared/config';
import { MASTERS } from '../shared/masters';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const ApprovalCenter = lazy(() => import('./pages/ApprovalCenter'));
const ModulePage = lazy(() => import('./pages/ModulePage'));
const DocFormPage = lazy(() => import('./pages/DocFormPage'));
const PrintDoc = lazy(() => import('./pages/PrintDoc'));
const MasterPage = lazy(() => import('./pages/MasterPage'));
const MediatorPage = lazy(() => import('./pages/MediatorPage'));
const Management = lazy(() => import('./pages/Management'));
const Settings = lazy(() => import('./pages/Settings'));
const TemplateWA = lazy(() => import('./pages/TemplateWA'));
const Profile = lazy(() => import('./pages/Profile'));
const UserGuide = lazy(() => import('./pages/UserGuide'));
const ItemReport = lazy(() => import('./pages/reports/ItemReport'));
const DailyReport = lazy(() => import('./pages/reports/DailyReport'));
const DeclarationReport = lazy(() => import('./pages/reports/DeclarationReport'));
const ModuleReport = lazy(() => import('./pages/reports/ModuleReport'));
const ManagementReport = lazy(() => import('./pages/reports/ManagementReport'));
const Monitor = lazy(() => import('./pages/reports/Monitor'));

const APPROVERS: Role[] = ROLES.filter((r) => r !== 'ADMIN_CABANG');

function Guard({ roles, children }: { roles?: readonly Role[]; children: ReactNode }) {
  const { user } = useAuth();
  if (roles && user && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export default function App() {
  const { user, loading, offerPwChange } = useAuth();
  if (loading) return <Spinner className="h-full" />;
  if (!user)
    return (
      <Routes>
        <Route path="*" element={<Login />} />
      </Routes>
    );
  if (!user.is_active)
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="card max-w-md p-8 text-center">
          <h2 className="mb-2 text-lg font-bold">Akun Menunggu Persetujuan</h2>
          <p className="mb-4 text-sm text-slate-500">
            Akun <b>{user.email}</b> sudah terdaftar, tetapi belum diaktifkan. Hubungi Admin HO / Manajer untuk aktivasi dan penetapan role.
          </p>
          <button className="text-sm text-brand-700 underline" onClick={() => { localStorage.clear(); location.href = '/login'; }}>
            Keluar
          </button>
        </div>
      </div>
    );
  // Onboarding setelah login: HP, cabang, dan tanda tangan wajib; ganti password awal opsional.
  // Dilewati saat Super Admin sedang impersonasi agar tidak mengisi data milik user lain.
  if (!user.impersonated_by && profileGaps(user, offerPwChange).length) return <CompleteProfile />;

  const mod = (k: keyof typeof MODULES) => (
    <Guard roles={ROLES.filter((r) => !MODULES[k].deniedRoles?.includes(r))}>
      <ModulePage moduleKey={k} />
    </Guard>
  );
  const form = (k: keyof typeof MODULES) => (
    <Guard roles={ROLES.filter((r) => !MODULES[k].deniedRoles?.includes(r))}>
      <DocFormPage key={k} moduleKey={k} />
    </Guard>
  );
  const master = (k: string) => (
    <Guard roles={MASTERS[k].readRoles}>
      <MasterPage masterKey={k} />
    </Guard>
  );

  return (
    <Shell>
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/login" element={<Navigate to="/" replace />} />
          <Route path="/" element={<Dashboard />} />
          <Route path="/invoice/dashboard" element={<Dashboard />} />
          <Route path="/approval-center" element={<Guard roles={APPROVERS}><ApprovalCenter /></Guard>} />
          <Route path="/workshop-expenses" element={mod('workshop')} />
          <Route path="/third-party-expenses" element={mod('third_party')} />
          <Route path="/sparepart-purchases" element={mod('sparepart')} />
          <Route path="/sparepart-stock" element={mod('sparepart_stock')} />
          <Route path="/workshop-promos" element={mod('promo')} />
          <Route path="/external-incentives" element={mod('mediator')} />
          <Route path="/service-activities" element={mod('service_activity')} />
          <Route path="/submit" element={mod('cancel_invoice')} />
          {(Object.keys(MODULES) as (keyof typeof MODULES)[]).flatMap((k) => [
            <Route key={`${k}-new`} path={`${MODULES[k].path}/new`} element={form(k)} />,
            <Route key={`${k}-edit`} path={`${MODULES[k].path}/:id/edit`} element={form(k)} />,
          ])}
          <Route path="/approvals" element={<Guard roles={APPROVERS}><ApprovalCenter only="cancel_invoice" /></Guard>} />
          <Route path="/print/:module/:id" element={<PrintDoc />} />
          <Route path="/monitor" element={<Monitor />} />
          <Route path="/expenses/item-report" element={<ItemReport />} />
          <Route path="/expenses/daily-report" element={<DailyReport />} />
          <Route path="/expenses/reports" element={<DeclarationReport kind="expense" />} />
          <Route path="/reports" element={<Guard roles={ROLES.filter((r) => r !== 'ADH')}><DeclarationReport kind="cancel" /></Guard>} />
          <Route path="/reports/branches" element={<Guard roles={HO_ROLES}><ManagementReport key="branches" report="branches" /></Guard>} />
          <Route path="/reports/accounts" element={<Guard roles={HO_ROLES}><ManagementReport key="accounts" report="accounts" /></Guard>} />
          <Route path="/reports/approvals" element={<Guard roles={HO_ROLES}><ManagementReport key="approvals" report="approvals" /></Guard>} />
          <Route path="/reports/workshop" element={<ModuleReport key="workshop" module="workshop" />} />
          <Route path="/reports/third-party" element={<ModuleReport key="third_party" module="third_party" />} />
          <Route path="/reports/cancel-invoice" element={<Guard roles={ROLES.filter((r) => !MODULES.cancel_invoice.deniedRoles?.includes(r))}><ModuleReport key="cancel_invoice" module="cancel_invoice" /></Guard>} />
          <Route path="/reports/sparepart" element={<ModuleReport key="sparepart" module="sparepart" />} />
          <Route path="/reports/sparepart-stock" element={<ModuleReport key="sparepart_stock" module="sparepart_stock" />} />
          <Route path="/reports/promo" element={<ModuleReport key="promo" module="promo" />} />
          <Route path="/reports/mediator" element={<ModuleReport key="mediator" module="mediator" />} />
          <Route path="/reports/service-activity" element={<ModuleReport key="service_activity" module="service_activity" />} />
          <Route path="/expenses/categories" element={master('expense_categories')} />
          <Route path="/expenses/master-items" element={master('master_items')} />
          <Route path="/incentives/categories" element={master('incentive_categories')} />
          <Route path="/incentives/mediators" element={<Guard roles={MASTERS.mediators.readRoles}><MediatorPage /></Guard>} />
          <Route path="/reasons/cancel" element={<Guard roles={ROLES.filter((r) => r !== 'ADH' && r !== 'FINANCE_MANAGER')}><MasterPage masterKey="alasan_cancel" /></Guard>} />
          <Route path="/vendors" element={<Guard roles={ROLES.filter((r) => r !== 'ADH' && r !== 'FINANCE_MANAGER')}><MasterPage masterKey="vendors" /></Guard>} />
          <Route path="/spareparts/master" element={master('master_parts')} />
          <Route path="/employees" element={<Guard roles={HO_ROLES}><MasterPage masterKey="employees" /></Guard>} />
          <Route path="/management" element={<Guard roles={ADMIN_ROLES}><Management /></Guard>} />
          <Route path="/settings" element={<Guard roles={ADMIN_ROLES}><Settings /></Guard>} />
          <Route path="/templates" element={<Guard roles={ADMIN_ROLES}><TemplateWA /></Guard>} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/user-guide" element={<UserGuide />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Shell>
  );
}

export { MASTER_ROLES };
