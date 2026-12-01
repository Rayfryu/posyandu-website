/**
 * Modul perhitungan umur anak yang presisi (pure function, tanpa dependensi UI).
 */

export interface HasilUmur {
  bulanPenuh: number;
  hariSisa: number;
  totalHari: number;
}

function parseDateOnlyUtc(input: string | Date): Date {
  if (input instanceof Date) {
    return new Date(Date.UTC(input.getUTCFullYear(), input.getUTCMonth(), input.getUTCDate()));
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(input.trim());
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    return new Date(Date.UTC(year, month, day));
  }
  const parsed = new Date(input);
  return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
}

function daysInMonthUtc(year: number, monthIndexZero: number): number {
  return new Date(Date.UTC(year, monthIndexZero + 1, 0)).getUTCDate();
}

/**
 * Menghitung umur dalam bulan penuh (completed months) sesuai standar antropometri WHO/Kemenkes.
 * Contoh: lahir 2024-01-15, ukur 2024-02-14 -> 0 bulan 30 hari; ukur 2024-02-15 -> 1 bulan 0 hari.
 */
export function hitungUmurBulan(
  tglLahir: string | Date,
  tanggalUkur: string | Date = new Date()
): HasilUmur {
  const birth = parseDateOnlyUtc(tglLahir);
  const measure = parseDateOnlyUtc(tanggalUkur);

  if (measure.getTime() <= birth.getTime()) {
    return { bulanPenuh: 0, hariSisa: 0, totalHari: 0 };
  }

  const totalHari = Math.floor((measure.getTime() - birth.getTime()) / (1000 * 60 * 60 * 24));

  let months =
    (measure.getUTCFullYear() - birth.getUTCFullYear()) * 12 +
    (measure.getUTCMonth() - birth.getUTCMonth());

  if (measure.getUTCDate() < birth.getUTCDate()) {
    months -= 1;
  }

  if (months < 0) {
    return { bulanPenuh: 0, hariSisa: 0, totalHari: 0 };
  }

  // Hitung sisa hari setelah bulan penuh terakhir
  const anchorYear = birth.getUTCFullYear() + Math.floor((birth.getUTCMonth() + months) / 12);
  const anchorMonth = (birth.getUTCMonth() + months) % 12;
  const maxDayInAnchor = daysInMonthUtc(anchorYear, anchorMonth);
  const anchorDay = Math.min(birth.getUTCDate(), maxDayInAnchor);
  const anchorDate = new Date(Date.UTC(anchorYear, anchorMonth, anchorDay));

  const hariSisa = Math.max(
    0,
    Math.floor((measure.getTime() - anchorDate.getTime()) / (1000 * 60 * 60 * 24))
  );

  return {
    bulanPenuh: months,
    hariSisa,
    totalHari,
  };
}

/**
 * Menghitung selisih bulan kalender (YYYY-MM) antara dua tanggal untuk deteksi status 'O' (absen bulan lalu).
 */
export function hitungSelisihBulanKalender(
  tanggalSebelumnya: string | Date,
  tanggalSekarang: string | Date
): number {
  const prev = parseDateOnlyUtc(tanggalSebelumnya);
  const curr = parseDateOnlyUtc(tanggalSekarang);
  return (curr.getUTCFullYear() - prev.getUTCFullYear()) * 12 + (curr.getUTCMonth() - prev.getUTCMonth());
}

export function formatUmurLengkap(
  tglLahir: string | Date,
  tanggalUkur: string | Date = new Date()
): string {
  const { bulanPenuh, hariSisa } = hitungUmurBulan(tglLahir, tanggalUkur);
  if (bulanPenuh < 1) {
    return `${hariSisa} hari`;
  }
  if (bulanPenuh < 24) {
    return hariSisa > 0 ? `${bulanPenuh} bln ${hariSisa} hr` : `${bulanPenuh} bln`;
  }
  const tahun = Math.floor(bulanPenuh / 12);
  const sisaBulan = bulanPenuh % 12;
  return sisaBulan > 0 ? `${tahun} thn ${sisaBulan} bln` : `${tahun} thn`;
}
