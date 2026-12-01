import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  HeartPulse,
  Pill,
  Save,
  ShieldCheck,
  Syringe,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  evaluasiStatusImunisasi,
  getToneBBU,
  getToneBBTB,
  getToneTBU,
  type StatusJadwalImunisasi,
} from '../../lib/health';
import type {
  ImunisasiMasterRecord,
  JenisVitamin,
  Meja5QueueItem,
} from '../../lib/types';
import { formatTanggalIndonesia } from '../../lib/utils';
import { JENIS_VITAMIN_LABELS } from '../../lib/validators/meja5';
import { KATEGORI_LABELS } from '../../lib/validators/sasaran';
import {
  AlertBanner,
  Button,
  ClinicalStatusText,
  FormField,
  Input,
  SurfaceCard,
} from '../ui/Primitives';

const STATUS_IMUNISASI_META: Record<
  StatusJadwalImunisasi,
  { label: string; textClass: string; icon: React.ReactNode }
> = {
  sudah_diberikan: {
    label: 'Sudah diberikan',
    textClass: 'text-clinical-normal',
    icon: <CheckCircle2 className="w-4 h-4 shrink-0" />,
  },
  direkomendasikan_sekarang: {
    label: 'Direkomendasikan bulan ini',
    textClass: 'text-primary-700',
    icon: <Syringe className="w-4 h-4 shrink-0" />,
  },
  terlewat: {
    label: 'Terlewat jadwal',
    textClass: 'text-clinical-danger',
    icon: <AlertCircle className="w-4 h-4 shrink-0" />,
  },
  belum_waktunya: {
    label: 'Belum waktunya',
    textClass: 'text-slate-500',
    icon: <Clock className="w-4 h-4 shrink-0" />,
  },
};

export function Meja5ServiceModal({
  item,
  sesiTanggal,
  imunisasiMaster,
  canWrite,
  onClose,
  onUpdated,
}: {
  item: Meja5QueueItem;
  sesiTanggal: string;
  imunisasiMaster: ImunisasiMasterRecord[];
  canWrite: boolean;
  onClose: () => void;
  onUpdated: (message?: string) => Promise<void>;
}) {
  const kategori = item.sasaran.kategori;
  const isBalita = kategori === 'balita';
  const isIbu = kategori === 'ibu_hamil' || kategori === 'ibu_nifas';
  const isLansia = kategori === 'lansia';

  const [balitaTab, setBalitaTab] = useState<'imunisasi' | 'vitamin'>('imunisasi');
  const [tanggalInput, setTanggalInput] = useState(sesiTanggal);
  const [batchNo, setBatchNo] = useState('');
  const [showAllImunisasi, setShowAllImunisasi] = useState(false);

  // State pemeriksaan ibu (ANC / Nifas)
  const [keluhan, setKeluhan] = useState(item.pemeriksaanIbu?.data_hasil.keluhan ?? '');
  const [hbGdl, setHbGdl] = useState(
    item.pemeriksaanIbu?.data_hasil.hb_gdl !== null &&
      item.pemeriksaanIbu?.data_hasil.hb_gdl !== undefined
      ? String(item.pemeriksaanIbu.data_hasil.hb_gdl)
      : ''
  );
  const [proteinUrin, setProteinUrin] = useState(
    item.pemeriksaanIbu?.data_hasil.protein_urin ?? ''
  );
  const [kondisiIbu, setKondisiIbu] = useState(
    item.pemeriksaanIbu?.data_hasil.kondisi_ibu ?? ''
  );
  const [tindakan, setTindakan] = useState(item.pemeriksaanIbu?.data_hasil.tindakan ?? '');
  const [tabletFe, setTabletFe] = useState(
    String(item.pemeriksaanIbu?.tablet_fe_diberikan ?? (kategori === 'ibu_hamil' ? 30 : 0))
  );
  const [rujukan, setRujukan] = useState(Boolean(item.pemeriksaanIbu?.rujukan));
  const [tujuanRujukan, setTujuanRujukan] = useState(item.pemeriksaanIbu?.tujuan_rujukan ?? '');

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  useEffect(() => {
    setKeluhan(item.pemeriksaanIbu?.data_hasil.keluhan ?? '');
    setHbGdl(
      item.pemeriksaanIbu?.data_hasil.hb_gdl !== null &&
        item.pemeriksaanIbu?.data_hasil.hb_gdl !== undefined
        ? String(item.pemeriksaanIbu.data_hasil.hb_gdl)
        : ''
    );
    setProteinUrin(item.pemeriksaanIbu?.data_hasil.protein_urin ?? '');
    setKondisiIbu(item.pemeriksaanIbu?.data_hasil.kondisi_ibu ?? '');
    setTindakan(item.pemeriksaanIbu?.data_hasil.tindakan ?? '');
    setTabletFe(
      String(item.pemeriksaanIbu?.tablet_fe_diberikan ?? (kategori === 'ibu_hamil' ? 30 : 0))
    );
    setRujukan(Boolean(item.pemeriksaanIbu?.rujukan));
    setTujuanRujukan(item.pemeriksaanIbu?.tujuan_rujukan ?? '');
  }, [item, kategori]);

  const evaluasiImunisasi = useMemo(() => {
    if (!isBalita) return [];
    return evaluasiStatusImunisasi(item.umur_bulan, imunisasiMaster, item.imunisasiRiwayat);
  }, [isBalita, item.umur_bulan, imunisasiMaster, item.imunisasiRiwayat]);

  const priorityImunisasi = useMemo(
    () =>
      evaluasiImunisasi.filter(
        (ev) => ev.status === 'direkomendasikan_sekarang' || ev.status === 'terlewat'
      ),
    [evaluasiImunisasi]
  );

  const visibleImunisasi = showAllImunisasi ? evaluasiImunisasi : priorityImunisasi;

  const riwayatByImunisasiId = useMemo(() => {
    const map = new Map<string, Meja5QueueItem['imunisasiRiwayat'][number]>();
    for (const r of item.imunisasiRiwayat) {
      if (!map.has(r.imunisasi_id)) {
        map.set(r.imunisasi_id, r);
      }
    }
    return map;
  }, [item.imunisasiRiwayat]);

  const handleCatatImunisasi = async (imunisasiId: string, label: string) => {
    if (!canWrite) return;
    setErrorMsg(null);
    setFeedbackMsg(null);
    setBusyKey(`imun-${imunisasiId}`);
    try {
      await apiFetch('/api/meja-5/imunisasi', {
        method: 'POST',
        body: JSON.stringify({
          sasaran_id: item.sasaran.id,
          imunisasi_id: imunisasiId,
          tanggal_diberikan: tanggalInput || sesiTanggal,
          kunjungan_id: item.kunjungan_id,
          batch_no: batchNo.trim() || null,
        }),
      });
      setBatchNo('');
      setFeedbackMsg(`Imunisasi ${label} berhasil dicatat.`);
      await onUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mencatat imunisasi.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleHapusImunisasi = async (riwayatId: string, label: string) => {
    if (!canWrite) return;
    setErrorMsg(null);
    setFeedbackMsg(null);
    setBusyKey(`del-imun-${riwayatId}`);
    try {
      await apiFetch(`/api/meja-5/imunisasi/${riwayatId}`, { method: 'DELETE' });
      setFeedbackMsg(`Catatan imunisasi ${label} dihapus.`);
      await onUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus catatan imunisasi.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCatatVitamin = async (jenis: JenisVitamin) => {
    if (!canWrite) return;
    setErrorMsg(null);
    setFeedbackMsg(null);
    setBusyKey(`vit-${jenis}`);
    try {
      await apiFetch('/api/meja-5/vitamin', {
        method: 'POST',
        body: JSON.stringify({
          sasaran_id: item.sasaran.id,
          jenis,
          tanggal: tanggalInput || sesiTanggal,
          kunjungan_id: item.kunjungan_id,
        }),
      });
      setFeedbackMsg(`${JENIS_VITAMIN_LABELS[jenis]} berhasil dicatat.`);
      await onUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mencatat pemberian vitamin.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleHapusVitamin = async (vitaminId: string) => {
    if (!canWrite) return;
    setErrorMsg(null);
    setFeedbackMsg(null);
    setBusyKey(`del-vit-${vitaminId}`);
    try {
      await apiFetch(`/api/meja-5/vitamin/${vitaminId}`, { method: 'DELETE' });
      setFeedbackMsg('Catatan vitamin/obat cacing dihapus.');
      await onUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus catatan vitamin.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSavePemeriksaanIbu = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite || !isIbu) return;
    setErrorMsg(null);
    setFeedbackMsg(null);
    setBusyKey('save-ibu');
    try {
      const hbParsed = hbGdl.trim() === '' ? null : Number(hbGdl.replace(',', '.'));
      await apiFetch('/api/meja-5/pemeriksaan-ibu', {
        method: 'POST',
        body: JSON.stringify({
          kunjungan_id: item.kunjungan_id,
          jenis: kategori === 'ibu_hamil' ? 'anc' : 'nifas',
          tablet_fe_diberikan: Number(tabletFe) || 0,
          rujukan,
          tujuan_rujukan: rujukan ? tujuanRujukan.trim() : '',
          data_hasil: {
            keluhan: keluhan.trim(),
            hb_gdl: hbParsed !== null && Number.isFinite(hbParsed) ? hbParsed : null,
            protein_urin: proteinUrin.trim(),
            kondisi_ibu: kondisiIbu.trim(),
            tindakan: tindakan.trim(),
          },
        }),
      });
      setFeedbackMsg(
        `Pemeriksaan ${kategori === 'ibu_hamil' ? 'ANC Ibu Hamil' : 'Ibu Nifas'} berhasil disimpan.`
      );
      await onUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan pemeriksaan ibu.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleSelesai = async () => {
    if (!canWrite) return;
    setErrorMsg(null);
    setFeedbackMsg(null);
    setBusyKey('toggle-selesai');
    try {
      await apiFetch('/api/meja-5/selesai', {
        method: 'POST',
        body: JSON.stringify({
          kunjungan_id: item.kunjungan_id,
          selesai: !item.selesai_meja5,
        }),
      });
      await onUpdated(
        !item.selesai_meja5
          ? `Layanan Meja 5 untuk ${item.sasaran.nama} ditandai selesai.`
          : `Status selesai Meja 5 untuk ${item.sasaran.nama} dibatalkan.`
      );
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui status Meja 5.');
    } finally {
      setBusyKey(null);
    }
  };

  const peng = item.pengukuran;
  const hg = item.hasilGizi;

  const isHipertensi =
    peng &&
    ((peng.tekanan_darah_sistol !== null && peng.tekanan_darah_sistol >= 140) ||
      (peng.tekanan_darah_diastol !== null && peng.tekanan_darah_diastol >= 90));
  const isHiperglikemia = peng && peng.gula_darah !== null && peng.gula_darah >= 200;

  const vitaminOptions: JenisVitamin[] = isBalita
    ? ['vit_a_biru', 'vit_a_merah', 'obat_cacing']
    : isIbu
      ? ['tablet_fe', 'vit_a_nifas']
      : ['tablet_fe'];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="meja5-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
    >
      <SurfaceCard className="w-full max-w-3xl p-6 sm:p-8 my-auto max-h-[92vh] overflow-y-auto space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 id="meja5-modal-title" className="font-display font-bold text-xl text-slate-900">
              Meja 5 · {item.sasaran.nama}
            </h2>
            <p className="text-sm text-slate-600 tabular-nums">
              {KATEGORI_LABELS[kategori]} ·{' '}
              {item.sasaran.jenis_kelamin === 'L' ? 'Laki-laki' : 'Perempuan'}
              {isBalita ? ` · Umur ${item.umur_bulan} bulan` : ''} · RT {item.sasaran.rt}/RW{' '}
              {item.sasaran.rw}
              {item.sasaran.nama_ibu ? ` · Ibu: ${item.sasaran.nama_ibu}` : ''}
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup layanan Meja 5"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-primary-50 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!canWrite && (
          <AlertBanner
            tone="info"
            title="Mode Baca Saja"
            message="Hanya Bidan dan Admin yang dapat mencatat atau mengubah layanan medis (imunisasi, vitamin, pemeriksaan ibu/lansia) di Meja 5."
          />
        )}

        {/* Ringkasan Meja 2 */}
        <div className="rounded-xl border border-primary-100 bg-primary-50/40 p-4 space-y-2 text-sm">
          <p className="font-semibold text-slate-800">Ringkasan Hasil Meja 2</p>
          {peng ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-slate-800 tabular-nums">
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
                {peng.lila_cm !== null && (
                  <span>
                    LiLA: <strong>{peng.lila_cm} cm</strong>
                  </span>
                )}
                {peng.tekanan_darah_sistol !== null && peng.tekanan_darah_diastol !== null && (
                  <span>
                    TD:{' '}
                    <strong>
                      {peng.tekanan_darah_sistol}/{peng.tekanan_darah_diastol} mmHg
                    </strong>
                  </span>
                )}
                {peng.gula_darah !== null && (
                  <span>
                    Gula Darah: <strong>{peng.gula_darah} mg/dL</strong>
                  </span>
                )}
                {peng.tfu_cm !== null && (
                  <span>
                    TFU: <strong>{peng.tfu_cm} cm</strong>
                  </span>
                )}
                {peng.djj !== null && (
                  <span>
                    DJJ: <strong>{peng.djj} bpm</strong>
                  </span>
                )}
              </div>

              {hg && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 border-t border-primary-100/80">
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
                      label={`BB/U: ${hg.status_bbu}`}
                    />
                  )}
                  {hg.status_tbu && (
                    <ClinicalStatusText
                      tone={getToneTBU(hg.z_tbu)}
                      label={`TB/U: ${hg.status_tbu}`}
                    />
                  )}
                  {hg.status_bbtb && (
                    <ClinicalStatusText
                      tone={getToneBBTB(hg.z_bbtb)}
                      label={`BB/TB: ${hg.status_bbtb}`}
                    />
                  )}
                  {(hg.flag_2t || hg.flag_bgm) && (
                    <span className="inline-flex items-center gap-1 text-sm font-bold text-clinical-danger">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{hg.flag_2t && hg.flag_bgm ? '2T & BGM' : hg.flag_2t ? '2T' : 'BGM'}</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          ) : (
            <p className="text-slate-600">Belum ada data penimbangan di Meja 2 pada sesi ini.</p>
          )}
        </div>

        {errorMsg && <AlertBanner tone="danger" message={errorMsg} />}
        {feedbackMsg && <AlertBanner tone="normal" message={feedbackMsg} />}

        {/* AREA KHUSUS BALITA: Imunisasi & Vitamin */}
        {isBalita && (
          <div className="space-y-4">
            <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl border border-slate-200 w-fit">
              <button
                type="button"
                onClick={() => setBalitaTab('imunisasi')}
                className={`min-h-[40px] px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-2 ${
                  balitaTab === 'imunisasi'
                    ? 'bg-white text-primary-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Syringe className="w-4 h-4" />
                <span>Imunisasi ({item.imunisasiRiwayat.length}/{imunisasiMaster.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setBalitaTab('vitamin')}
                className={`min-h-[40px] px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-2 ${
                  balitaTab === 'vitamin'
                    ? 'bg-white text-primary-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Pill className="w-4 h-4" />
                <span>Vitamin & Obat Cacing ({item.vitaminRiwayat.length})</span>
              </button>
            </div>

            {canWrite && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <FormField label="Tanggal Pemberian" htmlFor="m5-tgl">
                  <Input
                    id="m5-tgl"
                    type="date"
                    value={tanggalInput}
                    onChange={(e) => setTanggalInput(e.target.value)}
                  />
                </FormField>
                {balitaTab === 'imunisasi' && (
                  <FormField
                    label="Nomor Batch Vaksin (Opsional)"
                    htmlFor="m5-batch"
                    hint="Contoh: VAC-2026-01"
                  >
                    <Input
                      id="m5-batch"
                      placeholder="Opsional"
                      maxLength={60}
                      value={batchNo}
                      onChange={(e) => setBatchNo(e.target.value)}
                    />
                  </FormField>
                )}
              </div>
            )}

            {balitaTab === 'imunisasi' ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-800">
                    {showAllImunisasi
                      ? `Seluruh Jadwal Imunisasi (${evaluasiImunisasi.length})`
                      : `Prioritas Bulan Ini & Terlewat (${priorityImunisasi.length})`}
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowAllImunisasi((v) => !v)}
                    className="text-sm font-semibold text-primary-700 hover:underline cursor-pointer"
                  >
                    {showAllImunisasi
                      ? 'Tampilkan hanya prioritas'
                      : `Lihat semua ${evaluasiImunisasi.length} jenis imunisasi`}
                  </button>
                </div>

                {visibleImunisasi.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 p-4 text-sm text-slate-600 flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-clinical-normal shrink-0" />
                    <span>
                      Tidak ada imunisasi yang direkomendasikan atau terlewat untuk umur{' '}
                      {item.umur_bulan} bulan. Klik &quot;Lihat semua&quot; untuk melihat jadwal
                      lengkap.
                    </span>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 overflow-hidden">
                    {visibleImunisasi.map((ev) => {
                      const meta = STATUS_IMUNISASI_META[ev.status];
                      const riw = riwayatByImunisasiId.get(ev.id);
                      const isBusy =
                        busyKey === `imun-${ev.id}` || (riw && busyKey === `del-imun-${riw.id}`);
                      return (
                        <div
                          key={ev.id}
                          className="p-3.5 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="space-y-0.5">
                            <p className="font-semibold text-slate-900">
                              {ev.kode} — {ev.nama}
                            </p>
                            <p className="text-xs text-slate-500 tabular-nums">
                              Jadwal: {ev.umur_min_bulan}–{ev.umur_maks_bulan} bln
                              {ev.keterangan ? ` · ${ev.keterangan}` : ''}
                            </p>
                            <p className={`text-xs font-semibold flex items-center gap-1.5 ${meta.textClass}`}>
                              {meta.icon}
                              <span>
                                {meta.label}
                                {ev.tanggal_diberikan
                                  ? ` · ${formatTanggalIndonesia(ev.tanggal_diberikan, 'd MMM yyyy')}`
                                  : ''}
                                {riw?.batch_no ? ` · Batch ${riw.batch_no}` : ''}
                              </span>
                            </p>
                          </div>

                          {canWrite && (
                            <div className="shrink-0">
                              {ev.status === 'sudah_diberikan' && riw ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  loading={Boolean(isBusy)}
                                  onClick={() => handleHapusImunisasi(riw.id, ev.nama)}
                                >
                                  <Trash2 className="w-4 h-4 text-clinical-danger" />
                                  <span>Hapus</span>
                                </Button>
                              ) : (
                                <Button
                                  type="button"
                                  variant={
                                    ev.status === 'direkomendasikan_sekarang' ||
                                    ev.status === 'terlewat'
                                      ? 'primary'
                                      : 'secondary'
                                  }
                                  loading={Boolean(isBusy)}
                                  onClick={() => handleCatatImunisasi(ev.id, ev.nama)}
                                >
                                  <Syringe className="w-4 h-4" />
                                  <span>Catat Diberikan</span>
                                </Button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {canWrite && (
                  <div className="flex flex-wrap gap-2.5">
                    {vitaminOptions.map((jenis) => (
                      <Button
                        key={jenis}
                        type="button"
                        variant="secondary"
                        loading={busyKey === `vit-${jenis}`}
                        onClick={() => handleCatatVitamin(jenis)}
                      >
                        <Pill className="w-4 h-4" />
                        <span>Catat {JENIS_VITAMIN_LABELS[jenis]}</span>
                      </Button>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  <p className="text-sm font-semibold text-slate-800">
                    Riwayat Vitamin & Obat Cacing
                  </p>
                  {item.vitaminRiwayat.length === 0 ? (
                    <p className="text-sm text-slate-500">Belum ada riwayat pemberian tercatat.</p>
                  ) : (
                    <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 overflow-hidden">
                      {item.vitaminRiwayat.map((v) => (
                        <div
                          key={v.id}
                          className="p-3 bg-white flex items-center justify-between gap-3 text-sm"
                        >
                          <div>
                            <p className="font-semibold text-slate-900">
                              {JENIS_VITAMIN_LABELS[v.jenis]}
                            </p>
                            <p className="text-xs text-slate-500 tabular-nums">
                              {formatTanggalIndonesia(v.tanggal, 'd MMM yyyy')}
                            </p>
                          </div>
                          {canWrite && (
                            <Button
                              type="button"
                              variant="outline"
                              loading={busyKey === `del-vit-${v.id}`}
                              onClick={() => handleHapusVitamin(v.id)}
                            >
                              <Trash2 className="w-4 h-4 text-clinical-danger" />
                              <span>Hapus</span>
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* AREA KHUSUS IBU HAMIL / NIFAS */}
        {isIbu && (
          <div className="space-y-5">
            {peng?.lila_cm !== null && peng?.lila_cm !== undefined && peng.lila_cm < 23.5 && (
              <AlertBanner
                tone="warning"
                title="Indikasi Risiko KEK"
                message={`LiLA terukur ${peng.lila_cm} cm (< 23.5 cm). Mohon evaluasi pemberian PMT ibu hamil dan pemantauan lanjutan.`}
              />
            )}

            <form onSubmit={handleSavePemeriksaanIbu} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <FormField label="Kadar Hb (g/dL)" htmlFor="m5-hb" hint="Anemia bila < 11 g/dL">
                  <Input
                    id="m5-hb"
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    min="3"
                    max="22"
                    disabled={!canWrite}
                    placeholder="contoh: 11.8"
                    value={hbGdl}
                    onChange={(e) => setHbGdl(e.target.value)}
                  />
                </FormField>

                <FormField label="Protein Urin" htmlFor="m5-protein">
                  <Input
                    id="m5-protein"
                    disabled={!canWrite}
                    placeholder="Negatif / +1 / +2"
                    value={proteinUrin}
                    onChange={(e) => setProteinUrin(e.target.value)}
                  />
                </FormField>

                <FormField label="Tablet Fe Diberikan" htmlFor="m5-fe">
                  <Input
                    id="m5-fe"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    max="180"
                    disabled={!canWrite}
                    value={tabletFe}
                    onChange={(e) => setTabletFe(e.target.value)}
                  />
                </FormField>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField label="Keluhan Ibu" htmlFor="m5-keluhan">
                  <Input
                    id="m5-keluhan"
                    disabled={!canWrite}
                    placeholder="Misal: pusing ringan, mual, atau tidak ada keluhan"
                    value={keluhan}
                    onChange={(e) => setKeluhan(e.target.value)}
                  />
                </FormField>

                <FormField
                  label={kategori === 'ibu_hamil' ? 'Kondisi Kehamilan' : 'Kondisi Ibu Nifas'}
                  htmlFor="m5-kondisi"
                >
                  <Input
                    id="m5-kondisi"
                    disabled={!canWrite}
                    placeholder="Misal: baik, tekanan darah stabil"
                    value={kondisiIbu}
                    onChange={(e) => setKondisiIbu(e.target.value)}
                  />
                </FormField>
              </div>

              <FormField label="Tindakan / Terapi Bidan" htmlFor="m5-tindakan">
                <Input
                  id="m5-tindakan"
                  disabled={!canWrite}
                  placeholder="Misal: edukasi gizi, pemberian tablet tambah darah & vitamin"
                  value={tindakan}
                  onChange={(e) => setTindakan(e.target.value)}
                />
              </FormField>

              <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canWrite}
                    checked={rujukan}
                    onChange={(e) => setRujukan(e.target.checked)}
                    className="w-5 h-5 rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                  />
                  <span className="font-semibold text-slate-800">
                    Perlu Rujukan ke Puskesmas / Rumah Sakit
                  </span>
                </label>

                {rujukan && (
                  <FormField label="Tujuan Rujukan" htmlFor="m5-tujuan">
                    <Input
                      id="m5-tujuan"
                      disabled={!canWrite}
                      placeholder="Contoh: Puskesmas Pembina / Poli KIA RSUD"
                      value={tujuanRujukan}
                      onChange={(e) => setTujuanRujukan(e.target.value)}
                    />
                  </FormField>
                )}
              </div>

              {canWrite && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-2">
                    {vitaminOptions.map((jenis) => (
                      <Button
                        key={jenis}
                        type="button"
                        variant="outline"
                        loading={busyKey === `vit-${jenis}`}
                        onClick={() => handleCatatVitamin(jenis)}
                      >
                        <Pill className="w-4 h-4" />
                        <span>Catat {JENIS_VITAMIN_LABELS[jenis]}</span>
                      </Button>
                    ))}
                  </div>
                  <Button type="submit" loading={busyKey === 'save-ibu'}>
                    <Save className="w-4 h-4" />
                    <span>Simpan Pemeriksaan {kategori === 'ibu_hamil' ? 'ANC' : 'Nifas'}</span>
                  </Button>
                </div>
              )}
            </form>
          </div>
        )}

        {/* AREA KHUSUS LANSIA */}
        {isLansia && (
          <div className="space-y-4">
            {isHipertensi && (
              <AlertBanner
                tone="danger"
                title="Tekanan Darah Tinggi Terdeteksi"
                message={`Tekanan darah ${peng?.tekanan_darah_sistol}/${peng?.tekanan_darah_diastol} mmHg (≥ 140/90). Lakukan evaluasi pengobatan hipertensi atau rujukan ke Puskesmas.`}
              />
            )}
            {isHiperglikemia && (
              <AlertBanner
                tone="warning"
                title="Gula Darah Sewaktu Tinggi"
                message={`Gula darah sewaktu terukur ${peng?.gula_darah} mg/dL (≥ 200 mg/dL). Jadwalkan pemeriksaan ulang atau rujuk ke fasilitas kesehatan.`}
              />
            )}

            <div className="rounded-xl border border-slate-200 p-4 space-y-2 text-sm text-slate-700">
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <HeartPulse className="w-4 h-4 text-primary-600" />
                <span>Catatan Layanan Lansia Meja 5</span>
              </div>
              <p>
                Periksa hasil tekanan darah dan gula darah sewaktu dari Meja 2 di atas, berikan
                suplementasi bila diperlukan, lalu tandai selesai Meja 5 setelah konsultasi selesai.
              </p>
              {peng?.catatan && (
                <p className="text-slate-600">Catatan Meja 2: {peng.catatan}</p>
              )}
            </div>

            {canWrite && (
              <div className="flex flex-wrap gap-2">
                {vitaminOptions.map((jenis) => (
                  <Button
                    key={jenis}
                    type="button"
                    variant="secondary"
                    loading={busyKey === `vit-${jenis}`}
                    onClick={() => handleCatatVitamin(jenis)}
                  >
                    <Pill className="w-4 h-4" />
                    <span>Catat {JENIS_VITAMIN_LABELS[jenis]}</span>
                  </Button>
                ))}
              </div>
            )}

            {item.vitaminRiwayat.length > 0 && (
              <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 overflow-hidden">
                {item.vitaminRiwayat.map((v) => (
                  <div
                    key={v.id}
                    className="p-3 bg-white flex items-center justify-between gap-3 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">{JENIS_VITAMIN_LABELS[v.jenis]}</p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {formatTanggalIndonesia(v.tanggal, 'd MMM yyyy')}
                      </p>
                    </div>
                    {canWrite && (
                      <Button
                        type="button"
                        variant="outline"
                        loading={busyKey === `del-vit-${v.id}`}
                        onClick={() => handleHapusVitamin(v.id)}
                      >
                        <Trash2 className="w-4 h-4 text-clinical-danger" />
                        <span>Hapus</span>
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Footer Modal */}
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-4 border-t border-slate-100">
          <Button type="button" variant="outline" onClick={onClose}>
            Tutup
          </Button>
          {canWrite && (
            <Button
              type="button"
              variant={item.selesai_meja5 ? 'outline' : 'primary'}
              size="lg"
              loading={busyKey === 'toggle-selesai'}
              onClick={handleToggleSelesai}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{item.selesai_meja5 ? 'Batalkan Status Selesai' : 'Tandai Selesai Meja 5'}</span>
            </Button>
          )}
        </div>
      </SurfaceCard>
    </div>
  );
}
