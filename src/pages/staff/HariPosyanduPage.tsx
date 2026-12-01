import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock,
  LineChart,
  Lock,
  PlayCircle,
  Search,
  Stethoscope,
  Users,
} from 'lucide-react';
import { StaffLayout } from '../../components/layout/StaffLayout';
import {
  AlertBanner,
  Button,
  FormField,
  Input,
  SurfaceCard,
} from '../../components/ui/Primitives';
import { apiFetch } from '../../lib/api';
import type { KunjunganProgres, SesiPosyandu } from '../../lib/types';
import { formatTanggalIndonesia } from '../../lib/utils';
import { KATEGORI_LABELS } from '../../lib/validators/sasaran';

interface SesiOverviewResponse {
  activeSession: SesiPosyandu | null;
  recentSessions: SesiPosyandu[];
  totalSasaranAktif: number;
  visits: KunjunganProgres[];
}

function getTodayLocalIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatWaktuWib(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

function StageStatus({ done, doneLabel, waitLabel }: { done: boolean; doneLabel: string; waitLabel: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-sm font-medium ${
        done ? 'text-clinical-normal' : 'text-slate-500'
      }`}
    >
      {done ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <Clock className="w-4 h-4 shrink-0" />}
      <span>{done ? doneLabel : waitLabel}</span>
    </span>
  );
}

export function HariPosyanduPage() {
  const [data, setData] = useState<SesiOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const [tanggalInput, setTanggalInput] = useState(getTodayLocalIso);
  const [keteranganInput, setKeteranganInput] = useState('');
  const [opening, setOpening] = useState(false);

  const [confirmClose, setConfirmClose] = useState(false);
  const [closing, setClosing] = useState(false);
  const [visitSearch, setVisitSearch] = useState('');

  const loadSesi = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<SesiOverviewResponse>('/api/sesi');
      setData(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat status sesi Posyandu.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSesi();
  }, [loadSesi]);

  const handleBukaSesi = async (e: React.FormEvent) => {
    e.preventDefault();
    setOpening(true);
    setErrorMsg(null);
    setBannerMsg(null);
    try {
      const res = await apiFetch<{ session: SesiPosyandu }>('/api/sesi/buka', {
        method: 'POST',
        body: JSON.stringify({
          tanggal: tanggalInput,
          keterangan: keteranganInput.trim(),
        }),
      });
      setKeteranganInput('');
      setBannerMsg(
        `Sesi Posyandu tanggal ${formatTanggalIndonesia(res.session.tanggal)} berhasil dibuka. Silakan mulai pendaftaran di Meja 1.`
      );
      await loadSesi();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuka sesi Posyandu.');
    } finally {
      setOpening(false);
    }
  };

  const handleTutupSesi = async () => {
    if (!data?.activeSession) return;
    setClosing(true);
    setErrorMsg(null);
    setBannerMsg(null);
    try {
      await apiFetch<{ session: SesiPosyandu }>(`/api/sesi/${data.activeSession.id}/tutup`, {
        method: 'POST',
      });
      setConfirmClose(false);
      setBannerMsg('Sesi Posyandu telah ditutup. Data kehadiran dan pelayanan tetap tersimpan.');
      await loadSesi();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menutup sesi Posyandu.');
    } finally {
      setClosing(false);
    }
  };

  const activeSession = data?.activeSession ?? null;
  const visits = data?.visits ?? [];
  const totalSasaranAktif = data?.totalSasaranAktif ?? 0;

  const filteredVisits = useMemo(() => {
    const q = visitSearch.trim().toLowerCase();
    if (!q) return visits;
    return visits.filter((v) => {
      const mNama = v.sasaran.nama.toLowerCase().includes(q);
      const mIbu = v.sasaran.nama_ibu?.toLowerCase().includes(q) ?? false;
      const mRt = v.sasaran.rt.toLowerCase().includes(q);
      return mNama || mIbu || mRt;
    });
  }, [visits, visitSearch]);

  const stats = useMemo(() => {
    return {
      hadir: visits.length,
      ditimbang: visits.filter((v) => v.sudah_ditimbang).length,
      konseling: visits.filter((v) => v.sudah_konseling).length,
      selesaiMeja5: visits.filter((v) => v.sudah_meja5).length,
    };
  }, [visits]);

  const recentClosed = useMemo(
    () => (data?.recentSessions ?? []).filter((s) => s.id !== activeSession?.id),
    [data?.recentSessions, activeSession?.id]
  );

  return (
    <StaffLayout pageTitle="Hari Posyandu">
      <div className="space-y-6">
        <div className="space-y-1">
          <h2 className="font-display font-bold text-2xl text-slate-900">
            Kontrol Sesi & Progres 5 Meja Posyandu
          </h2>
          <p className="text-base text-slate-600">
            Buka sesi pelayanan sebelum pendaftaran Meja 1 dimulai, lalu pantau progres setiap sasaran
            dari Meja 1 hingga Meja 5.
          </p>
        </div>

        {errorMsg && <AlertBanner tone="danger" message={errorMsg} />}
        {bannerMsg && <AlertBanner tone="normal" message={bannerMsg} />}

        {loading ? (
          <SurfaceCard className="p-6 space-y-4">
            <div className="h-8 w-64 rounded-lg bg-primary-50 animate-pulse" />
            <div className="h-24 rounded-xl bg-primary-50/70 animate-pulse" />
          </SurfaceCard>
        ) : !activeSession ? (
          <SurfaceCard className="p-6 lg:p-8 space-y-6">
            <AlertBanner
              tone="warning"
              title="Belum ada sesi posyandu dibuka"
              message="Meja 1 hingga Meja 5 hanya bisa menerima pencatatan kunjungan apabila ada 1 sesi Posyandu yang sedang dibuka."
            />

            <form onSubmit={handleBukaSesi} className="space-y-4 pt-2">
              <h3 className="font-display font-bold text-lg text-slate-900">
                Buka Sesi Posyandu Baru
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormField label="Tanggal Pelaksanaan" htmlFor="sesi-tanggal" required>
                  <Input
                    id="sesi-tanggal"
                    type="date"
                    value={tanggalInput}
                    onChange={(e) => setTanggalInput(e.target.value)}
                    required
                  />
                </FormField>
                <FormField
                  label="Catatan / Agenda Sesi (Opsional)"
                  htmlFor="sesi-ket"
                  hint="Misal: Posyandu Rutin, Bulan Vitamin A, atau Sweeping Imunisasi"
                >
                  <Input
                    id="sesi-ket"
                    value={keteranganInput}
                    onChange={(e) => setKeteranganInput(e.target.value)}
                    maxLength={250}
                    placeholder="Posyandu rutin bulan ini"
                  />
                </FormField>
              </div>
              <div className="pt-2">
                <Button type="submit" size="lg" loading={opening}>
                  <PlayCircle className="w-5 h-5" />
                  <span>Buka Sesi Posyandu</span>
                </Button>
              </div>
            </form>
          </SurfaceCard>
        ) : (
          <>
            {/* Status Sesi Aktif */}
            <SurfaceCard className="p-6 lg:p-7 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-clinical-normal font-semibold text-sm">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Sesi Posyandu Sedang Dibuka</span>
                  </div>
                  <h3 className="font-display font-bold text-2xl text-slate-900">
                    {formatTanggalIndonesia(activeSession.tanggal, 'EEEE, d MMMM yyyy')}
                  </h3>
                  <p className="text-base text-slate-700 font-medium tabular-nums">
                    Hadir hari ini: <strong className="text-primary-700">{stats.hadir}</strong> dari{' '}
                    <strong>{totalSasaranAktif}</strong> sasaran aktif
                    {activeSession.keterangan ? ` · ${activeSession.keterangan}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    to="/meja-1"
                    className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 rounded-xl bg-primary-500 text-white font-semibold text-base hover:bg-primary-600 transition-colors whitespace-nowrap"
                  >
                    <ClipboardList className="w-5 h-5" />
                    <span>Buka Meja 1 (Pendaftaran)</span>
                  </Link>
                  {!confirmClose && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setConfirmClose(true)}
                    >
                      <Lock className="w-4 h-4" />
                      <span>Tutup Sesi</span>
                    </Button>
                  )}
                </div>
              </div>

              {confirmClose && (
                <div className="rounded-xl border border-clinical-danger-border bg-clinical-danger-bg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <p className="text-sm font-medium text-red-950">
                    Yakin ingin menutup sesi hari ini? Setelah ditutup, Meja 1–5 tidak menerima input
                    tambahan untuk sesi ini.
                  </p>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setConfirmClose(false)}
                      disabled={closing}
                    >
                      Batal
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      loading={closing}
                      onClick={handleTutupSesi}
                    >
                      Ya, Tutup Sesi
                    </Button>
                  </div>
                </div>
              )}

              {/* Pintasan Meja Pelayanan */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-primary-100">
                <Link
                  to="/meja-1"
                  className="p-3.5 rounded-xl border border-primary-100 bg-primary-50/50 hover:bg-primary-50 transition-colors flex items-center gap-3"
                >
                  <ClipboardList className="w-5 h-5 text-primary-600 shrink-0" />
                  <div>
                    <p className="font-semibold text-sm text-slate-900">Meja 1</p>
                    <p className="text-xs text-slate-600">Pendaftaran</p>
                  </div>
                </Link>
                <Link
                  to="/meja-2"
                  className="p-3.5 rounded-xl border border-slate-200 hover:border-primary-200 hover:bg-primary-50/30 transition-colors flex items-center gap-3"
                >
                  <Activity className="w-5 h-5 text-primary-600 shrink-0" />
                  <div>
                    <p className="font-semibold text-sm text-slate-900">Meja 2</p>
                    <p className="text-xs text-slate-600">Penimbangan</p>
                  </div>
                </Link>
                <Link
                  to="/meja-3"
                  className="p-3.5 rounded-xl border border-slate-200 hover:border-primary-200 hover:bg-primary-50/30 transition-colors flex items-center gap-3"
                >
                  <LineChart className="w-5 h-5 text-primary-600 shrink-0" />
                  <div>
                    <p className="font-semibold text-sm text-slate-900">Meja 3</p>
                    <p className="text-xs text-slate-600">KMS Digital</p>
                  </div>
                </Link>
                <Link
                  to="/meja-4"
                  className="p-3.5 rounded-xl border border-slate-200 hover:border-primary-200 hover:bg-primary-50/30 transition-colors flex items-center gap-3"
                >
                  <Users className="w-5 h-5 text-primary-600 shrink-0" />
                  <div>
                    <p className="font-semibold text-sm text-slate-900">Meja 4</p>
                    <p className="text-xs text-slate-600">Penyuluhan</p>
                  </div>
                </Link>
                <Link
                  to="/meja-5"
                  className="p-3.5 rounded-xl border border-slate-200 hover:border-primary-200 hover:bg-primary-50/30 transition-colors flex items-center gap-3"
                >
                  <Stethoscope className="w-5 h-5 text-primary-600 shrink-0" />
                  <div>
                    <p className="font-semibold text-sm text-slate-900">Meja 5</p>
                    <p className="text-xs text-slate-600">Layanan Bidan</p>
                  </div>
                </Link>
              </div>
            </SurfaceCard>

            {/* Ringkasan Angka Progres Hari Ini */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                { label: 'Hadir (Meja 1)', value: stats.hadir },
                { label: 'Ditimbang (Meja 2)', value: stats.ditimbang },
                { label: 'Konseling (Meja 4)', value: stats.konseling },
                { label: 'Selesai Meja 5', value: stats.selesaiMeja5 },
              ].map((item) => (
                <SurfaceCard key={item.label} className="p-4">
                  <p className="text-sm text-slate-600">{item.label}</p>
                  <p className="font-display font-bold text-2xl text-slate-900 tabular-nums mt-1">
                    {item.value}
                  </p>
                </SurfaceCard>
              ))}
            </div>

            {/* Daftar Progres 5 Meja */}
            <SurfaceCard className="p-5 lg:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <h3 className="font-display font-bold text-lg text-slate-900">
                  Pantauan Progres 5 Meja Hari Ini
                </h3>
                {visits.length > 0 && (
                  <div className="relative sm:w-72">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={visitSearch}
                      onChange={(e) => setVisitSearch(e.target.value)}
                      placeholder="Cari nama hadir..."
                      className="w-full min-h-[44px] pl-10 pr-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                    />
                  </div>
                )}
              </div>

              {visits.length === 0 ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-base font-medium text-slate-800">
                    Belum ada sasaran yang dicatat hadir pada sesi ini.
                  </p>
                  <p className="text-sm text-slate-600">
                    Mulai catat kehadiran warga melalui halaman Meja 1 Pendaftaran.
                  </p>
                  <div className="pt-1">
                    <Link
                      to="/meja-1"
                      className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl bg-primary-500 text-white font-semibold text-sm hover:bg-primary-600 transition-colors"
                    >
                      <ClipboardList className="w-4 h-4" />
                      <span>Ke Meja 1 Pendaftaran</span>
                    </Link>
                  </div>
                </div>
              ) : filteredVisits.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-600">
                  Tidak ada peserta hadir yang cocok dengan pencarian "{visitSearch}".
                </p>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden lg:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-primary-100 text-sm font-semibold text-slate-700">
                          <th className="py-3 pr-4">Sasaran & Waktu</th>
                          <th className="py-3 px-3">Meja 1</th>
                          <th className="py-3 px-3">Meja 2</th>
                          <th className="py-3 px-3">Meja 3 (KMS)</th>
                          <th className="py-3 px-3">Meja 4</th>
                          <th className="py-3 pl-3">Meja 5</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredVisits.map((v) => (
                          <tr key={v.id} className="hover:bg-primary-50/20">
                            <td className="py-3.5 pr-4">
                              <p className="font-semibold text-slate-900">{v.sasaran.nama}</p>
                              <p className="text-sm text-slate-600">
                                {KATEGORI_LABELS[v.sasaran.kategori]} · RT {v.sasaran.rt}/RW{' '}
                                {v.sasaran.rw}
                                {v.sasaran.nama_ibu ? ` · Ibu: ${v.sasaran.nama_ibu}` : ''} · Hadir{' '}
                                <span className="tabular-nums">{formatWaktuWib(v.waktu_hadir)}</span>
                              </p>
                            </td>
                            <td className="py-3.5 px-3">
                              <StageStatus done={true} doneLabel="Terdaftar" waitLabel="Belum" />
                            </td>
                            <td className="py-3.5 px-3">
                              <StageStatus
                                done={v.sudah_ditimbang}
                                doneLabel="Ditimbang"
                                waitLabel="Menunggu"
                              />
                            </td>
                            <td className="py-3.5 px-3">
                              <div className="flex items-center gap-2">
                                <StageStatus
                                  done={v.sudah_dicatat_kms}
                                  doneLabel="Dicatat"
                                  waitLabel="Belum"
                                />
                                {v.sasaran.kategori === 'balita' && (
                                  <Link
                                    to={`/kms/${v.sasaran.id}`}
                                    className="text-xs font-semibold text-primary-700 hover:underline whitespace-nowrap"
                                  >
                                    Buka KMS
                                  </Link>
                                )}
                              </div>
                            </td>
                            <td className="py-3.5 px-3">
                              <StageStatus
                                done={v.sudah_konseling}
                                doneLabel="Penyuluhan"
                                waitLabel="Belum"
                              />
                            </td>
                            <td className="py-3.5 pl-3">
                              <StageStatus
                                done={v.sudah_meja5}
                                doneLabel="Dilayani"
                                waitLabel="Belum"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Card List */}
                  <div className="lg:hidden space-y-3">
                    {filteredVisits.map((v) => (
                      <div
                        key={v.id}
                        className="rounded-xl border border-slate-200 p-4 space-y-3 bg-white"
                      >
                        <div>
                          <p className="font-semibold text-base text-slate-900">{v.sasaran.nama}</p>
                          <p className="text-sm text-slate-600">
                            {KATEGORI_LABELS[v.sasaran.kategori]} · RT {v.sasaran.rt}/RW{' '}
                            {v.sasaran.rw} · Hadir{' '}
                            <span className="tabular-nums">{formatWaktuWib(v.waktu_hadir)}</span>
                          </p>
                        </div>
                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-sm">
                          <div>
                            <p className="text-xs text-slate-500">Meja 1</p>
                            <StageStatus done={true} doneLabel="Terdaftar" waitLabel="Belum" />
                          </div>
                          <div>
                            <p className="text-xs text-slate-500">Meja 2</p>
                            <StageStatus
                              done={v.sudah_ditimbang}
                              doneLabel="Ditimbang"
                              waitLabel="Menunggu"
                            />
                          </div>
                          <div>
                            <p className="text-xs text-slate-500">Meja 3 (KMS)</p>
                            <StageStatus
                              done={v.sudah_dicatat_kms}
                              doneLabel="Dicatat"
                              waitLabel="Belum"
                            />
                          </div>
                          <div>
                            <p className="text-xs text-slate-500">Meja 4</p>
                            <StageStatus
                              done={v.sudah_konseling}
                              doneLabel="Penyuluhan"
                              waitLabel="Belum"
                            />
                          </div>
                          <div className="col-span-2">
                            <p className="text-xs text-slate-500">Meja 5</p>
                            <StageStatus
                              done={v.sudah_meja5}
                              doneLabel="Dilayani"
                              waitLabel="Belum"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </SurfaceCard>
          </>
        )}

        {/* Riwayat Sesi Terakhir */}
        {recentClosed.length > 0 && (
          <SurfaceCard className="p-5 lg:p-6 space-y-3">
            <h3 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
              <CalendarDays className="w-5 h-5 text-primary-600" />
              <span>Riwayat Sesi Sebelumnya</span>
            </h3>
            <div className="divide-y divide-slate-100">
              {recentClosed.map((s) => (
                <div
                  key={s.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {formatTanggalIndonesia(s.tanggal, 'EEEE, d MMMM yyyy')}
                    </p>
                    {s.keterangan && <p className="text-sm text-slate-600">{s.keterangan}</p>}
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600">
                    <Lock className="w-4 h-4" />
                    <span>Ditutup</span>
                  </span>
                </div>
              ))}
            </div>
          </SurfaceCard>
        )}
      </div>
    </StaffLayout>
  );
}
