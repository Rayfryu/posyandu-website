import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Pencil,
  Plus,
  Save,
  Search,
  Syringe,
  X,
} from 'lucide-react';
import { StaffLayout } from '../../components/layout/StaffLayout';
import { AlertBanner, Button, FormField, Input, SurfaceCard } from '../../components/ui/Primitives';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth/context';
import { evaluasiStatusImunisasi } from '../../lib/health';
import type {
  ImunisasiBalitaSummary,
  ImunisasiMasterRecord,
  ImunisasiOverviewResponse,
} from '../../lib/types';
import { formatTanggalIndonesia } from '../../lib/utils';

export function ImunisasiPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const canRecord = user?.role === 'admin' || user?.role === 'bidan';

  const [data, setData] = useState<ImunisasiOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'balita' | 'master'>('balita');
  const [statusFilter, setStatusFilter] = useState<'semua' | 'terlewat' | 'rekomendasi' | 'lengkap'>('semua');
  const [searchInput, setSearchInput] = useState('');
  const [expandedBalitaId, setExpandedBalitaId] = useState<string | null>(null);
  const [catchupTanggal, setCatchupTanggal] = useState(() => new Date().toISOString().slice(0, 10));
  const [busyId, setBusyId] = useState<string | null>(null);

  // Modal tambah/edit master imunisasi (khusus Admin)
  const [editingMaster, setEditingMaster] = useState<Partial<ImunisasiMasterRecord> | null>(null);
  const [masterKode, setMasterKode] = useState('');
  const [masterNama, setMasterNama] = useState('');
  const [masterMin, setMasterMin] = useState('0');
  const [masterMax, setMasterMax] = useState('12');
  const [masterUrutan, setMasterUrutan] = useState('21');
  const [masterKet, setMasterKet] = useState('');
  const [savingMaster, setSavingMaster] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<ImunisasiOverviewResponse>('/api/imunisasi');
      setData(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat jadwal imunisasi.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const masterList = data?.master ?? [];
  const balitaList = data?.balitaList ?? [];

  const evaluatedBalita = useMemo(() => {
    return balitaList.map((entry) => {
      const evaluasi = evaluasiStatusImunisasi(entry.umur_bulan, masterList, entry.riwayat);
      const sudah = evaluasi.filter((e) => e.status === 'sudah_diberikan').length;
      const rekomendasi = evaluasi.filter((e) => e.status === 'direkomendasikan_sekarang').length;
      const terlewat = evaluasi.filter((e) => e.status === 'terlewat').length;
      return {
        ...entry,
        evaluasi,
        counts: { sudah, rekomendasi, terlewat },
      };
    });
  }, [balitaList, masterList]);

  const filteredBalita = useMemo(() => {
    const ql = searchInput.trim().toLowerCase();
    return evaluatedBalita.filter((b) => {
      if (statusFilter === 'terlewat' && b.counts.terlewat === 0) return false;
      if (statusFilter === 'rekomendasi' && b.counts.rekomendasi === 0) return false;
      if (statusFilter === 'lengkap' && (masterList.length === 0 || b.counts.sudah < masterList.length))
        return false;
      if (ql) {
        const mNama = b.sasaran.nama.toLowerCase().includes(ql);
        const mIbu = b.sasaran.balita_detail?.nama_ibu?.toLowerCase().includes(ql) ?? false;
        const mNik = b.sasaran.nik.includes(ql);
        if (!mNama && !mIbu && !mNik) return false;
      }
      return true;
    });
  }, [evaluatedBalita, statusFilter, searchInput, masterList.length]);

  const openMasterForm = (row?: ImunisasiMasterRecord) => {
    if (row) {
      setEditingMaster(row);
      setMasterKode(row.kode);
      setMasterNama(row.nama);
      setMasterMin(String(row.umur_min_bulan));
      setMasterMax(String(row.umur_maks_bulan));
      setMasterUrutan(String(row.urutan));
      setMasterKet(row.keterangan ?? '');
    } else {
      setEditingMaster({});
      setMasterKode('');
      setMasterNama('');
      setMasterMin('0');
      setMasterMax('12');
      setMasterUrutan(String(masterList.length + 1));
      setMasterKet('');
    }
  };

  const handleSaveMaster = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMaster(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await apiFetch('/api/imunisasi/master', {
        method: 'POST',
        body: JSON.stringify({
          id: editingMaster?.id,
          kode: masterKode.trim(),
          nama: masterNama.trim(),
          umur_min_bulan: Number(masterMin),
          umur_maks_bulan: Number(masterMax),
          urutan: Number(masterUrutan),
          keterangan: masterKet.trim(),
        }),
      });
      setEditingMaster(null);
      setNoticeMsg('Master jadwal imunisasi berhasil disimpan.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan master jadwal imunisasi.');
    } finally {
      setSavingMaster(false);
    }
  };

  const handleRecordHistoricalDose = async (
    balita: ImunisasiBalitaSummary,
    imunisasiId: string,
    namaVaksin: string
  ) => {
    if (!canRecord) return;
    setErrorMsg(null);
    setNoticeMsg(null);
    setBusyId(`${balita.sasaran.id}-${imunisasiId}`);
    try {
      await apiFetch('/api/meja-5/imunisasi', {
        method: 'POST',
        body: JSON.stringify({
          sasaran_id: balita.sasaran.id,
          imunisasi_id: imunisasiId,
          tanggal_diberikan: catchupTanggal,
          kunjungan_id: null,
          batch_no: null,
        }),
      });
      setNoticeMsg(`Imunisasi ${namaVaksin} untuk ${balita.sasaran.nama} berhasil dicatat.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mencatat riwayat imunisasi.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <StaffLayout pageTitle="Jadwal & Riwayat Imunisasi">
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display font-bold text-2xl text-slate-900">
              Jadwal & Riwayat Imunisasi Balita
            </h2>
            <p className="text-base text-slate-600">
              Pantau kelengkapan imunisasi dasar dan lanjutan Kemenkes untuk setiap balita aktif.
            </p>
          </div>

          <div className="flex items-center gap-1.5 p-1 bg-primary-50/70 rounded-xl border border-primary-100 w-fit">
            <button
              type="button"
              onClick={() => setActiveTab('balita')}
              className={`min-h-[40px] px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'balita'
                  ? 'bg-white text-primary-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Checklist Balita ({balitaList.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('master')}
              className={`min-h-[40px] px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'master'
                  ? 'bg-white text-primary-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Master Jadwal ({masterList.length})
            </button>
          </div>
        </div>

        {errorMsg && <AlertBanner tone="danger" message={errorMsg} />}
        {noticeMsg && <AlertBanner tone="normal" message={noticeMsg} />}

        {loading && !data ? (
          <SurfaceCard className="p-6 space-y-3">
            <div className="h-8 w-56 rounded-lg bg-primary-50 animate-pulse" />
            <div className="h-32 rounded-xl bg-primary-50/70 animate-pulse" />
          </SurfaceCard>
        ) : activeTab === 'balita' ? (
          <>
            <SurfaceCard className="p-4 lg:p-5 space-y-4">
              <div className="flex flex-col lg:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Cari nama balita, nama ibu, atau NIK..."
                    className="w-full min-h-[48px] pl-11 pr-4 rounded-xl border border-slate-200 bg-white text-base text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                  />
                </div>

                {canRecord && (
                  <div className="flex items-center gap-2">
                    <label htmlFor="catchup-tgl" className="text-sm font-medium text-slate-700 whitespace-nowrap">
                      Tgl Catat Susulan:
                    </label>
                    <input
                      id="catchup-tgl"
                      type="date"
                      value={catchupTanggal}
                      onChange={(e) => setCatchupTanggal(e.target.value)}
                      className="min-h-[48px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-50 rounded-xl border border-slate-200">
                {[
                  { id: 'semua', label: 'Semua Balita' },
                  { id: 'terlewat', label: 'Ada Terlewat' },
                  { id: 'rekomendasi', label: 'Direkomendasikan Bulan Ini' },
                  { id: 'lengkap', label: 'Lengkap Semua Dosis' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id as typeof statusFilter)}
                    className={`min-h-[38px] px-3.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      statusFilter === f.id
                        ? 'bg-white text-primary-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </SurfaceCard>

            {filteredBalita.length === 0 ? (
              <SurfaceCard className="p-8 text-center">
                <p className="text-base text-slate-600">
                  Tidak ada data balita yang sesuai dengan filter imunisasi ini.
                </p>
              </SurfaceCard>
            ) : (
              <div className="space-y-3">
                {filteredBalita.map((b) => {
                  const isExpanded = expandedBalitaId === b.sasaran.id;
                  return (
                    <SurfaceCard key={b.sasaran.id} className="overflow-hidden">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedBalitaId(isExpanded ? null : b.sasaran.id)
                        }
                        className="w-full p-5 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-primary-50/30 transition-colors cursor-pointer"
                      >
                        <div className="space-y-1">
                          <h3 className="font-display font-bold text-lg text-slate-900">
                            {b.sasaran.nama}
                          </h3>
                          <p className="text-sm text-slate-600 tabular-nums">
                            {b.sasaran.jenis_kelamin === 'L' ? 'Laki-laki' : 'Perempuan'} · Umur{' '}
                            {b.umur_bulan} bln · RT {b.sasaran.rt}/RW {b.sasaran.rw}
                            {b.sasaran.balita_detail?.nama_ibu
                              ? ` · Ibu: ${b.sasaran.balita_detail.nama_ibu}`
                              : ''}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-4 text-sm tabular-nums">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-clinical-normal">
                            <CheckCircle2 className="w-4 h-4" />
                            <span>
                              {b.counts.sudah}/{masterList.length} Sudah
                            </span>
                          </span>
                          {b.counts.rekomendasi > 0 && (
                            <span className="inline-flex items-center gap-1.5 font-semibold text-primary-700">
                              <Syringe className="w-4 h-4" />
                              <span>{b.counts.rekomendasi} Bulan Ini</span>
                            </span>
                          )}
                          {b.counts.terlewat > 0 && (
                            <span className="inline-flex items-center gap-1.5 font-semibold text-clinical-danger">
                              <AlertCircle className="w-4 h-4" />
                              <span>{b.counts.terlewat} Terlewat</span>
                            </span>
                          )}
                          {isExpanded ? (
                            <ChevronUp className="w-5 h-5 text-slate-500" />
                          ) : (
                            <ChevronDown className="w-5 h-5 text-slate-500" />
                          )}
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="border-t border-slate-200 bg-slate-50/50 p-4 sm:p-5">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                            {b.evaluasi.map((ev) => {
                              const key = `${b.sasaran.id}-${ev.id}`;
                              return (
                                <div
                                  key={ev.id}
                                  className="rounded-xl border border-slate-200 bg-white p-3.5 flex items-center justify-between gap-3"
                                >
                                  <div className="space-y-0.5 min-w-0">
                                    <p className="font-semibold text-sm text-slate-900 truncate">
                                      {ev.kode} · {ev.nama}
                                    </p>
                                    <p className="text-xs text-slate-500 tabular-nums">
                                      Jadwal {ev.umur_min_bulan}–{ev.umur_maks_bulan} bln
                                    </p>
                                    {ev.status === 'sudah_diberikan' && (
                                      <p className="text-xs font-semibold text-clinical-normal flex items-center gap-1">
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        <span>
                                          Diberikan{' '}
                                          {ev.tanggal_diberikan
                                            ? formatTanggalIndonesia(ev.tanggal_diberikan, 'd MMM yyyy')
                                            : ''}
                                        </span>
                                      </p>
                                    )}
                                    {ev.status === 'direkomendasikan_sekarang' && (
                                      <p className="text-xs font-semibold text-primary-700 flex items-center gap-1">
                                        <Syringe className="w-3.5 h-3.5" />
                                        <span>Direkomendasikan bulan ini</span>
                                      </p>
                                    )}
                                    {ev.status === 'terlewat' && (
                                      <p className="text-xs font-semibold text-clinical-danger flex items-center gap-1">
                                        <AlertCircle className="w-3.5 h-3.5" />
                                        <span>Terlewat jadwal</span>
                                      </p>
                                    )}
                                    {ev.status === 'belum_waktunya' && (
                                      <p className="text-xs text-slate-500 flex items-center gap-1">
                                        <Clock className="w-3.5 h-3.5" />
                                        <span>Belum waktunya</span>
                                      </p>
                                    )}
                                  </div>

                                  {canRecord && ev.status !== 'sudah_diberikan' && (
                                    <Button
                                      type="button"
                                      variant="secondary"
                                      loading={busyId === key}
                                      onClick={() =>
                                        handleRecordHistoricalDose(b, ev.id, ev.nama)
                                      }
                                    >
                                      <span>Catat</span>
                                    </Button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </SurfaceCard>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-4">
            <AlertBanner
              tone="info"
              title="Catatan Verifikasi Jadwal Kemenkes"
              message="VERIFIKASI dengan bidan/Permenkes sebelum dipakai nyata. Admin dapat memperbarui rentang umur atau menambah jenis imunisasi baru sesuai pedoman Puskesmas."
            />

            <SurfaceCard className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-display font-bold text-lg text-slate-900">
                  Daftar Master Jadwal Imunisasi
                </h3>
                {isAdmin && (
                  <Button type="button" onClick={() => openMasterForm()}>
                    <Plus className="w-4 h-4" />
                    <span>Tambah Jadwal Vaksin</span>
                  </Button>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm tabular-nums">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-600">
                      <th className="py-3 px-3 font-semibold">Urutan</th>
                      <th className="py-3 px-3 font-semibold">Kode</th>
                      <th className="py-3 px-3 font-semibold">Nama Imunisasi</th>
                      <th className="py-3 px-3 font-semibold">Rentang Umur</th>
                      <th className="py-3 px-3 font-semibold">Keterangan</th>
                      {isAdmin && <th className="py-3 px-3 font-semibold text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {masterList.map((m) => (
                      <tr key={m.id} className="hover:bg-primary-50/20">
                        <td className="py-3 px-3 text-slate-700">{m.urutan}</td>
                        <td className="py-3 px-3 font-semibold text-slate-900">{m.kode}</td>
                        <td className="py-3 px-3 font-medium text-slate-900">{m.nama}</td>
                        <td className="py-3 px-3 text-slate-700">
                          {m.umur_min_bulan}–{m.umur_maks_bulan} bln
                        </td>
                        <td className="py-3 px-3 text-slate-600">{m.keterangan || '-'}</td>
                        {isAdmin && (
                          <td className="py-3 px-3 text-right">
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => openMasterForm(m)}
                            >
                              <Pencil className="w-4 h-4" />
                              <span>Ubah</span>
                            </Button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SurfaceCard>
          </div>
        )}
      </div>

      {editingMaster && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="master-imun-title"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <SurfaceCard className="w-full max-w-lg p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 id="master-imun-title" className="font-display font-bold text-xl text-slate-900">
                {editingMaster.id ? 'Ubah Jadwal Imunisasi' : 'Tambah Jadwal Imunisasi'}
              </h3>
              <button
                type="button"
                aria-label="Tutup form master imunisasi"
                onClick={() => setEditingMaster(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-primary-50 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMaster} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <FormField label="Kode" htmlFor="mi-kode" required>
                  <Input
                    id="mi-kode"
                    required
                    value={masterKode}
                    onChange={(e) => setMasterKode(e.target.value)}
                    placeholder="contoh: PCV1"
                  />
                </FormField>
                <FormField label="Urutan" htmlFor="mi-urutan" required>
                  <Input
                    id="mi-urutan"
                    type="number"
                    min="1"
                    max="200"
                    required
                    value={masterUrutan}
                    onChange={(e) => setMasterUrutan(e.target.value)}
                  />
                </FormField>
              </div>

              <FormField label="Nama Imunisasi" htmlFor="mi-nama" required>
                <Input
                  id="mi-nama"
                  required
                  value={masterNama}
                  onChange={(e) => setMasterNama(e.target.value)}
                  placeholder="contoh: PCV 1"
                />
              </FormField>

              <div className="grid grid-cols-2 gap-4">
                <FormField label="Umur Min (bulan)" htmlFor="mi-min" required>
                  <Input
                    id="mi-min"
                    type="number"
                    min="0"
                    max="120"
                    required
                    value={masterMin}
                    onChange={(e) => setMasterMin(e.target.value)}
                  />
                </FormField>
                <FormField label="Umur Maks (bulan)" htmlFor="mi-max" required>
                  <Input
                    id="mi-max"
                    type="number"
                    min="0"
                    max="120"
                    required
                    value={masterMax}
                    onChange={(e) => setMasterMax(e.target.value)}
                  />
                </FormField>
              </div>

              <FormField label="Keterangan" htmlFor="mi-ket">
                <Input
                  id="mi-ket"
                  value={masterKet}
                  onChange={(e) => setMasterKet(e.target.value)}
                  placeholder="Catatan jadwal / dosis"
                />
              </FormField>

              <div className="flex justify-end gap-3 pt-2">
                <Button type="button" variant="outline" onClick={() => setEditingMaster(null)}>
                  Batal
                </Button>
                <Button type="submit" loading={savingMaster}>
                  <Save className="w-4 h-4" />
                  <span>Simpan</span>
                </Button>
              </div>
            </form>
          </SurfaceCard>
        </div>
      )}
    </StaffLayout>
  );
}
