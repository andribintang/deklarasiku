import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  BookOpen,
  ClipboardCheck,
  FileText,
  Home,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sun,
  UserCog,
  Users,
  Wrench,
  X,
  type LucideIcon,
  BarChart3,
  Package,
  HandCoins,
  CalendarCheck,
  FileX,
  Truck,
  Database,
  MessageSquare,
  Eye,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { api, errMsg } from '../lib/api';
import { cn, formatDate } from '../lib/utils';
import { ADMIN_ROLES, HO_ROLES, MASTER_ROLES, ROLE_LABELS, ROLES, type Role } from '../../shared/config';
import { Button, Modal, useToast } from './ui';
import ImpersonateDialog from './ImpersonateDialog';
import { AppIcon, useBranding } from '../context/BrandingContext';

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
}
const ALL = ROLES;
const notAdhFin = ROLES.filter((r) => r !== 'ADH' && r !== 'FINANCE_MANAGER');
const MENU: { group: string; items: MenuItem[] }[] = [
  {
    group: 'Utama',
    items: [
      { to: '/', label: 'Dashboard', icon: Home },
      { to: '/approval-center', label: 'Approval Center', icon: ClipboardCheck, roles: ROLES.filter((r) => r !== 'ADMIN_CABANG'), badge: 'total' },
    ],
  },
  {
    group: 'Pengajuan',
    items: [
      { to: '/workshop-expenses', label: 'Deklarasi Bengkel', icon: Wrench, badge: 'workshop' },
      { to: '/third-party-expenses', label: 'Jasa Pihak Ke-3', icon: Truck, badge: 'third_party' },
      { to: '/sparepart-purchases', label: 'Pembelian Spare Part', icon: Package, badge: 'sparepart' },
      { to: '/external-incentives', label: 'Fee Mediator', icon: HandCoins, badge: 'mediator' },
      { to: '/service-activities', label: 'Kegiatan Servis', icon: CalendarCheck, badge: 'service_activity' },
      { to: '/submit', label: 'Cancel Invoice', icon: FileX, roles: notAdhFin, badge: 'cancel_invoice' },
    ],
  },
  {
    group: 'Laporan',
    items: [
      { to: '/monitor', label: 'Monitoring', icon: Eye },
      { to: '/expenses/reports', label: 'Report Deklarasi', icon: BarChart3 },
      { to: '/expenses/item-report', label: 'Detail Item Bengkel', icon: FileText },
      { to: '/expenses/daily-report', label: 'Laporan Harian', icon: FileText },
      { to: '/reports', label: 'Report Cancel Invoice', icon: FileText, roles: ROLES.filter((r) => r !== 'ADH') },
    ],
  },
  {
    group: 'Master Data',
    items: [
      { to: '/expenses/master-items', label: 'Master Item', icon: Database },
      { to: '/spareparts/master', label: 'Master Spare Part', icon: Database },
      { to: '/vendors', label: 'Vendor / Supplier', icon: Database, roles: notAdhFin },
      { to: '/incentives/mediators', label: 'Mediator', icon: Database },
      { to: '/expenses/categories', label: 'Kategori & No. Akun', icon: Database, roles: [...MASTER_ROLES, 'SERVICE_MANAGER', 'OPERATIONAL_MANAGER', 'FINANCE_MANAGER'] },
      { to: '/incentives/categories', label: 'Kategori Fee Mediator', icon: Database, roles: [...MASTER_ROLES, 'SERVICE_MANAGER', 'OPERATIONAL_MANAGER', 'FINANCE_MANAGER'] },
      { to: '/reasons/cancel', label: 'Alasan Cancel', icon: Database, roles: notAdhFin },
      { to: '/employees', label: 'Karyawan', icon: Users, roles: HO_ROLES },
    ],
  },
  {
    group: 'Sistem',
    items: [
      { to: '/management', label: 'Manajemen', icon: UserCog, roles: ADMIN_ROLES },
      { to: '/settings', label: 'Pengaturan', icon: Settings, roles: ADMIN_ROLES },
      { to: '/templates', label: 'Template WA', icon: MessageSquare, roles: ADMIN_ROLES },
      { to: '/user-guide', label: 'Panduan', icon: BookOpen, roles: ALL },
    ],
  },
];

function useBadges() {
  const [b, setB] = useState<{ modules: Record<string, number>; total: number; notifications: number }>({ modules: {}, total: 0, notifications: 0 });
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

function NotificationBell({ count }: { count: number }) {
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
  return (
    <div className="relative">
      <button onClick={toggle} className="relative rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Notifikasi">
        <Bell className="h-5 w-5" />
        {count > 0 && <span className="absolute right-0.5 top-0.5 rounded-full bg-brand-600 px-1 text-[10px] font-bold text-white">{count}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 max-h-96 w-80 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
          {list.length === 0 && <div className="p-6 text-center text-sm text-slate-400">Tidak ada notifikasi</div>}
          {list.map((n) => (
            <button
              key={n.id}
              className={cn('block w-full border-b border-slate-100 p-3 text-left text-sm hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800', !n.is_read && 'bg-brand-50/60 dark:bg-brand-900/10')}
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
        </div>
      )}
    </div>
  );
}

export default function Shell({ children }: { children: ReactNode }) {
  const { user, logout, setSession } = useAuth();
  const { theme, toggle } = useTheme();
  const loc = useLocation();
  const badges = useBadges();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [impOpen, setImpOpen] = useState(false);
  const { branding } = useBranding();
  const uid = user?.id ?? 'anon';
  const [collapsed, setCollapsed] = useStoredState<boolean>(`bm_sidebar_collapsed_${uid}`, false);
  const [closedGroups, setClosedGroups] = useStoredState<string[]>(`bm_sidebar_groups_${uid}`, []);
  useEffect(() => setMobileOpen(false), [loc.pathname]);
  // Pintasan Ctrl/Cmd + B untuk ciutkan / bentangkan sidebar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setCollapsed((c) => !c);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setCollapsed]);

  if (loc.pathname.startsWith('/print/')) return <>{children}</>;
  if (!user) return null;

  const visible = MENU.map((g) => ({ ...g, items: g.items.filter((i) => !i.roles || i.roles.includes(user.role)) })).filter((g) => g.items.length);
  const badgeOf = (k?: string) => (k ? (k === 'total' ? badges.total : badges.modules[k] || 0) : 0);

  const toggleGroup = (g: string) => setClosedGroups((list) => (list.includes(g) ? list.filter((x) => x !== g) : [...list, g]));

  const renderNav = (mini: boolean) => (
    <nav className={cn('flex-1 overflow-y-auto overflow-x-hidden py-4', mini ? 'space-y-2 px-2' : 'space-y-3 px-3')}>
      {visible.map((g) => {
        const closed = !mini && closedGroups.includes(g.group);
        const groupBadge = g.items.reduce((n, i) => n + badgeOf(i.badge), 0);
        return (
          <div key={g.group}>
            {mini ? (
              <div className="mx-2 mb-2 border-t border-slate-200 first:hidden dark:border-slate-800" />
            ) : (
              <button
                type="button"
                onClick={() => toggleGroup(g.group)}
                className="group mb-1 flex w-full items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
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
                return (
                  <NavLink
                    key={i.to}
                    to={i.to}
                    end={i.to === '/'}
                    title={mini ? i.label + (n ? ` (${n})` : '') : undefined}
                    className={({ isActive }) =>
                      cn(
                        'relative flex items-center rounded-lg text-sm font-medium transition',
                        mini ? 'mb-1 justify-center p-2.5' : 'gap-2.5 px-2.5 py-2',
                        isActive ? 'bg-brand-700 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
                      )
                    }
                  >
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

  return (
    <div className="flex h-full">
      {/* Sidebar desktop */}
      <aside
        className={cn(
          'no-print hidden shrink-0 flex-col border-r border-slate-200 bg-white transition-[width] duration-200 dark:border-slate-800 dark:bg-slate-900 lg:flex',
          collapsed ? 'w-[72px]' : 'w-64',
        )}
      >
        <Link
          to="/"
          title={collapsed ? branding.appName : undefined}
          className={cn('flex items-center gap-2 border-b py-4 border-slate-200 dark:border-slate-800', collapsed ? 'justify-center px-2' : 'px-4')}
        >
          <AppIcon />
          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-sm font-bold leading-tight">{branding.appName}</div>
              {branding.appSubtitle && <div className="truncate text-[11px] text-slate-500">{branding.appSubtitle}</div>}
            </div>
          )}
        </Link>
        {renderNav(collapsed)}
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          title={collapsed ? 'Bentangkan menu (Ctrl+B)' : 'Ciutkan menu (Ctrl+B)'}
          className={cn(
            'flex items-center gap-2 border-t border-slate-200 py-3 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:border-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200',
            collapsed ? 'justify-center px-2' : 'px-4',
          )}
        >
          {collapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-4 w-4" />}
          {!collapsed && <span>Ciutkan menu</span>}
        </button>
      </aside>

      {/* Drawer mobile */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setMobileOpen(false)}>
          <aside className="flex h-full w-72 flex-col bg-white dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 p-4 dark:border-slate-800">
              <div className="flex min-w-0 items-center gap-2">
                <AppIcon className="h-8 w-8" />
                <b className="truncate">{branding.appName}</b>
              </div>
              <button onClick={() => setMobileOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNav(false)}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {user.impersonated_by && (
          <div className="no-print flex items-center justify-center gap-3 bg-amber-400 px-3 py-1.5 text-sm font-medium text-slate-900">
            Mode impersonasi: Anda login sebagai <b>{user.display_name}</b> ({user.role})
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
        <header className="no-print flex items-center gap-2 border-b border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900 sm:px-5">
          <button className="rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Menu">
            <Menu className="h-5 w-5" />
          </button>
          <button
            className="hidden rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200 lg:inline-flex"
            onClick={() => setCollapsed(!collapsed)}
            title={collapsed ? 'Bentangkan menu (Ctrl+B)' : 'Ciutkan menu (Ctrl+B)'}
            aria-label="Ciutkan / bentangkan menu"
          >
            {collapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
          </button>
          <div className="flex-1" />
          {user.role === 'SUPER_ADMIN' && !user.impersonated_by && (
            <Button variant="ghost" size="sm" onClick={() => setImpOpen(true)}>
              <Eye className="h-4 w-4" /> <span className="hidden sm:inline">Impersonasi</span>
            </Button>
          )}
          <button onClick={toggle} className="rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Tema">
            {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>
          <NotificationBell count={badges.notifications} />
          <Link to="/profile" className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-sm font-bold text-brand-800">
              {user.display_name.slice(0, 1).toUpperCase()}
            </div>
            <div className="hidden text-left sm:block">
              <div className="text-sm font-semibold leading-tight">{user.display_name}</div>
              <div className="text-[11px] text-slate-500">{ROLE_LABELS[user.role]}</div>
            </div>
          </Link>
          <button onClick={logout} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" title="Keluar">
            <LogOut className="h-5 w-5" />
          </button>
        </header>
        <main className="flex-1 overflow-y-auto p-3 pb-24 sm:p-5 lg:pb-5">{children}</main>

        {/* Bottom nav mobile */}
        <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-slate-200 bg-white text-[11px] dark:border-slate-800 dark:bg-slate-900 lg:hidden">
          {[
            { to: '/', label: 'Beranda', icon: Home },
            { to: '/approval-center', label: 'Approval', icon: ClipboardCheck, badge: badges.total },
            { to: '/workshop-expenses', label: 'Deklarasi', icon: Wrench },
            { to: '/profile', label: 'Profil', icon: UserCog },
          ].map((i) => (
            <NavLink key={i.to} to={i.to} end className={({ isActive }) => cn('relative flex flex-col items-center gap-0.5 py-2', isActive ? 'text-brand-700' : 'text-slate-500')}>
              <i.icon className="h-5 w-5" />
              {i.label}
              {!!i.badge && <span className="absolute right-1/4 top-1 rounded-full bg-brand-600 px-1 text-[10px] font-bold text-white">{i.badge}</span>}
            </NavLink>
          ))}
        </nav>
      </div>
      <ImpersonateDialog open={impOpen} onClose={() => setImpOpen(false)} />
    </div>
  );
}
