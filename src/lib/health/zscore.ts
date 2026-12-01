/**
 * Modul perhitungan Z-Score berdasarkan standar WHO Child Growth Standards (metode LMS Box-Cox).
 * Pure function — tanpa dependensi database atau UI.
 *
 * VERIFIKASI dengan bidan/Permenkes sebelum dipakai nyata.
 * Referensi rumus: WHO Child Growth Standards (2006) — Chapter 7 (Computation of z-scores).
 */

export type IndikatorLms = 'bbu' | 'tbu' | 'bbtb';
export type AcuanLms = 'umur_bulan' | 'tinggi_cm';

export interface WhoLmsRow {
  indikator: IndikatorLms;
  jenis_kelamin: 'L' | 'P';
  acuan: AcuanLms;
  nilai_acuan: number;
  L: number;
  M: number;
  S: number;
}

export interface LmsParams {
  L: number;
  M: number;
  S: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Menghitung nilai pengukuran pada SD tertentu dari parameter LMS.
 */
export function nilaiDariZScoreLms(z: number, lms: LmsParams): number {
  const { L, M, S } = lms;
  if (Math.abs(L) < 1e-9) {
    return M * Math.exp(S * z);
  }
  const inner = 1 + L * S * z;
  if (inner <= 0) {
    return M;
  }
  return M * Math.pow(inner, 1 / L);
}

/**
 * Menghitung z-score dari nilai pengukuran x dan parameter LMS WHO.
 * Menerapkan penyesuaian WHO untuk ekor ekstrem (|z| > 3 SD).
 */
export function hitungZScoreLMS(x: number, lms: LmsParams): number | null {
  const { L, M, S } = lms;
  if (!Number.isFinite(x) || x <= 0 || M <= 0 || S <= 0) {
    return null;
  }

  let zRaw: number;
  if (Math.abs(L) < 1e-9) {
    zRaw = Math.log(x / M) / S;
  } else {
    zRaw = (Math.pow(x / M, L) - 1) / (L * S);
  }

  if (!Number.isFinite(zRaw)) {
    return null;
  }

  // Penyesuaian WHO 2006 untuk |z| > 3
  if (zRaw > 3) {
    const sd3pos = nilaiDariZScoreLms(3, lms);
    const sd2pos = nilaiDariZScoreLms(2, lms);
    const sd23pos = sd3pos - sd2pos;
    if (sd23pos > 0) {
      return round2(3 + (x - sd3pos) / sd23pos);
    }
  } else if (zRaw < -3) {
    const sd3neg = nilaiDariZScoreLms(-3, lms);
    const sd2neg = nilaiDariZScoreLms(-2, lms);
    const sd23neg = sd2neg - sd3neg;
    if (sd23neg > 0) {
      return round2(-3 + (x - sd3neg) / sd23neg);
    }
  }

  return round2(zRaw);
}

/**
 * Mencari dan menginterpolasi parameter LMS secara linear berdasarkan nilai acuan (umur bulan atau tinggi cm).
 * Mengembalikan null apabila tabel LMS kosong atau nilai berada di luar rentang acuan WHO.
 */
export function interpolasiLms(rows: WhoLmsRow[], nilaiAcuan: number): LmsParams | null {
  if (!rows || rows.length === 0 || !Number.isFinite(nilaiAcuan)) {
    return null;
  }

  const sorted = [...rows].sort((a, b) => a.nilai_acuan - b.nilai_acuan);
  const minVal = sorted[0].nilai_acuan;
  const maxVal = sorted[sorted.length - 1].nilai_acuan;

  if (nilaiAcuan < minVal || nilaiAcuan > maxVal) {
    return null;
  }

  const exact = sorted.find((r) => Math.abs(r.nilai_acuan - nilaiAcuan) < 1e-6);
  if (exact) {
    return { L: Number(exact.L), M: Number(exact.M), S: Number(exact.S) };
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const low = sorted[i];
    const high = sorted[i + 1];
    if (nilaiAcuan >= low.nilai_acuan && nilaiAcuan <= high.nilai_acuan) {
      const span = high.nilai_acuan - low.nilai_acuan;
      const ratio = span === 0 ? 0 : (nilaiAcuan - low.nilai_acuan) / span;
      return {
        L: Number(low.L) + (Number(high.L) - Number(low.L)) * ratio,
        M: Number(low.M) + (Number(high.M) - Number(low.M)) * ratio,
        S: Number(low.S) + (Number(high.S) - Number(low.S)) * ratio,
      };
    }
  }

  return null;
}

/**
 * Penyesuaian standar WHO antara panjang badan berbaring (length) dan tinggi badan berdiri (height):
 * - Anak < 24 bulan diukur berdiri -> ditambah 0.7 cm untuk dicocokkan ke acuan panjang badan.
 * - Anak >= 24 bulan diukur berbaring -> dikurangi 0.7 cm untuk dicocokkan ke acuan tinggi badan.
 */
export function sesuaikanTinggiUntukLms(
  tbCm: number,
  umurBulan: number,
  caraUkur?: 'berbaring' | 'berdiri' | null
): number {
  if (!caraUkur) return tbCm;
  if (umurBulan < 24 && caraUkur === 'berdiri') {
    return Math.round((tbCm + 0.7) * 10) / 10;
  }
  if (umurBulan >= 24 && caraUkur === 'berbaring') {
    return Math.round((tbCm - 0.7) * 10) / 10;
  }
  return tbCm;
}

export interface KmsBandPoint {
  nilai_acuan: number;
  sd_neg3: number;
  sd_neg2: number;
  sd_neg1: number;
  sd_0: number;
  sd_pos1: number;
  sd_pos2: number;
  sd_pos3: number;
}

/**
 * Menghasilkan titik pita z-score (-3 SD s.d. +3 SD) untuk grafik KMS Recharts dari tabel WHO LMS.
 */
export function hitungKurvaReferensiLms(rows: WhoLmsRow[]): KmsBandPoint[] {
  if (!rows || rows.length === 0) return [];
  return [...rows]
    .sort((a, b) => a.nilai_acuan - b.nilai_acuan)
    .map((r) => {
      const lms: LmsParams = { L: Number(r.L), M: Number(r.M), S: Number(r.S) };
      return {
        nilai_acuan: Number(r.nilai_acuan),
        sd_neg3: round2(nilaiDariZScoreLms(-3, lms)),
        sd_neg2: round2(nilaiDariZScoreLms(-2, lms)),
        sd_neg1: round2(nilaiDariZScoreLms(-1, lms)),
        sd_0: round2(nilaiDariZScoreLms(0, lms)),
        sd_pos1: round2(nilaiDariZScoreLms(1, lms)),
        sd_pos2: round2(nilaiDariZScoreLms(2, lms)),
        sd_pos3: round2(nilaiDariZScoreLms(3, lms)),
      };
    });
}

