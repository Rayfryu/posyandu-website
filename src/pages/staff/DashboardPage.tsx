import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Megaphone,
  Scale,
  Settings,
  ShieldCheck,
  Stethoscope,
  TrendingUp,
} from 'lucide-react';
import { StaffLayout } from '../../components/layout/StaffLayout';
import {
  AlertBanner,
  ClinicalStatusText,
  SurfaceCard,
} from '../../components/ui/Primitives';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth/context';
import type { StaffDashboardResponse } from '../../lib/types';
import { ROLE_LABELS, formatTanggalIndonesia } from '../../lib/utils';
import { TIPE_PERINGATAN_LABELS } from '../../lib/validators/fase8';

const FIVE_MEJA_STEPS = [
  {
    step: '01',
    title: 'Meja 1 · Pendaftaran',
    desc: 'Pencarian sasaran cepat & pencatatan kehadiran hari Posyandu.',
    to: '/meja-1',
    icon: ClipboardList,
  },
  {
    step: '02',
    title: 'Meja 2 · Penimbangan',
    desc: 'Input berat badan, tinggi/panjang badan, lingkar kepala, & LiLA.',
    to: '/meja-2',
    icon: Scale,
  },
  {
    step: '03',
    title: 'Meja 3 · KMS Digital',
    desc: 'Grafik z-score WHO otomatis, status gizi, dan status N/T.',
    to: '/meja-3',
    icon: TrendingUp,
  },
  {
    step: '04',
    title: 'Meja 4 · Konseling',
    desc: 'Catat topik penyuluhan dengan saran artikel otomatis sesuai kondisi anak.',
    to: '/meja-4',
    icon: BookOpen,
  },
  {
    step: '05',
    title: 'Meja 5 · Layanan Kesehatan',
    desc: 'Imunisasi, vitamin A, obat cacing, pemeriksaan ibu & lansia.',
    to: '/meja-5',
    icon: Stethoscope,
  },
];

export function DashboardPage() {
  const { user, settings, mode } = useAuth();
  const [data, setData] = useState<StaffDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<StaffDashboardResponse>('/api/dashboard')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat ringkasan beranda.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!user) return null;

  const todayFormatted = formatTanggalIndonesia(new Date(), 'EEEE, d MMMM yyyy');
  const c = data?.counts;
  const activeSession = data?.activeSession ?? null;

  const kpiCards = (() => {
    if (user.role === 'bidan') {
      return [
        {
          label: 'Selesai Meja 5 Sesi Ini',
          value: c ? `${c.selesaiMeja5SesiIni} / ${c.hadirSesiIni}` : '—',
          sub: activeSession ? 'Dari sasaran hadir hari ini' : 'Belum ada sesi dibuka',
          tone: 'text-primary-700',
        },
        {
          label: 'Peringatan Perlu Ditangani',
          value: c ? String(c.peringatanBaru) : '—',
          sub: 'BGM, 2T, stunting, & gizi kurang',
          tone: c && c.peringatanBaru > 0 ? 'text-clinical-danger' : 'text-clinical-normal',
        },
        {
          label: 'Balita Imunisasi Terlewat',
          value: c ? String(c.imunisasiTerlewatBalita) : '—',
          sub: 'Butuh penjadwalan catch-up',
          tone: c && c.imunisasiTerlewatBalita > 0 ? 'text-clinical-warning' : 'text-slate-900',
        },
        {
          label: 'Sasaran Terdaftar Aktif',
          value: c ? String(c.totalSasaranAktif) : '—',
          sub: c ? `${c.totalBalita} balita · ${c.totalIbu} ibu · ${c.totalLansia} lansia` : 'Memuat...',
          tone: 'text-slate-900',
        },
      ];
    }

    if (user.role === 'admin') {
      return [
        {
          label: 'Sasaran Aktif',
          value: c ? String(c.totalSasaranAktif) : '—',
          sub: c ? `${c.totalBalita} balita · ${c.totalIbu} ibu · ${c.totalLansia} lansia` : 'Memuat...',
          tone: 'text-slate-900',
        },
        {
          label: 'Pengguna Aktif',
          value: c ? String(c.penggunaAktif) : '—',
          sub: 'Akun staf & orang tua aktif',
          tone: 'text-primary-700',
        },
        {
          label: 'Peringatan Kesehatan Baru',
          value: c ? String(c.peringatanBaru) : '—',
          sub: 'Menunggu tindak lanjut kader/bidan',
          tone: c && c.peringatanBaru > 0 ? 'text-clinical-danger' : 'text-clinical-normal',
        },
        {
          label: 'Baris Referensi WHO LMS',
          value: c ? String(c.whoLmsCount) : '—',
          sub: c && c.whoLmsCount > 0 ? 'Standar z-score WHO siap' : 'Belum diimpor di Pengaturan',
          tone: c && c.whoLmsCount > 0 ? 'text-clinical-normal' : 'text-clinical-warning',
        },
      ];
    }

    // Kader
    return [
      {
        label: 'Sasaran Terdaftar Aktif',
        value: c ? String(c.totalSasaranAktif) : '—',
        sub: c ? `${c.totalBalita} balita · ${c.totalIbu} ibu · ${c.totalLansia} lansia` : 'Memuat...',
        tone: 'text-slate-900',
      },
      {
        label: 'Hadir Hari Posyandu',
        value: c ? String(c.hadirSesiIni) : '—',
        sub: activeSession
          ? `Sesi ${formatTanggalIndonesia(activeSession.tanggal, 'd MMM yyyy')}`
          : 'Belum ada sesi aktif',
        tone: 'text-primary-700',
      },
      {
        label: 'Sudah Ditimbang · Konseling',
        value: c ? `${c.sudahTimbangSesiIni} · ${c.sudahKonselingSesiIni}` : '—',
        sub: 'Progres Meja 2 & Meja 4 sesi aktif',
        tone: 'text-slate-900',
      },
      {
        label: 'Peringatan Perlu Ditangani',
        value: c ? String(c.peringatanBaru) : '—',
        sub: 'Segera tindak lanjuti bersama bidan',
        tone: c && c.peringatanBaru > 0 ? 'text-clinical-danger' : 'text-clinical-normal',
      },
    ];
  })();

  return (
    <StaffLayout pageTitle="Beranda Staf">
      <div className="space-y-8">
        {/* Identitas Posyandu & Sapaan */}
        <SurfaceCard className="p-6 lg:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-sm font-medium text-primary-700">
              {todayFormatted} · {settings?.nama_posyandu || 'Posyandu Melati 01'}
            </p>
            <h2 className="font-display font-bold text-2xl lg:text-3xl text-slate-900">
              Selamat bertugas, {user.nama}
            </h2>
            <p className="text-base text-slate-600">
              Anda masuk sebagai <strong className="text-slate-900">{ROLE_LABELS[user.role]}</strong>.{' '}
              {settings?.desa ? `Wilayah Desa ${settings.desa}, Kec. ${settings.kecamatan} · ` : ''}
              {settings?.puskesmas_pembina || 'Puskesmas Pembina'}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              to="/hari-posyandu"
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-primary-500 text-white hover:bg-primary-600 font-semibold text-base inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <CalendarDays className="w-5 h-5" />
              <span>{activeSession ? 'Kelola Sesi Aktif' : 'Buka Hari Posyandu'}</span>
            </Link>
            {user.role === 'bidan' && (
              <Link
                to="/meja-5"
                className="min-h-[44px] px-5 py-2.5 rounded-xl border border-primary-200 bg-primary-50/70 text-primary-700 hover:bg-primary-100 font-semibold text-base inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Stethoscope className="w-5 h-5" />
                <span>Layanan Meja 5</span>
              </Link>
            )}
            {user.role === 'admin' && (
              <Link
                to="/pengaturan"
                className="min-h-[44px] px-5 py-2.5 rounded-xl border border-primary-200 bg-primary-50/70 text-primary-700 hover:bg-primary-100 font-semibold text-base inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Settings className="w-5 h-5" />
                <span>Pengaturan</span>
              </Link>
            )}
          </div>
        </SurfaceCard>

        {errorMsg && <AlertBanner tone="danger" message={errorMsg} />}

        {/* 4-Column KPI Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {kpiCards.map((kpi) => (
            <SurfaceCard key={kpi.label} className="p-5 space-y-1.5">
              <p className="text-sm text-slate-600">{kpi.label}</p>
              <p className={`font-display font-bold text-2xl lg:text-3xl tabular-nums ${kpi.tone}`}>
                {loading && !data ? '...' : kpi.value}
              </p>
              <p className="text-xs text-slate-500">{kpi.sub}</p>
            </SurfaceCard>
          ))}
        </section>

        {/* Alur 5 Meja Posyandu */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-xl text-slate-900">
                Alur Pelayanan 5 Meja Posyandu
              </h3>
              <p className="text-base text-slate-600">
                Urutan baku hari kegiatan Posyandu dari pendaftaran hingga pelayanan kesehatan.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
            {FIVE_MEJA_STEPS.map((item) => {
              const Icon = item.icon;
              const isMeja5Restricted = item.step === '05' && user.role === 'kader';
              return (
                <Link
                  key={item.step}
                  to={item.to}
                  className="group bg-white rounded-2xl border border-primary-100 p-5 flex flex-col justify-between gap-4 hover:border-primary-300 hover:shadow-md hover:shadow-primary-900/[0.04] transition-all"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-10 rounded-xl bg-primary-50 text-primary-600 flex items-center justify-center">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="text-xs font-mono font-medium text-slate-500">
                        Meja {item.step}
                      </span>
                    </div>
                    <h4 className="font-display font-bold text-base text-slate-900 group-hover:text-primary-700 transition-colors">
                      {item.title}
                    </h4>
                    <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-sm font-semibold text-primary-600">
                    <span>{isMeja5Restricted ? 'Lihat Saja' : 'Buka Modul'}</span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Peringatan Kesehatan & Pengumuman / Info Posyandu */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <SurfaceCard className="lg:col-span-7 p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-clinical-warning" />
                <h3 className="font-display font-bold text-lg text-slate-900">
                  Peringatan Kesehatan Terbaru
                </h3>
              </div>
              <Link
                to="/peringatan"
                className="text-sm font-semibold text-primary-700 hover:underline inline-flex items-center gap-1"
              >
                <span>Semua Peringatan</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            {loading && !data ? (
              <p className="text-sm text-slate-500 py-4">Memeriksa kondisi kesehatan sasaran...</p>
            ) : !data || data.recentPeringatan.length === 0 ? (
              <div className="rounded-xl bg-clinical-normal-bg border border-clinical-normal-border p-4 flex items-center gap-3 text-sm text-green-900">
                <CheckCircle2 className="w-5 h-5 text-clinical-normal shrink-0" />
                <span>
                  Tidak ada peringatan baru yang belum ditangani saat ini.
                </span>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.recentPeringatan.map((item) => (
                  <div
                    key={item.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-slate-900 text-sm">
                        {item.sasaran_nama || 'Sasaran'} ·{' '}
                        <span className="text-clinical-danger">
                          {TIPE_PERINGATAN_LABELS[item.tipe]}
                        </span>
                      </p>
                      <p className="text-sm text-slate-600">{item.pesan}</p>
                    </div>
                    <Link
                      to={`/kms/${item.sasaran_id}`}
                      className="text-sm font-semibold text-primary-700 hover:underline shrink-0"
                    >
                      Lihat KMS
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </SurfaceCard>

          <div className="lg:col-span-5 space-y-6">
            <SurfaceCard className="p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Megaphone className="w-5 h-5 text-primary-600" />
                  <h3 className="font-display font-bold text-lg text-slate-900">
                    Jadwal & Pengumuman
                  </h3>
                </div>
                <Link
                  to="/pengumuman"
                  className="text-sm font-semibold text-primary-700 hover:underline"
                >
                  Kelola
                </Link>
              </div>

              {!data || data.upcomingPengumuman.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Belum ada pengumuman atau jadwal kegiatan aktif.
                </p>
              ) : (
                <div className="space-y-3">
                  {data.upcomingPengumuman.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-xl border border-primary-100 bg-primary-50/40 p-3.5 space-y-1"
                    >
                      <p className="font-semibold text-slate-900 text-sm">{p.judul}</p>
                      <p className="text-xs text-slate-500">
                        {p.tanggal_kegiatan
                          ? `Tanggal: ${formatTanggalIndonesia(p.tanggal_kegiatan, 'd MMM yyyy')}`
                          : 'Informasi Posyandu'}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>

            <SurfaceCard className="p-6 space-y-4">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-primary-600" />
                <h3 className="font-display font-bold text-lg text-slate-900">
                  Hak Akses & Posyandu
                </h3>
              </div>
              <div className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between gap-4 py-1 border-b border-slate-100">
                  <span className="text-slate-600">Meja 1–4 & Tangani Peringatan</span>
                  <ClinicalStatusText tone="normal" label="Diizinkan" />
                </div>
                <div className="flex items-center justify-between gap-4 py-1 border-b border-slate-100">
                  <span className="text-slate-600">Input Medis Meja 5 & Artikel</span>
                  {user.role === 'kader' ? (
                    <ClinicalStatusText tone="warning" label="Lihat Saja" />
                  ) : (
                    <ClinicalStatusText tone="normal" label="Diizinkan" />
                  )}
                </div>
                <div className="flex items-center justify-between gap-4 py-1">
                  <span className="text-slate-600">Penyimpanan</span>
                  <span className="font-medium text-slate-800">
                    {mode === 'supabase' ? 'Supabase + RLS' : 'Pratinjau Lokal'}
                  </span>
                </div>
              </div>
            </SurfaceCard>
          </div>
        </section>
      </div>
    </StaffLayout>
  );
}
