import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Baby,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Megaphone,
  Search,
  ShieldCheck,
  Syringe,
  TrendingUp,
  X,
} from 'lucide-react';
import { ParentLayout } from '../../components/layout/ParentLayout';
import {
  AlertBanner,
  ClinicalStatusText,
  Input,
  SurfaceCard,
} from '../../components/ui/Primitives';
import { SimpleMarkdown } from '../../components/ui/SimpleMarkdown';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth/context';
import { formatUmurLengkap, getToneBBU, getToneTBU } from '../../lib/health';
import type {
  ArtikelRecord,
  JenisPengumuman,
  JenisVitamin,
  KategoriArtikel,
  PortalChildSummary,
  PortalSummaryResponse,
} from '../../lib/types';
import { formatTanggalIndonesia } from '../../lib/utils';
import {
  JENIS_PENGUMUMAN_LABELS,
  KATEGORI_ARTIKEL_LABELS,
} from '../../lib/validators/fase7';

const VITAMIN_LABELS: Record<JenisVitamin, string> = {
  vit_a_biru: 'Vitamin A Biru (100.000 IU)',
  vit_a_merah: 'Vitamin A Merah (200.000 IU)',
  obat_cacing: 'Obat Cacing',
  tablet_fe: 'Tablet Tambah Darah (Fe)',
  vit_a_nifas: 'Vitamin A Ibu Nifas',
};

export function ParentHomePage({
  section = 'beranda',
}: {
  section?: 'beranda' | 'jadwal' | 'artikel';
}) {
  const { user, settings } = useAuth();
  const [data, setData] = useState<PortalSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedChildId, setSelectedChildId] = useState<string>('');
  const [jadwalFilter, setJadwalFilter] = useState<'semua' | JenisPengumuman>('semua');
  const [artikelFilter, setArtikelFilter] = useState<'semua' | KategoriArtikel>('semua');
  const [artikelQuery, setArtikelQuery] = useState('');
  const [readingArtikel, setReadingArtikel] = useState<ArtikelRecord | null>(null);

  const loadPortal = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<PortalSummaryResponse>('/api/portal/summary');
      setData(res);
      if (res.children.length > 0) {
        setSelectedChildId((prev) =>
          prev && res.children.some((c) => c.id === prev) ? prev : res.children[0].id
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat data portal orang tua.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPortal();
  }, [loadPortal]);

  const activeChild: PortalChildSummary | null = useMemo(() => {
    if (!data || data.children.length === 0) return null;
    return data.children.find((c) => c.id === selectedChildId) ?? data.children[0];
  }, [data, selectedChildId]);

  const filteredPengumuman = useMemo(() => {
    const list = data?.pengumuman ?? [];
    return list.filter((p) => jadwalFilter === 'semua' || p.jenis === jadwalFilter);
  }, [data, jadwalFilter]);

  const filteredArtikel = useMemo(() => {
    const q = artikelQuery.trim().toLowerCase();
    return (data?.artikel ?? []).filter((a) => {
      if (artikelFilter !== 'semua' && a.kategori !== artikelFilter) return false;
      if (q && !`${a.judul} ${a.isi}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data, artikelFilter, artikelQuery]);

  if (!user) return null;

  const titles = {
    beranda: 'Ringkasan Kesehatan Anak',
    jadwal: 'Jadwal Kegiatan & Pengumuman Posyandu',
    artikel: 'Artikel Penyuluhan Ibu & Anak',
  };

  return (
    <ParentLayout>
      <div className="space-y-6">
        <div className="space-y-1">
          <h1 className="font-display font-bold text-2xl lg:text-3xl text-slate-900">
            {titles[section]}
          </h1>
          <p className="text-base text-slate-600">
            Portal baca-saja untuk memantau tumbuh kembang, imunisasi, dan jadwal layanan di{' '}
            {settings?.nama_posyandu || 'Posyandu Melati 01'}.
          </p>
        </div>

        {errorMsg && <AlertBanner tone="danger" message={errorMsg} />}

        {data?.activeSession && (
          <AlertBanner
            tone="normal"
            title={`Posyandu Sedang Dibuka Hari Ini (${formatTanggalIndonesia(data.activeSession.tanggal, 'd MMMM yyyy')})`}
            message={
              data.activeSession.keterangan ||
              'Silakan datang membawa Buku KIA / Kartu Anak untuk penimbangan dan layanan kesehatan.'
            }
          />
        )}

        {loading && !data ? (
          <SurfaceCard className="p-8 text-center text-slate-500">
            Memuat data tumbuh kembang anak Anda...
          </SurfaceCard>
        ) : section === 'beranda' ? (
          <>
            {!data || data.children.length === 0 ? (
              <SurfaceCard className="p-8 text-center space-y-3">
                <Baby className="w-10 h-10 text-primary-500 mx-auto" />
                <h2 className="font-display font-bold text-lg text-slate-900">
                  Belum Ada Data Anak Tertaut
                </h2>
                <p className="text-sm text-slate-600 max-w-md mx-auto">
                  Nomor HP Anda ({user.no_hp || '-'}) belum ditautkan dengan data balita. Silakan hubungi Kader Posyandu untuk menautkan data anak Anda.
                </p>
              </SurfaceCard>
            ) : (
              activeChild && (
                <div className="space-y-6">
                  {/* Pemilih Anak jika lebih dari 1 */}
                  {data.children.length > 1 && (
                    <div className="flex flex-wrap items-center gap-2">
                      {data.children.map((child) => (
                        <button
                          key={child.id}
                          type="button"
                          onClick={() => setSelectedChildId(child.id)}
                          className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                            child.id === activeChild.id
                              ? 'bg-primary-500 text-white'
                              : 'bg-white border border-primary-200 text-slate-700 hover:bg-primary-50'
                          }`}
                        >
                          {child.nama}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Kartu Identitas Anak & Tautan KMS */}
                  <SurfaceCard className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-primary-100 text-primary-700 flex items-center justify-center shrink-0">
                        <Baby className="w-6 h-6" />
                      </div>
                      <div className="space-y-1">
                        <h2 className="font-display font-bold text-2xl text-slate-900">
                          {activeChild.nama}
                        </h2>
                        <p className="text-base text-slate-700">
                          {activeChild.jenis_kelamin === 'L' ? 'Laki-laki' : 'Perempuan'} · Umur{' '}
                          <strong>{formatUmurLengkap(activeChild.tgl_lahir)}</strong>
                        </p>
                        <p className="text-sm text-slate-500 font-mono tabular-nums">
                          NIK {activeChild.nik_masked} · RT {activeChild.rt}/RW {activeChild.rw}
                          {activeChild.nama_ibu ? ` · Ibu: ${activeChild.nama_ibu}` : ''}
                        </p>
                      </div>
                    </div>

                    <Link
                      to={`/kms/${activeChild.id}`}
                      className="min-h-[44px] px-5 py-2.5 rounded-xl bg-primary-500 text-white hover:bg-primary-600 font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors shrink-0"
                    >
                      <TrendingUp className="w-4 h-4" />
                      <span>Lihat Grafik KMS & Cetak PDF</span>
                    </Link>
                  </SurfaceCard>

                  {/* Peringatan Klinis bila 2T / BGM */}
                  {activeChild.latestMeasurement?.flag_2t && (
                    <AlertBanner
                      tone="warning"
                      title="Perhatian: Berat Badan 2x Tidak Naik (2T)"
                      message="Pada dua penimbangan terakhir, kenaikan berat badan anak belum memenuhi target minimal. Silakan konsultasikan menu MPASI atau PMT dengan Kader/Bidan pada kunjungan Posyandu berikutnya."
                    />
                  )}
                  {activeChild.latestMeasurement?.flag_bgm && (
                    <AlertBanner
                      tone="danger"
                      title="Perhatian: Berat Badan di Bawah Garis Merah (BGM)"
                      message="Berat badan anak berada di bawah garis merah standar KMS. Mohon segera periksakan ke Bidan Desa atau Puskesmas untuk pendampingan gizi."
                    />
                  )}

                  {/* 4-Card Status Terakhir */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <SurfaceCard className="p-5 space-y-1.5">
                      <p className="text-sm text-slate-500">Penimbangan Terakhir</p>
                      {activeChild.latestMeasurement ? (
                        <>
                          <p className="font-display font-bold text-2xl text-slate-900 tabular-nums">
                            {activeChild.latestMeasurement.bb_kg ?? '-'} kg
                          </p>
                          <p className="text-xs text-slate-600 tabular-nums">
                            TB/PB: {activeChild.latestMeasurement.tb_cm ?? '-'} cm ·{' '}
                            {formatTanggalIndonesia(activeChild.latestMeasurement.tanggal, 'd MMM yyyy')}
                          </p>
                        </>
                      ) : (
                        <p className="text-sm text-slate-500 pt-1">Belum ada penimbangan</p>
                      )}
                    </SurfaceCard>

                    <SurfaceCard className="p-5 space-y-1.5">
                      <p className="text-sm text-slate-500">Kenaikan BB (N/T)</p>
                      {activeChild.latestMeasurement?.status_nt ? (
                        <>
                          <ClinicalStatusText
                            tone={
                              activeChild.latestMeasurement.status_nt === 'N' ||
                              activeChild.latestMeasurement.status_nt === 'B'
                                ? 'normal'
                                : activeChild.latestMeasurement.status_nt === 'O'
                                  ? 'warning'
                                  : 'danger'
                            }
                            label={`Status ${activeChild.latestMeasurement.status_nt}${
                              activeChild.latestMeasurement.kenaikan_bb_gram !== null
                                ? ` (${activeChild.latestMeasurement.kenaikan_bb_gram >= 0 ? '+' : ''}${activeChild.latestMeasurement.kenaikan_bb_gram} g)`
                                : ''
                            }`}
                          />
                          <p className="text-xs text-slate-500">
                            {activeChild.latestMeasurement.status_nt === 'N'
                              ? 'Berat badan naik sesuai standar'
                              : activeChild.latestMeasurement.status_nt === 'T'
                                ? 'Perlu perhatian asupan gizi'
                                : 'Catatan kunjungan terakhir'}
                          </p>
                        </>
                      ) : (
                        <p className="text-sm text-slate-500 pt-1">Belum tersedia</p>
                      )}
                    </SurfaceCard>

                    <SurfaceCard className="p-5 space-y-1.5">
                      <p className="text-sm text-slate-500">Status Gizi WHO</p>
                      {activeChild.latestMeasurement?.status_bbu ? (
                        <div className="space-y-1">
                          <ClinicalStatusText
                            tone={getToneBBU(activeChild.latestMeasurement.z_bbu)}
                            label={`BB/U: ${activeChild.latestMeasurement.status_bbu}`}
                          />
                          {activeChild.latestMeasurement.status_tbu && (
                            <ClinicalStatusText
                              tone={getToneTBU(activeChild.latestMeasurement.z_tbu)}
                              label={`TB/U: ${activeChild.latestMeasurement.status_tbu}`}
                            />
                          )}
                        </div>
                      ) : (
                        <p className="text-sm text-slate-500 pt-1">Menunggu pengukuran</p>
                      )}
                    </SurfaceCard>

                    <SurfaceCard className="p-5 space-y-1.5">
                      <p className="text-sm text-slate-500">Capaian Imunisasi</p>
                      <p className="font-display font-bold text-2xl text-primary-700 tabular-nums">
                        {activeChild.imunisasiSummary.sudahCount} / {activeChild.imunisasiSummary.totalMaster}
                      </p>
                      <p className="text-xs text-slate-600">
                        {activeChild.imunisasiSummary.terlewatList.length > 0
                          ? `${activeChild.imunisasiSummary.terlewatList.length} imunisasi perlu dilengkapi`
                          : activeChild.imunisasiSummary.berikutnyaList.length > 0
                            ? `${activeChild.imunisasiSummary.berikutnyaList.length} jadwal imunisasi saat ini`
                            : 'Sesuai jadwal usia'}
                      </p>
                    </SurfaceCard>
                  </div>

                  {/* Detail Imunisasi, Konseling Meja 4 & Vitamin */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <SurfaceCard className="lg:col-span-6 p-6 space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Syringe className="w-5 h-5 text-primary-600" />
                          <h3 className="font-display font-bold text-lg text-slate-900">
                            Status & Riwayat Imunisasi
                          </h3>
                        </div>
                        <Link
                          to="/jadwal"
                          className="text-sm font-semibold text-primary-700 hover:underline"
                        >
                          Lihat Jadwal
                        </Link>
                      </div>

                      {activeChild.imunisasiSummary.terlewatList.length > 0 && (
                        <AlertBanner
                          tone="warning"
                          title="Imunisasi Terlewat / Perlu Susulan"
                          message={activeChild.imunisasiSummary.terlewatList.join(', ')}
                        />
                      )}

                      {activeChild.imunisasiSummary.berikutnyaList.length > 0 && (
                        <div className="rounded-xl bg-primary-50/70 border border-primary-100 p-3.5 text-sm">
                          <p className="font-semibold text-primary-800">
                            Jadwal Imunisasi Usia Saat Ini:
                          </p>
                          <p className="text-slate-700 mt-0.5">
                            {activeChild.imunisasiSummary.berikutnyaList.join(' · ')}
                          </p>
                        </div>
                      )}

                      {activeChild.imunisasiSummary.riwayatTerbaru.length === 0 ? (
                        <p className="text-sm text-slate-500">
                          Belum ada riwayat imunisasi tercatat.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-100 text-sm">
                          {activeChild.imunisasiSummary.riwayatTerbaru.map((im, idx) => (
                            <div
                              key={`${im.kode}-${idx}`}
                              className="py-2.5 flex items-center justify-between gap-3"
                            >
                              <span className="font-medium text-slate-800">
                                {im.kode} · {im.nama}
                              </span>
                              <span className="text-slate-500 tabular-nums">
                                {formatTanggalIndonesia(im.tanggal_diberikan, 'd MMM yyyy')}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </SurfaceCard>

                    <SurfaceCard className="lg:col-span-6 p-6 space-y-4">
                      <div className="flex items-center gap-2">
                        <ClipboardList className="w-5 h-5 text-primary-600" />
                        <h3 className="font-display font-bold text-lg text-slate-900">
                          Catatan Konseling & Vitamin Terakhir
                        </h3>
                      </div>

                      {activeChild.latestKonseling ? (
                        <div className="rounded-xl border border-primary-100 bg-primary-50/40 p-4 space-y-1.5 text-sm">
                          <p className="font-semibold text-slate-900">
                            {activeChild.latestKonseling.topik}
                          </p>
                          <p className="text-xs text-slate-500">
                            {formatTanggalIndonesia(activeChild.latestKonseling.tanggal, 'd MMMM yyyy')}
                          </p>
                          {activeChild.latestKonseling.catatan && (
                            <p className="text-slate-700 pt-1">
                              {activeChild.latestKonseling.catatan}
                            </p>
                          )}
                          {activeChild.latestKonseling.rujukan && (
                            <p className="text-clinical-danger font-medium pt-1">
                              Rujukan: {activeChild.latestKonseling.tujuan_rujukan || 'Puskesmas / Bidan'}
                            </p>
                          )}
                        </div>
                      ) : (
                        <p className="text-sm text-slate-500">
                          Belum ada catatan konseling Meja 4.
                        </p>
                      )}

                      {activeChild.vitaminTerbaru.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-slate-100">
                          <p className="text-sm font-semibold text-slate-800">
                            Pemberian Vitamin / Obat Cacing Terakhir
                          </p>
                          <div className="divide-y divide-slate-100 text-sm">
                            {activeChild.vitaminTerbaru.map((v, idx) => (
                              <div
                                key={`${v.jenis}-${idx}`}
                                className="py-2 flex items-center justify-between gap-2"
                              >
                                <span className="text-slate-700">
                                  {VITAMIN_LABELS[v.jenis] ?? v.jenis}
                                </span>
                                <span className="text-slate-500 tabular-nums">
                                  {formatTanggalIndonesia(v.tanggal, 'd MMM yyyy')}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </SurfaceCard>
                  </div>

                  {/* Artikel Rekomendasi untuk Kondisi Anak */}
                  {activeChild.rekomendasiArtikel.length > 0 && (
                    <SurfaceCard className="p-6 space-y-4">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <BookOpen className="w-5 h-5 text-primary-600" />
                          <h3 className="font-display font-bold text-lg text-slate-900">
                            Bacaan Disarankan untuk {activeChild.nama}
                          </h3>
                        </div>
                        <Link
                          to="/portal-artikel"
                          className="text-sm font-semibold text-primary-700 hover:underline inline-flex items-center gap-1"
                        >
                          <span>Semua Artikel</span>
                          <ArrowRight className="w-4 h-4" />
                        </Link>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {activeChild.rekomendasiArtikel.map((art) => (
                          <button
                            key={art.id}
                            type="button"
                            onClick={() => setReadingArtikel(art)}
                            className="text-left rounded-2xl border border-primary-100 bg-primary-50/30 p-4 hover:border-primary-300 hover:bg-primary-50/70 transition-colors cursor-pointer space-y-1.5"
                          >
                            <p className="text-xs font-semibold text-primary-700">
                              {KATEGORI_ARTIKEL_LABELS[art.kategori]}
                            </p>
                            <p className="font-display font-bold text-base text-slate-900">
                              {art.judul}
                            </p>
                            <p className="text-sm text-primary-700 font-semibold pt-1">
                              Baca Artikel
                            </p>
                          </button>
                        ))}
                      </div>
                    </SurfaceCard>
                  )}
                </div>
              )
            )}
          </>
        ) : section === 'jadwal' ? (
          <div className="space-y-6">
            {/* Jadwal Imunisasi Anak Tertaut */}
            {data && data.children.length > 0 && (
              <SurfaceCard className="p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <Syringe className="w-5 h-5 text-primary-600" />
                  <h2 className="font-display font-bold text-lg text-slate-900">
                    Jadwal Imunisasi Anak Anda
                  </h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {data.children.map((child) => (
                    <div
                      key={child.id}
                      className="rounded-xl border border-primary-100 bg-primary-50/30 p-4 space-y-2 text-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-display font-bold text-base text-slate-900">
                          {child.nama}
                        </p>
                        <span className="text-slate-500">
                          {formatUmurLengkap(child.tgl_lahir)}
                        </span>
                      </div>
                      {child.imunisasiSummary.terlewatList.length > 0 ? (
                        <ClinicalStatusText
                          tone="warning"
                          label={`Perlu susulan: ${child.imunisasiSummary.terlewatList.join(', ')}`}
                        />
                      ) : child.imunisasiSummary.berikutnyaList.length > 0 ? (
                        <p className="text-primary-700 font-medium">
                          Jadwal saat ini: {child.imunisasiSummary.berikutnyaList.join(', ')}
                        </p>
                      ) : (
                        <ClinicalStatusText
                          tone="normal"
                          label="Imunisasi lengkap sesuai usia"
                        />
                      )}
                    </div>
                  ))}
                </div>
              </SurfaceCard>
            )}

            {/* Pengumuman & Jadwal Posyandu */}
            <SurfaceCard className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Megaphone className="w-5 h-5 text-primary-600" />
                  <h2 className="font-display font-bold text-lg text-slate-900">
                    Pengumuman & Jadwal Kegiatan
                  </h2>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'semua', label: 'Semua' },
                      { id: 'kegiatan', label: 'Jadwal Posyandu' },
                      { id: 'pmt', label: 'PMT' },
                      { id: 'info', label: 'Info' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setJadwalFilter(tab.id)}
                      className={`min-h-[40px] px-3.5 rounded-xl text-sm font-semibold cursor-pointer ${
                        jadwalFilter === tab.id
                          ? 'bg-primary-500 text-white'
                          : 'bg-primary-50 text-slate-700 hover:bg-primary-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredPengumuman.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">
                  Belum ada jadwal atau pengumuman pada kategori ini.
                </p>
              ) : (
                <div className="space-y-3">
                  {filteredPengumuman.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-primary-700">
                          {JENIS_PENGUMUMAN_LABELS[p.jenis]}
                        </span>
                        {p.tanggal_kegiatan && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                              <CalendarDays className="w-3.5 h-3.5 text-primary-600" />
                              {formatTanggalIndonesia(p.tanggal_kegiatan, 'EEEE, d MMMM yyyy')}
                            </span>
                          </>
                        )}
                      </div>
                      <h3 className="font-display font-bold text-base text-slate-900">
                        {p.judul}
                      </h3>
                      <p className="text-sm text-slate-700 whitespace-pre-line">{p.isi}</p>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>
          </div>
        ) : (
          /* section === 'artikel' */
          <div className="space-y-5">
            <SurfaceCard className="p-4 lg:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'semua', label: 'Semua Topik' },
                    { id: 'gizi', label: 'Gizi' },
                    { id: 'mpasi', label: 'MPASI' },
                    { id: 'asi', label: 'ASI' },
                    { id: 'imunisasi', label: 'Imunisasi' },
                    { id: 'lainnya', label: 'Lainnya' },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setArtikelFilter(cat.id)}
                    className={`min-h-[40px] px-3.5 rounded-xl text-sm font-semibold cursor-pointer ${
                      artikelFilter === cat.id
                        ? 'bg-primary-500 text-white'
                        : 'bg-primary-50 text-slate-700 hover:bg-primary-100'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="relative flex-1 lg:max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <Input
                  value={artikelQuery}
                  onChange={(e) => setArtikelQuery(e.target.value)}
                  placeholder="Cari artikel..."
                  className="pl-10 min-h-[44px]"
                />
              </div>
            </SurfaceCard>

            {filteredArtikel.length === 0 ? (
              <SurfaceCard className="p-8 text-center text-slate-500">
                Belum ada artikel penyuluhan yang cocok.
              </SurfaceCard>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredArtikel.map((art) => (
                  <SurfaceCard key={art.id} className="p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-primary-700">
                        {KATEGORI_ARTIKEL_LABELS[art.kategori]} ·{' '}
                        {formatTanggalIndonesia(art.updated_at, 'd MMM yyyy')}
                      </p>
                      <h2 className="font-display font-bold text-lg text-slate-900">
                        {art.judul}
                      </h2>
                      <p className="text-sm text-slate-600 line-clamp-3">
                        {art.isi.replace(/[#*_>`-]/g, '').slice(0, 140)}...
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReadingArtikel(art)}
                      className="min-h-[44px] w-full rounded-xl bg-primary-50 text-primary-700 hover:bg-primary-100 font-semibold text-sm cursor-pointer transition-colors"
                    >
                      Baca Selengkapnya
                    </button>
                  </SurfaceCard>
                ))}
              </div>
            )}
          </div>
        )}

        <SurfaceCard className="p-4 flex items-center gap-3 text-sm text-slate-600">
          <ShieldCheck className="w-5 h-5 text-clinical-normal shrink-0" />
          <span>
            Privasi & Isolasi Data: Anda hanya melihat data anak yang terhubung dengan nomor HP{' '}
            <strong>{user.no_hp || '-'}</strong>.
          </span>
        </SurfaceCard>
      </div>

      {/* Modal Baca Artikel */}
      {readingArtikel && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-read-artikel"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <SurfaceCard className="w-full max-w-2xl p-6 sm:p-8 space-y-4 max-h-[88vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-primary-700">
                  {KATEGORI_ARTIKEL_LABELS[readingArtikel.kategori]} ·{' '}
                  {formatTanggalIndonesia(readingArtikel.updated_at, 'd MMMM yyyy')}
                </p>
                <h2
                  id="modal-read-artikel"
                  className="font-display font-bold text-2xl text-slate-900"
                >
                  {readingArtikel.judul}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setReadingArtikel(null)}
                aria-label="Tutup artikel"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="pt-2 border-t border-slate-100">
              <SimpleMarkdown content={readingArtikel.isi} />
            </div>
          </SurfaceCard>
        </div>
      )}
    </ParentLayout>
  );
}
