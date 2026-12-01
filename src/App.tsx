import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './lib/auth/context';
import { GuestOnly, RequireAuth, RoleRedirect } from './lib/auth/route-guard';
import { LoginPage } from './pages/LoginPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { DashboardPage } from './pages/staff/DashboardPage';
import { SettingsPage } from './pages/staff/SettingsPage';
import { SasaranPage } from './pages/staff/SasaranPage';
import { HariPosyanduPage } from './pages/staff/HariPosyanduPage';
import { Meja1Page } from './pages/staff/Meja1Page';
import { Meja2Page } from './pages/staff/Meja2Page';
import { Meja3Page } from './pages/staff/Meja3Page';
import { Meja4Page } from './pages/staff/Meja4Page';
import { Meja5Page } from './pages/staff/Meja5Page';
import { ImunisasiPage } from './pages/staff/ImunisasiPage';
import { ArtikelPage } from './pages/staff/ArtikelPage';
import { PengumumanPage } from './pages/staff/PengumumanPage';
import { PeringatanPage } from './pages/staff/PeringatanPage';
import { PenggunaPage } from './pages/staff/PenggunaPage';
import { LaporanPage } from './pages/staff/LaporanPage';
import { KmsDetailPage } from './pages/KmsDetailPage';
import { ParentHomePage } from './pages/parent/ParentHomePage';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<RoleRedirect />} />

          <Route
            path="/login"
            element={
              <GuestOnly>
                <LoginPage />
              </GuestOnly>
            }
          />

          <Route
            path="/ganti-password"
            element={
              <RequireAuth allowMustChangePassword>
                <ChangePasswordPage />
              </RequireAuth>
            }
          />

          {/* Rute Staf (Admin, Kader, Bidan) */}
          <Route
            path="/dashboard"
            element={
              <RequireAuth allowedRoles={['admin', 'kader', 'bidan']}>
                <DashboardPage />
              </RequireAuth>
            }
          />

          <Route
            path="/pengaturan"
            element={
              <RequireAuth allowedRoles={['admin']}>
                <SettingsPage />
              </RequireAuth>
            }
          />

          <Route
            path="/pengguna"
            element={
              <RequireAuth allowedRoles={['admin']}>
                <PenggunaPage />
              </RequireAuth>
            }
          />

          <Route
            path="/sasaran"
            element={
              <RequireAuth allowedRoles={['admin', 'kader', 'bidan']}>
                <SasaranPage />
              </RequireAuth>
            }
          />

          <Route
            path="/hari-posyandu"
            element={
              <RequireAuth allowedRoles={['admin', 'kader', 'bidan']}>
                <HariPosyanduPage />
              </RequireAuth>
            }
          />

          <Route
            path="/meja-1"
            element={
              <RequireAuth allowedRoles={['admin', 'kader', 'bidan']}>
                <Meja1Page />
              </RequireAuth>
            }
          />

          <Route
            path="/meja-2"
            element={
              <RequireAuth allowedRoles={['admin', 'kader', 'bidan']}>
                <Meja2Page />
              </RequireAuth>
            }
          />

          <Route
            path="/meja-3"
            element={
              <RequireAuth allowedRoles={['admin', 'kader', 'bidan']}>
                <Meja3Page />
              </RequireAuth>
            }
          />

          <Route
            path="/kms/:id"
            element={
              <RequireAuth allowedRoles={['admin', 'kader', 'bidan', 'orang_tua']}>
                <KmsDetailPage />
              </RequireAuth>
            }
          />

          <Route
            path="/meja-4"
            element={
              <RequireAuth allowedRoles={['admin', 'kader', 'bidan']}>
                <Meja4Page />
              </RequireAuth>
            }
          />

          <Route
            path="/meja-5"
            element={
              <RequireAuth allowedRoles={['admin', 'kader', 'bidan']}>
                <Meja5Page />
              </RequireAuth>
            }
          />

          <Route
            path="/imunisasi"
            element={
              <RequireAuth allowedRoles={['admin', 'kader', 'bidan']}>
                <ImunisasiPage />
              </RequireAuth>
            }
          />

          <Route
            path="/laporan"
            element={
              <RequireAuth allowedRoles={['admin', 'kader', 'bidan']}>
                <LaporanPage />
              </RequireAuth>
            }
          />

          <Route
            path="/peringatan"
            element={
              <RequireAuth allowedRoles={['admin', 'kader', 'bidan']}>
                <PeringatanPage />
              </RequireAuth>
            }
          />

          <Route
            path="/pengumuman"
            element={
              <RequireAuth allowedRoles={['admin', 'kader', 'bidan']}>
                <PengumumanPage />
              </RequireAuth>
            }
          />

          <Route
            path="/artikel"
            element={
              <RequireAuth allowedRoles={['admin', 'kader', 'bidan']}>
                <ArtikelPage />
              </RequireAuth>
            }
          />

          {/* Rute Portal Orang Tua (Read-Only) */}
          <Route
            path="/beranda"
            element={
              <RequireAuth allowedRoles={['orang_tua']}>
                <ParentHomePage section="beranda" />
              </RequireAuth>
            }
          />
          <Route
            path="/anak/:id"
            element={
              <RequireAuth allowedRoles={['admin', 'kader', 'bidan', 'orang_tua']}>
                <KmsDetailPage />
              </RequireAuth>
            }
          />
          <Route
            path="/jadwal"
            element={
              <RequireAuth allowedRoles={['orang_tua']}>
                <ParentHomePage section="jadwal" />
              </RequireAuth>
            }
          />
          <Route
            path="/portal-artikel"
            element={
              <RequireAuth allowedRoles={['orang_tua']}>
                <ParentHomePage section="artikel" />
              </RequireAuth>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
