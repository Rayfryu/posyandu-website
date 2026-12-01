import { describe, expect, it } from 'vitest';
import {
  evaluasiStatusImunisasi,
  evaluasiStatusNT,
  hitungSelisihBulanKalender,
  hitungUmurBulan,
  hitungZScoreLMS,
  interpolasiLms,
  isBGM,
  klasifikasiBBU,
  klasifikasiBBTB,
  klasifikasiTBU,
  sesuaikanTinggiUntukLms,
  type WhoLmsRow,
} from './index';

describe('hitungUmurBulan', () => {
  it('menghitung bulan penuh tepat pada tanggal lahir dan sehari sebelumnya', () => {
    expect(hitungUmurBulan('2024-01-15', '2024-02-14')).toEqual({
      bulanPenuh: 0,
      hariSisa: 30,
      totalHari: 30,
    });
    expect(hitungUmurBulan('2024-01-15', '2024-02-15')).toEqual({
      bulanPenuh: 1,
      hariSisa: 0,
      totalHari: 31,
    });
  });

  it('menangani akhir bulan dan tahun kabisat secara presisi', () => {
    expect(hitungUmurBulan('2024-01-31', '2024-02-29')).toEqual({
      bulanPenuh: 0,
      hariSisa: 29,
      totalHari: 29,
    });
    expect(hitungUmurBulan('2024-01-31', '2024-03-01')).toEqual({
      bulanPenuh: 1,
      hariSisa: 1,
      totalHari: 30,
    });
  });

  it('mengembalikan 0 jika tanggal ukur sebelum tanggal lahir', () => {
    expect(hitungUmurBulan('2025-05-10', '2025-05-01').bulanPenuh).toBe(0);
    expect(hitungSelisihBulanKalender('2025-01-20', '2025-03-05')).toBe(2);
  });
});

describe('hitungZScoreLMS & interpolasiLms', () => {
  const sampleRows: WhoLmsRow[] = [
    {
      indikator: 'bbu',
      jenis_kelamin: 'L',
      acuan: 'umur_bulan',
      nilai_acuan: 10,
      L: 0.1,
      M: 9.2,
      S: 0.1,
    },
    {
      indikator: 'bbu',
      jenis_kelamin: 'L',
      acuan: 'umur_bulan',
      nilai_acuan: 12,
      L: 0.1,
      M: 9.6,
      S: 0.1,
    },
  ];

  it('mengembalikan null jika tabel LMS kosong (graceful fallback)', () => {
    expect(interpolasiLms([], 11)).toBeNull();
  });

  it('mengembalikan nilai median z = 0 saat x == M', () => {
    const lms = interpolasiLms(sampleRows, 10);
    expect(lms).not.toBeNull();
    expect(hitungZScoreLMS(9.2, lms!)).toBe(0);
  });

  it('melakukan interpolasi linear di antara dua titik acuan LMS', () => {
    const lms = interpolasiLms(sampleRows, 11);
    expect(lms).not.toBeNull();
    expect(lms!.M).toBeCloseTo(9.4, 5);
    expect(hitungZScoreLMS(9.4, lms!)).toBe(0);
  });

  it('menghitung cabang L = 0 (log-normal) dengan akurat', () => {
    const z = hitungZScoreLMS(10, { L: 0, M: 10, S: 0.1 });
    expect(z).toBe(0);
    const zPos = hitungZScoreLMS(10 * Math.exp(0.1), { L: 0, M: 10, S: 0.1 });
    expect(zPos).toBeCloseTo(1, 2);
  });

  it('menghitung penyesuaian ekstrem WHO |z| > 3 tanpa meledak', () => {
    const zLow = hitungZScoreLMS(4.0, { L: 0.1, M: 9.6, S: 0.1 });
    expect(zLow).not.toBeNull();
    expect(zLow!).toBeLessThan(-3);
  });

  it('menyesuaikan panjang/tinggi badan berdasarkan umur 24 bulan dan cara ukur', () => {
    expect(sesuaikanTinggiUntukLms(80, 18, 'berdiri')).toBe(80.7);
    expect(sesuaikanTinggiUntukLms(88, 30, 'berbaring')).toBe(87.3);
    expect(sesuaikanTinggiUntukLms(88, 30, 'berdiri')).toBe(88);
  });
});

describe('klasifikasi status gizi Permenkes No. 2/2020', () => {
  it('mengklasifikasikan BB/U dan mendeteksi BGM (z < -3)', () => {
    expect(klasifikasiBBU(-3.1)).toBe('Berat badan sangat kurang');
    expect(isBGM(-3.1)).toBe(true);
    expect(klasifikasiBBU(-2.5)).toBe('Berat badan kurang');
    expect(isBGM(-2.5)).toBe(false);
    expect(klasifikasiBBU(0)).toBe('Berat badan normal');
    expect(klasifikasiBBU(1.2)).toBe('Risiko berat badan lebih');
    expect(klasifikasiBBU(null)).toBeNull();
  });

  it('mengklasifikasikan TB/U atau PB/U', () => {
    expect(klasifikasiTBU(-3.2)).toBe('Sangat pendek');
    expect(klasifikasiTBU(-2.1)).toBe('Pendek');
    expect(klasifikasiTBU(-1.5)).toBe('Normal');
    expect(klasifikasiTBU(3.2)).toBe('Tinggi');
  });

  it('mengklasifikasikan BB/TB atau BB/PB', () => {
    expect(klasifikasiBBTB(-3.5)).toBe('Gizi buruk');
    expect(klasifikasiBBTB(-2.4)).toBe('Gizi kurang');
    expect(klasifikasiBBTB(0.5)).toBe('Gizi baik');
    expect(klasifikasiBBTB(1.5)).toBe('Berisiko gizi lebih');
    expect(klasifikasiBBTB(2.5)).toBe('Gizi lebih');
    expect(klasifikasiBBTB(3.5)).toBe('Obesitas');
  });
});

describe('evaluasiStatusNT', () => {
  it('memberi status B jika belum ada penimbangan sebelumnya', () => {
    const res = evaluasiStatusNT({
      bbSekarangKg: 7.5,
      tanggalSekarang: '2026-05-10',
      umurBulanSekarang: 6,
      kbmGram: 400,
      pengukuranSebelumnya: null,
    });
    expect(res.status_nt).toBe('B');
    expect(res.kenaikan_bb_gram).toBeNull();
    expect(res.flag_2t).toBe(false);
  });

  it('memberi status O jika bulan sebelumnya tidak hadir (>= 2 bulan kalender)', () => {
    const res = evaluasiStatusNT({
      bbSekarangKg: 8.5,
      tanggalSekarang: '2026-05-10',
      umurBulanSekarang: 8,
      kbmGram: 300,
      pengukuranSebelumnya: { bb_kg: 8.0, tanggal: '2026-03-10', status_nt: 'N' },
    });
    expect(res.status_nt).toBe('O');
    expect(res.kenaikan_bb_gram).toBe(500);
    expect(res.flag_2t).toBe(false);
  });

  it('memberi status N bila kenaikan memenuhi KBM dan T bila kurang dari KBM', () => {
    const naik = evaluasiStatusNT({
      bbSekarangKg: 8.4,
      tanggalSekarang: '2026-05-10',
      umurBulanSekarang: 8,
      kbmGram: 300,
      pengukuranSebelumnya: { bb_kg: 8.1, tanggal: '2026-04-10', status_nt: 'T' },
    });
    expect(naik.status_nt).toBe('N');
    expect(naik.kenaikan_bb_gram).toBe(300);
    expect(naik.flag_2t).toBe(false);

    const tidakNaik2T = evaluasiStatusNT({
      bbSekarangKg: 8.2,
      tanggalSekarang: '2026-05-10',
      umurBulanSekarang: 8,
      kbmGram: 300,
      pengukuranSebelumnya: { bb_kg: 8.1, tanggal: '2026-04-10', status_nt: 'T' },
    });
    expect(tidakNaik2T.status_nt).toBe('T');
    expect(tidakNaik2T.kenaikan_bb_gram).toBe(100);
    expect(tidakNaik2T.flag_2t).toBe(true);
  });
});

describe('evaluasiStatusImunisasi', () => {
  it('memisahkan imunisasi sudah diberikan, direkomendasikan, terlewat, dan belum waktunya', () => {
    const master = [
      { id: '1', kode: 'BCG', nama: 'BCG', umur_min_bulan: 0, umur_maks_bulan: 1, urutan: 1 },
      { id: '2', kode: 'DPT1', nama: 'DPT 1', umur_min_bulan: 2, umur_maks_bulan: 3, urutan: 2 },
      { id: '3', kode: 'MR1', nama: 'MR 1', umur_min_bulan: 9, umur_maks_bulan: 11, urutan: 3 },
    ];
    const riwayat = [{ imunisasi_id: '2', tanggal_diberikan: '2026-04-10' }];
    const hasil = evaluasiStatusImunisasi(3, master, riwayat);
    expect(hasil.map((h) => h.status)).toEqual([
      'terlewat',
      'sudah_diberikan',
      'belum_waktunya',
    ]);
  });
});
