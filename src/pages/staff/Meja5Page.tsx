import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarPlus,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  Search,
  Stethoscope,
  Syringe,
} from 'lucide-react';
import { StaffLayout } from '../../components/layout/StaffLayout';
import { Meja5ServiceModal } from '../../components/meja5/Meja5ServiceModal';
import { AlertBanner, Button, SurfaceCard } from '../../components/ui/Primitives';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth/context';
import { evaluasiStatusImunisasi } from '../../lib/health';
import type {
  ImunisasiMasterRecord,
  Meja5QueueItem,
  SesiPosyandu,
} from '../../lib/types';
import { KATEGORI_LABELS, KATEGORI_SASARAN_VALUES } from '../../lib/validators/sasaran';

interface Meja5OverviewResponse {
  activeSession: SesiPosyandu | null;
  imunisasiMaster: ImunisasiMasterRecord[];
  queue: Meja5QueueItem[];
}

export function Meja5Page() {
  const { user } = useAuth();
  const canWrite = user?.role === 'admin' || user?.role === 'bidan';

  const [data, setData] = useState<Meja5OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [statusTab, setStatusTab] = useState<'menunggu' | 'selesai' | 'semua'>('menunggu');
  const [kategoriFilter, setKategoriFilter] = useState<string>('semua');
  const [selectedKunjunganId, setSelectedKunjunganId] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<Meja5OverviewResponse>('/api/meja-5');
      setData(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat antrean Meja 5.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const activeSession = data?.activeSession ?? null;
  const imunisasiMaster = data?.imunisasiMaster ?? [];
  const queue = data?.queue ?? [];

  const counts = useMemo(() => {
    const menunggu = queue.filter((q) => !q.selesai_meja5).length;
    const selesai = queue.filter((q) => q.selesai_meja5).length;
    return { total: queue.length, menunggu, selesai };
  }, [queue]);

  const filteredQueue = useMemo(() => {
    const ql = searchInput.trim().toLowerCase();
    return queue.filter((item) => {
      if (statusTab === 'menunggu' && item.selesai_meja5) return false;
      if (statusTab === 'selesai' && !item.selesai_meja5) return false;
      if (kategoriFilter !== 'semua' && item.sasaran.kategori !== kategoriFilter) return false;
      if (ql) {
        const mNama = item.sasaran.nama.toLowerCase().includes(ql);
        const mIbu = item.sasaran.nama_ibu?.toLowerCase().includes(ql) ?? false;
        const mNik = item.sasaran.nik.includes(ql);
        if (!mNama && !mIbu && !mNik) return false;
      }
      return true;
    });
  }, [queue, statusTab, kategoriFilter, searchInput]);

  const selectedItem = useMemo(
    () => queue.find((q) => q.kunjungan_id === selectedKunjunganId) ?? null,
    [queue, selectedKunjunganId]
  );

  return (
    <StaffLayout pageTitle="Meja 5 · Pelayanan Kesehatan">
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display font-bold text-2xl text-slate-900">
              Meja 5 · Pelayanan Kesehatan & Imunisasi
            </h2>
            <p className="text-base text-slate-600">
              Pencatatan imunisasi balita, vitamin A, obat cacing, serta pemeriksaan ANC, ibu nifas,
              dan pemantauan lansia.
            </p>
          </div>
          <Link
            to="/imunisasi"
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl border border-primary-200 bg-white text-primary-700 font-semibold text-sm hover:bg-primary-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Syringe className="w-4 h-4" />
            <span>Jadwal Imunisasi Balita</span>
          </Link>
        </div>

        {!canWrite && (
          <AlertBanner
            tone="info"
            title="Akses Kader: Mode Baca Saja"
            message="Anda dapat memantau status imunisasi dan pelayanan Meja 5 setiap peserta. Pencatatan atau penghapusan tindakan medis hanya dapat dilakukan oleh Bidan atau Admin."
          />
        )}

        {errorMsg && <AlertBanner tone="danger" message={errorMsg} />}
        {noticeMsg && <AlertBanner tone="normal" message={noticeMsg} />}

        {loading && !data ? (
          <SurfaceCard className="p-6 space-y-3">
            <div className="h-8 w-56 rounded-lg bg-primary-50 animate-pulse" />
            <div className="h-24 rounded-xl bg-primary-50/70 animate-pulse" />
          </SurfaceCard>
        ) : !activeSession ? (
          <SurfaceCard className="p-6 lg:p-8 space-y-5">
            <AlertBanner
              tone="warning"
              title="Belum ada sesi posyandu dibuka"
              message="Pelayanan Meja 5 hanya tersedia apabila sesi Posyandu sudah dibuka."
            />
            <div>
              <Link
                to="/hari-posyandu"
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-xl bg-primary-500 text-white font-semibold text-base hover:bg-primary-600 transition-colors"
              >
                <CalendarPlus className="w-5 h-5" />
                <span>Buka Sesi Posyandu</span>
              </Link>
            </div>
          </SurfaceCard>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-3">
              <SurfaceCard className="p-4">
                <p className="text-sm text-slate-600">Hadir Sesi Ini</p>
                <p className="font-display font-bold text-2xl text-slate-900 tabular-nums mt-1">
                  {counts.total}
                </p>
              </SurfaceCard>
              <SurfaceCard className="p-4">
                <p className="text-sm text-slate-600">Menunggu Meja 5</p>
                <p className="font-display font-bold text-2xl text-primary-700 tabular-nums mt-1">
                  {counts.menunggu}
                </p>
              </SurfaceCard>
              <SurfaceCard className="p-4">
                <p className="text-sm text-slate-600">Selesai Meja 5</p>
                <p className="font-display font-bold text-2xl text-clinical-normal tabular-nums mt-1">
                  {counts.selesai}
                </p>
              </SurfaceCard>
            </div>

            <SurfaceCard className="p-4 lg:p-5 space-y-4">
              <div className="flex flex-col lg:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Cari nama peserta, nama ibu, atau NIK..."
                    className="w-full min-h-[48px] pl-11 pr-4 rounded-xl border border-slate-200 bg-white text-base text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                  />
                </div>

                <div className="flex items-center gap-1.5 p-1 bg-primary-50/70 rounded-xl border border-primary-100">
                  {[
                    { id: 'menunggu', label: `Menunggu (${counts.menunggu})` },
                    { id: 'selesai', label: `Selesai (${counts.selesai})` },
                    { id: 'semua', label: 'Semua' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStatusTab(tab.id as typeof statusTab)}
                      className={`min-h-[40px] px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        statusTab === tab.id
                          ? 'bg-white text-primary-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-50 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setKategoriFilter('semua')}
                  className={`min-h-[38px] px-3.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    kategoriFilter === 'semua'
                      ? 'bg-white text-primary-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Semua Kategori
                </button>
                {KATEGORI_SASARAN_VALUES.map((kat) => (
                  <button
                    key={kat}
                    type="button"
                    onClick={() => setKategoriFilter(kat)}
                    className={`min-h-[38px] px-3.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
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

            {queue.length === 0 ? (
              <SurfaceCard className="p-10 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-primary-50 text-primary-600 flex items-center justify-center mx-auto">
                  <Stethoscope className="w-6 h-6" />
                </div>
                <h3 className="font-display font-bold text-lg text-slate-900">
                  Belum Ada Antrean Meja 5
                </h3>
                <p className="text-base text-slate-600 max-w-md mx-auto">
                  Catat kehadiran warga di Meja 1 Pendaftaran terlebih dahulu agar masuk antrean
                  pelayanan kesehatan.
                </p>
                <div>
                  <Link
                    to="/meja-1"
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl bg-primary-500 text-white font-semibold text-sm hover:bg-primary-600 transition-colors"
                  >
                    <ClipboardList className="w-4 h-4" />
                    <span>Ke Meja 1 Pendaftaran</span>
                  </Link>
                </div>
              </SurfaceCard>
            ) : filteredQueue.length === 0 ? (
              <SurfaceCard className="p-8 text-center">
                <p className="text-base text-slate-600">
                  Tidak ada peserta pada tab ini yang cocok dengan filter Anda.
                </p>
              </SurfaceCard>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {filteredQueue.map((item) => {
                  const isBalita = item.sasaran.kategori === 'balita';
                  const ev = isBalita
                    ? evaluasiStatusImunisasi(
                        item.umur_bulan,
                        imunisasiMaster,
                        item.imunisasiRiwayat
                      )
                    : [];
                  const dueCount = ev.filter((e) => e.status === 'direkomendasikan_sekarang').length;
                  const missedCount = ev.filter((e) => e.status === 'terlewat').length;
                  const peng = item.pengukuran;

                  return (
                    <SurfaceCard
                      key={item.kunjungan_id}
                      className="p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h3 className="font-display font-bold text-lg text-slate-900">
                              {item.sasaran.nama}
                            </h3>
                            <p className="text-sm text-slate-600 tabular-nums">
                              {KATEGORI_LABELS[item.sasaran.kategori]} ·{' '}
                              {item.sasaran.jenis_kelamin === 'L' ? 'L' : 'P'}
                              {isBalita ? ` · ${item.umur_bulan} bln` : ''} · RT {item.sasaran.rt}
                              /RW {item.sasaran.rw}
                            </p>
                          </div>

                          {item.selesai_meja5 ? (
                            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-clinical-normal shrink-0">
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              <span>Selesai</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 shrink-0">
                              <Clock className="w-4 h-4 shrink-0" />
                              <span>Menunggu</span>
                            </span>
                          )}
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5 text-sm tabular-nums">
                          {peng ? (
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-800">
                              {peng.bb_kg !== null && (
                                <span>
                                  BB: <strong>{peng.bb_kg} kg</strong>
                                </span>
                              )}
                              {peng.tb_cm !== null && (
                                <span>
                                  TB/PB: <strong>{peng.tb_cm} cm</strong>
                                </span>
                              )}
                              {peng.tekanan_darah_sistol !== null &&
                                peng.tekanan_darah_diastol !== null && (
                                  <span>
                                    TD:{' '}
                                    <strong>
                                      {peng.tekanan_darah_sistol}/{peng.tekanan_darah_diastol}
                                    </strong>
                                  </span>
                                )}
                              {peng.gula_darah !== null && (
                                <span>
                                  GD: <strong>{peng.gula_darah} mg/dL</strong>
                                </span>
                              )}
                            </div>
                          ) : (
                            <p className="text-slate-500">Belum ditimbang di Meja 2</p>
                          )}

                          {isBalita && (
                            <p className="text-xs text-slate-700 pt-1 border-t border-slate-200/80">
                              Imunisasi: <strong>{item.imunisasiRiwayat.length}</strong> diberikan
                              {dueCount > 0 && (
                                <span className="text-primary-700 font-semibold">
                                  {' '}
                                  · {dueCount} direkomendasikan
                                </span>
                              )}
                              {missedCount > 0 && (
                                <span className="text-clinical-danger font-semibold">
                                  {' '}
                                  · {missedCount} terlewat
                                </span>
                              )}
                            </p>
                          )}

                          {(item.sasaran.kategori === 'ibu_hamil' ||
                            item.sasaran.kategori === 'ibu_nifas') &&
                            item.pemeriksaanIbu && (
                              <p className="text-xs text-slate-700 pt-1 border-t border-slate-200/80">
                                Pemeriksaan {item.pemeriksaanIbu.jenis.toUpperCase()} tercatat ·
                                Tablet Fe: <strong>{item.pemeriksaanIbu.tablet_fe_diberikan}</strong>
                                {item.pemeriksaanIbu.rujukan
                                  ? ` · Dirujuk ke ${item.pemeriksaanIbu.tujuan_rujukan || 'Faskes'}`
                                  : ''}
                              </p>
                            )}
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <Button
                          type="button"
                          variant={item.selesai_meja5 || !canWrite ? 'outline' : 'primary'}
                          size="lg"
                          className="w-full sm:w-auto"
                          onClick={() => setSelectedKunjunganId(item.kunjungan_id)}
                        >
                          {canWrite ? (
                            <>
                              <Stethoscope className="w-4 h-4" />
                              <span>{item.selesai_meja5 ? 'Kelola Layanan' : 'Beri Layanan'}</span>
                            </>
                          ) : (
                            <>
                              <Eye className="w-4 h-4" />
                              <span>Lihat Detail</span>
                            </>
                          )}
                        </Button>
                      </div>
                    </SurfaceCard>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {selectedItem && activeSession && (
        <Meja5ServiceModal
          item={selectedItem}
          sesiTanggal={activeSession.tanggal}
          imunisasiMaster={imunisasiMaster}
          canWrite={canWrite}
          onClose={() => setSelectedKunjunganId(null)}
          onUpdated={async (msg) => {
            if (msg) setNoticeMsg(msg);
            await loadOverview();
          }}
        />
      )}
    </StaffLayout>
  );
}
