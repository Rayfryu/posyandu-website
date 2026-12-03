import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Baby,
  CheckCircle2,
  FileText,
  IdCard,
  Scale,
} from 'lucide-react';
import { ParentLayout } from '../components/layout/ParentLayout';
import { StaffLayout } from '../components/layout/StaffLayout';
import { KmsChart, type KmsIndicatorTab } from '../components/kms/KmsChart';
import { AlertBanner, Button, ClinicalStatusText, SurfaceCard } from '../components/ui/Primitives';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth/context';
import { generateKartuAnakPdf, generateKmsPdf } from '../lib/pdf/generators';
import {
  formatUmurLengkap,
  getToneBBU,
  getToneBBTB,
  getToneTBU,
} from '../lib/health';
import type { KmsDetailResponse } from '../lib/types';
import { formatTanggalIndonesia } from '../lib/utils';
import { maskNik } from '../lib/validators/auth';

export function KmsDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user, settings } = useAuth();
  const [data, setData] = useState<KmsDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<KmsIndicatorTab>('bbu');
  const [printingCard, setPrintingCard] = useState(false);

  const loadKms = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<KmsDetailResponse>(`/api/kms/${id}`);
      setData(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat data KMS Digital.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadKms();
  }, [loadKms]);

  const Layout = user?.role === 'orang_tua' ? ParentLayout : StaffLayout;
  const backPath = user?.role === 'orang_tua' ? '/beranda' : '/meja-3';

  const latest =
    data && data.history.length > 0 ? data.history[data.history.length - 1] : null;

  return (
    <Layout pageTitle="Meja 3 · KMS Digital">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={backPath}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl border border-primary-200 bg-white text-slate-800 font-semibold text-sm hover:bg-primary-50 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{user?.role === 'orang_tua' ? 'Kembali ke Beranda' : 'Pilih Anak Lain'}</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            {data && settings && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => generateKmsPdf({ data, settings })}
                >
                  <FileText className="w-4 h-4" />
                  <span>Cetak KMS PDF</span>
                </Button>
                {user?.role !== 'orang_tua' && (
                  <Button
                    type="button"
                    variant="outline"
                    loading={printingCard}
                    onClick={async () => {
                      setPrintingCard(true);
                      try {
                        await generateKartuAnakPdf({ child: data.child, settings });
                      } finally {
                        setPrintingCard(false);
                      }
                    }}
                  >
                    <IdCard className="w-4 h-4" />
                    <span>Kartu Anak PDF</span>
                  </Button>
                )}
              </>
            )}

            {user?.role !== 'orang_tua' && (
              <Link
                to="/meja-2"
                className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-primary-500 text-white font-semibold text-sm hover:bg-primary-600 transition-colors"
              >
                <Scale className="w-4 h-4" />
                <span>Ke Meja 2 Penimbangan</span>
              </Link>
            )}
          </div>
        </div>

        {errorMsg && <AlertBanner tone="danger" message={errorMsg} />}

        {loading ? (
          <SurfaceCard className="p-6 space-y-4">
            <div className="h-8 w-64 rounded-lg bg-primary-50 animate-pulse" />
            <div className="h-64 rounded-xl bg-primary-50/70 animate-pulse" />
          </SurfaceCard>
        ) : data ? (
          <>
            {/* Kartu Identitas Balita */}
            <SurfaceCard className="p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-primary-100 text-primary-700 flex items-center justify-center shrink-0">
                  <Baby className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-display font-bold text-2xl text-slate-900">
                    {data.child.nama}
                  </h2>
                  <p className="text-base text-slate-700">
                    {data.child.jenis_kelamin === 'L' ? 'Laki-laki' : 'Perempuan'} · Umur{' '}
                    <strong>{formatUmurLengkap(data.child.tgl_lahir)}</strong> · Lahir{' '}
                    {formatTanggalIndonesia(data.child.tgl_lahir, 'd MMMM yyyy')}
                  </p>
                  <p className="text-sm text-slate-600 font-mono tabular-nums">
                    NIK {maskNik(data.child.nik)} · RT {data.child.rt}/RW {data.child.rw}
                    {data.child.balita_detail?.nama_ibu
                      ? ` · Ibu: ${data.child.balita_detail.nama_ibu}`
                      : ''}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-700 lg:text-right tabular-nums">
                {data.child.balita_detail?.bb_lahir_kg && (
                  <div>
                    <p className="text-slate-500">BB / PB Lahir</p>
                    <p className="font-semibold text-slate-900">
                      {data.child.balita_detail.bb_lahir_kg} kg
                      {data.child.balita_detail.pb_lahir_cm
                        ? ` / ${data.child.balita_detail.pb_lahir_cm} cm`
                        : ''}
                    </p>
                  </div>
                )}
                <div>
                  <p className="text-slate-500">Kepemilikan KMS (K)</p>
                  <p className="font-semibold text-slate-900">
                    {data.child.balita_detail?.punya_kms ? 'Memiliki KMS' : 'Belum punya KMS'}
                  </p>
                </div>
              </div>
            </SurfaceCard>

            {/* Peringatan Klinis 2T / BGM jika ada di kunjungan terakhir */}
            {latest?.flag_2t && (
              <AlertBanner
                tone="danger"
                title="Peringatan 2T (Dua Kali Berturut-turut Tidak Naik)"
                message="Berat badan anak tidak memenuhi kenaikan minimal (KBM) dua kali berturut-turut. Segera konsultasikan menu PMT/MPASI di Meja 4 dan pemeriksaan Bidan di Meja 5."
              />
            )}
            {latest?.flag_bgm && (
              <AlertBanner
                tone="danger"
                title="Peringatan BGM (Bawah Garis Merah)"
                message="Berat badan menurut umur berada di bawah -3 SD. Anak perlu pemantauan dan tata laksana gizi lebih lanjut oleh Bidan/Puskesmas."
              />
            )}

            {/* Ringkasan Status Gizi Terakhir */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <SurfaceCard className="p-4 space-y-1">
                <p className="text-sm text-slate-600">Status Kenaikan BB (N/T)</p>
                {latest?.status_nt ? (
                  <>
                    <ClinicalStatusText
                      tone={
                        latest.status_nt === 'N' || latest.status_nt === 'B'
                          ? 'normal'
                          : latest.status_nt === 'O'
                            ? 'warning'
                            : 'danger'
                      }
                      label={`Status ${latest.status_nt}${
                        latest.kenaikan_bb_gram !== null
                          ? ` (${latest.kenaikan_bb_gram >= 0 ? '+' : ''}${latest.kenaikan_bb_gram} g)`
                          : ''
                      }`}
                    />
                    <p className="text-xs text-slate-500 tabular-nums">
                      Target KBM: +{latest.kbm_gram ?? 200} g
                    </p>
                  </>
                ) : (
                  <p className="text-sm font-medium text-slate-500">Belum ada penimbangan</p>
                )}
              </SurfaceCard>

              <SurfaceCard className="p-4 space-y-1">
                <p className="text-sm text-slate-600">Berat / Umur (BB/U)</p>
                {latest?.status_bbu ? (
                  <ClinicalStatusText
                    tone={getToneBBU(latest.z_bbu)}
                    label={`${latest.status_bbu} (Z: ${latest.z_bbu})`}
                  />
                ) : (
                  <p className="text-sm text-slate-500">
                    {latest
                      ? latest.bb_kg === null
                        ? 'Berat badan belum diisi'
                        : data.lmsBands.bbu.length > 0
                          ? `Usia ${latest.umur_bulan} bln di luar standar WHO (0–60 bln)`
                          : 'Menunggu data acuan WHO'
                      : 'Belum diukur'}
                  </p>
                )}
              </SurfaceCard>

              <SurfaceCard className="p-4 space-y-1">
                <p className="text-sm text-slate-600">Tinggi / Umur (TB/U)</p>
                {latest?.status_tbu ? (
                  <ClinicalStatusText
                    tone={getToneTBU(latest.z_tbu)}
                    label={`${latest.status_tbu} (Z: ${latest.z_tbu})`}
                  />
                ) : (
                  <p className="text-sm text-slate-500">
                    {latest
                      ? latest.tb_cm === null
                        ? 'Tinggi badan belum diisi'
                        : data.lmsBands.tbu.length > 0
                          ? `Usia ${latest.umur_bulan} bln di luar standar WHO (0–60 bln)`
                          : 'Menunggu data acuan WHO'
                      : 'Belum diukur'}
                  </p>
                )}
              </SurfaceCard>

              <SurfaceCard className="p-4 space-y-1">
                <p className="text-sm text-slate-600">Berat / Tinggi (BB/TB)</p>
                {latest?.status_bbtb ? (
                  <ClinicalStatusText
                    tone={getToneBBTB(latest.z_bbtb)}
                    label={`${latest.status_bbtb} (Z: ${latest.z_bbtb})`}
                  />
                ) : (
                  <p className="text-sm text-slate-500">
                    {latest
                      ? latest.bb_kg === null || latest.tb_cm === null
                        ? 'Berat & tinggi badan belum lengkap'
                        : data.lmsBands.bbtb.length > 0
                          ? `Tinggi ${latest.tb_cm} cm di luar rentang WHO (45–120 cm)`
                          : 'Menunggu data acuan WHO'
                      : 'Belum diukur'}
                  </p>
                )}
              </SurfaceCard>
            </div>

            {/* Grafik KMS Digital (Recharts) */}
            <SurfaceCard className="p-5 lg:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h3 className="font-display font-bold text-lg text-slate-900">
                    Grafik Pertumbuhan Anak (KMS)
                  </h3>
                  <p className="text-sm text-slate-600">
                    Pilih indikator untuk melihat kurva pertumbuhan anak terhadap standar WHO.
                  </p>
                </div>

                <div className="flex items-center gap-1.5 p-1 bg-primary-50/70 rounded-xl border border-primary-100">
                  {[
                    { id: 'bbu', label: 'BB / Umur' },
                    { id: 'tbu', label: 'TB / Umur' },
                    { id: 'bbtb', label: 'BB / TB' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id as KmsIndicatorTab)}
                      className={`min-h-[40px] px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        activeTab === tab.id
                          ? 'bg-white text-primary-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <KmsChart
                indicator={activeTab}
                jenisKelamin={data.child.jenis_kelamin}
                bands={data.lmsBands[activeTab]}
                history={data.history}
              />
            </SurfaceCard>

            {/* Tabel Riwayat Penimbangan */}
            <SurfaceCard className="p-5 lg:p-6 space-y-4">
              <h3 className="font-display font-bold text-lg text-slate-900">
                Riwayat Penimbangan & Pengukuran ({data.history.length})
              </h3>

              {data.history.length === 0 ? (
                <p className="text-base text-slate-600 py-4">
                  Belum ada catatan penimbangan untuk anak ini.
                </p>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden lg:block overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-primary-100 bg-primary-50/40 text-slate-700 font-semibold">
                          <th className="py-3 px-3">Tanggal</th>
                          <th className="py-3 px-3">Umur</th>
                          <th className="py-3 px-3">BB (kg)</th>
                          <th className="py-3 px-3">Naik / KBM</th>
                          <th className="py-3 px-3">Status N/T</th>
                          <th className="py-3 px-3">TB/PB (cm)</th>
                          <th className="py-3 px-3">Status Gizi WHO</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {[...data.history].reverse().map((row) => (
                          <tr key={row.kunjungan_id} className="hover:bg-primary-50/20">
                            <td className="py-3 px-3 font-medium text-slate-900 tabular-nums">
                              {formatTanggalIndonesia(row.tanggal, 'd MMM yyyy')}
                            </td>
                            <td className="py-3 px-3 tabular-nums text-slate-700">
                              {row.umur_bulan} bln
                            </td>
                            <td className="py-3 px-3 font-semibold tabular-nums text-slate-900">
                              {row.bb_kg !== null ? `${row.bb_kg} kg` : '-'}
                            </td>
                            <td className="py-3 px-3 tabular-nums text-slate-700">
                              {row.kenaikan_bb_gram !== null
                                ? `${row.kenaikan_bb_gram >= 0 ? '+' : ''}${row.kenaikan_bb_gram} g / ${row.kbm_gram ?? 200} g`
                                : '-'}
                            </td>
                            <td className="py-3 px-3">
                              {row.status_nt ? (
                                <div className="flex items-center gap-2">
                                  <ClinicalStatusText
                                    tone={
                                      row.status_nt === 'N' || row.status_nt === 'B'
                                        ? 'normal'
                                        : row.status_nt === 'O'
                                          ? 'warning'
                                          : 'danger'
                                    }
                                    label={row.status_nt}
                                  />
                                  {(row.flag_2t || row.flag_bgm) && (
                                    <span className="inline-flex items-center gap-1 text-xs font-bold text-clinical-danger">
                                      <AlertTriangle className="w-3.5 h-3.5" />
                                      <span>
                                        {row.flag_2t && row.flag_bgm
                                          ? '2T & BGM'
                                          : row.flag_2t
                                            ? '2T'
                                            : 'BGM'}
                                      </span>
                                    </span>
                                  )}
                                </div>
                              ) : (
                                '-'
                              )}
                            </td>
                            <td className="py-3 px-3 tabular-nums text-slate-700">
                              {row.tb_cm !== null ? `${row.tb_cm} cm` : '-'}
                              {row.cara_ukur ? ` (${row.cara_ukur})` : ''}
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-700 space-y-0.5">
                              {row.status_bbu ? (
                                <>
                                  <p>BB/U: {row.status_bbu} ({row.z_bbu})</p>
                                  {row.status_tbu && <p>TB/U: {row.status_tbu} ({row.z_tbu})</p>}
                                  {row.status_bbtb && <p>BB/TB: {row.status_bbtb} ({row.z_bbtb})</p>}
                                </>
                              ) : (
                                <span className="text-slate-500">Data WHO belum tersedia</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Cards */}
                  <div className="lg:hidden space-y-3">
                    {[...data.history].reverse().map((row) => (
                      <div
                        key={row.kunjungan_id}
                        className="rounded-xl border border-slate-200 p-4 space-y-2 bg-white text-sm"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {formatTanggalIndonesia(row.tanggal, 'd MMM yyyy')} · {row.umur_bulan}{' '}
                            bln
                          </span>
                          {row.status_nt && (
                            <ClinicalStatusText
                              tone={
                                row.status_nt === 'N' || row.status_nt === 'B'
                                  ? 'normal'
                                  : row.status_nt === 'O'
                                    ? 'warning'
                                    : 'danger'
                              }
                              label={`Status ${row.status_nt}`}
                            />
                          )}
                        </div>
                        <p className="text-slate-800 tabular-nums">
                          BB: <strong>{row.bb_kg ?? '-'} kg</strong> · TB/PB:{' '}
                          <strong>{row.tb_cm ?? '-'} cm</strong>
                          {row.kenaikan_bb_gram !== null
                            ? ` · Selisih: ${row.kenaikan_bb_gram >= 0 ? '+' : ''}${row.kenaikan_bb_gram} g`
                            : ''}
                        </p>
                        {row.status_bbu && (
                          <p className="text-xs text-slate-600">
                            BB/U: {row.status_bbu} · TB/U: {row.status_tbu ?? '-'} · BB/TB:{' '}
                            {row.status_bbtb ?? '-'}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </SurfaceCard>
          </>
        ) : null}
      </div>
    </Layout>
  );
}
