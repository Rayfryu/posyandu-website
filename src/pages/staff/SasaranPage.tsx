import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  FileSpreadsheet,
  IdCard,
  KeyRound,
  LineChart,
  Pencil,
  Power,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { StaffLayout } from '../../components/layout/StaffLayout';
import { CreateParentModal } from '../../components/sasaran/CreateParentModal';
import { ParentPinModal } from '../../components/sasaran/ParentPinModal';
import { SasaranFormModal } from '../../components/sasaran/SasaranFormModal';
import { SasaranImportModal } from '../../components/sasaran/SasaranImportModal';
import {
  AlertBanner,
  Button,
  ClinicalStatusText,
  SurfaceCard,
} from '../../components/ui/Primitives';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth/context';
import { generateKartuAnakPdf } from '../../lib/pdf/generators';
import type { ParentAccountResult, SasaranRecord } from '../../lib/types';
import { formatTanggalIndonesia } from '../../lib/utils';
import { maskNik } from '../../lib/validators/auth';
import { KATEGORI_LABELS, KATEGORI_SASARAN_VALUES } from '../../lib/validators/sasaran';

interface SasaranListResponse {
  items: SasaranRecord[];
  rtOptions: string[];
  rwOptions: string[];
  counts: {
    total_aktif: number;
    balita: number;
    ibu_hamil: number;
    ibu_nifas: number;
    lansia: number;
  };
}

export function SasaranPage() {
  const { settings } = useAuth();
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [kategoriFilter, setKategoriFilter] = useState<string>('semua');
  const [rtFilter, setRtFilter] = useState<string>('semua');
  const [rwFilter, setRwFilter] = useState<string>('semua');
  const [statusFilter, setStatusFilter] = useState<string>('aktif');

  const [data, setData] = useState<SasaranListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<SasaranRecord | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [parentTarget, setParentTarget] = useState<SasaranRecord | null>(null);
  const [pinResult, setPinResult] = useState<{
    result: ParentAccountResult;
    child?: SasaranRecord | null;
  } | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<SasaranRecord | null>(null);
  const [printingCardId, setPrintingCardId] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchInput), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadSasaran = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({
        q: debouncedQuery,
        kategori: kategoriFilter,
        rt: rtFilter,
        rw: rwFilter,
        status: statusFilter,
      });
      const res = await apiFetch<SasaranListResponse>(`/api/sasaran?${params.toString()}`);
      setData(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat data sasaran.');
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, kategoriFilter, rtFilter, rwFilter, statusFilter]);

  useEffect(() => {
    void loadSasaran();
  }, [loadSasaran]);

  const handleToggleStatus = async (record: SasaranRecord) => {
    if (record.status_aktif) {
      setConfirmDeleteTarget(record);
      return;
    }

    setTogglingId(record.id);
    setErrorMsg(null);
    setBannerMsg(null);
    try {
      await apiFetch(`/api/sasaran/${record.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status_aktif: true }),
      });
      setBannerMsg(`${record.nama} diaktifkan kembali.`);
      await loadSasaran();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengubah status sasaran.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDeactivateDelete = async () => {
    if (!confirmDeleteTarget) return;
    const target = confirmDeleteTarget;
    setTogglingId(target.id);
    setErrorMsg(null);
    setBannerMsg(null);
    try {
      await apiFetch(`/api/sasaran/${target.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status_aktif: false }),
      });
      setConfirmDeleteTarget(null);
      setBannerMsg(`${target.nama} berhasil dinonaktifkan dan dihapus permanen dari database.`);
      await loadSasaran();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus data sasaran.');
    } finally {
      setTogglingId(null);
    }
  };

  const handlePrintKartuAnak = async (record: SasaranRecord) => {
    if (!settings) return;
    setPrintingCardId(record.id);
    setErrorMsg(null);
    try {
      await generateKartuAnakPdf({ child: record, settings });
    } catch {
      setErrorMsg('Gagal membuat Kartu Anak PDF.');
    } finally {
      setPrintingCardId(null);
    }
  };

  const items = data?.items ?? [];
  const counts = data?.counts ?? {
    total_aktif: 0,
    balita: 0,
    ibu_hamil: 0,
    ibu_nifas: 0,
    lansia: 0,
  };

  return (
    <StaffLayout pageTitle="Data Sasaran">
      <div className="space-y-6">
        {/* Header & Aksi Utama */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display font-bold text-2xl text-slate-900">
              Buku Induk Sasaran Posyandu
            </h2>
            <p className="text-base text-slate-600">
              Kelola data Balita, Ibu Hamil, Ibu Nifas, dan Lansia. Menonaktifkan sasaran akan
              menghapus data sasaran tersebut beserta riwayatnya dari database.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Button type="button" variant="outline" onClick={() => setImportOpen(true)}>
              <FileSpreadsheet className="w-4 h-4" />
              <span>Import Excel</span>
            </Button>
            <Button
              type="button"
              onClick={() => {
                setEditingRecord(null);
                setFormOpen(true);
              }}
            >
              <UserPlus className="w-4 h-4" />
              <span>Tambah Sasaran</span>
            </Button>
          </div>
        </div>

        {/* Ringkasan Angka Aktif */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            { label: 'Total Aktif', value: counts.total_aktif },
            { label: 'Balita', value: counts.balita },
            { label: 'Ibu Hamil', value: counts.ibu_hamil },
            { label: 'Ibu Nifas', value: counts.ibu_nifas },
            { label: 'Lansia', value: counts.lansia },
          ].map((stat) => (
            <SurfaceCard key={stat.label} className="p-4">
              <p className="text-sm text-slate-600">{stat.label}</p>
              <p className="font-display font-bold text-2xl text-slate-900 tabular-nums mt-1">
                {stat.value}
              </p>
            </SurfaceCard>
          ))}
        </div>

        {errorMsg && <AlertBanner tone="danger" message={errorMsg} />}
        {bannerMsg && <AlertBanner tone="normal" message={bannerMsg} />}

        {/* Bilah Pencarian & Filter */}
        <SurfaceCard className="p-4 lg:p-5 space-y-4">
          <div className="flex flex-col lg:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Cari nama warga, nama ibu, atau NIK..."
                className="w-full min-h-[48px] pl-11 pr-4 rounded-xl border border-slate-200 bg-white text-base text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
              />
            </div>

            <div className="grid grid-cols-3 gap-2 lg:w-[420px]">
              <select
                aria-label="Filter RT"
                value={rtFilter}
                onChange={(e) => setRtFilter(e.target.value)}
                className="min-h-[48px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800"
              >
                <option value="semua">Semua RT</option>
                {(data?.rtOptions ?? []).map((rt) => (
                  <option key={rt} value={rt}>
                    RT {rt}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter RW"
                value={rwFilter}
                onChange={(e) => setRwFilter(e.target.value)}
                className="min-h-[48px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800"
              >
                <option value="semua">Semua RW</option>
                {(data?.rwOptions ?? []).map((rw) => (
                  <option key={rw} value={rw}>
                    RW {rw}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter Status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="min-h-[48px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800"
              >
                <option value="aktif">Aktif</option>
                <option value="nonaktif">Nonaktif</option>
                <option value="semua">Semua Status</option>
              </select>
            </div>
          </div>

          {/* Filter Kategori Segmented */}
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
              Semua Kategori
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

        {/* Konten Daftar Sasaran */}
        {loading ? (
          <SurfaceCard className="p-6 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-14 rounded-xl bg-primary-50/60 animate-pulse" />
            ))}
          </SurfaceCard>
        ) : items.length === 0 ? (
          <SurfaceCard className="p-10 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-primary-50 text-primary-600 flex items-center justify-center mx-auto">
              <Users className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="font-display font-bold text-lg text-slate-900">
                Belum Ada Data Sasaran yang Cocok
              </h3>
              <p className="text-base text-slate-600 max-w-md mx-auto">
                Coba ubah kata kunci pencarian/filter atau tambahkan sasaran baru secara manual maupun
                lewat Excel.
              </p>
            </div>
            <div className="flex justify-center gap-3">
              <Button
                type="button"
                onClick={() => {
                  setEditingRecord(null);
                  setFormOpen(true);
                }}
              >
                <UserPlus className="w-4 h-4" />
                <span>Tambah Sasaran</span>
              </Button>
            </div>
          </SurfaceCard>
        ) : (
          <>
            {/* Tabel Desktop */}
            <SurfaceCard className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-primary-100 bg-primary-50/40 text-sm font-semibold text-slate-700">
                    <th className="py-3.5 px-4">Nama & Orang Tua</th>
                    <th className="py-3.5 px-4">Kategori</th>
                    <th className="py-3.5 px-4">NIK</th>
                    <th className="py-3.5 px-4">L/P · Tgl Lahir</th>
                    <th className="py-3.5 px-4">Wilayah</th>
                    <th className="py-3.5 px-4">Akun Ortu / Status</th>
                    <th className="py-3.5 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {items.map((item) => (
                    <tr key={item.id} className="hover:bg-primary-50/25 transition-colors">
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-base text-slate-900">{item.nama}</p>
                        {item.balita_detail?.nama_ibu && (
                          <p className="text-xs text-slate-500">
                            Ibu: {item.balita_detail.nama_ibu}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-slate-700">
                        {KATEGORI_LABELS[item.kategori]}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700">
                        {maskNik(item.nik)}
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 tabular-nums">
                        {item.jenis_kelamin} · {formatTanggalIndonesia(item.tgl_lahir, 'd MMM yyyy')}
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 tabular-nums">
                        RT {item.rt} / RW {item.rw}
                      </td>
                      <td className="py-3.5 px-4">
                        {!item.status_aktif ? (
                          <ClinicalStatusText tone="danger" label="Nonaktif" />
                        ) : item.kategori === 'balita' ? (
                          item.parent_account ? (
                            <ClinicalStatusText
                              tone="normal"
                              label={`Ortu: ${item.parent_account.no_hp}`}
                            />
                          ) : (
                            <span className="text-slate-500">Belum ada akun ortu</span>
                          )
                        ) : (
                          <ClinicalStatusText tone="normal" label="Aktif" />
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-2">
                          {item.kategori === 'balita' && (
                            <>
                              <Link
                                to={`/kms/${item.id}`}
                                className="min-h-[40px] px-3 rounded-lg border border-primary-200 bg-white text-primary-700 hover:bg-primary-50 font-semibold text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
                              >
                                <LineChart className="w-3.5 h-3.5" />
                                <span>KMS</span>
                              </Link>
                              <button
                                type="button"
                                disabled={printingCardId === item.id}
                                onClick={() => void handlePrintKartuAnak(item)}
                                className="min-h-[40px] px-3 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-medium text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                              >
                                <IdCard className="w-3.5 h-3.5" />
                                <span>Kartu PDF</span>
                              </button>
                            </>
                          )}
                          {item.kategori === 'balita' && item.status_aktif && !item.parent_account && (
                            <button
                              type="button"
                              onClick={() => setParentTarget(item)}
                              className="min-h-[40px] px-3 rounded-lg border border-primary-200 bg-primary-50 text-primary-700 hover:bg-primary-100 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              <span>Buat Akun Ortu</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRecord(item);
                              setFormOpen(true);
                            }}
                            className="min-h-[40px] px-3 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-medium text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Ubah</span>
                          </button>
                          <button
                            type="button"
                            disabled={togglingId === item.id}
                            onClick={() => void handleToggleStatus(item)}
                            className="min-h-[40px] px-3 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-medium text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                          >
                            <Power className="w-3.5 h-3.5" />
                            <span>{item.status_aktif ? 'Nonaktifkan' : 'Aktifkan'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </SurfaceCard>

            {/* Daftar Kartu Mobile */}
            <div className="lg:hidden space-y-3">
              {items.map((item) => (
                <SurfaceCard key={item.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="font-display font-bold text-lg text-slate-900">{item.nama}</p>
                      <p className="text-sm text-slate-600">
                        {KATEGORI_LABELS[item.kategori]} · {item.jenis_kelamin} ·{' '}
                        {formatTanggalIndonesia(item.tgl_lahir, 'd MMM yyyy')}
                      </p>
                      <p className="text-xs font-mono tabular-nums text-slate-500">
                        NIK {maskNik(item.nik)} · RT {item.rt}/RW {item.rw}
                      </p>
                    </div>
                    {!item.status_aktif && <ClinicalStatusText tone="danger" label="Nonaktif" />}
                  </div>

                  {item.balita_detail?.nama_ibu && (
                    <p className="text-sm text-slate-700">
                      Ibu: {item.balita_detail.nama_ibu}
                      {item.parent_account ? ` · Akun Ortu (${item.parent_account.no_hp})` : ''}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                    {item.kategori === 'balita' && (
                      <>
                        <Link
                          to={`/kms/${item.id}`}
                          className="min-h-[44px] px-3 rounded-xl border border-primary-200 bg-white text-primary-700 hover:bg-primary-50 font-semibold text-sm inline-flex items-center justify-center gap-1.5"
                        >
                          <LineChart className="w-4 h-4" />
                          <span>KMS</span>
                        </Link>
                        <Button
                          type="button"
                          variant="outline"
                          loading={printingCardId === item.id}
                          onClick={() => void handlePrintKartuAnak(item)}
                          className="text-sm"
                        >
                          <IdCard className="w-4 h-4" />
                          <span>Kartu PDF</span>
                        </Button>
                      </>
                    )}
                    {item.kategori === 'balita' && item.status_aktif && !item.parent_account && (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setParentTarget(item)}
                        className="flex-1 text-sm"
                      >
                        <KeyRound className="w-4 h-4" />
                        <span>Buat Akun Ortu</span>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setEditingRecord(item);
                        setFormOpen(true);
                      }}
                      className="flex-1 text-sm"
                    >
                      <Pencil className="w-4 h-4" />
                      <span>Ubah</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={togglingId === item.id}
                      onClick={() => void handleToggleStatus(item)}
                      className="text-sm"
                    >
                      <Power className="w-4 h-4" />
                      <span>{item.status_aktif ? 'Nonaktifkan' : 'Aktifkan'}</span>
                    </Button>
                  </div>
                </SurfaceCard>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Modal Tambah / Ubah Sasaran */}
      {formOpen && (
        <SasaranFormModal
          editing={editingRecord}
          onClose={() => {
            setFormOpen(false);
            setEditingRecord(null);
          }}
          onSaved={({ item, parentAccount }) => {
            setFormOpen(false);
            setEditingRecord(null);
            setBannerMsg(`Data sasaran ${item.nama} berhasil disimpan.`);
            if (parentAccount) {
              setPinResult({ result: parentAccount, child: item });
            }
            void loadSasaran();
          }}
        />
      )}

      {/* Modal Import Excel */}
      {importOpen && (
        <SasaranImportModal
          onClose={() => setImportOpen(false)}
          onImported={(summary) => {
            setImportOpen(false);
            setBannerMsg(summary);
            void loadSasaran();
          }}
        />
      )}

      {/* Modal Buat Akun Orang Tua */}
      {parentTarget && (
        <CreateParentModal
          sasaran={parentTarget}
          onClose={() => setParentTarget(null)}
          onSuccess={(result) => {
            const targetChild = parentTarget;
            setParentTarget(null);
            setPinResult({ result, child: targetChild });
            void loadSasaran();
          }}
        />
      )}

      {/* Modal PIN Awal 6 Digit (Tampil Sekali) */}
      {pinResult && (
        <ParentPinModal
          result={pinResult.result}
          childRecord={pinResult.child}
          onClose={() => setPinResult(null)}
        />
      )}

      {/* Modal Konfirmasi Nonaktifkan & Hapus dari Database */}
      {confirmDeleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-sasaran-title"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <SurfaceCard className="w-full max-w-md p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-red-50 text-clinical-danger flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3
                  id="confirm-delete-sasaran-title"
                  className="font-display font-bold text-lg text-slate-900"
                >
                  Nonaktifkan &amp; Hapus Sasaran?
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Data <strong>{confirmDeleteTarget.nama}</strong> ({KATEGORI_LABELS[confirmDeleteTarget.kategori]}) akan{' '}
                  <strong>dihapus permanen dari database</strong> beserta seluruh riwayat pengukuran dan pelayanannya.
                </p>
              </div>
            </div>
            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={togglingId === confirmDeleteTarget.id}
                onClick={() => setConfirmDeleteTarget(null)}
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="danger"
                loading={togglingId === confirmDeleteTarget.id}
                onClick={() => void handleConfirmDeactivateDelete()}
              >
                <Trash2 className="w-4 h-4" />
                <span>Ya, Nonaktifkan &amp; Hapus</span>
              </Button>
            </div>
          </SurfaceCard>
        </div>
      )}
    </StaffLayout>
  );
}
