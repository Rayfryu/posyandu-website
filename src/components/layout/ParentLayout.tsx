import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { BookOpen, CalendarDays, HeartPulse, Home, LogOut } from 'lucide-react';
import { useAuth } from '../../lib/auth/context';
import { cn } from '../../lib/utils';

export function ParentLayout({ children }: { children: React.ReactNode }) {
  const { user, settings, logout } = useAuth();
  const navigate = useNavigate();
  const [logoFailed, setLogoFailed] = useState(false);

  if (!user) return null;

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-primary-50/40 flex flex-col">
      {/* Top Bar 3-Zona sesuai Top Bar Contract */}
      <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-md border-b border-primary-100 px-4 lg:px-8">
        <div className="max-w-6xl mx-auto h-full flex items-center justify-between gap-8">
          {/* Zona 1: Wordmark */}
          <NavLink
            to="/beranda"
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <div className="w-9 h-9 rounded-lg overflow-hidden border border-primary-200 bg-white flex items-center justify-center shrink-0">
              {!logoFailed ? (
                <img
                  src="/src/assets/images/posyandu_emblem_1795882608312.jpg"
                  alt="Logo SIPOSYANDU"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <HeartPulse className="w-5 h-5 text-primary-500" />
              )}
            </div>
            <span className="font-display font-bold text-lg text-slate-900 tracking-tight">
              SIPOSYANDU
            </span>
          </NavLink>

          {/* Zona 2: Nav Links */}
          <nav className="hidden md:flex items-center gap-6 text-base font-medium text-slate-600">
            <NavLink
              to="/beranda"
              className={({ isActive }) =>
                cn(
                  'py-1 whitespace-nowrap shrink-0 transition-colors',
                  isActive
                    ? 'text-primary-600 font-semibold border-b-2 border-primary-500'
                    : 'hover:text-slate-900'
                )
              }
            >
              Beranda
            </NavLink>
            <NavLink
              to="/jadwal"
              className={({ isActive }) =>
                cn(
                  'py-1 whitespace-nowrap shrink-0 transition-colors',
                  isActive
                    ? 'text-primary-600 font-semibold border-b-2 border-primary-500'
                    : 'hover:text-slate-900'
                )
              }
            >
              Jadwal Posyandu
            </NavLink>
            <NavLink
              to="/portal-artikel"
              className={({ isActive }) =>
                cn(
                  'py-1 whitespace-nowrap shrink-0 transition-colors',
                  isActive
                    ? 'text-primary-600 font-semibold border-b-2 border-primary-500'
                    : 'hover:text-slate-900'
                )
              }
            >
              Artikel Gizi
            </NavLink>
          </nav>

          {/* Zona 3: Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleLogout}
              className="min-h-[44px] px-4 rounded-xl border border-primary-200 bg-primary-50/70 text-primary-700 hover:bg-primary-100 text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 px-4 py-6 lg:px-8 lg:py-8 pb-24 md:pb-10">
        <div className="max-w-6xl mx-auto">
          <p className="text-sm text-slate-600 mb-4">
            {settings?.nama_posyandu || 'Posyandu Melati 01'} · Akun Orang Tua ({user.nama})
          </p>
          {children}
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Navigasi Orang Tua"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-white/95 backdrop-blur-md border-t border-primary-100 grid grid-cols-3 items-center"
      >
        <NavLink
          to="/beranda"
          className={({ isActive }) =>
            cn(
              'flex flex-col items-center justify-center min-h-[44px]',
              isActive ? 'text-primary-600 font-semibold' : 'text-slate-600'
            )
          }
        >
          <Home className="w-5 h-5" />
          <span className="text-[11px] mt-0.5">Beranda</span>
        </NavLink>
        <NavLink
          to="/jadwal"
          className={({ isActive }) =>
            cn(
              'flex flex-col items-center justify-center min-h-[44px]',
              isActive ? 'text-primary-600 font-semibold' : 'text-slate-600'
            )
          }
        >
          <CalendarDays className="w-5 h-5" />
          <span className="text-[11px] mt-0.5">Jadwal</span>
        </NavLink>
        <NavLink
          to="/portal-artikel"
          className={({ isActive }) =>
            cn(
              'flex flex-col items-center justify-center min-h-[44px]',
              isActive ? 'text-primary-600 font-semibold' : 'text-slate-600'
            )
          }
        >
          <BookOpen className="w-5 h-5" />
          <span className="text-[11px] mt-0.5">Artikel</span>
        </NavLink>
      </nav>
    </div>
  );
}
