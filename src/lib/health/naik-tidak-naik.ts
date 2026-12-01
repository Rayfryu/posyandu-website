import { hitungSelisihBulanKalender } from './umur';

/**
 * Evaluasi Status Naik / Tidak Naik (N / T / O / B) sesuai aturan KMS & KBM Kemenkes.
 * VERIFIKASI dengan bidan/Permenkes sebelum dipakai nyata.
 */

export type StatusNTKode = 'N' | 'T' | 'O' | 'B';

export interface PengukuranSebelumnyaRingkas {
  bb_kg: number | null;
  tanggal: string;
  status_nt?: StatusNTKode | null;
}

export interface InputEvaluasiNT {
  bbSekarangKg: number;
  tanggalSekarang: string;
  umurBulanSekarang: number;
  kbmGram: number | null;
  pengukuranSebelumnya: PengukuranSebelumnyaRingkas | null;
}

export interface HasilEvaluasiNT {
  status_nt: StatusNTKode;
  kenaikan_bb_gram: number | null;
  flag_2t: boolean;
  keterangan: string;
}

export function evaluasiStatusNT(input: InputEvaluasiNT): HasilEvaluasiNT {
  const { bbSekarangKg, tanggalSekarang, kbmGram, pengukuranSebelumnya } = input;

  if (!pengukuranSebelumnya || pengukuranSebelumnya.bb_kg === null) {
    return {
      status_nt: 'B',
      kenaikan_bb_gram: null,
      flag_2t: false,
      keterangan: 'Baru pertama kali ditimbang (B)',
    };
  }

  const kenaikanGram = Math.round((bbSekarangKg - pengukuranSebelumnya.bb_kg) * 1000);
  const selisihBulan = hitungSelisihBulanKalender(pengukuranSebelumnya.tanggal, tanggalSekarang);

  // Jika bulan lalu tidak ditimbang (selisih >= 2 bulan kalender) -> status 'O'
  if (selisihBulan >= 2) {
    return {
      status_nt: 'O',
      kenaikan_bb_gram: kenaikanGram,
      flag_2t: false,
      keterangan: `Tidak ditimbang bulan sebelumnya (O), selisih ${kenaikanGram >= 0 ? '+' : ''}${kenaikanGram} g`,
    };
  }

  const batasKbm = kbmGram ?? 200;
  if (kenaikanGram >= batasKbm) {
    return {
      status_nt: 'N',
      kenaikan_bb_gram: kenaikanGram,
      flag_2t: false,
      keterangan: `Naik +${kenaikanGram} g (memenuhi KBM ${batasKbm} g)`,
    };
  }

  const flag2t = pengukuranSebelumnya.status_nt === 'T';
  return {
    status_nt: 'T',
    kenaikan_bb_gram: kenaikanGram,
    flag_2t: flag2t,
    keterangan: flag2t
      ? `Tidak Naik 2 kali berturut-turut (2T): ${kenaikanGram >= 0 ? '+' : ''}${kenaikanGram} g (KBM ${batasKbm} g)`
      : `Tidak Naik (${kenaikanGram >= 0 ? '+' : ''}${kenaikanGram} g, minimal ${batasKbm} g)`,
  };
}
