import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarPlus,
  CheckCircle2,
  Search,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { StaffLayout } from '../../components/layout/StaffLayout';
import { ParentPinModal } from '../../components/sasaran/ParentPinModal';
import { SasaranFormModal } from '../../components/sasaran/SasaranFormModal';
import { AlertBanner, Button, SurfaceCard } from '../../components/ui/Primitives';
import { apiFetch } from '../../lib/api';
import type {
  KunjunganProgres,
  ParentAccountResult,
  SasaranRecord,
  SesiPosyandu,
} from '../../lib/types';
import { formatTanggalIndonesia } from '../../lib/utils';
import { maskNik } from '../../lib/validators/auth';
import { KATEGORI_LABELS, KATEGORI_SASARAN_VALUES } from '../../lib/validators/sasaran';

interface SesiOverviewResponse {
  activeSession: SesiPosyandu | null;
  totalSasaranAktif: number;
  visits: KunjunganProgres[];
}

interface SasaranListResponse {
  items: SasaranRecord[];
}

function formatWaktuWib(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

export function Meja1Page() {
  const [sesiData, setSesiData] = useState<SesiOverviewResponse | null>(null);
  const [sasaranList, setSasaranList] = useState<SasaranRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [kategoriFilter, setKategoriFilter] = useState<string>('semua');

  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [cancelingId, setCancelingId] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [pinResult, setPinResult] = useState<ParentAccountResult | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchInput), 220);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({
        status: 'aktif',
        q: debouncedQuery,
        kategori: kategoriFilter,
      });
      const [sesiRes, sasaranRes] = await Promise.all([
        apiFetch<SesiOverviewResponse>('/api/sesi'),
        apiFetch<SasaranListResponse>(`/api/sasaran?${params.toString()}`),
      ]);
      setSesiData(sesiRes);
      setSasaranList(sasaranRes.items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat data pendaftaran Meja 1.');
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, kategoriFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeSession = sesiData?.activeSession ?? null;
  const visits = sesiData?.visits ?? [];

  const attendedBySasaranId = useMemo(() => {
    const map = new Map<string, KunjunganProgres>();
    for (const v of visits) {
      map.set(v.sasaran_id, v);
    }
    return map;
  }, [visits]);

  const handleMarkHadir = async (sasaran: SasaranRecord) => {
    if (!activeSession) return;
    setSubmittingId(sasaran.id);
    setErrorMsg(null);
    setBannerMsg(null);
    try {
      await apiFetch('/api/kunjungan', {
        method: 'POST',
        body: JSON.stringify({
          sesi_id: activeSession.id,
          sasaran_id: sasaran.id,
        }),
      });
      setBannerMsg(`${sasaran.nama} tercatat hadir di Meja 1. Lanjutkan ke Meja 2 Penimbangan.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mencatat kehadiran.');
    } finally {
      setSubmittingId(null);
    }
  };

  const handleBatalHadir = async (visit: KunjunganProgres) => {
    setCancelingId(visit.id);
    setErrorMsg(null);
    setBannerMsg(null);
    try {
      await apiFetch(`/api/kunjungan/${visit.id}`, {
        method: 'DELETE',
      });
      setBannerMsg(`Kehadiran ${visit.sasaran.nama} berhasil dibatalkan.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membatalkan kehadiran.');
    } finally {
      setCancelingId(null);
    }
  };

  return (
    <StaffLayout pageTitle="Meja 1 · Pendaftaran">
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display font-bold text-2xl text-slate-900">
              Meja 1 · Pendaftaran Kehadiran
            </h2>
            <p className="text-base text-slate-600">
              Cari nama warga lalu ketuk tombol Hadir, atau daftarkan sasaran baru jika belum ada di
              buku induk.
            </p>
          </div>
          {activeSession && (
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Button type="button" onClick={() => setFormOpen(true)}>
                <UserPlus className="w-4 h-4" />
                <span>Daftarkan Baru</span>
              </Button>
            </div>
          )}
        </div>

        {errorMsg && <AlertBanner tone="danger" message={errorMsg} />}
        {bannerMsg && <AlertBanner tone="normal" message={bannerMsg} />}

        {loading && !sesiData ? (
          <SurfaceCard className="p-6 space-y-3">
            <div className="h-8 w-56 rounded-lg bg-primary-50 animate-pulse" />
            <div className="h-24 rounded-xl bg-primary-50/70 animate-pulse" />
          </SurfaceCard>
        ) : !activeSession ? (
          <SurfaceCard className="p-6 lg:p-8 space-y-5">
            <AlertBanner
              tone="warning"
              title="Belum ada sesi posyandu dibuka"
              message="Pendaftaran kehadiran di Meja 1 belum dapat dilakukan sebelum kader membuka sesi Posyandu hari ini."
            />
            <div>
              <Link
                to="/hari-posyandu"
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-xl bg-primary-500 text-white font-semibold text-base hover:bg-primary-600 transition-colors"
              >
                <CalendarPlus className="w-5 h-5" />
                <span>Buka Sesi Posyandu Sekarang</span>
              </Link>
            </div>
          </SurfaceCard>
        ) : (
          <>
            {/* Ringkasan Sesi & Counter Hadir */}
            <SurfaceCard className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-primary-50/40">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-primary-700">
                  Sesi Aktif: {formatTanggalIndonesia(activeSession.tanggal, 'EEEE, d MMMM yyyy')}
                </p>
                <p className="font-display font-bold text-xl text-slate-900 tabular-nums">
                  Hadir hari ini: <span className="text-primary-700">{visits.length}</span> dari{' '}
                  {sesiData?.totalSasaranAktif ?? 0} sasaran aktif
                </p>
              </div>
              <Link
                to="/hari-posyandu"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl border border-primary-200 bg-white text-primary-700 font-semibold text-sm hover:bg-primary-50 transition-colors whitespace-nowrap"
              >
                <span>Lihat Progres 5 Meja</span>
              </Link>
            </SurfaceCard>

            {/* Pencarian Cepat & Filter Kategori */}
            <SurfaceCard className="p-4 lg:p-5 space-y-4">
              <div className="relative">
                <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Ketik nama anak/warga, nama ibu, atau NIK..."
                  className="w-full min-h-[52px] pl-11 pr-4 rounded-xl border border-slate-200 bg-white text-base text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5 p-1 bg-primary-50/70 rounded-xl border border-primary-100">
                <button
                  type="button"
                  onClick={() => setKategoriFilter('semua')}
                  className={`min-h-[40px] px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    kategoriFilter === 'semua'
                      ? 'bg-white text-primary-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Semua
                </button>
                {KATEGORI_SASARAN_VALUES.map((kat) => (
                  <button
                    key={kat}
                    type="button"
                    onClick={() => setKategoriFilter(kat)}
                    className={`min-h-[40px] px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      kategoriFilter === kat
                        ? 'bg-white text-primary-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {KATEGORI_LABELS[kat]}
                  </button>
                ))}
              </div>
            </SurfaceCard>

            {/* Daftar Pencarian Sasaran */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-lg text-slate-900">
                  Daftar Sasaran Aktif ({sasaranList.length})
                </h3>
              </div>

              {sasaranList.length === 0 ? (
                <SurfaceCard className="p-8 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-primary-50 text-primary-600 flex items-center justify-center mx-auto">
                    <Users className="w-6 h-6" />
                  </div>
                  <p className="font-semibold text-base text-slate-900">
                    Sasaran tidak ditemukan
                  </p>
                  <p className="text-sm text-slate-600">
                    Jika warga belum terdaftar di Posyandu ini, silakan tekan tombol Daftarkan Baru.
                  </p>
                  <div className="pt-1">
                    <Button type="button" onClick={() => setFormOpen(true)}>
                      <UserPlus className="w-4 h-4" />
                      <span>Daftarkan Baru</span>
                    </Button>
                  </div>
                </SurfaceCard>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {sasaranList.map((s) => {
                    const existingVisit = attendedBySasaranId.get(s.id);
                    return (
                      <SurfaceCard
                        key={s.id}
                        className="p-4 flex items-center justify-between gap-4"
                      >
                        <div className="min-w-0 space-y-1">
                          <p className="font-display font-bold text-base text-slate-900 truncate">
                            {s.nama}
                          </p>
                          <p className="text-sm text-slate-600">
                            {KATEGORI_LABELS[s.kategori]} · {s.jenis_kelamin === 'L' ? 'Laki-laki' : 'Perempuan'} · RT{' '}
                            {s.rt}/RW {s.rw}
                          </p>
                          <p className="text-xs text-slate-500 font-mono tabular-nums">
                            NIK {maskNik(s.nik)}
                            {s.balita_detail?.nama_ibu
                              ? ` · Ibu: ${s.balita_detail.nama_ibu}`
                              : ''}
                          </p>
                        </div>

                        <div className="shrink-0">
                          {existingVisit ? (
                            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-clinical-normal whitespace-nowrap">
                              <CheckCircle2 className="w-5 h-5 shrink-0" />
                              <span>Sudah Hadir</span>
                            </span>
                          ) : (
                            <Button
                              type="button"
                              size="lg"
                              loading={submittingId === s.id}
                              onClick={() => handleMarkHadir(s)}
                            >
                              <UserCheck className="w-5 h-5" />
                              <span>Hadir</span>
                            </Button>
                          )}
                        </div>
                      </SurfaceCard>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Daftar Sudah Hadir Hari Ini */}
            <SurfaceCard className="p-5 lg:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-lg text-slate-900">
                  Sudah Hadir Hari Ini ({visits.length})
                </h3>
              </div>

              {visits.length === 0 ? (
                <p className="text-sm text-slate-600 py-2">
                  Belum ada warga yang ditandai hadir pada sesi ini.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {visits.map((v) => (
                    <div
                      key={v.id}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div className="space-y-0.5">
                        <p className="font-semibold text-base text-slate-900">{v.sasaran.nama}</p>
                        <p className="text-sm text-slate-600">
                          {KATEGORI_LABELS[v.sasaran.kategori]} · RT {v.sasaran.rt}/RW {v.sasaran.rw}
                          {v.sasaran.nama_ibu ? ` · Ibu: ${v.sasaran.nama_ibu}` : ''} · Jam hadir{' '}
                          <span className="tabular-nums">{formatWaktuWib(v.waktu_hadir)}</span>
                        </p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {v.sudah_ditimbang ? (
                          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-clinical-normal">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>Sudah ditimbang di Meja 2</span>
                          </span>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            loading={cancelingId === v.id}
                            onClick={() => handleBatalHadir(v)}
                          >
                            <XCircle className="w-4 h-4 text-clinical-danger" />
                            <span>Batalkan</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>
          </>
        )}
      </div>

      {formOpen && (
        <SasaranFormModal
          editing={null}
          onClose={() => setFormOpen(false)}
          onSaved={async ({ item, parentAccount }) => {
            setFormOpen(false);
            if (parentAccount) {
              setPinResult(parentAccount);
            }
            if (activeSession && item.status_aktif) {
              try {
                await apiFetch('/api/kunjungan', {
                  method: 'POST',
                  body: JSON.stringify({
                    sesi_id: activeSession.id,
                    sasaran_id: item.id,
                  }),
                });
                setBannerMsg(
                  `${item.nama} berhasil didaftarkan dan langsung tercatat hadir di Meja 1.`
                );
              } catch {
                setBannerMsg(
                  `${item.nama} berhasil disimpan. Silakan ketuk tombol Hadir pada daftar di bawah.`
                );
              }
            } else {
              setBannerMsg(`${item.nama} berhasil disimpan ke Buku Induk Sasaran.`);
            }
            await loadData();
          }}
        />
      )}

      {pinResult && (
        <ParentPinModal result={pinResult} onClose={() => setPinResult(null)} />
      )}
    </StaffLayout>
  );
}
