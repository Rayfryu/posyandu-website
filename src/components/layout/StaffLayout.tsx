import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  BellRing,
  BookOpen,
  CalendarDays,
  ClipboardList,
  FileBarChart2,
  HeartPulse,
  Home,
  LineChart,
  LogOut,
  Menu,
  Scale,
  Settings,
  Stethoscope,
  Syringe,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../lib/auth/context';
import { ROLE_LABELS, cn } from '../../lib/utils';
import type { UserRole } from '../../lib/types';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
  section: 'utama' | 'meja' | 'lainnya';
}

const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Beranda', icon: Home, roles: ['admin', 'kader', 'bidan'], section: 'utama' },
  { to: '/hari-posyandu', label: 'Hari Posyandu', icon: CalendarDays, roles: ['admin', 'kader', 'bidan'], section: 'utama' },
  { to: '/sasaran', label: 'Data Sasaran', icon: Users, roles: ['admin', 'kader', 'bidan'], section: 'utama' },
  { to: '/meja-1', label: 'Meja 1 · Daftar', icon: ClipboardList, roles: ['admin', 'kader', 'bidan'], section: 'meja' },
  { to: '/meja-2', label: 'Meja 2 · Timbang', icon: Scale, roles: ['admin', 'kader', 'bidan'], section: 'meja' },
  { to: '/meja-3', label: 'Meja 3 · KMS', icon: LineChart, roles: ['admin', 'kader', 'bidan'], section: 'meja' },
  { to: '/meja-4', label: 'Meja 4 · Konseling', icon: BookOpen, roles: ['admin', 'kader', 'bidan'], section: 'meja' },
  { to: '/meja-5', label: 'Meja 5 · Layanan', icon: Stethoscope, roles: ['admin', 'kader', 'bidan'], section: 'meja' },
  { to: '/imunisasi', label: 'Imunisasi', icon: Syringe, roles: ['admin', 'kader', 'bidan'], section: 'lainnya' },
  { to: '/laporan', label: 'Laporan SKDN', icon: FileBarChart2, roles: ['admin', 'kader', 'bidan'], section: 'lainnya' },
  { to: '/peringatan', label: 'Peringatan', icon: BellRing, roles: ['admin', 'kader', 'bidan'], section: 'lainnya' },
  { to: '/pengumuman', label: 'Pengumuman', icon: HeartPulse, roles: ['admin', 'kader', 'bidan'], section: 'lainnya' },
  { to: '/artikel', label: 'Artikel', icon: BookOpen, roles: ['admin', 'kader', 'bidan'], section: 'lainnya' },
  { to: '/pengguna', label: 'Pengguna', icon: UserCog, roles: ['admin'], section: 'lainnya' },
  { to: '/pengaturan', label: 'Pengaturan', icon: Settings, roles: ['admin'], section: 'lainnya' },
];

export function StaffLayout({
  pageTitle,
  children,
}: {
  pageTitle: string;
  children: React.ReactNode;
}) {
  const { user, settings, logout } = useAuth();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  if (!user) return null;

  const visibleItems = NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  const utamaItems = visibleItems.filter((i) => i.section === 'utama');
  const mejaItems = visibleItems.filter((i) => i.section === 'meja');
  const lainnyaItems = visibleItems.filter((i) => i.section === 'lainnya');

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const renderNavLinks = (onNavigate?: () => void) => (
    <div className="space-y-6">
      <div className="space-y-1">
        <p className="px-3 text-xs font-semibold text-primary-700/80">Menu Utama</p>
        {utamaItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 px-3 min-h-[44px] rounded-xl text-base font-medium transition-colors whitespace-nowrap',
                  isActive
                    ? 'bg-primary-500 text-white shadow-sm shadow-primary-500/20'
                    : 'text-slate-700 hover:bg-primary-100/70 hover:text-primary-800'
                )
              }
            >
              <Icon className="w-5 h-5 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </div>

      <div className="space-y-1">
        <p className="px-3 text-xs font-semibold text-primary-700/80">Alur 5 Meja Posyandu</p>
        {mejaItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 px-3 min-h-[44px] rounded-xl text-base font-medium transition-colors whitespace-nowrap',
                  isActive
                    ? 'bg-primary-500 text-white shadow-sm shadow-primary-500/20'
                    : 'text-slate-700 hover:bg-primary-100/70 hover:text-primary-800'
                )
              }
            >
              <Icon className="w-5 h-5 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </div>

      <div className="space-y-1">
        <p className="px-3 text-xs font-semibold text-primary-700/80">Data & Administrasi</p>
        {lainnyaItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 px-3 min-h-[44px] rounded-xl text-base font-medium transition-colors whitespace-nowrap',
                  isActive
                    ? 'bg-primary-500 text-white shadow-sm shadow-primary-500/20'
                    : 'text-slate-700 hover:bg-primary-100/70 hover:text-primary-800'
                )
              }
            >
              <Icon className="w-5 h-5 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-primary-50/35 flex flex-col lg:flex-row">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:flex-col lg:w-72 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-primary-50/90 border-r border-primary-200/80">
        <div className="p-5 border-b border-primary-200/70 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl overflow-hidden bg-white border border-primary-200 shrink-0 flex items-center justify-center">
            {!logoFailed ? (
              <img
                src="/src/assets/images/posyandu_emblem_1795882608312.jpg"
                alt="Logo Posyandu"
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <HeartPulse className="w-6 h-6 text-primary-500" />
            )}
          </div>
          <div className="min-w-0">
            <span className="block font-display font-bold text-lg text-slate-900 tracking-tight truncate">
              SIPOSYANDU
            </span>
            <span className="block text-xs text-slate-600 truncate">
              {settings?.nama_posyandu || 'Posyandu Melati 01'}
            </span>
          </div>
        </div>

        <nav aria-label="Navigasi Staf" className="flex-1 overflow-y-auto p-4">
          {renderNavLinks()}
        </nav>

        <div className="p-4 border-t border-primary-200/70 space-y-3">
          <div className="px-2">
            <p className="text-sm font-semibold text-slate-900 truncate">{user.nama}</p>
            <p className="text-xs text-slate-600 truncate">{ROLE_LABELS[user.role]}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full min-h-[44px] px-3 rounded-xl border border-primary-200 bg-white text-slate-700 hover:bg-primary-100/70 hover:text-primary-800 font-medium text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative w-80 max-w-[85vw] bg-primary-50 h-full flex flex-col border-r border-primary-200 shadow-xl z-10">
            <div className="p-4 border-b border-primary-200 flex items-center justify-between">
              <div>
                <span className="block font-display font-bold text-lg text-slate-900">SIPOSYANDU</span>
                <span className="block text-xs text-slate-600">{settings?.nama_posyandu}</span>
              </div>
              <button
                type="button"
                aria-label="Tutup menu"
                onClick={() => setDrawerOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-700 hover:bg-primary-100 cursor-pointer"
              >
                <X className="w-6 h-6" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-4">{renderNavLinks(() => setDrawerOpen(false))}</nav>
            <div className="p-4 border-t border-primary-200">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full min-h-[44px] px-4 rounded-xl bg-white border border-primary-200 text-slate-800 font-medium flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Keluar ({ROLE_LABELS[user.role]})</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (ringkas di mobile agar <= 15% tinggi layar bersama bottom bar) */}
        <header className="sticky top-0 z-30 h-14 lg:h-16 bg-white/95 backdrop-blur-md border-b border-primary-100 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Buka menu navigasi"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl text-slate-700 hover:bg-primary-50 cursor-pointer"
            >
              <Menu className="w-6 h-6" />
            </button>
            <h1 className="font-display font-bold text-lg lg:text-xl text-slate-900 truncate">
              {pageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-4 shrink-0 text-sm text-slate-600">
            <span className="hidden sm:inline truncate max-w-[240px]">
              {user.nama} · {ROLE_LABELS[user.role]}
            </span>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 lg:px-8 lg:py-8 pb-24 lg:pb-10">
          <div className="max-w-7xl mx-auto">{children}</div>
        </main>

        {/* Mobile Bottom Tab Bar (thumb zone) */}
        <nav
          aria-label="Navigasi Cepat Seluler"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-white/95 backdrop-blur-md border-t border-primary-100 grid grid-cols-4 items-center px-1"
        >
          {[
            { to: '/dashboard', label: 'Beranda', icon: Home },
            { to: '/hari-posyandu', label: 'Posyandu', icon: CalendarDays },
            { to: '/sasaran', label: 'Sasaran', icon: Users },
            { to: '/laporan', label: 'Laporan', icon: FileBarChart2 },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                className={({ isActive }) =>
                  cn(
                    'flex flex-col items-center justify-center min-h-[44px] py-1 rounded-lg transition-colors',
                    isActive ? 'text-primary-600 font-semibold' : 'text-slate-600'
                  )
                }
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] mt-0.5 whitespace-nowrap">{tab.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
