import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, HeartPulse, Lock, Phone, ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth } from '../lib/auth/context';
import {
  parentLoginSchema,
  staffLoginSchema,
  type ParentLoginInput,
  type StaffLoginInput,
} from '../lib/validators/auth';
import { getDefaultRouteForRole } from '../lib/utils';
import type { UserRole } from '../lib/types';
import { AlertBanner, Button, FormField, Input, SurfaceCard } from '../components/ui/Primitives';

const bootstrapFormSchema = z.object({
  nama: z.string().trim().min(3, 'Nama lengkap minimal 3 karakter').max(100),
  email: z.string().trim().email('Format email tidak valid'),
  password: z.string().min(8, 'Kata sandi minimal 8 karakter').max(72),
  includeDemoRoles: z.boolean(),
});

type BootstrapFormInput = z.infer<typeof bootstrapFormSchema>;

export function LoginPage() {
  const {
    settings,
    mode,
    needsInitialAdminSetup,
    supabaseSchemaMissing,
    error: authError,
    loginStaff,
    loginParent,
    loginDemo,
    bootstrapPreviewAdmin,
  } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<'staff' | 'orang_tua'>('staff');
  const [serverError, setServerError] = useState<string | null>(null);
  const [demoLoadingRole, setDemoLoadingRole] = useState<UserRole | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [heroImgError, setHeroImgError] = useState(false);

  const staffForm = useForm<StaffLoginInput>({
    resolver: zodResolver(staffLoginSchema),
    defaultValues: { email: '', password: '' },
  });

  const parentForm = useForm<ParentLoginInput>({
    resolver: zodResolver(parentLoginSchema),
    defaultValues: { no_hp: '', password: '' },
  });

  const bootstrapForm = useForm<BootstrapFormInput>({
    resolver: zodResolver(bootstrapFormSchema),
    defaultValues: {
      nama: 'Admin Posyandu Melati',
      email: 'admin@posyandu.local',
      password: '',
      includeDemoRoles: true,
    },
  });

  const onStaffSubmit = async (values: StaffLoginInput) => {
    setServerError(null);
    try {
      const profile = await loginStaff(values.email, values.password);
      navigate(getDefaultRouteForRole(profile.role), { replace: true });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    }
  };

  const onParentSubmit = async (values: ParentLoginInput) => {
    setServerError(null);
    try {
      const profile = await loginParent(values.no_hp, values.password);
      if (profile.must_change_password) {
        navigate('/ganti-password', { replace: true });
      } else {
        navigate(getDefaultRouteForRole(profile.role), { replace: true });
      }
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Gagal masuk ke portal orang tua.');
    }
  };

  const onBootstrapSubmit = async (values: BootstrapFormInput) => {
    setServerError(null);
    try {
      const profile = await bootstrapPreviewAdmin(values);
      navigate(getDefaultRouteForRole(profile.role), { replace: true });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Gagal membuat akun admin awal.');
    }
  };

  const handleDemoLogin = async (role: UserRole) => {
    setServerError(null);
    setDemoLoadingRole(role);
    try {
      const profile = await loginDemo(role);
      navigate(getDefaultRouteForRole(profile.role), { replace: true });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Gagal masuk ke akun demo.');
    } finally {
      setDemoLoadingRole(null);
    }
  };

  const demoQuickAccessCard = !authError && mode === 'preview' && (
    <SurfaceCard className="p-4 bg-primary-50/50 border-primary-200/80 space-y-3">
      <div>
        <p className="font-semibold text-sm text-slate-900">
          Masuk Cepat Akun Demo (Mode Pratinjau)
        </p>
        <p className="text-xs text-slate-600 mt-0.5">
          Langsung coba aplikasi tanpa password. Untuk produksi permanen, hubungkan Supabase.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            { role: 'admin', label: 'Demo Admin' },
            { role: 'bidan', label: 'Demo Bidan' },
            { role: 'kader', label: 'Demo Kader' },
            { role: 'orang_tua', label: 'Demo Orang Tua' },
          ] as Array<{ role: UserRole; label: string }>
        ).map((item) => (
          <Button
            key={item.role}
            type="button"
            variant="secondary"
            size="md"
            loading={demoLoadingRole === item.role}
            disabled={demoLoadingRole !== null && demoLoadingRole !== item.role}
            onClick={() => void handleDemoLogin(item.role)}
            className="w-full justify-center"
          >
            {item.label}
          </Button>
        ))}
      </div>
    </SurfaceCard>
  );

  return (
    <div className="min-h-screen bg-primary-50/40 flex items-center justify-center p-4 lg:p-8">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 bg-white rounded-3xl border border-primary-100 shadow-lg shadow-primary-900/[0.04] overflow-hidden items-stretch">
        {/* Panel Kiri: Ilustrasi & Identitas Posyandu */}
        <div className="lg:col-span-6 bg-primary-50 p-6 lg:p-10 flex flex-col justify-between gap-6 border-b lg:border-b-0 lg:border-r border-primary-100">
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-white border border-primary-200 flex items-center justify-center shrink-0">
                <HeartPulse className="w-6 h-6 text-primary-500" />
              </div>
              <div>
                <h1 className="font-display font-bold text-2xl text-slate-900 tracking-tight">
                  SIPOSYANDU
                </h1>
                <p className="text-sm text-slate-600">
                  {settings?.nama_posyandu || 'Posyandu Melati 01'} ·{' '}
                  {settings?.desa || 'Sukamaju'}
                </p>
              </div>
            </div>
            <p className="text-base text-slate-700 pt-2 leading-relaxed">
              Sistem informasi Posyandu digital yang menggantikan buku register dan KMS kertas.
              Ramah untuk kader desa, akurat untuk bidan, dan mudah dipantau orang tua.
            </p>
          </div>

          <div className="relative rounded-2xl overflow-hidden border border-primary-200/80 bg-white aspect-[4/3]">
            {!heroImgError ? (
              <img
                src="/src/assets/images/posyandu_hero_care_1795882607776.jpg"
                alt="Kegiatan penimbangan balita bersama kader Posyandu dan ibu"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-primary-50 to-primary-100">
                <HeartPulse className="w-12 h-12 text-primary-500 mb-3" />
                <p className="font-display font-semibold text-lg text-slate-800">
                  Layanan 5 Meja Posyandu Terpadu
                </p>
                <p className="text-sm text-slate-600 mt-1">
                  Pendaftaran, Penimbangan, KMS Digital, Konseling, dan Pelayanan Kesehatan
                </p>
              </div>
            )}
          </div>

          <p className="text-sm text-slate-600">
            {settings?.puskesmas_pembina || 'Puskesmas Sukamaju'} · Kec.{' '}
            {settings?.kecamatan || 'Cibeunying'}
          </p>
        </div>

        {/* Panel Kanan: Form Masuk atau Aktivasi Awal */}
        <div className="lg:col-span-6 p-6 lg:p-10 flex flex-col justify-center">
          {authError && (
            <div className="mb-4">
              <AlertBanner
                tone="danger"
                title="Koneksi API Bermasalah"
                message={authError}
              />
            </div>
          )}
          {supabaseSchemaMissing && (
            <div className="mb-4">
              <AlertBanner
                tone="warning"
                title="Skema Database Supabase Belum Dijalankan"
                message="Variabel Supabase sudah terhubung, tetapi tabel profiles/posyandu_settings belum ditemukan. Salin dan jalankan isi file /supabase/migrations/001_init.sql di SQL Editor Supabase Anda, lalu refresh halaman ini."
              />
            </div>
          )}
          {needsInitialAdminSetup ? (
            <div className="space-y-5">
              <div>
                <h2 className="font-display font-bold text-2xl text-slate-900">
                  Aktivasi Awal Posyandu
                </h2>
                <p className="text-base text-slate-600 mt-1">
                  {mode === 'supabase'
                    ? 'Database Supabase sudah siap dan belum memiliki akun Admin. Buat akun Admin pertama sekarang.'
                    : 'Buat akun Admin pertama untuk mulai menggunakan SIPOSYANDU di mode pratinjau lokal.'}
                </p>
              </div>

              {serverError && <AlertBanner tone="danger" message={serverError} />}

              <form onSubmit={bootstrapForm.handleSubmit(onBootstrapSubmit)} className="space-y-4">
                <FormField
                  label="Nama Lengkap Admin"
                  htmlFor="boot-nama"
                  required
                  error={bootstrapForm.formState.errors.nama?.message}
                >
                  <Input
                    id="boot-nama"
                    {...bootstrapForm.register('nama')}
                    hasError={Boolean(bootstrapForm.formState.errors.nama)}
                  />
                </FormField>

                <FormField
                  label="Email Admin"
                  htmlFor="boot-email"
                  required
                  error={bootstrapForm.formState.errors.email?.message}
                >
                  <Input
                    id="boot-email"
                    type="email"
                    {...bootstrapForm.register('email')}
                    hasError={Boolean(bootstrapForm.formState.errors.email)}
                  />
                </FormField>

                <FormField
                  label="Buat Kata Sandi"
                  htmlFor="boot-password"
                  required
                  hint="Minimal 8 karakter. Kata sandi ini di-hash aman di server."
                  error={bootstrapForm.formState.errors.password?.message}
                >
                  <div className="relative">
                    <Input
                      id="boot-password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Minimal 8 karakter"
                      {...bootstrapForm.register('password')}
                      hasError={Boolean(bootstrapForm.formState.errors.password)}
                      className="pr-12"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                </FormField>

                <label className="flex items-start gap-3 p-3.5 rounded-xl border border-primary-100 bg-primary-50/50 cursor-pointer">
                  <input
                    type="checkbox"
                    {...bootstrapForm.register('includeDemoRoles')}
                    className="mt-1 w-5 h-5 accent-primary-500 rounded cursor-pointer"
                  />
                  <span className="text-sm text-slate-700 leading-relaxed">
                    Sekaligus siapkan akun uji untuk peran{' '}
                    <strong className="font-semibold">Kader</strong> (kader@posyandu.local),{' '}
                    <strong className="font-semibold">Bidan</strong> (bidan@posyandu.local), dan{' '}
                    <strong className="font-semibold">Orang Tua</strong> (No HP: 081234567890)
                    menggunakan kata sandi yang sama.
                  </span>
                </label>

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  loading={bootstrapForm.formState.isSubmitting}
                >
                  <ShieldCheck className="w-5 h-5" />
                  <span>Aktifkan & Masuk sebagai Admin</span>
                </Button>
              </form>

              {demoQuickAccessCard}
            </div>
          ) : (
            <div className="space-y-6">
              <div>
                <h2 className="font-display font-bold text-2xl text-slate-900">
                  Masuk ke SIPOSYANDU
                </h2>
                <p className="text-base text-slate-600 mt-1">
                  Pilih jenis akun sesuai peran Anda di Posyandu.
                </p>
              </div>

              {/* Tab Pemilih Jenis Login */}
              <div
                role="tablist"
                aria-label="Jenis akun masuk"
                className="grid grid-cols-2 gap-1.5 p-1.5 bg-primary-50 rounded-xl border border-primary-100"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'staff'}
                  onClick={() => {
                    setActiveTab('staff');
                    setServerError(null);
                  }}
                  className={`min-h-[44px] px-3 rounded-lg text-sm sm:text-base font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'staff'
                      ? 'bg-white text-primary-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserCheck className="w-4 h-4 shrink-0" />
                  <span>Staf Posyandu</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'orang_tua'}
                  onClick={() => {
                    setActiveTab('orang_tua');
                    setServerError(null);
                  }}
                  className={`min-h-[44px] px-3 rounded-lg text-sm sm:text-base font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'orang_tua'
                      ? 'bg-white text-primary-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Phone className="w-4 h-4 shrink-0" />
                  <span>Orang Tua</span>
                </button>
              </div>

              {serverError && <AlertBanner tone="danger" message={serverError} />}

              {activeTab === 'staff' ? (
                <form onSubmit={staffForm.handleSubmit(onStaffSubmit)} className="space-y-4">
                  <FormField
                    label="Email Staf (Admin / Kader / Bidan)"
                    htmlFor="staff-email"
                    required
                    error={staffForm.formState.errors.email?.message}
                  >
                    <Input
                      id="staff-email"
                      type="email"
                      autoComplete="email"
                      placeholder="contoh: kader@posyandu.local"
                      {...staffForm.register('email')}
                      hasError={Boolean(staffForm.formState.errors.email)}
                    />
                  </FormField>

                  <FormField
                    label="Kata Sandi"
                    htmlFor="staff-password"
                    required
                    error={staffForm.formState.errors.password?.message}
                  >
                    <div className="relative">
                      <Input
                        id="staff-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        placeholder="Masukkan kata sandi"
                        {...staffForm.register('password')}
                        hasError={Boolean(staffForm.formState.errors.password)}
                        className="pr-12"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                      </button>
                    </div>
                  </FormField>

                  <Button
                    type="submit"
                    size="lg"
                    className="w-full"
                    loading={staffForm.formState.isSubmitting}
                  >
                    <Lock className="w-4 h-4" />
                    <span>Masuk sebagai Staf</span>
                  </Button>
                </form>
              ) : (
                <form onSubmit={parentForm.handleSubmit(onParentSubmit)} className="space-y-4">
                  <FormField
                    label="Nomor HP Terdaftar"
                    htmlFor="parent-phone"
                    required
                    hint="Masukkan nomor HP yang didaftarkan oleh kader (contoh: 081234567890)."
                    error={parentForm.formState.errors.no_hp?.message}
                  >
                    <Input
                      id="parent-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="081234567890"
                      {...parentForm.register('no_hp')}
                      hasError={Boolean(parentForm.formState.errors.no_hp)}
                    />
                  </FormField>

                  <FormField
                    label="PIN / Kata Sandi"
                    htmlFor="parent-password"
                    required
                    hint="Login pertama memakai PIN 6 digit dari kartu anak Anda."
                    error={parentForm.formState.errors.password?.message}
                  >
                    <div className="relative">
                      <Input
                        id="parent-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        placeholder="Masukkan PIN atau kata sandi"
                        {...parentForm.register('password')}
                        hasError={Boolean(parentForm.formState.errors.password)}
                        className="pr-12"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                      </button>
                    </div>
                  </FormField>

                  <Button
                    type="submit"
                    size="lg"
                    className="w-full"
                    loading={parentForm.formState.isSubmitting}
                  >
                    <Lock className="w-4 h-4" />
                    <span>Masuk Portal Orang Tua</span>
                  </Button>
                </form>
              )}

              {demoQuickAccessCard}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
