import NotificationPopups from './NotificationPopups';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  BookOpen,
  Building2,
  Landmark,
  Timer,
  ClipboardCheck,
  FileText,
  Home,
  LogOut,
  Moon,
  Settings,
  Sun,
  UserCog,
  Users,
  Wrench,
  type LucideIcon,
  BarChart3,
  Package,
  PackagePlus,
  Megaphone,
  HandCoins,
  CalendarCheck,
  FileX,
  Truck,
  Database,
  MessageSquare,
  Eye,
  ArrowLeft,
  Plus,
  LayoutGrid,
  Inbox,
  Download,
  Smartphone,
  ChevronRight,
  Share,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  Repeat,
  UserPlus,
  Search,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { api, errMsg } from '../lib/api';
import { cn, formatDate } from '../lib/utils';
import { ADMIN_ROLES, HO_ROLES, MASTER_ROLES, MODULE_LIST, ROLE_LABELS, ROLES, type Role } from '../../shared/config';
import { Button, Modal, Sheet, useToast } from './ui';
import { useInstallPrompt } from '../lib/pwa';
import ImpersonateDialog from './ImpersonateDialog';
import { AppIcon, useBranding } from '../context/BrandingContext';
import CommandPalette from './CommandPalette';

/** Preferensi tampilan sidebar disimpan per user di perangkat ini. */
function useStoredState<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(v));
    } catch {
      /* abaikan */
    }
  }, [key, v]);
  return [v, setV] as const;
}

interface MenuItem {
  to: string;
  label: string;
  icon: LucideIcon;
  roles?: readonly Role[];
  badge?: string;
  /** Aksen warna khusus agar menu penting mudah dikenali */
  accent?: keyof typeof ACCENTS;
}
const ACCENTS = {
  approval: {
    idle: 'bg-indigo-400/15 text-indigo-300 ring-1 ring-inset ring-indigo-400/20 hover:bg-indigo-400/25 hover:text-indigo-200',
    active: 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/25',
    bar: 'bg-indigo-500',
    tile: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300',
    tileActive: 'bg-indigo-600 text-white',
  },
  monitor: {
    idle: 'bg-teal-400/10 text-teal-300 ring-1 ring-inset ring-teal-400/20 hover:bg-teal-400/20 hover:text-teal-200',
    active: 'bg-gradient-to-r from-teal-600 to-emerald-600 text-white shadow-md shadow-teal-600/25',
    bar: 'bg-teal-500',
    tile: 'bg-teal-100 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300',
    tileActive: 'bg-teal-600 text-white',
  },
} as const;
const ALL = ROLES;
const notAdhFin = ROLES.filter((r) => r !== 'ADH' && r !== 'FINANCE_MANAGER');
const MENU: { group: string; items: MenuItem[] }[] = [
  {
    group: 'Utama',
    items: [
      { to: '/', label: 'Dashboard', icon: Home },
      { to: '/approval-center', label: 'Approval Center', icon: ClipboardCheck, roles: ROLES.filter((r) => r !== 'ADMIN_CABANG'), badge: 'total', accent: 'approval' },
      { to: '/monitor', label: 'Monitoring', icon: Eye, accent: 'monitor' },
    ],
  },
  {
    group: 'Pengajuan',
    items: [
      { to: '/workshop-expenses', label: 'Deklarasi Bengkel', icon: Wrench, badge: 'workshop' },
      { to: '/third-party-expenses', label: 'Jasa Pihak Ke-3', icon: Truck, badge: 'third_party' },
      { to: '/sparepart-purchases', label: 'Pembelian Spare Part', icon: Package, badge: 'sparepart' },
      { to: '/sparepart-stock', label: 'Input Stok Spare Part', icon: PackagePlus, badge: 'sparepart_stock' },
      { to: '/workshop-promos', label: 'Promo Bengkel', icon: Megaphone, badge: 'promo' },
      { to: '/external-incentives', label: 'Fee Mediator', icon: HandCoins, badge: 'mediator' },
      { to: '/service-activities', label: 'Kegiatan Servis', icon: CalendarCheck, badge: 'service_activity' },
      { to: '/submit', label: 'Cancel Invoice', icon: FileX, roles: notAdhFin, badge: 'cancel_invoice' },
    ],
  },
  {
    group: 'Laporan',
    items: [
      { to: '/reports/branches', label: 'Rekap Bulanan Cabang', icon: Building2, roles: HO_ROLES },
      { to: '/reports/accounts', label: 'Pengeluaran per Akun', icon: Landmark, roles: HO_ROLES },
      { to: '/reports/approvals', label: 'Kinerja Approval', icon: Timer, roles: HO_ROLES },
      { to: '/expenses/reports', label: 'Report Deklarasi', icon: BarChart3 },
      { to: '/expenses/item-report', label: 'Detail Item Bengkel', icon: FileText },
      { to: '/expenses/daily-report', label: 'Laporan Harian', icon: FileText },
      { to: '/reports/workshop', label: 'Rekap Bengkel', icon: Wrench },
      { to: '/reports/third-party', label: 'Rekap Pihak Ke-3', icon: Truck },
      { to: '/reports/sparepart', label: 'Laporan Spare Part', icon: Package },
      { to: '/reports/sparepart-stock', label: 'Laporan Input Stok', icon: PackagePlus },
      { to: '/reports/promo', label: 'Laporan Promo', icon: Megaphone },
      { to: '/reports/mediator', label: 'Laporan Fee Mediator', icon: HandCoins },
      { to: '/reports/service-activity', label: 'Laporan Kegiatan Servis', icon: CalendarCheck },
      { to: '/reports/cancel-invoice', label: 'Rekap Cancel Invoice', icon: FileX, roles: notAdhFin },
      { to: '/reports', label: 'Report Cancel Invoice', icon: FileText, roles: ROLES.filter((r) => r !== 'ADH') },
    ],
  },
  {
    group: 'Master Data',
    items: [
      { to: '/expenses/master-items', label: 'Master Item', icon: Database },
      { to: '/spareparts/master', label: 'Master Spare Part', icon: Database },
      { to: '/vendors', label: 'Vendor / Supplier', icon: Database, roles: notAdhFin },
      { to: '/incentives/mediators', label: 'Data Mediator', icon: Database },
      { to: '/expenses/categories', label: 'Kategori & No. Akun', icon: Database, roles: [...MASTER_ROLES, 'SERVICE_MANAGER', 'OPERATIONAL_MANAGER', 'FINANCE_MANAGER'] },
      { to: '/incentives/categories', label: 'Kategori Fee Mediator', icon: Database, roles: [...MASTER_ROLES, 'SERVICE_MANAGER', 'OPERATIONAL_MANAGER', 'FINANCE_MANAGER'] },
      { to: '/reasons/cancel', label: 'Alasan Cancel', icon: Database, roles: notAdhFin },
      { to: '/employees', label: 'Karyawan', icon: Users, roles: HO_ROLES },
    ],
  },
  {
    group: 'Sistem',
    items: [
      { to: '/management', label: 'Manajemen', icon: UserCog, roles: ADMIN_ROLES, badge: 'pending_users' },
      { to: '/settings', label: 'Pengaturan', icon: Settings, roles: ADMIN_ROLES },
      { to: '/templates', label: 'Template WA', icon: MessageSquare, roles: ADMIN_ROLES },
      { to: '/user-guide', label: 'Panduan', icon: BookOpen, roles: ALL },
    ],
  },
];

function useBadges() {
  const [b, setB] = useState<{ modules: Record<string, number>; total: number; notifications: number; last_notification_id?: number; pending_users?: number }>({ modules: {}, total: 0, notifications: 0 });
  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .get('/tx/_badges')
        .then((r) => alive && setB(r.data))
        .catch(() => {});
    load();
    const t = setInterval(load, 20000);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    window.addEventListener('bm:refresh-badges', onFocus);
    return () => {
      alive = false;
      clearInterval(t);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('bm:refresh-badges', onFocus);
    };
  }, []);
  return b;
}

export const refreshBadges = () => window.dispatchEvent(new Event('bm:refresh-badges'));

function Announcements() {
  const loc = useLocation();
  const [data, setData] = useState<{ headers: any[]; popups: any[] }>({ headers: [], popups: [] });
  const [popup, setPopup] = useState<any>(null);
  useEffect(() => {
    api.get('/messages/active').then((r) => setData(r.data)).catch(() => {});
  }, []);
  useEffect(() => {
    for (const p of data.popups) {
      const targets = String(p.target_pages || '').split(',').map((s) => s.trim()).filter(Boolean);
      if (targets.length && !targets.includes(loc.pathname)) continue;
      const key = `bm_popup_${p.id}`;
      try {
        if (p.display_frequency === 'ONCE' && localStorage.getItem(key)) continue;
        if (p.display_frequency === 'SESSION' && sessionStorage.getItem(key)) continue;
        localStorage.setItem(key, '1');
        sessionStorage.setItem(key, '1');
      } catch {
        /* abaikan */
      }
      setPopup(p);
      break;
    }
  }, [data.popups, loc.pathname]);
  return (
    <>
      {data.headers.length > 0 && (
        <div className="no-print overflow-hidden bg-brand-700 py-1.5 text-sm text-white">
          <div className="whitespace-nowrap px-4" style={{ animation: 'marquee 25s linear infinite' }}>
            {data.headers.map((h) => h.content).join('   •   ')}
          </div>
          <style>{`@keyframes marquee { from { transform: translateX(100%);} to { transform: translateX(-100%);} }`}</style>
        </div>
      )}
      <Modal open={!!popup} onClose={() => setPopup(null)} title={popup?.title} size="sm">
        {popup?.image_url && <img src={popup.image_url} alt="" className="mb-3 w-full rounded-lg" />}
        <p className="whitespace-pre-wrap text-sm">{popup?.content}</p>
        {popup?.link && (
          <a href={popup.link} className="mt-3 inline-block text-sm text-brand-700 underline" target="_blank" rel="noreferrer">
            Selengkapnya
          </a>
        )}
      </Modal>
    </>
  );
}

function NotificationBell({ count, mobile }: { count: number; mobile?: boolean }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<any[]>([]);
  const nav = useNavigate();
  const toggle = async () => {
    if (!open) {
      const r = await api.get('/notifications');
      setList(r.data);
      api.post('/notifications/read').then(refreshBadges);
    }
    setOpen(!open);
  };
  const items = (
    <>
      {list.length === 0 && (
        <div className="p-8 text-center text-sm text-slate-400">
          <Inbox className="mx-auto mb-2 h-9 w-9 text-slate-300 dark:text-slate-600" />
          Tidak ada notifikasi
        </div>
      )}
      {list.map((n) => (
        <button
          key={n.id}
          className={cn(
            'block w-full border-b border-slate-100 p-3 text-left text-sm hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800',
            mobile && 'press rounded-xl border-0 mb-1.5 bg-slate-50 dark:bg-slate-800/60',
            !n.is_read && 'bg-brand-50/60 dark:bg-brand-900/10',
          )}
          onClick={() => {
            setOpen(false);
            if (n.link) nav(n.link);
          }}
        >
          <div className="font-semibold">{n.title}</div>
          <div className="line-clamp-3 whitespace-pre-wrap text-xs text-slate-500">{n.message}</div>
          <div className="mt-1 text-[10px] text-slate-400">{formatDate(n.created_at, true)}</div>
        </button>
      ))}
    </>
  );
  return (
    <div className="relative">
      <button
        onClick={toggle}
        className={cn('press relative rounded-full p-2', mobile ? 'text-white hover:bg-white/10' : 'rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800')}
        aria-label="Notifikasi"
      >
        <Bell className="h-5 w-5" />
        {count > 0 && (
          <span className={cn('absolute right-0.5 top-0.5 min-w-4 rounded-full px-1 text-center text-[10px] font-bold', mobile ? 'bg-amber-400 text-slate-900' : 'bg-brand-600 text-white')}>
            {count}
          </span>
        )}
      </button>
      {mobile ? (
        <Sheet open={open} onClose={() => setOpen(false)} title="Notifikasi">
          {items}
        </Sheet>
      ) : (
        open && (
          <div className="absolute right-0 z-40 mt-2 max-h-96 w-80 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
            {items}
          </div>
        )
      )}
    </div>
  );
}

const FORM_ROUTE = /\/(new|[^/]+\/edit)$/;

export default function Shell({ children }: { children: ReactNode }) {
  const { user, logout, setSession } = useAuth();
  const { theme, toggle } = useTheme();
  const loc = useLocation();
  const navigate = useNavigate();
  const badges = useBadges();
  const [sheet, setSheet] = useState<null | 'menu' | 'create' | 'docs'>(null);
  const [impOpen, setImpOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const pwa = useInstallPrompt();
  const toast = useToast();
  useEffect(() => setSheet(null), [loc.pathname]);
  const { branding } = useBranding();
  const uid = user?.id ?? 'anon';
  const [collapsed, setCollapsed] = useStoredState<boolean>(`bm_sidebar_collapsed_${uid}`, false);
  const [closedGroups, setClosedGroups] = useStoredState<string[]>(`bm_sidebar_groups_${uid}`, []);
  // Pintasan Ctrl/Cmd + B untuk ciutkan / bentangkan sidebar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setCollapsed((c) => !c);
      }
      // Ctrl/Cmd + K: pencarian cepat menu & dokumen
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setCollapsed]);

  if (loc.pathname.startsWith('/print/')) return <>{children}</>;
  if (!user) return null;

  const visible = MENU.map((g) => ({ ...g, items: g.items.filter((i) => !i.roles || i.roles.includes(user.role)) })).filter((g) => g.items.length);
  const badgeOf = (k?: string) => (k ? (k === 'total' ? badges.total : k === 'pending_users' ? badges.pending_users || 0 : badges.modules[k] || 0) : 0);
  const pendingUsers = user.role === 'SUPER_ADMIN' && !user.impersonated_by ? badges.pending_users || 0 : 0;
  const onPendingList = loc.pathname === '/management' && new URLSearchParams(loc.search).get('status') === 'pending';
  const allItems = visible.flatMap((g) => g.items);
  const iconOf = (path: string) => allItems.find((i) => i.to === path)?.icon || FileText;

  // Modul yang bisa dibuka & dibuat oleh role ini (untuk tab Pengajuan & tombol +)
  const openMods = MODULE_LIST.filter((m) => !m.deniedRoles?.includes(user.role));
  const createMods = openMods.filter((m) => !m.createRoles || m.createRoles.includes(user.role));
  const isApprover = user.role !== 'ADMIN_CABANG';

  const path = loc.pathname;
  const isForm = FORM_ROUTE.test(path);
  const current = allItems.filter((i) => (i.to === '/' ? path === '/' : path === i.to || path.startsWith(i.to + '/'))).sort((a, b) => b.to.length - a.to.length)[0];
  const TABS_ROOT = ['/', '/approval-center', '/monitor'];
  const isRoot = TABS_ROOT.includes(path);
  const pageTitle = path === '/' ? 'Beranda' : path === '/profile' ? 'Profil Saya' : current?.label || 'Bintang Motor';
  const docsActive = openMods.some((m) => path === m.path || path.startsWith(m.path + '/'));
  const currentGroup = current ? visible.find((g) => g.items.includes(current))?.group : undefined;
  const headerTitle = path === '/' ? 'Dashboard' : path === '/profile' ? 'Profil Saya' : current?.label || pageTitle;
  const goBack = () => (window.history.length > 1 ? navigate(-1) : navigate('/'));

  const cabangLabel = user.cabang_name ? user.cabang_name + ((user.cabang_names?.length || 0) > 1 ? ` +${user.cabang_names!.length - 1}` : '') : 'Kantor Pusat';
  const toggleGroup = (g: string) => setClosedGroups((list) => (list.includes(g) ? list.filter((x) => x !== g) : [...list, g]));

  const renderNav = (mini: boolean) => (
    <nav className={cn('sidebar-scroll flex-1 overflow-y-auto overflow-x-hidden py-4', mini ? 'space-y-2 px-2' : 'space-y-3 px-3')}>
      {visible.map((g) => {
        const closed = !mini && closedGroups.includes(g.group);
        const groupBadge = g.items.reduce((n, i) => n + badgeOf(i.badge), 0);
        return (
          <div key={g.group}>
            {mini ? (
              <div className="mx-2 mb-2 border-t border-white/10 first:hidden" />
            ) : (
              <button
                type="button"
                onClick={() => toggleGroup(g.group)}
                className="group mb-1 flex w-full items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 hover:text-slate-300"
                aria-expanded={!closed}
              >
                <span className="flex-1 text-left">{g.group}</span>
                {closed && groupBadge > 0 && <span className="rounded-full bg-amber-400 px-1.5 text-[10px] font-bold normal-case tracking-normal text-slate-900">{groupBadge}</span>}
                <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', closed && '-rotate-90')} />
              </button>
            )}
            {!closed &&
              g.items.map((i) => {
                const n = badgeOf(i.badge);
                const ac = i.accent ? ACCENTS[i.accent] : null;
                return (
                  <NavLink
                    key={i.to}
                    to={i.to}
                    end={i.to === '/' || i.to === '/reports'}
                    title={mini ? i.label + (n ? ` (${n})` : '') : undefined}
                    className={({ isActive }) =>
                      cn(
                        'relative flex items-center rounded-lg text-sm font-medium transition',
                        mini ? 'mb-1 justify-center p-2.5' : 'gap-2.5 px-2.5 py-2',
                        ac && 'mb-1 font-semibold',
                        ac
                          ? isActive
                            ? ac.active
                            : ac.idle
                          : isActive
                            ? cn('nav-active bg-white/10 font-semibold text-white', mini && 'nav-mini')
                            : 'text-slate-300 hover:bg-white/5 hover:text-white',
                      )
                    }
                  >
                    {ac && !mini && <span className={cn('absolute -left-3 top-1.5 bottom-1.5 w-1 rounded-r-full', ac.bar)} />}
                    <i.icon className={cn('shrink-0', mini ? 'h-5 w-5' : 'h-4 w-4')} />
                    {!mini && <span className="flex-1 truncate">{i.label}</span>}
                    {n > 0 &&
                      (mini ? (
                        <span className="absolute right-0.5 top-0.5 min-w-4 rounded-full bg-amber-400 px-1 text-center text-[9px] font-bold leading-4 text-slate-900">{n > 99 ? '99+' : n}</span>
                      ) : (
                        <span className="rounded-full bg-amber-400 px-1.5 text-[11px] font-bold text-slate-900">{n}</span>
                      ))}
                  </NavLink>
                );
              })}
          </div>
        );
      })}
    </nav>
  );

  const doInstall = async () => {
    if (pwa.canPrompt) {
      if (await pwa.install()) toast.success('Aplikasi terpasang di layar utama');
    }
  };

  const tabCls = (active: boolean) =>
    cn('press relative flex flex-1 flex-col items-center gap-0.5 pb-1.5 pt-2 text-[10.5px] font-semibold', active ? 'text-brand-700 dark:text-brand-500' : 'text-slate-500 dark:text-slate-400');
  const TabIcon = ({ icon: I, active, badge }: { icon: LucideIcon; active: boolean; badge?: number }) => (
    <span className={cn('relative flex h-7 w-12 items-center justify-center rounded-full transition-colors', active && 'bg-brand-50 dark:bg-brand-900/30')}>
      <I className="h-[22px] w-[22px]" strokeWidth={active ? 2.4 : 2} />
      {!!badge && (
        <span className="absolute -right-0.5 -top-1 min-w-[18px] rounded-full border-2 border-white bg-brand-600 px-1 text-center text-[10px] font-bold leading-[14px] text-white dark:border-slate-900">
          {badge > 99 ? '99+' : badge}
        </span>
      )}
    </span>
  );

  return (
    <div className="flex h-full">
      {/* Sidebar desktop */}
      <aside
        className={cn(
          'no-print hidden shrink-0 flex-col bg-sidebar text-slate-300 shadow-[inset_-1px_0_0_rgba(255,255,255,.04)] transition-[width] duration-200 dark:bg-sidebar-dark lg:flex',
          collapsed ? 'w-[72px]' : 'w-64',
        )}
      >
        <Link
          to="/"
          title={collapsed ? branding.appName : undefined}
          className={cn('flex items-center gap-2.5 border-b border-white/10 py-4', collapsed ? 'justify-center px-2' : 'px-4')}
        >
          <AppIcon />
          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-sm font-bold leading-tight text-white">{branding.appName}</div>
              {branding.appSubtitle && <div className="truncate text-[11px] text-slate-400">{branding.appSubtitle}</div>}
            </div>
          )}
        </Link>
        {renderNav(collapsed)}
        <div className={cn('flex items-center gap-2 border-t border-white/10 py-3', collapsed ? 'justify-center px-2' : 'px-3')}>
          {!collapsed && (
            <Link to="/profile" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1 hover:bg-white/5" title="Profil saya">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-bold text-white">{user.display_name.slice(0, 1).toUpperCase()}</span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-semibold text-white">{user.display_name}</span>
                <span className="block truncate text-[10.5px] text-slate-400">{ROLE_LABELS[user.role]}</span>
              </span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            title={collapsed ? 'Bentangkan menu (Ctrl+B)' : 'Ciutkan menu (Ctrl+B)'}
            aria-label={collapsed ? 'Bentangkan menu' : 'Ciutkan menu'}
            className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white"
          >
            {collapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* App bar HP (gaya aplikasi native). Di halaman form disembunyikan karena form punya header & tombol kembali sendiri. */}
        {isForm ? (
          <div className="no-print pt-safe shrink-0 bg-sidebar lg:hidden" />
        ) : (
          <header className="no-print pt-safe shrink-0 bg-gradient-to-r from-sidebar to-[#1e293b] text-white shadow-md lg:hidden dark:from-sidebar-dark dark:to-[#111a2e]">
            <div className="flex h-14 items-center gap-1 px-2">
              {isRoot ? (
                <Link to="/" className="ml-1 mr-1 shrink-0 rounded-xl ring-1 ring-white/25">
                  <AppIcon className="h-9 w-9" />
                </Link>
              ) : (
                <button onClick={goBack} className="press rounded-full p-2 hover:bg-white/10" aria-label="Kembali">
                  <ArrowLeft className="h-5 w-5" />
                </button>
              )}
              <div className="min-w-0 flex-1 px-1">
                <div className="truncate text-[17px] font-bold leading-tight">{pageTitle}</div>
                {isRoot && <div className="truncate text-[11px] text-white/75">{user.display_name} • {ROLE_LABELS[user.role]} • {cabangLabel}</div>}
              </div>
              <button onClick={() => setSearchOpen(true)} className="press rounded-full p-2 hover:bg-white/10" aria-label="Cari">
                <Search className="h-5 w-5" />
              </button>
              <NotificationBell count={badges.notifications} mobile />
              <Link to="/profile" className="press ml-0.5 mr-1 flex h-8 w-8 items-center justify-center rounded-full bg-white text-sm font-bold text-brand-800" aria-label="Profil">
                {user.display_name.slice(0, 1).toUpperCase()}
              </Link>
            </div>
          </header>
        )}

        {user.impersonated_by && (
          <div className="no-print flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-amber-400 px-3 py-1.5 text-center text-xs font-medium text-slate-900 sm:text-sm">
            <span>Mode impersonasi: Anda login sebagai <b>{user.display_name}</b> ({ROLE_LABELS[user.role]}{user.cabang_name ? ` • ${user.cabang_name}` : ''})</span>
            <button
              className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-xs font-semibold text-slate-900 ring-1 ring-slate-900/20 hover:bg-amber-50"
              onClick={() => setImpOpen(true)}
            >
              <Repeat className="h-3.5 w-3.5" /> Ganti User
            </button>
            <button
              className="rounded bg-slate-900 px-2 py-0.5 text-xs text-white"
              onClick={async () => {
                const r = await api.post('/auth/stop-impersonate');
                await setSession(r.data.token);
                location.href = '/';
              }}
            >
              Kembali ke Super Admin
            </button>
          </div>
        )}
        <Announcements />
        <NotificationPopups userId={user.id} lastId={badges.last_notification_id} impersonating={!!user.impersonated_by} onNew={refreshBadges} />
        {pendingUsers > 0 && !onPendingList && (
          <div className="no-print flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-900/20 dark:text-amber-200 sm:px-5">
            <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-400 text-amber-950">
              <UserPlus className="h-4 w-4" />
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-ping rounded-full bg-red-500" />
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-red-500" />
            </span>
            <span className="min-w-0 flex-1">
              <b>{pendingUsers} user baru</b> mendaftar dan menunggu persetujuan Anda.
            </span>
            <button
              className="press shrink-0 rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-white shadow-sm hover:bg-amber-600"
              onClick={() => navigate('/management?tab=users&status=pending')}
            >
              Tinjau
            </button>
          </div>
        )}
        
        {/* Header desktop */}
        <header className="no-print hidden items-center gap-3 border-b border-slate-200 bg-white px-5 py-2.5 dark:border-slate-800 dark:bg-slate-900 lg:flex">
          <div className="min-w-0">
            <div className="truncate text-[11px] font-medium text-slate-400">{currentGroup ? `${currentGroup} / ${headerTitle}` : headerTitle}</div>
            <h1 className="truncate text-base font-bold leading-tight text-slate-900 dark:text-white">{headerTitle}</h1>
          </div>
          <div className="flex-1" />
          <button
            onClick={() => setSearchOpen(true)}
            className="flex w-64 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-400 transition hover:border-slate-300 hover:bg-white dark:border-slate-700 dark:bg-slate-950/40 dark:hover:border-slate-600 xl:w-80"
            aria-label="Cari menu atau dokumen (Ctrl+K)"
          >
            <Search className="h-4 w-4" />
            <span className="flex-1 truncate text-left">Cari dokumen, invoice, menu…</span>
            <kbd className="rounded border border-slate-200 bg-white px-1.5 text-[10px] font-semibold text-slate-400 dark:border-slate-700 dark:bg-slate-900">Ctrl K</kbd>
          </button>
          {user.role === 'SUPER_ADMIN' && !user.impersonated_by && (
            <Button variant="ghost" size="sm" onClick={() => setImpOpen(true)}>
              <Eye className="h-4 w-4" /> <span>Impersonasi</span>
            </Button>
          )}
          {!!user.impersonated_by && (
            <Button variant="ghost" size="sm" onClick={() => setImpOpen(true)}>
              <Repeat className="h-4 w-4" /> <span>Ganti User</span>
            </Button>
          )}
          {pwa.canPrompt && (
            <Button variant="ghost" size="sm" onClick={doInstall}>
              <Download className="h-4 w-4" /> Install Aplikasi
            </Button>
          )}
          <button onClick={toggle} className="rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Tema">
            {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>
          <NotificationBell count={badges.notifications} />
          <div className="mx-1 h-8 w-px bg-slate-200 dark:bg-slate-700" />
          <Link to="/profile" className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-700 ring-1 ring-brand-100 dark:bg-brand-500/15 dark:text-brand-300 dark:ring-brand-500/20">
              {user.display_name.slice(0, 1).toUpperCase()}
            </div>
            <div className="max-w-[260px] text-left" title={`${user.display_name} • ${ROLE_LABELS[user.role]} • ${(user.cabang_names?.length ? user.cabang_names.join(', ') : 'Kantor Pusat')}`}>
              <div className="truncate text-sm font-semibold leading-tight">{user.display_name}</div>
              <div className="flex items-center gap-1 text-[11px] text-slate-500">
                <span className="shrink-0 rounded bg-brand-50 px-1.5 font-semibold text-brand-700 dark:bg-brand-900/30 dark:text-brand-300">{ROLE_LABELS[user.role]}</span>
                <span className="truncate">{cabangLabel}</span>
              </div>
            </div>
          </Link>
          <button onClick={logout} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" title="Keluar">
            <LogOut className="h-5 w-5" />
          </button>
        </header>

        <main
          className={cn(
            'page-anim flex-1 overflow-y-auto overscroll-contain p-3 sm:p-5 lg:pb-5',
            isForm ? 'pb-3' : 'pb-[calc(88px+env(safe-area-inset-bottom))]',
          )}
        >
          <div key={path}>{children}</div>
        </main>

        {/* Tab bar bawah HP */}
        {!isForm && (
          <nav className="no-print pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/80 bg-white/95 shadow-[0_-4px_20px_rgba(15,23,42,.06)] backdrop-blur-lg dark:border-slate-800 dark:bg-slate-900/95 lg:hidden">
            <div className="mx-auto flex max-w-lg items-end">
              <NavLink to="/" end className={({ isActive }) => tabCls(isActive)}>
                {({ isActive }) => (
                  <>
                    <TabIcon icon={Home} active={isActive} />
                    Beranda
                  </>
                )}
              </NavLink>
              {isApprover ? (
                <NavLink to="/approval-center" className={({ isActive }) => tabCls(isActive)}>
                  {({ isActive }) => (
                    <>
                      <TabIcon icon={ClipboardCheck} active={isActive} badge={badges.total} />
                      Approval
                    </>
                  )}
                </NavLink>
              ) : (
                <NavLink to="/monitor" className={({ isActive }) => tabCls(isActive)}>
                  {({ isActive }) => (
                    <>
                      <TabIcon icon={Eye} active={isActive} />
                      Monitoring
                    </>
                  )}
                </NavLink>
              )}
              {createMods.length > 0 ? (
                <div className="flex flex-1 justify-center">
                  <button
                    onClick={() => setSheet('create')}
                    className="press -mt-5 mb-1 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-600 to-brand-800 text-white shadow-lg shadow-brand-700/40 ring-4 ring-white dark:ring-slate-900"
                    aria-label="Buat pengajuan"
                  >
                    <Plus className="h-7 w-7" strokeWidth={2.6} />
                  </button>
                </div>
              ) : null}
              <button onClick={() => setSheet('docs')} className={tabCls(docsActive)}>
                <TabIcon icon={FileText} active={docsActive} badge={openMods.reduce((s, m) => s + (badges.modules[m.key] || 0), 0)} />
                Pengajuan
              </button>
              <button onClick={() => setSheet('menu')} className={tabCls(sheet === 'menu')}>
                <TabIcon icon={LayoutGrid} active={sheet === 'menu'} />
                Menu
              </button>
            </div>
          </nav>
        )}
      </div>

      {/* Sheet: buat pengajuan baru */}
      <Sheet open={sheet === 'create'} onClose={() => setSheet(null)} title="Buat Pengajuan Baru">
        <div className="grid grid-cols-2 gap-2.5">
          {createMods.map((m) => {
            const I = iconOf(m.path);
            return (
              <button
                key={m.key}
                onClick={() => navigate(`${m.path}/new`)}
                className="press flex flex-col items-start gap-2 rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-slate-50 p-3.5 text-left dark:border-slate-800 dark:from-slate-900 dark:to-slate-800/60"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-500">
                  <I className="h-5 w-5" />
                </span>
                <span className="text-sm font-semibold leading-tight">{m.shortTitle}</span>
              </button>
            );
          })}
        </div>
      </Sheet>

      {/* Sheet: daftar pengajuan per modul */}
      <Sheet open={sheet === 'docs'} onClose={() => setSheet(null)} title="Pengajuan">
        <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
          {openMods.map((m) => {
            const I = iconOf(m.path);
            const b = badges.modules[m.key] || 0;
            return (
              <Link key={m.key} to={m.path} className="press flex items-center gap-3 border-b border-slate-100 px-3.5 py-3 last:border-0 active:bg-slate-50 dark:border-slate-800 dark:active:bg-slate-800">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-500">
                  <I className="h-[18px] w-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{m.shortTitle}</span>
                  <span className="block truncate text-xs text-slate-500">{m.title}</span>
                </span>
                {b > 0 && <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-bold text-slate-900">{b}</span>}
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </Link>
            );
          })}
        </div>
      </Sheet>

      {/* Sheet: menu lengkap */}
      <Sheet open={sheet === 'menu'} onClose={() => setSheet(null)}>
        <Link to="/profile" className="press mb-4 mt-2 flex items-center gap-3 rounded-2xl bg-gradient-to-br from-brand-700 to-brand-900 p-4 text-white shadow-md">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-lg font-black text-brand-800">{user.display_name.slice(0, 1).toUpperCase()}</div>
          <div className="min-w-0 flex-1">
            <div className="truncate font-bold">{user.display_name}</div>
            <div className="truncate text-xs text-white/80">{ROLE_LABELS[user.role]} • {cabangLabel}</div>
            <div className="truncate text-[11px] text-white/60">{user.email}</div>
          </div>
          <ChevronRight className="h-5 w-5 text-white/70" />
        </Link>

        {(pwa.canPrompt || pwa.iosHint) && (
          <div className="mb-4 flex items-center gap-3 rounded-2xl border border-brand-100 bg-brand-50/70 p-3 dark:border-brand-900/40 dark:bg-brand-900/20">
            <Smartphone className="h-8 w-8 shrink-0 text-brand-700" />
            <div className="min-w-0 flex-1 text-xs">
              <div className="text-sm font-semibold">Pasang di layar utama</div>
              {pwa.canPrompt ? (
                'Buka lebih cepat, layar penuh seperti aplikasi.'
              ) : (
                <span>
                  Ketuk <Share className="inline h-3.5 w-3.5" /> Bagikan lalu <b>Tambah ke Layar Utama</b>.
                </span>
              )}
            </div>
            {pwa.canPrompt && (
              <Button size="sm" onClick={doInstall}>
                Install
              </Button>
            )}
          </div>
        )}

        {visible
          .filter((g) => g.group !== 'Pengajuan')
          .map((g) => (
            <div key={g.group} className="mb-4">
              <div className="mb-2 px-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">{g.group}</div>
              <div className="grid grid-cols-4 gap-1.5">
                {g.items.map((i) => {
                  const b = badgeOf(i.badge);
                  const active = current?.to === i.to;
                  const ac = i.accent ? ACCENTS[i.accent] : null;
                  return (
                    <Link key={i.to} to={i.to} className={cn('press relative flex flex-col items-center gap-1.5 rounded-2xl px-1 py-2.5 text-center', active ? 'bg-brand-50 dark:bg-brand-900/20' : 'active:bg-slate-100 dark:active:bg-slate-800')}>
                      <span
                        className={cn(
                          'flex h-11 w-11 items-center justify-center rounded-2xl',
                          ac ? (active ? ac.tileActive : ac.tile) : active ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
                        )}
                      >
                        <i.icon className="h-5 w-5" />
                      </span>
                      <span className="line-clamp-2 text-[11px] font-medium leading-tight">{i.label}</span>
                      {b > 0 && <span className="absolute right-1.5 top-1.5 rounded-full bg-amber-400 px-1.5 text-[10px] font-bold text-slate-900">{b}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}

        <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
          {((user.role === 'SUPER_ADMIN' && !user.impersonated_by) || !!user.impersonated_by) && (
            <button onClick={() => { setSheet(null); setImpOpen(true); }} className="press flex w-full items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-medium dark:border-slate-800">
              {user.impersonated_by ? <Repeat className="h-5 w-5 text-slate-500" /> : <Eye className="h-5 w-5 text-slate-500" />}
              {user.impersonated_by ? 'Ganti User Impersonasi' : 'Impersonasi User'}
            </button>
          )}
          <button onClick={toggle} className="press flex w-full items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-medium dark:border-slate-800">
            {theme === 'dark' ? <Sun className="h-5 w-5 text-slate-500" /> : <Moon className="h-5 w-5 text-slate-500" />}
            <span className="flex-1 text-left">Mode {theme === 'dark' ? 'Terang' : 'Gelap'}</span>
          </button>
          <button onClick={logout} className="press flex w-full items-center gap-3 px-4 py-3 text-sm font-semibold text-red-600">
            <LogOut className="h-5 w-5" /> Keluar
          </button>
        </div>
        <div className="mt-3 text-center text-[10px] text-slate-400">System Approval H2 • Bintang Motor</div>
      </Sheet>

      <CommandPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        links={visible.flatMap((g) => g.items.map((i) => ({ to: i.to, label: i.label, group: g.group, icon: i.icon })))}
        modules={openMods}
        iconOf={iconOf}
      />
      <ImpersonateDialog open={impOpen} onClose={() => setImpOpen(false)} currentUserId={user.impersonated_by ? user.id : undefined} />
    </div>
  );
}
