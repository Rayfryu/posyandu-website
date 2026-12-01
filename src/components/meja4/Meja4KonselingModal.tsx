import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  Save,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { getToneBBU, getToneBBTB, getToneTBU } from '../../lib/health';
import type { KonselingMeja4Record, Meja4QueueItem } from '../../lib/types';
import { KATEGORI_ARTIKEL_LABELS } from '../../lib/validators/fase7';
import { KATEGORI_LABELS } from '../../lib/validators/sasaran';
import {
  AlertBanner,
  Button,
  ClinicalStatusText,
  FormField,
  Input,
  SurfaceCard,
} from '../ui/Primitives';
import { SimpleMarkdown } from '../ui/SimpleMarkdown';

export function Meja4KonselingModal({
  item,
  onClose,
  onSaved,
}: {
  item: Meja4QueueItem;
  onClose: () => void;
  onSaved: (record: KonselingMeja4Record, nama: string) => Promise<void>;
}) {
  const defaultTopik = useMemo(() => {
    if (item.konseling?.topik) return item.konseling.topik;
    if (item.rekomendasiArtikel[0]) return item.rekomendasiArtikel[0].judul;
    if (item.sasaran.kategori === 'balita') {
      return item.umur_bulan < 6
        ? 'Pendampingan ASI Eksklusif'
        : 'Pemenuhan Gizi Seimbang & MPASI';
    }
    return item.sasaran.kategori === 'lansia'
      ? 'Pola Makan Seimbang & Kontrol Tekanan Darah'
      : 'Nutrisi Kehamilan & Tablet Tambah Darah';
  }, [item]);

  const [topik, setTopik] = useState(defaultTopik);
  const [catatan, setCatatan] = useState(item.konseling?.catatan ?? '');
  const [rujukan, setRujukan] = useState(Boolean(item.konseling?.rujukan));
  const [tujuanRujukan, setTujuanRujukan] = useState(item.konseling?.tujuan_rujukan ?? '');
  const [expandedArticleId, setExpandedArticleId] = useState<string | null>(
    item.rekomendasiArtikel[0]?.id ?? null
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const quickTopics = useMemo(() => {
    const base =
      item.sasaran.kategori === 'balita'
        ? [
            'ASI Eksklusif 0–6 Bulan',
            'MPASI Kaya Protein Hewani',
            'Kejar Berat Badan (T / 2T)',
            'Kelengkapan Imunisasi Anak',
          ]
        : item.sasaran.kategori === 'lansia'
          ? [
              'Diet Rendah Garam & Gula',
              'Aktivitas Fisik Ringan Lansia',
              'Kepatuhan Obat Hipertensi / Diabetes',
            ]
          : [
              'Kepatuhan Tablet Tambah Darah (Fe)',
              'Pencegahan KEK & Gizi Ibu Hamil',
              'Persiapan Menyusui & Tanda Bahaya',
            ];
    return base;
  }, [item.sasaran.kategori]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (topik.trim().length < 2) {
      setErrorMsg('Topik konseling wajib diisi.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch<{ record: KonselingMeja4Record }>('/api/meja-4/konseling', {
        method: 'POST',
        body: JSON.stringify({
          kunjungan_id: item.kunjungan_id,
          topik: topik.trim(),
          catatan: catatan.trim(),
          rujukan,
          tujuan_rujukan: rujukan ? tujuanRujukan.trim() : '',
        }),
      });
      await onSaved(res.record, item.sasaran.nama);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan catatan konseling.');
    } finally {
      setSaving(false);
    }
  };

  const peng = item.pengukuran;
  const hg = item.hasilGizi;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="meja4-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
    >
      <SurfaceCard className="w-full max-w-3xl p-6 sm:p-8 my-auto max-h-[92vh] overflow-y-auto space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 id="meja4-modal-title" className="font-display font-bold text-xl text-slate-900">
              Meja 4 · Konseling {item.sasaran.nama}
            </h2>
            <p className="text-sm text-slate-600 tabular-nums">
              {KATEGORI_LABELS[item.sasaran.kategori]} ·{' '}
              {item.sasaran.jenis_kelamin === 'L' ? 'Laki-laki' : 'Perempuan'}
              {item.sasaran.kategori === 'balita' ? ` · Umur ${item.umur_bulan} bulan` : ''} · RT{' '}
              {item.sasaran.rt}/RW {item.sasaran.rw}
              {item.sasaran.nama_ibu ? ` · Ibu: ${item.sasaran.nama_ibu}` : ''}
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup form konseling"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-primary-50 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Ringkasan Kondisi Meja 2 */}
        <div className="rounded-xl border border-primary-100 bg-primary-50/40 p-4 space-y-2 text-sm">
          <p className="font-semibold text-slate-800">Dasar Pengukuran Meja 2</p>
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
                      label={`Status ${hg.status_nt}`}
                    />
                  )}
                  {hg.status_bbu && (
                    <ClinicalStatusText tone={getToneBBU(hg.z_bbu)} label={`BB/U: ${hg.status_bbu}`} />
                  )}
                  {hg.status_tbu && (
                    <ClinicalStatusText tone={getToneTBU(hg.z_tbu)} label={`TB/U: ${hg.status_tbu}`} />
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
            <p className="text-slate-600">Belum ditimbang di Meja 2 pada sesi ini.</p>
          )}
        </div>

        {/* Rekomendasi Materi Penyuluhan Otomatis */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Lightbulb className="w-4 h-4 text-primary-600 shrink-0" />
            <span>Rekomendasi Materi Penyuluhan Otomatis</span>
          </div>

          {item.alasanRekomendasi.length > 0 && (
            <ul className="space-y-1 text-sm text-slate-700 list-disc pl-5">
              {item.alasanRekomendasi.map((alasan, idx) => (
                <li key={idx}>{alasan}</li>
              ))}
            </ul>
          )}

          {item.rekomendasiArtikel.length > 0 && (
            <div className="space-y-2 pt-1">
              {item.rekomendasiArtikel.map((art) => {
                const isOpen = expandedArticleId === art.id;
                return (
                  <div
                    key={art.id}
                    className="rounded-xl border border-slate-200 bg-white overflow-hidden"
                  >
                    <div className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs text-primary-700 font-semibold">
                          {KATEGORI_ARTIKEL_LABELS[art.kategori]}
                        </p>
                        <p className="font-semibold text-slate-900 text-sm">{art.judul}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setTopik(art.judul)}
                          className="min-h-[36px] px-3 rounded-lg bg-primary-50 text-primary-700 text-xs font-semibold hover:bg-primary-100 cursor-pointer"
                        >
                          Pakai jadi topik
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedArticleId(isOpen ? null : art.id)}
                          className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 text-slate-600 text-xs font-medium hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>{isOpen ? 'Tutup' : 'Baca'}</span>
                          {isOpen ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    {isOpen && (
                      <div className="p-4 border-t border-slate-100 bg-primary-50/20 text-sm">
                        <SimpleMarkdown content={art.isi} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {errorMsg && <AlertBanner tone="danger" message={errorMsg} />}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-700">Pilihan Cepat Topik Konseling:</p>
            <div className="flex flex-wrap gap-2">
              {quickTopics.map((qt) => (
                <button
                  key={qt}
                  type="button"
                  onClick={() => setTopik(qt)}
                  className={`min-h-[38px] px-3.5 rounded-xl border text-sm font-medium transition-colors cursor-pointer ${
                    topik === qt
                      ? 'bg-primary-500 border-primary-500 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-primary-50'
                  }`}
                >
                  {qt}
                </button>
              ))}
            </div>
          </div>

          <FormField label="Topik Konseling Utama" htmlFor="m4-topik" required>
            <Input
              id="m4-topik"
              required
              maxLength={150}
              value={topik}
              onChange={(e) => setTopik(e.target.value)}
              placeholder="Contoh: MPASI Tinggi Protein Hewani & Jadwal Makan"
            />
          </FormField>

          <FormField label="Catatan Konseling / Tindak Lanjut" htmlFor="m4-catatan">
            <textarea
              id="m4-catatan"
              rows={3}
              maxLength={1000}
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Catat poin penyuluhan yang disampaikan ke orang tua/peserta..."
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            />
          </FormField>

          <div className="rounded-xl border border-slate-200 p-4 space-y-3">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={rujukan}
                onChange={(e) => setRujukan(e.target.checked)}
                className="w-5 h-5 rounded border-slate-300 text-primary-600 focus:ring-primary-500"
              />
              <span className="font-semibold text-slate-800">
                Rujuk ke Bidan (Meja 5) / Puskesmas untuk Tindak Lanjut
              </span>
            </label>

            {rujukan && (
              <FormField label="Tujuan Rujukan" htmlFor="m4-tujuan">
                <Input
                  id="m4-tujuan"
                  value={tujuanRujukan}
                  onChange={(e) => setTujuanRujukan(e.target.value)}
                  placeholder="Misal: Meja 5 Bidan Desa / Poli Gizi Puskesmas"
                />
              </FormField>
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-3 pt-4 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" size="lg" loading={saving}>
              <Save className="w-4 h-4" />
              <span>Simpan Catatan Konseling</span>
            </Button>
          </div>
        </form>
      </SurfaceCard>
    </div>
  );
}
