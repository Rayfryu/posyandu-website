import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { StaffLayout } from '../../components/layout/StaffLayout';
import {
  AlertBanner,
  Button,
  ClinicalStatusText,
  FormField,
  Input,
  SurfaceCard,
} from '../../components/ui/Primitives';
import { apiFetch } from '../../lib/api';
import type {
  PeringatanRecord,
  StatusPeringatan,
  TipePeringatan,
} from '../../lib/types';
import { formatTanggalIndonesia } from '../../lib/utils';
import {
  TIPE_PERINGATAN_LABELS,
  TIPE_PERINGATAN_VALUES,
} from '../../lib/validators/fase8';

const SEVERITY_MAP: Record<TipePeringatan, 'danger' | 'warning'> = {
  bgm: 'danger',
  dua_kali_tidak_naik: 'danger',
  gizi_kurang: 'danger',
  stunting: 'warning',
  imunisasi_terlewat: 'warning',
  tidak_hadir: 'warning',
};

export function PeringatanPage() {
  const [items, setItems] = useState<PeringatanRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'semua' | StatusPeringatan>('baru');
  const [tipeFilter, setTipeFilter] = useState<'semua' | TipePeringatan>('semua');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal penanganan
  const [handlingItem, setHandlingItem] = useState<PeringatanRecord | null>(null);
  const [catatanPenanganan, setCatatanPenanganan] = useState('');
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const loadPeringatan = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ items: PeringatanRecord[] }>('/api/peringatan');
      setItems(res.items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat daftar peringatan.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPeringatan();
  }, [loadPeringatan]);

  const counts = useMemo(() => {
    const baru = items.filter((i) => i.status === 'baru');
    const ditangani = items.filter((i) => i.status === 'ditangani');
    const kritis = baru.filter(
      (i) => i.tipe === 'bgm' || i.tipe === 'dua_kali_tidak_naik' || i.tipe === 'gizi_kurang'
    );
    return {
      total: items.length,
      baru: baru.length,
      ditangani: ditangani.length,
      kritis: kritis.length,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== 'semua' && item.status !== statusFilter) return false;
      if (tipeFilter !== 'semua' && item.tipe !== tipeFilter) return false;
      if (q) {
        const hay = `${item.sasaran_nama ?? ''} ${item.pesan} ${TIPE_PERINGATAN_LABELS[item.tipe]}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, statusFilter, tipeFilter, searchQuery]);

  const openHandleModal = (item: PeringatanRecord) => {
    setHandlingItem(item);
    setCatatanPenanganan(item.catatan_penanganan || '');
  };

  const handleMarkDitangani = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!handlingItem) return;
    setSubmittingId(handlingItem.id);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await apiFetch(`/api/peringatan/${handlingItem.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'ditangani',
          catatan_penanganan: catatanPenanganan.trim(),
        }),
      });
      setHandlingItem(null);
      setCatatanPenanganan('');
      setNoticeMsg('Peringatan berhasil ditandai sudah ditangani.');
      await loadPeringatan();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui status peringatan.');
    } finally {
      setSubmittingId(null);
    }
  };

  const handleReopen = async (item: PeringatanRecord) => {
    setSubmittingId(item.id);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await apiFetch(`/api/peringatan/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'baru',
          catatan_penanganan: item.catatan_penanganan ?? '',
        }),
      });
      setNoticeMsg('Peringatan dibuka kembali untuk tindak lanjut.');
      await loadPeringatan();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuka kembali peringatan.');
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <StaffLayout pageTitle="Peringatan Kesehatan">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display font-bold text-2xl text-slate-900">
              Peringatan Kesehatan Otomatis
            </h2>
            <p className="text-base text-slate-600">
              Evaluasi otomatis balita BGM, 2T, indikasi stunting, gizi kurang, imunisasi terlewat, dan absen 2x berturut-turut.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => void loadPeringatan()}
            loading={loading}
          >
            <RefreshCw className="w-4 h-4" />
            <span>Sinkronkan Ulang</span>
          </Button>
        </div>

        {errorMsg && <AlertBanner tone="danger" message={errorMsg} />}
        {noticeMsg && <AlertBanner tone="normal" message={noticeMsg} />}

        {/* KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <SurfaceCard className="p-4 lg:p-5 space-y-1">
            <p className="text-sm text-slate-500">Perlu Ditangani</p>
            <p className="font-display font-bold text-2xl text-clinical-danger tabular-nums">
              {counts.baru}
            </p>
          </SurfaceCard>
          <SurfaceCard className="p-4 lg:p-5 space-y-1">
            <p className="text-sm text-slate-500">Prioritas Tinggi (BGM / 2T / Gizi)</p>
            <p className="font-display font-bold text-2xl text-slate-900 tabular-nums">
              {counts.kritis}
            </p>
          </SurfaceCard>
          <SurfaceCard className="p-4 lg:p-5 space-y-1">
            <p className="text-sm text-slate-500">Sudah Ditangani</p>
            <p className="font-display font-bold text-2xl text-clinical-normal tabular-nums">
              {counts.ditangani}
            </p>
          </SurfaceCard>
          <SurfaceCard className="p-4 lg:p-5 space-y-1">
            <p className="text-sm text-slate-500">Total Riwayat Peringatan</p>
            <p className="font-display font-bold text-2xl text-slate-900 tabular-nums">
              {counts.total}
            </p>
          </SurfaceCard>
        </div>

        {/* Filter Bar */}
        <SurfaceCard className="p-4 lg:p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center gap-3 justify-between">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'baru', label: `Perlu Ditangani (${counts.baru})` },
                  { id: 'ditangani', label: `Sudah Ditangani (${counts.ditangani})` },
                  { id: 'semua', label: `Semua (${counts.total})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-primary-500 text-white'
                      : 'bg-primary-50 text-slate-700 hover:bg-primary-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-3 flex-1 lg:max-w-xl">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama balita atau pesan..."
                  className="pl-10 min-h-[44px]"
                />
              </div>

              <select
                value={tipeFilter}
                onChange={(e) => setTipeFilter(e.target.value as 'semua' | TipePeringatan)}
                aria-label="Filter tipe peringatan"
                className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
              >
                <option value="semua">Semua Kategori</option>
                {TIPE_PERINGATAN_VALUES.map((tipe) => (
                  <option key={tipe} value={tipe}>
                    {TIPE_PERINGATAN_LABELS[tipe]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </SurfaceCard>

        {/* List Peringatan */}
        {loading ? (
          <SurfaceCard className="p-8 text-center text-slate-500">
            Mengevaluasi dan memuat daftar peringatan kesehatan...
          </SurfaceCard>
        ) : filteredItems.length === 0 ? (
          <SurfaceCard className="p-8 text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 text-clinical-normal mx-auto" />
            <p className="font-display font-bold text-lg text-slate-900">
              Tidak ada peringatan pada filter ini
            </p>
            <p className="text-sm text-slate-600">
              {statusFilter === 'baru'
                ? 'Semua balita terpantau aman atau seluruh peringatan sudah ditangani.'
                : 'Coba ubah kata kunci pencarian atau filter kategori.'}
            </p>
          </SurfaceCard>
        ) : (
          <div className="space-y-3">
            {filteredItems.map((item) => {
              const severity = SEVERITY_MAP[item.tipe];
              const isDone = item.status === 'ditangani';
              return (
                <SurfaceCard key={item.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-2 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      {isDone ? (
                        <ClinicalStatusText tone="normal" label="Sudah Ditangani" />
                      ) : severity === 'danger' ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-clinical-danger">
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          <span>{TIPE_PERINGATAN_LABELS[item.tipe]}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-clinical-warning">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>{TIPE_PERINGATAN_LABELS[item.tipe]}</span>
                        </span>
                      )}
                      {isDone && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="font-medium text-slate-700">
                            {TIPE_PERINGATAN_LABELS[item.tipe]}
                          </span>
                        </>
                      )}
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-500">
                        {formatTanggalIndonesia(item.created_at, 'd MMM yyyy')}
                      </span>
                    </div>

                    <div>
                      <div className="flex flex-wrap items-baseline gap-2">
                        <h3 className="font-display font-bold text-lg text-slate-900">
                          {item.sasaran_nama || 'Sasaran'}
                        </h3>
                        {(item.sasaran_rt || item.sasaran_rw) && (
                          <span className="text-sm text-slate-500">
                            RT {item.sasaran_rt || '-'} / RW {item.sasaran_rw || '-'}
                          </span>
                        )}
                      </div>
                      <p className="text-base text-slate-700 mt-1">{item.pesan}</p>
                    </div>

                    {isDone && (
                      <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-sm text-slate-700 space-y-1">
                        <p className="font-medium text-slate-900">
                          Ditangani oleh {item.ditangani_oleh_nama || 'Petugas'} ·{' '}
                          {formatTanggalIndonesia(item.updated_at, 'd MMM yyyy HH:mm')}
                        </p>
                        {item.catatan_penanganan ? (
                          <p>Catatan: {item.catatan_penanganan}</p>
                        ) : (
                          <p className="text-slate-500">Tanpa catatan tambahan.</p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Link
                      to={`/kms/${item.sasaran_id}`}
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 hover:border-primary-300 hover:bg-primary-50/50 text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <span>Lihat KMS</span>
                      <ArrowUpRight className="w-4 h-4" />
                    </Link>

                    {!isDone ? (
                      <Button
                        type="button"
                        variant="primary"
                        onClick={() => openHandleModal(item)}
                        disabled={submittingId === item.id}
                      >
                        <ClipboardCheck className="w-4 h-4" />
                        <span>Tandai Ditangani</span>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void handleReopen(item)}
                        loading={submittingId === item.id}
                      >
                        <RotateCcw className="w-4 h-4" />
                        <span>Buka Kembali</span>
                      </Button>
                    )}
                  </div>
                </SurfaceCard>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Tindak Lanjut Peringatan */}
      {handlingItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-handle-title"
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
        >
          <SurfaceCard className="w-full max-w-lg p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 id="modal-handle-title" className="font-display font-bold text-xl text-slate-900">
                  Catat Tindak Lanjut Peringatan
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  {handlingItem.sasaran_nama} · {TIPE_PERINGATAN_LABELS[handlingItem.tipe]}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHandlingItem(null)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Tutup modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl bg-primary-50/70 border border-primary-100 p-3.5 text-sm text-slate-800">
              {handlingItem.pesan}
            </div>

            <form onSubmit={(e) => void handleMarkDitangani(e)} className="space-y-4">
              <FormField
                label="Catatan Penanganan / Tindak Lanjut"
                htmlFor="catatan-penanganan"
                hint="Misal: Sudah dilakukan kunjungan rumah, pemberian PMT pemulihan, atau dirujuk ke Puskesmas."
              >
                <textarea
                  id="catatan-penanganan"
                  rows={4}
                  value={catatanPenanganan}
                  onChange={(e) => setCatatanPenanganan(e.target.value)}
                  placeholder="Tuliskan tindakan yang sudah dilakukan kader atau bidan..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                />
              </FormField>

              <div className="flex justify-end gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setHandlingItem(null)}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  loading={submittingId === handlingItem.id}
                >
                  <ClipboardCheck className="w-4 h-4" />
                  <span>Simpan Penanganan</span>
                </Button>
              </div>
            </form>
          </SurfaceCard>
        </div>
      )}
    </StaffLayout>
  );
}
