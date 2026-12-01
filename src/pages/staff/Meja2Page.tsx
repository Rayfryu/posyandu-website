import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  ClipboardList,
  Clock,
  LineChart,
  Pencil,
  Scale,
  Search,
} from 'lucide-react';
import { StaffLayout } from '../../components/layout/StaffLayout';
import { Meja2FormModal } from '../../components/meja2/Meja2FormModal';
import {
  AlertBanner,
  Button,
  ClinicalStatusText,
  SurfaceCard,
} from '../../components/ui/Primitives';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth/context';
import { getToneBBU, getToneBBTB, getToneTBU } from '../../lib/health';
import type {
  HasilGiziRecord,
  Meja2QueueItem,
  PengukuranRecord,
  SesiPosyandu,
} from '../../lib/types';
import { formatTanggalIndonesia } from '../../lib/utils';
import { KATEGORI_LABELS, KATEGORI_SASARAN_VALUES } from '../../lib/validators/sasaran';

interface Meja2Response {
  activeSession: SesiPosyandu | null;
  whoLmsCount: number;
  queue: Meja2QueueItem[];
}

export function Meja2Page() {
  const { user } = useAuth();
  const [data, setData] = useState<Meja2Response | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{
    nama: string;
    pengukuran: PengukuranRecord;
    hasilGizi: HasilGiziRecord | null;
    whoLmsMissing: boolean;
  } | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [statusTab, setStatusTab] = useState<'menunggu' | 'selesai' | 'semua'>('menunggu');
  const [kategoriFilter, setKategoriFilter] = useState<string>('semua');
  const [selectedItem, setSelectedItem] = useState<Meja2QueueItem | null>(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<Meja2Response>('/api/meja-2');
      setData(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat antrean Meja 2.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const activeSession = data?.activeSession ?? null;
  const whoLmsCount = data?.whoLmsCount ?? 0;
  const queue = data?.queue ?? [];

  const counts = useMemo(() => {
    const menunggu = queue.filter((q) => !q.currentMeasurement).length;
    const selesai = queue.filter((q) => Boolean(q.currentMeasurement)).length;
    return { total: queue.length, menunggu, selesai };
  }, [queue]);

  const filteredQueue = useMemo(() => {
    const ql = searchInput.trim().toLowerCase();
    return queue.filter((item) => {
      if (statusTab === 'menunggu' && item.currentMeasurement) return false;
      if (statusTab === 'selesai' && !item.currentMeasurement) return false;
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

  return (
    <StaffLayout pageTitle="Meja 2 · Penimbangan">
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display font-bold text-2xl text-slate-900">
              Meja 2 · Penimbangan & Pengukuran
            </h2>
            <p className="text-base text-slate-600">
              Pilih warga yang sudah mendaftar di Meja 1 untuk mencatat berat, tinggi badan, dan
              menghitung status gizi serta N/T otomatis.
            </p>
          </div>
          {activeSession && (
            <Link
              to="/meja-1"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl border border-primary-200 bg-white text-primary-700 font-semibold text-sm hover:bg-primary-50 transition-colors whitespace-nowrap shrink-0"
            >
              <ClipboardList className="w-4 h-4" />
              <span>Kembali ke Meja 1</span>
            </Link>
          )}
        </div>

        {errorMsg && <AlertBanner tone="danger" message={errorMsg} />}

        {/* Ringkasan Hasil Pengukuran Terakhir yang Baru Disimpan */}
        {lastResult && (
          <SurfaceCard className="p-5 space-y-3 border-clinical-normal-border bg-clinical-normal-bg/40">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-clinical-normal font-bold text-base">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span>Pengukuran {lastResult.nama} berhasil disimpan</span>
              </div>
              <button
                type="button"
                onClick={() => setLastResult(null)}
                className="text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Tutup
              </button>
            </div>

            <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-800 tabular-nums">
              {lastResult.pengukuran.bb_kg !== null && (
                <span>
                  BB: <strong>{lastResult.pengukuran.bb_kg} kg</strong>
                </span>
              )}
              {lastResult.pengukuran.tb_cm !== null && (
                <span>
                  TB/PB: <strong>{lastResult.pengukuran.tb_cm} cm</strong>
                </span>
              )}
              {lastResult.hasilGizi && (
                <>
                  <span>
                    Umur: <strong>{lastResult.hasilGizi.umur_bulan} bln</strong>
                  </span>
                  {lastResult.hasilGizi.status_nt && (
                    <span>
                      Status N/T:{' '}
                      <ClinicalStatusText
                        tone={
                          lastResult.hasilGizi.status_nt === 'N' ||
                          lastResult.hasilGizi.status_nt === 'B'
                            ? 'normal'
                            : lastResult.hasilGizi.status_nt === 'O'
                              ? 'warning'
                              : 'danger'
                        }
                        label={`${lastResult.hasilGizi.status_nt}${
                          lastResult.hasilGizi.kenaikan_bb_gram !== null
                            ? ` (${lastResult.hasilGizi.kenaikan_bb_gram >= 0 ? '+' : ''}${lastResult.hasilGizi.kenaikan_bb_gram} g)`
                            : ''
                        }`}
                      />
                    </span>
                  )}
                </>
              )}
            </div>

            {lastResult.hasilGizi?.flag_2t && (
              <AlertBanner
                tone="danger"
                message="Terdeteksi 2T (Tidak Naik 2 kali berturut-turut). Mohon arahkan untuk konseling gizi di Meja 4 dan pemeriksaan Bidan."
              />
            )}

            {lastResult.hasilGizi?.flag_bgm && (
              <AlertBanner
                tone="danger"
                message="Terdeteksi BGM (z-score BB/U < -3 SD). Segera lakukan tindak lanjut bersama Bidan."
              />
            )}

            {lastResult.hasilGizi && lastResult.whoLmsMissing && (
              <p className="text-sm text-slate-700">
                Data acuan WHO belum diimpor — z-score belum tersedia, namun berat/tinggi dan status
                N/T sudah tersimpan.
              </p>
            )}
          </SurfaceCard>
        )}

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
              message="Penimbangan di Meja 2 hanya dapat dilakukan apabila ada sesi Posyandu yang sedang dibuka."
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
            {/* Peringatan Halus Jika WHO LMS Belum Diimpor */}
            {whoLmsCount === 0 && (
              <AlertBanner
                tone="info"
                title="Data acuan WHO belum diimpor"
                message={
                  user?.role === 'admin'
                    ? 'Pengukuran dan status N/T KBM tetap berjalan normal. Untuk mengaktifkan z-score BB/U, TB/U, dan BB/TB otomatis, impor dataset resmi WHO LMS di menu Pengaturan.'
                    : 'Pengukuran berat/tinggi dan status N/T KBM tetap berjalan normal. Perhitungan z-score WHO otomatis akan aktif setelah Admin mengimpor dataset WHO LMS resmi.'
                }
              />
            )}

            {/* Ringkasan Antrean */}
            <div className="grid grid-cols-3 gap-3">
              <SurfaceCard className="p-4">
                <p className="text-sm text-slate-600">Hadir Meja 1</p>
                <p className="font-display font-bold text-2xl text-slate-900 tabular-nums mt-1">
                  {counts.total}
                </p>
              </SurfaceCard>
              <SurfaceCard className="p-4">
                <p className="text-sm text-slate-600">Menunggu Timbang</p>
                <p className="font-display font-bold text-2xl text-primary-700 tabular-nums mt-1">
                  {counts.menunggu}
                </p>
              </SurfaceCard>
              <SurfaceCard className="p-4">
                <p className="text-sm text-slate-600">Sudah Ditimbang</p>
                <p className="font-display font-bold text-2xl text-clinical-normal tabular-nums mt-1">
                  {counts.selesai}
                </p>
              </SurfaceCard>
            </div>

            {/* Pencarian & Tab Status Antrean */}
            <SurfaceCard className="p-4 lg:p-5 space-y-4">
              <div className="flex flex-col lg:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Cari nama sasaran atau nama ibu..."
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

            {/* Daftar Antrean */}
            {queue.length === 0 ? (
              <SurfaceCard className="p-10 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-primary-50 text-primary-600 flex items-center justify-center mx-auto">
                  <Scale className="w-6 h-6" />
                </div>
                <h3 className="font-display font-bold text-lg text-slate-900">
                  Belum Ada Antrean di Meja 2
                </h3>
                <p className="text-base text-slate-600 max-w-md mx-auto">
                  Silakan catat kehadiran warga di Meja 1 Pendaftaran terlebih dahulu agar namanya
                  otomatis masuk antrean penimbangan.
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
                  const m = item.currentMeasurement;
                  const hg = item.currentHasilGizi;
                  return (
                    <SurfaceCard key={item.kunjungan_id} className="p-5 flex flex-col justify-between gap-4">
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h3 className="font-display font-bold text-lg text-slate-900">
                              {item.sasaran.nama}
                            </h3>
                            <p className="text-sm text-slate-600">
                              {KATEGORI_LABELS[item.sasaran.kategori]} ·{' '}
                              {item.sasaran.jenis_kelamin === 'L' ? 'L' : 'P'}
                              {item.sasaran.kategori === 'balita' ? ` · ${item.umur_bulan} bln` : ''} ·
                              RT {item.sasaran.rt}/RW {item.sasaran.rw}
                              {item.sasaran.nama_ibu ? ` · Ibu: ${item.sasaran.nama_ibu}` : ''}
                            </p>
                          </div>

                          {m ? (
                            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-clinical-normal shrink-0">
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              <span>Ditimbang</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 shrink-0">
                              <Clock className="w-4 h-4 shrink-0" />
                              <span>Menunggu</span>
                            </span>
                          )}
                        </div>

                        {/* Ringkasan Riwayat Sebelumnya atau Hasil Terukur */}
                        {m ? (
                          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2 text-sm">
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-800 tabular-nums">
                              {m.bb_kg !== null && (
                                <span>
                                  BB: <strong>{m.bb_kg} kg</strong>
                                </span>
                              )}
                              {m.tb_cm !== null && (
                                <span>
                                  TB/PB: <strong>{m.tb_cm} cm</strong>
                                </span>
                              )}
                              {m.lila_cm !== null && (
                                <span>
                                  LiLA: <strong>{m.lila_cm} cm</strong>
                                </span>
                              )}
                              {m.tekanan_darah_sistol !== null && m.tekanan_darah_diastol !== null && (
                                <span>
                                  TD:{' '}
                                  <strong>
                                    {m.tekanan_darah_sistol}/{m.tekanan_darah_diastol}
                                  </strong>
                                </span>
                              )}
                              {m.gula_darah !== null && (
                                <span>
                                  GD: <strong>{m.gula_darah} mg/dL</strong>
                                </span>
                              )}
                            </div>

                            {hg && (
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 border-t border-slate-200/80">
                                {hg.status_nt && (
                                  <ClinicalStatusText
                                    tone={
                                      hg.status_nt === 'N' || hg.status_nt === 'B'
                                        ? 'normal'
                                        : hg.status_nt === 'O'
                                          ? 'warning'
                                          : 'danger'
                                    }
                                    label={`Status ${hg.status_nt}${
                                      hg.kenaikan_bb_gram !== null
                                        ? ` (${hg.kenaikan_bb_gram >= 0 ? '+' : ''}${hg.kenaikan_bb_gram} g)`
                                        : ''
                                    }`}
                                  />
                                )}
                                {hg.status_bbu && (
                                  <ClinicalStatusText
                                    tone={getToneBBU(hg.z_bbu)}
                                    label={`BB/U: ${hg.status_bbu} (${hg.z_bbu})`}
                                  />
                                )}
                                {hg.status_tbu && (
                                  <ClinicalStatusText
                                    tone={getToneTBU(hg.z_tbu)}
                                    label={`TB/U: ${hg.status_tbu} (${hg.z_tbu})`}
                                  />
                                )}
                                {hg.status_bbtb && (
                                  <ClinicalStatusText
                                    tone={getToneBBTB(hg.z_bbtb)}
                                    label={`BB/TB: ${hg.status_bbtb} (${hg.z_bbtb})`}
                                  />
                                )}
                                {(hg.flag_2t || hg.flag_bgm) && (
                                  <span className="inline-flex items-center gap-1 text-sm font-bold text-clinical-danger">
                                    <AlertTriangle className="w-4 h-4 shrink-0" />
                                    <span>
                                      {hg.flag_2t && hg.flag_bgm
                                        ? '2T & BGM'
                                        : hg.flag_2t
                                          ? 'Peringatan 2T'
                                          : 'BGM'}
                                    </span>
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        ) : (
                          item.sasaran.kategori === 'balita' && (
                            <p className="text-sm text-slate-600 tabular-nums">
                              {item.previousMeasurement?.bb_kg !== null && item.previousMeasurement
                                ? `BB lalu: ${item.previousMeasurement.bb_kg} kg (${formatTanggalIndonesia(item.previousMeasurement.tanggal, 'd MMM')}) · KBM: +${item.kbm_gram ?? 200} g`
                                : 'Belum pernah ditimbang sebelumnya (Kunjungan Baru)'}
                            </p>
                          )
                        )}
                      </div>

                      <div className="flex flex-wrap justify-end gap-2">
                        {m && item.sasaran.kategori === 'balita' && (
                          <Link
                            to={`/kms/${item.sasaran.id}`}
                            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl border border-primary-200 bg-primary-50/70 text-primary-700 font-semibold text-sm hover:bg-primary-100 transition-colors whitespace-nowrap"
                          >
                            <LineChart className="w-4 h-4" />
                            <span>Lihat KMS</span>
                          </Link>
                        )}
                        <Button
                          type="button"
                          variant={m ? 'outline' : 'primary'}
                          size="lg"
                          className="w-full sm:w-auto"
                          onClick={() => setSelectedItem(item)}
                        >
                          {m ? (
                            <>
                              <Pencil className="w-4 h-4" />
                              <span>Koreksi Pengukuran</span>
                            </>
                          ) : (
                            <>
                              <Scale className="w-5 h-5" />
                              <span>Timbang & Ukur</span>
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
        <Meja2FormModal
          item={selectedItem}
          sesiTanggal={activeSession.tanggal}
          whoLmsCount={whoLmsCount}
          onClose={() => setSelectedItem(null)}
          onSaved={async (res) => {
            setSelectedItem(null);
            setLastResult(res);
            await loadQueue();
          }}
        />
      )}
    </StaffLayout>
  );
}
