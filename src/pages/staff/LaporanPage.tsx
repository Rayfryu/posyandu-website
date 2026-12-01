import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  ShieldCheck,
  Syringe,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { addMonths, format, parse, subMonths } from 'date-fns';
import { StaffLayout } from '../../components/layout/StaffLayout';
import {
  AlertBanner,
  Button,
  ClinicalStatusText,
  SurfaceCard,
} from '../../components/ui/Primitives';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth/context';
import { generateLaporanSkdnPdf } from '../../lib/pdf/generators';
import type { LaporanSkdnResponse, SkdnChildRow } from '../../lib/types';

type DrilldownTab =
  | 'D'
  | 'N'
  | 'tidakNaik'
  | 'tidakHadir'
  | 'risikoGizi'
  | 'K'
  | 'S';

const DRILLDOWN_META: Record<
  DrilldownTab,
  { title: string; desc: string }
> = {
  D: {
    title: 'D · Balita Datang & Ditimbang',
    desc: 'Balita sasaran aktif yang hadir dan memiliki catatan berat badan di bulan terpilih.',
  },
  N: {
    title: 'N · Balita Naik Berat Badan',
    desc: 'Balita yang berat badannya naik memenuhi KBM bulan ini.',
  },
  tidakNaik: {
    title: 'T / O · Tidak Naik atau Tidak Timbang Bulan Lalu',
    desc: 'Balita ditimbang yang perlu pemantauan pola makan atau kunjungan konseling Meja 4.',
  },
  tidakHadir: {
    title: 'Balita Belum Datang / Belum Ditimbang (S − D)',
    desc: 'Balita aktif terdaftar yang belum tercatat penimbangannya pada bulan ini.',
  },
  risikoGizi: {
    title: 'Risiko Gizi (BGM, 2T, Stunting, atau Gizi Kurang)',
    desc: 'Balita dengan indikator klinis yang memerlukan tindak lanjut Bidan/Puskesmas.',
  },
  K: {
    title: 'K · Balita Memiliki KMS / Buku KIA',
    desc: 'Seluruh balita sasaran yang sudah memiliki KMS tercatat.',
  },
  S: {
    title: 'S · Seluruh Balita Sasaran (0–59 Bulan)',
    desc: 'Daftar lengkap seluruh balita aktif pada akhir bulan laporan.',
  },
};

export function LaporanPage() {
  const { user, settings } = useAuth();
  const [bulan, setBulan] = useState(() => new Date().toISOString().slice(0, 7));
  const [report, setReport] = useState<LaporanSkdnResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [activeDrilldown, setActiveDrilldown] = useState<DrilldownTab>('D');

  const loadReport = useCallback(async (targetBulan: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<LaporanSkdnResponse>(
        `/api/laporan?bulan=${encodeURIComponent(targetBulan)}`
      );
      setReport(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat laporan SKDN.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReport(bulan);
  }, [bulan, loadReport]);

  const shiftMonth = (delta: number) => {
    try {
      const base = parse(`${bulan}-01`, 'yyyy-MM-dd', new Date());
      const next = delta < 0 ? subMonths(base, 1) : addMonths(base, 1);
      setBulan(format(next, 'yyyy-MM'));
    } catch {
      // ignore invalid month
    }
  };

  const handleExportExcel = async () => {
    setExportingExcel(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/laporan/export-excel?bulan=${encodeURIComponent(bulan)}`,
        { credentials: 'same-origin' }
      );
      if (!res.ok) {
        throw new Error('Gagal mengunduh file Excel laporan SKDN.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Laporan_SKDN_${bulan}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengekspor Excel.');
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportPdf = () => {
    if (!report || !settings || !user) return;
    generateLaporanSkdnPdf(report, settings, user.nama);
  };

  const c = report?.counts;
  const drilldownRows: SkdnChildRow[] = report ? report.drilldown[activeDrilldown] : [];

  return (
    <StaffLayout pageTitle="Laporan SKDN">
      <div className="space-y-6">
        {/* Header & Aksi Export */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display font-bold text-2xl text-slate-900">
              Laporan Bulanan SKDN & Cakupan Posyandu
            </h2>
            <p className="text-base text-slate-600">
              Rekap otomatis S, K, D, N, tren 6 bulan, drilldown sasaran, serta export Excel & PDF A4 bertanda tangan Bidan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="inline-flex items-center rounded-xl border border-primary-200 bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Bulan sebelumnya"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-600 hover:bg-primary-50 cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <input
                type="month"
                value={bulan}
                onChange={(e) => setBulan(e.target.value)}
                aria-label="Pilih bulan laporan"
                className="min-h-[44px] px-2 text-sm font-semibold text-slate-900 bg-transparent focus:outline-none"
              />
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Bulan berikutnya"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-600 hover:bg-primary-50 cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            <Button
              type="button"
              variant="outline"
              loading={exportingExcel}
              disabled={!report}
              onClick={() => void handleExportExcel()}
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Excel</span>
            </Button>

            <Button
              type="button"
              variant="primary"
              disabled={!report}
              onClick={handleExportPdf}
            >
              <FileText className="w-4 h-4" />
              <span>Export PDF A4</span>
            </Button>
          </div>
        </div>

        {errorMsg && <AlertBanner tone="danger" message={errorMsg} />}

        {loading && !report ? (
          <SurfaceCard className="p-8 text-center text-slate-500">
            Menghitung laporan SKDN bulan {bulan}...
          </SurfaceCard>
        ) : report && c ? (
          <>
            {/* Strip Kartu SKDN Interaktif (Klik untuk Drilldown) */}
            <section className="space-y-2">
              <p className="text-sm text-slate-600">
                Periode <strong>{report.labelBulan}</strong> · Klik salah satu kotak di bawah untuk melihat daftar balita (drilldown).
              </p>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {(
                  [
                    {
                      key: 'S' as const,
                      kode: 'S · Seluruh Balita',
                      val: c.S,
                      sub: 'Sasaran aktif 0–59 bulan',
                      accent: 'text-slate-900',
                    },
                    {
                      key: 'K' as const,
                      kode: 'K · Punya KMS',
                      val: c.K,
                      sub: `${c.persenKS}% kepemilikan (K/S)`,
                      accent: 'text-primary-700',
                    },
                    {
                      key: 'D' as const,
                      kode: 'D · Ditimbang',
                      val: c.D,
                      sub: `${c.persenDS}% partisipasi (D/S)`,
                      accent: 'text-primary-600',
                    },
                    {
                      key: 'N' as const,
                      kode: 'N · Naik BB',
                      val: c.N,
                      sub: `${c.persenND}% keberhasilan (N/D)`,
                      accent: 'text-clinical-normal',
                    },
                  ] as const
                ).map((card) => {
                  const selected = activeDrilldown === card.key;
                  return (
                    <button
                      key={card.key}
                      type="button"
                      onClick={() => setActiveDrilldown(card.key)}
                      className={`text-left rounded-2xl border p-5 transition-all cursor-pointer ${
                        selected
                          ? 'bg-primary-50/70 border-primary-400 shadow-sm'
                          : 'bg-white border-primary-100/90 hover:border-primary-300'
                      }`}
                    >
                      <p className="text-sm font-medium text-slate-600">{card.kode}</p>
                      <p className={`font-display font-bold text-3xl tabular-nums mt-1 ${card.accent}`}>
                        {card.val}
                      </p>
                      <p className="text-xs text-slate-500 mt-1 tabular-nums">{card.sub}</p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Ringkasan Risiko Klinis & Layanan Ibu/Lansia */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Grafik Tren 6 Bulan */}
              <SurfaceCard className="lg:col-span-7 p-5 lg:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="w-5 h-5 text-primary-600" />
                    <h3 className="font-display font-bold text-lg text-slate-900">
                      Grafik Tren SKDN 6 Bulan Terakhir
                    </h3>
                  </div>
                </div>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={report.trend6Bulan}
                      margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                      <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#475569' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="S" name="S (Sasaran)" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="K" name="K (Punya KMS)" fill="#f9a8d4" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="D" name="D (Ditimbang)" fill="#ec4899" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="N" name="N (Naik BB)" fill="#16a34a" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </SurfaceCard>

              {/* Breakdown Gizi, Ibu/Lansia & Pengesahan */}
              <div className="lg:col-span-5 space-y-4">
                <SurfaceCard className="p-5 space-y-3">
                  <h3 className="font-display font-bold text-lg text-slate-900">
                    Indikator Risiko & Layanan Lainnya
                  </h3>
                  <div className="divide-y divide-slate-100 text-sm">
                    <div className="py-2 flex items-center justify-between gap-2">
                      <span className="text-slate-600">Status T / O / B</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        T: {c.statusT} · O: {c.statusO} · B: {c.statusB}
                      </span>
                    </div>
                    <div className="py-2 flex items-center justify-between gap-2">
                      <span className="text-slate-600">BGM / 2T</span>
                      <span
                        className={`font-semibold tabular-nums ${
                          c.bgmCount + c.duaTCount > 0 ? 'text-clinical-danger' : 'text-clinical-normal'
                        }`}
                      >
                        BGM: {c.bgmCount} · 2T: {c.duaTCount}
                      </span>
                    </div>
                    <div className="py-2 flex items-center justify-between gap-2">
                      <span className="text-slate-600">Indikasi Stunting / Gizi Kurang</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        Stunting: {c.stuntingCount} · Gizi Kurang: {c.giziKurangCount}
                      </span>
                    </div>
                    <div className="py-2 flex items-center justify-between gap-2">
                      <span className="text-slate-600">Ibu Hamil / Nifas / Lansia Hadir</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {c.ibuHamilHadir} / {c.ibuNifasHadir} / {c.lansiaHadir}
                      </span>
                    </div>
                    <div className="py-2 flex items-center justify-between gap-2">
                      <span className="text-slate-600">Vitamin & Rujukan Bulan Ini</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {c.vitaminCount} vit/Fe · {c.rujukanCount} rujukan
                      </span>
                    </div>
                  </div>
                </SurfaceCard>

                <SurfaceCard className="p-5 space-y-2">
                  <div className="flex items-center gap-2 text-primary-700">
                    <ShieldCheck className="w-5 h-5" />
                    <h3 className="font-display font-bold text-base text-slate-900">
                      Blok Pengesahan Laporan PDF A4
                    </h3>
                  </div>
                  <p className="text-sm text-slate-600">
                    Export PDF A4 otomatis mencantumkan kolom tanda tangan{' '}
                    <strong className="text-slate-900">{report.bidanNama}</strong> selaku Bidan Desa Pembina dan{' '}
                    <strong className="text-slate-900">{user?.nama}</strong> selaku pencatat.
                  </p>
                </SurfaceCard>
              </div>
            </div>

            {/* Drilldown Sasaran Interaktif */}
            <SurfaceCard className="p-5 lg:p-6 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Users className="w-5 h-5 text-primary-600" />
                    <h3 className="font-display font-bold text-lg text-slate-900">
                      {DRILLDOWN_META[activeDrilldown].title} ({drilldownRows.length})
                    </h3>
                  </div>
                  <p className="text-sm text-slate-600 mt-0.5">
                    {DRILLDOWN_META[activeDrilldown].desc}
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'D', label: `D (${report.drilldown.D.length})` },
                      { id: 'N', label: `N (${report.drilldown.N.length})` },
                      { id: 'tidakNaik', label: `T/O (${report.drilldown.tidakNaik.length})` },
                      { id: 'tidakHadir', label: `Absen (${report.drilldown.tidakHadir.length})` },
                      { id: 'risikoGizi', label: `Risiko (${report.drilldown.risikoGizi.length})` },
                      { id: 'S', label: `Semua S (${report.drilldown.S.length})` },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveDrilldown(t.id)}
                      className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                        activeDrilldown === t.id
                          ? 'bg-primary-500 text-white'
                          : 'bg-primary-50 text-slate-700 hover:bg-primary-100'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {drilldownRows.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">
                  Tidak ada balita pada kelompok drilldown ini di bulan {report.labelBulan}.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-primary-100 bg-primary-50/40 text-slate-700 font-semibold">
                        <th className="py-3 px-3">Nama Balita</th>
                        <th className="py-3 px-3">Umur</th>
                        <th className="py-3 px-3">RT / RW</th>
                        <th className="py-3 px-3">BB / TB</th>
                        <th className="py-3 px-3">Status N/T</th>
                        <th className="py-3 px-3">Status Gizi WHO</th>
                        <th className="py-3 px-3 text-right">KMS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {drilldownRows.map((row) => (
                        <tr key={row.sasaran_id} className="hover:bg-primary-50/20">
                          <td className="py-3 px-3">
                            <p className="font-semibold text-slate-900">{row.nama}</p>
                            {row.nama_ibu && (
                              <p className="text-xs text-slate-500">Ibu: {row.nama_ibu}</p>
                            )}
                          </td>
                          <td className="py-3 px-3 tabular-nums text-slate-700">
                            {row.umur_bulan} bln · {row.jenis_kelamin}
                          </td>
                          <td className="py-3 px-3 tabular-nums text-slate-700">
                            RT {row.rt}/RW {row.rw}
                          </td>
                          <td className="py-3 px-3 tabular-nums text-slate-800">
                            {row.ditimbang
                              ? `${row.bb_kg ?? '-'} kg / ${row.tb_cm ?? '-'} cm`
                              : 'Belum ditimbang'}
                          </td>
                          <td className="py-3 px-3">
                            {row.status_nt ? (
                              <ClinicalStatusText
                                tone={
                                  row.status_nt === 'N' || row.status_nt === 'B'
                                    ? 'normal'
                                    : row.status_nt === 'O'
                                      ? 'warning'
                                      : 'danger'
                                }
                                label={`${row.status_nt}${
                                  row.kenaikan_bb_gram !== null
                                    ? ` (${row.kenaikan_bb_gram >= 0 ? '+' : ''}${row.kenaikan_bb_gram} g)`
                                    : ''
                                }`}
                              />
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-700">
                            {row.status_bbu ? (
                              <>
                                <span>BB/U: {row.status_bbu}</span>
                                {(row.flag_bgm || row.flag_2t) && (
                                  <span className="text-clinical-danger font-bold ml-1.5">
                                    · {[row.flag_bgm ? 'BGM' : '', row.flag_2t ? '2T' : ''].filter(Boolean).join(' & ')}
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <Link
                              to={`/kms/${row.sasaran_id}`}
                              className="inline-flex items-center gap-1 text-primary-700 font-semibold hover:underline"
                            >
                              <span>KMS</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SurfaceCard>

            {/* Tabel Cakupan Imunisasi */}
            <SurfaceCard className="p-5 lg:p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Syringe className="w-5 h-5 text-primary-600" />
                <h3 className="font-display font-bold text-lg text-slate-900">
                  Rekap Cakupan Imunisasi ({report.labelBulan})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-primary-100 bg-primary-50/40 text-slate-700 font-semibold">
                      <th className="py-2.5 px-3">Kode</th>
                      <th className="py-2.5 px-3">Jenis Imunisasi</th>
                      <th className="py-2.5 px-3 text-right">Diberikan Bulan Ini</th>
                      <th className="py-2.5 px-3 text-right">Total Kumulatif</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.imunisasiStats.map((im) => (
                      <tr key={im.id}>
                        <td className="py-2.5 px-3 font-mono font-semibold text-primary-700">
                          {im.kode}
                        </td>
                        <td className="py-2.5 px-3 text-slate-800">{im.nama}</td>
                        <td className="py-2.5 px-3 text-right font-semibold tabular-nums text-slate-900">
                          {im.jumlahBulanIni}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-slate-600">
                          {im.jumlahKumulatif}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SurfaceCard>
          </>
        ) : null}
      </div>
    </StaffLayout>
  );
}
