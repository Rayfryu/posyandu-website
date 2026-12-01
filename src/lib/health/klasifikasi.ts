/**
 * Klasifikasi Status Gizi Anak Balita mengacu pada Permenkes RI No. 2 Tahun 2020
 * tentang Standar Antropometri Anak.
 *
 * VERIFIKASI dengan bidan/Permenkes sebelum dipakai nyata.
 */

export type ClinicalTone = 'normal' | 'warning' | 'danger';

export function klasifikasiBBU(z: number | null): string | null {
  if (z === null || !Number.isFinite(z)) return null;
  if (z < -3) return 'Berat badan sangat kurang';
  if (z < -2) return 'Berat badan kurang';
  if (z <= 1) return 'Berat badan normal';
  return 'Risiko berat badan lebih';
}

export function klasifikasiTBU(z: number | null): string | null {
  if (z === null || !Number.isFinite(z)) return null;
  if (z < -3) return 'Sangat pendek';
  if (z < -2) return 'Pendek';
  if (z <= 3) return 'Normal';
  return 'Tinggi';
}

export function klasifikasiBBTB(z: number | null): string | null {
  if (z === null || !Number.isFinite(z)) return null;
  if (z < -3) return 'Gizi buruk';
  if (z < -2) return 'Gizi kurang';
  if (z <= 1) return 'Gizi baik';
  if (z <= 2) return 'Berisiko gizi lebih';
  if (z <= 3) return 'Gizi lebih';
  return 'Obesitas';
}

/**
 * Pendekatan BGM (Bawah Garis Merah) sesuai standar KMS/Permenkes:
 * z-score BB/U < -3 SD.
 */
export function isBGM(zBbu: number | null): boolean {
  return zBbu !== null && Number.isFinite(zBbu) && zBbu < -3;
}

export function getToneBBU(z: number | null): ClinicalTone {
  if (z === null) return 'warning';
  if (z < -3) return 'danger';
  if (z < -2 || z > 1) return 'warning';
  return 'normal';
}

export function getToneTBU(z: number | null): ClinicalTone {
  if (z === null) return 'warning';
  if (z < -3) return 'danger';
  if (z < -2) return 'warning';
  return 'normal';
}

export function getToneBBTB(z: number | null): ClinicalTone {
  if (z === null) return 'warning';
  if (z < -3 || z > 3) return 'danger';
  if (z < -2 || z > 1) return 'warning';
  return 'normal';
}
