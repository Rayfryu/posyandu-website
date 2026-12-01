import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Save,
  Scale,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { evaluasiStatusNT } from '../../lib/health';
import type {
  CaraUkur,
  HasilGiziRecord,
  Meja2QueueItem,
  PengukuranRecord,
} from '../../lib/types';
import { formatTanggalIndonesia } from '../../lib/utils';
import { KATEGORI_LABELS } from '../../lib/validators/sasaran';
import {
  AlertBanner,
  Button,
  ClinicalStatusText,
  FormField,
  Input,
  SurfaceCard,
} from '../ui/Primitives';

function toStr(v: number | null | undefined): string {
  return v === null || v === undefined ? '' : String(v);
}

function parseOptionalNum(s: string): number | null {
  const t = s.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function Meja2FormModal({
  item,
  sesiTanggal,
  whoLmsCount,
  onClose,
  onSaved,
}: {
  item: Meja2QueueItem;
  sesiTanggal: string;
  whoLmsCount: number;
  onClose: () => void;
  onSaved: (res: {
    nama: string;
    pengukuran: PengukuranRecord;
    hasilGizi: HasilGiziRecord | null;
    whoLmsMissing: boolean;
  }) => void;
}) {
  const curr = item.currentMeasurement;
  const defaultCaraUkur: CaraUkur =
    curr?.cara_ukur ?? (item.umur_bulan < 24 ? 'berbaring' : 'berdiri');

  const [bbKg, setBbKg] = useState(toStr(curr?.bb_kg));
  const [tbCm, setTbCm] = useState(toStr(curr?.tb_cm));
  const [caraUkur, setCaraUkur] = useState<CaraUkur>(defaultCaraUkur);
  const [lingkarKepala, setLingkarKepala] = useState(toStr(curr?.lingkar_kepala_cm));
  const [lilaCm, setLilaCm] = useState(toStr(curr?.lila_cm));
  const [sistol, setSistol] = useState(toStr(curr?.tekanan_darah_sistol));
  const [diastol, setDiastol] = useState(toStr(curr?.tekanan_darah_diastol));
  const [gulaDarah, setGulaDarah] = useState(toStr(curr?.gula_darah));
  const [tfuCm, setTfuCm] = useState(toStr(curr?.tfu_cm));
  const [djj, setDjj] = useState(toStr(curr?.djj));
  const [catatan, setCatatan] = useState(curr?.catatan ?? '');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isBalita = item.sasaran.kategori === 'balita';
  const isIbu = item.sasaran.kategori === 'ibu_hamil' || item.sasaran.kategori === 'ibu_nifas';
  const isLansia = item.sasaran.kategori === 'lansia';

  const liveNtPreview = useMemo(() => {
    if (!isBalita) return null;
    const bbVal = parseOptionalNum(bbKg);
    if (bbVal === null || bbVal <= 0) return null;
    return evaluasiStatusNT({
      bbSekarangKg: bbVal,
      tanggalSekarang: sesiTanggal,
      umurBulanSekarang: item.umur_bulan,
      kbmGram: item.kbm_gram,
      pengukuranSebelumnya: item.previousMeasurement,
    });
  }, [isBalita, bbKg, sesiTanggal, item.umur_bulan, item.kbm_gram, item.previousMeasurement]);

  const lilaNum = parseOptionalNum(lilaCm);
  const sistolNum = parseOptionalNum(sistol);
  const diastolNum = parseOptionalNum(diastol);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const bbNum = parseOptionalNum(bbKg);
    const tbNum = parseOptionalNum(tbCm);

    if (isBalita && bbNum === null && tbNum === null) {
      setErrorMsg('Masukkan minimal Berat Badan atau Tinggi/Panjang Badan balita.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch<{
        pengukuran: PengukuranRecord;
        hasilGizi: HasilGiziRecord | null;
        whoLmsMissing: boolean;
      }>('/api/pengukuran', {
        method: 'POST',
        body: JSON.stringify({
          kunjungan_id: item.kunjungan_id,
          bb_kg: bbNum,
          tb_cm: tbNum,
          cara_ukur: isBalita ? caraUkur : null,
          lingkar_kepala_cm: isBalita ? parseOptionalNum(lingkarKepala) : null,
          lila_cm: isBalita || isIbu ? lilaNum : null,
          tekanan_darah_sistol: isIbu || isLansia ? sistolNum : null,
          tekanan_darah_diastol: isIbu || isLansia ? diastolNum : null,
          gula_darah: isLansia ? parseOptionalNum(gulaDarah) : null,
          tfu_cm: item.sasaran.kategori === 'ibu_hamil' ? parseOptionalNum(tfuCm) : null,
          djj: item.sasaran.kategori === 'ibu_hamil' ? parseOptionalNum(djj) : null,
          catatan: catatan.trim(),
        }),
      });
      onSaved({
        nama: item.sasaran.nama,
        pengukuran: res.pengukuran,
        hasilGizi: res.hasilGizi,
        whoLmsMissing: res.whoLmsMissing,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan hasil pengukuran.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="meja2-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
    >
      <SurfaceCard className="w-full max-w-2xl p-6 sm:p-8 my-auto max-h-[92vh] overflow-y-auto space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 id="meja2-modal-title" className="font-display font-bold text-xl text-slate-900">
              {curr ? `Perbarui Pengukuran: ${item.sasaran.nama}` : `Catat Pengukuran: ${item.sasaran.nama}`}
            </h2>
            <p className="text-sm text-slate-600">
              {KATEGORI_LABELS[item.sasaran.kategori]} ·{' '}
              {item.sasaran.jenis_kelamin === 'L' ? 'Laki-laki' : 'Perempuan'}
              {isBalita ? ` · Umur ${item.umur_bulan} bulan` : ''} · RT {item.sasaran.rt}/RW{' '}
              {item.sasaran.rw}
              {item.sasaran.nama_ibu ? ` · Ibu: ${item.sasaran.nama_ibu}` : ''}
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup form pengukuran"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-primary-50 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Info Pembanding Sebelumnya untuk Balita */}
        {isBalita && (
          <div className="rounded-xl border border-primary-100 bg-primary-50/50 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-slate-500">Penimbangan Terakhir</p>
              {item.previousMeasurement?.bb_kg !== null && item.previousMeasurement ? (
                <p className="font-semibold text-slate-900 tabular-nums">
                  {item.previousMeasurement.bb_kg} kg (
                  {formatTanggalIndonesia(item.previousMeasurement.tanggal, 'd MMM yyyy')})
                </p>
              ) : (
                <p className="font-semibold text-slate-900">Belum ada riwayat sebelumnya (Baru)</p>
              )}
            </div>
            <div>
              <p className="text-slate-500">Target Kenaikan Minimal (KBM)</p>
              <p className="font-semibold text-primary-700 tabular-nums">
                {item.kbm_gram ? `+${item.kbm_gram} gram` : 'Penimbangan awal (0 bln)'}
              </p>
            </div>
          </div>
        )}

        {isBalita && whoLmsCount === 0 && (
          <div className="rounded-xl border border-primary-200 bg-primary-50/40 p-3.5 flex items-start gap-2.5 text-sm text-primary-900">
            <Info className="w-4 h-4 text-primary-600 shrink-0 mt-0.5" />
            <span>
              Data acuan WHO belum diimpor — status kenaikan berat badan (N/T/O/B) tetap dihitung,
              sedangkan z-score WHO akan otomatis terisi setelah Admin mengimpor tabel WHO LMS.
            </span>
          </div>
        )}

        {errorMsg && <AlertBanner tone="danger" message={errorMsg} />}

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Berat & Tinggi */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Berat Badan (kg)" htmlFor="m2-bb" required={isBalita}>
              <Input
                id="m2-bb"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.5"
                max="200"
                placeholder={isBalita ? 'contoh: 8.65' : 'contoh: 56.5'}
                className="text-lg font-semibold tabular-nums"
                value={bbKg}
                onChange={(e) => setBbKg(e.target.value)}
              />
            </FormField>

            <FormField
              label={isBalita ? 'Tinggi / Panjang Badan (cm)' : 'Tinggi Badan (cm)'}
              htmlFor="m2-tb"
            >
              <Input
                id="m2-tb"
                type="number"
                inputMode="decimal"
                step="0.1"
                min="30"
                max="220"
                placeholder={isBalita ? 'contoh: 74.5' : 'contoh: 158.0'}
                className="text-lg font-semibold tabular-nums"
                value={tbCm}
                onChange={(e) => setTbCm(e.target.value)}
              />
            </FormField>
          </div>

          {/* Pratinjau N/T Live untuk Balita */}
          {liveNtPreview && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm text-slate-700">
                <Scale className="w-4 h-4 text-primary-600 shrink-0" />
                <span>{liveNtPreview.keterangan}</span>
              </div>
              <ClinicalStatusText
                tone={
                  liveNtPreview.status_nt === 'N' || liveNtPreview.status_nt === 'B'
                    ? 'normal'
                    : liveNtPreview.status_nt === 'O'
                      ? 'warning'
                      : 'danger'
                }
                label={`Status ${liveNtPreview.status_nt}`}
              />
            </div>
          )}

          {/* Khusus Balita: Cara Ukur, LK, LiLA */}
          {isBalita && (
            <>
              <div className="space-y-1.5">
                <label className="block text-base font-medium text-slate-800">
                  Cara Mengukur Panjang/Tinggi
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setCaraUkur('berbaring')}
                    className={`min-h-[48px] px-4 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                      caraUkur === 'berbaring'
                        ? 'bg-primary-500 border-primary-500 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-primary-50'
                    }`}
                  >
                    Berbaring (&lt; 24 bln)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCaraUkur('berdiri')}
                    className={`min-h-[48px] px-4 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                      caraUkur === 'berdiri'
                        ? 'bg-primary-500 border-primary-500 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-primary-50'
                    }`}
                  >
                    Berdiri (≥ 24 bln)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField label="Lingkar Kepala (cm)" htmlFor="m2-lk" hint="Opsional (20–65 cm)">
                  <Input
                    id="m2-lk"
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    min="20"
                    max="65"
                    placeholder="contoh: 44.5"
                    value={lingkarKepala}
                    onChange={(e) => setLingkarKepala(e.target.value)}
                  />
                </FormField>

                <FormField label="LiLA (cm)" htmlFor="m2-lila-balita" hint="Opsional (8–60 cm)">
                  <Input
                    id="m2-lila-balita"
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    min="8"
                    max="60"
                    placeholder="contoh: 14.2"
                    value={lilaCm}
                    onChange={(e) => setLilaCm(e.target.value)}
                  />
                </FormField>
              </div>
            </>
          )}

          {/* Khusus Ibu Hamil / Nifas */}
          {isIbu && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <FormField label="LiLA (cm)" htmlFor="m2-lila-ibu" hint="KEK bila < 23.5 cm">
                  <Input
                    id="m2-lila-ibu"
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    min="8"
                    max="60"
                    placeholder="contoh: 24.5"
                    value={lilaCm}
                    onChange={(e) => setLilaCm(e.target.value)}
                  />
                </FormField>
                <FormField label="TD Sistol (mmHg)" htmlFor="m2-sistol">
                  <Input
                    id="m2-sistol"
                    type="number"
                    inputMode="numeric"
                    min="50"
                    max="280"
                    placeholder="110"
                    value={sistol}
                    onChange={(e) => setSistol(e.target.value)}
                  />
                </FormField>
                <FormField label="TD Diastol (mmHg)" htmlFor="m2-diastol">
                  <Input
                    id="m2-diastol"
                    type="number"
                    inputMode="numeric"
                    min="30"
                    max="180"
                    placeholder="70"
                    value={diastol}
                    onChange={(e) => setDiastol(e.target.value)}
                  />
                </FormField>
              </div>

              {lilaNum !== null && lilaNum < 23.5 && (
                <div className="rounded-xl border border-clinical-warning-border bg-clinical-warning-bg p-3 flex items-center gap-2 text-sm text-amber-950 font-medium">
                  <AlertTriangle className="w-4 h-4 text-clinical-warning shrink-0" />
                  <span>Perhatian: LiLA &lt; 23.5 cm (indikasi risiko KEK), teruskan ke Bidan di Meja 5.</span>
                </div>
              )}

              {item.sasaran.kategori === 'ibu_hamil' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField label="Tinggi Fundus Uteri / TFU (cm)" htmlFor="m2-tfu">
                    <Input
                      id="m2-tfu"
                      type="number"
                      inputMode="decimal"
                      step="0.5"
                      min="5"
                      max="50"
                      placeholder="contoh: 24"
                      value={tfuCm}
                      onChange={(e) => setTfuCm(e.target.value)}
                    />
                  </FormField>
                  <FormField label="Detak Jantung Janin / DJJ (bpm)" htmlFor="m2-djj">
                    <Input
                      id="m2-djj"
                      type="number"
                      inputMode="numeric"
                      min="60"
                      max="220"
                      placeholder="contoh: 144"
                      value={djj}
                      onChange={(e) => setDjj(e.target.value)}
                    />
                  </FormField>
                </div>
              )}
            </>
          )}

          {/* Khusus Lansia */}
          {isLansia && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <FormField label="TD Sistol (mmHg)" htmlFor="m2-lansia-sistol">
                <Input
                  id="m2-lansia-sistol"
                  type="number"
                  inputMode="numeric"
                  min="50"
                  max="280"
                  placeholder="120"
                  value={sistol}
                  onChange={(e) => setSistol(e.target.value)}
                />
              </FormField>
              <FormField label="TD Diastol (mmHg)" htmlFor="m2-lansia-diastol">
                <Input
                  id="m2-lansia-diastol"
                  type="number"
                  inputMode="numeric"
                  min="30"
                  max="180"
                  placeholder="80"
                  value={diastol}
                  onChange={(e) => setDiastol(e.target.value)}
                />
              </FormField>
              <FormField label="Gula Darah Sewaktu (mg/dL)" htmlFor="m2-gula">
                <Input
                  id="m2-gula"
                  type="number"
                  inputMode="numeric"
                  min="20"
                  max="800"
                  placeholder="110"
                  value={gulaDarah}
                  onChange={(e) => setGulaDarah(e.target.value)}
                />
              </FormField>
            </div>
          )}

          {(isIbu || isLansia) && ((sistolNum !== null && sistolNum >= 140) || (diastolNum !== null && diastolNum >= 90)) && (
            <div className="rounded-xl border border-clinical-danger-border bg-clinical-danger-bg p-3 flex items-center gap-2 text-sm text-red-950 font-medium">
              <CheckCircle2 className="w-4 h-4 text-clinical-danger shrink-0" />
              <span>Tekanan darah tinggi terdeteksi (≥ 140/90 mmHg). Arahkan konsultasi ke Bidan.</span>
            </div>
          )}

          <FormField label="Catatan Meja 2 (Opsional)" htmlFor="m2-catatan">
            <Input
              id="m2-catatan"
              maxLength={500}
              placeholder="Misal: anak rewel saat ditimbang, pakai dacin/timbangan digital"
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
            />
          </FormField>

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-3 pt-4 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" size="lg" loading={saving}>
              <Save className="w-4 h-4" />
              <span>Simpan Hasil Pengukuran</span>
            </Button>
          </div>
        </form>
      </SurfaceCard>
    </div>
  );
}
