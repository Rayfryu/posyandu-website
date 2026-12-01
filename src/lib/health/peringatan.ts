import type {
  ImunisasiMasterRecord,
  ImunisasiRiwayatRecord,
  KategoriSasaran,
  StatusNTKode,
  TipePeringatan,
} from '../types';
import { evaluasiStatusImunisasi } from './imunisasi';
import { hitungUmurBulan } from './umur';

export interface PeringatanCandidate {
  sasaran_id: string;
  sasaran_nama: string;
  tipe: TipePeringatan;
  pesan: string;
}

export interface BalitaAlertEvalInput {
  sasaran: {
    id: string;
    nama: string;
    kategori: KategoriSasaran;
    tgl_lahir: string;
    status_aktif: boolean;
  };
  /** Kunjungan yang pernah ditimbang, diurutkan dari tanggal sesi terbaru ke terlama */
  weighedVisitsDesc: Array<{
    sesi_id: string;
    tanggal: string;
    status_nt: StatusNTKode | null;
    flag_2t: boolean;
    flag_bgm: boolean;
    z_bbu: number | null;
    z_tbu: number | null;
    z_bbtb: number | null;
  }>;
  /** ID sesi yang dihadiri sasaran (baik ditimbang maupun tidak) */
  attendedSessionIds: Set<string>;
  /** Daftar seluruh sesi posyandu urut tanggal terbaru ke terlama */
  allSessionsDesc: Array<{ id: string; tanggal: string }>;
  imunisasiMaster: ImunisasiMasterRecord[];
  imunisasiRiwayat: ImunisasiRiwayatRecord[];
  referenceDate: string;
}

export function evaluasiPeringatanBalita(input: BalitaAlertEvalInput): PeringatanCandidate[] {
  const { sasaran } = input;
  if (!sasaran.status_aktif || sasaran.kategori !== 'balita') {
    return [];
  }

  const alerts: PeringatanCandidate[] = [];
  const latest = input.weighedVisitsDesc[0];

  if (latest) {
    const prev = input.weighedVisitsDesc[1];
    const is2T =
      latest.flag_2t || (latest.status_nt === 'T' && prev?.status_nt === 'T');

    if (is2T) {
      alerts.push({
        sasaran_id: sasaran.id,
        sasaran_nama: sasaran.nama,
        tipe: 'dua_kali_tidak_naik',
        pesan: `${sasaran.nama} tercatat 2T (berat badan tidak naik 2 kali berturut-turut) pada sesi ${latest.tanggal}. Perlu konseling gizi & evaluasi Bidan.`,
      });
    }

    if (latest.flag_bgm || (latest.z_bbu !== null && latest.z_bbu < -3)) {
      alerts.push({
        sasaran_id: sasaran.id,
        sasaran_nama: sasaran.nama,
        tipe: 'bgm',
        pesan: `${sasaran.nama} berada di Bawah Garis Merah / BGM (z-score BB/U ${latest.z_bbu ?? '< -3'} SD). Segera rujuk ke Bidan / Puskesmas.`,
      });
    }

    if (latest.z_tbu !== null && latest.z_tbu < -2) {
      alerts.push({
        sasaran_id: sasaran.id,
        sasaran_nama: sasaran.nama,
        tipe: 'stunting',
        pesan: `${sasaran.nama} terindikasi ${latest.z_tbu < -3 ? 'sangat pendek (severe stunting)' : 'pendek (stunting)'} dengan z-score TB/U ${latest.z_tbu} SD.`,
      });
    }

    if (latest.z_bbtb !== null && latest.z_bbtb < -2) {
      alerts.push({
        sasaran_id: sasaran.id,
        sasaran_nama: sasaran.nama,
        tipe: 'gizi_kurang',
        pesan: `${sasaran.nama} terindikasi ${latest.z_bbtb < -3 ? 'gizi buruk' : 'gizi kurang'} dengan z-score BB/TB ${latest.z_bbtb} SD.`,
      });
    }
  }

  // Imunisasi terlewat
  const umurBulan = hitungUmurBulan(sasaran.tgl_lahir, input.referenceDate).bulanPenuh;
  const evalImun = evaluasiStatusImunisasi(
    umurBulan,
    input.imunisasiMaster,
    input.imunisasiRiwayat
  );
  const missed = evalImun.filter((e) => e.status === 'terlewat');
  if (missed.length > 0) {
    const contoh = missed
      .slice(0, 3)
      .map((m) => m.kode)
      .join(', ');
    alerts.push({
      sasaran_id: sasaran.id,
      sasaran_nama: sasaran.nama,
      tipe: 'imunisasi_terlewat',
      pesan: `${sasaran.nama} memiliki ${missed.length} imunisasi terlewat jadwal (${contoh}${missed.length > 3 ? ', ...' : ''}). Jadwalkan imunisasi kejar di Meja 5.`,
    });
  }

  // Tidak hadir 2 sesi berturut-turut (sesi terbaru & sesi sebelumnya)
  if (input.allSessionsDesc.length >= 2) {
    const lastTwo = input.allSessionsDesc.slice(0, 2);
    const eligibleForBoth = lastTwo.every((s) => sasaran.tgl_lahir <= s.tanggal);
    const missedBoth = lastTwo.every((s) => !input.attendedSessionIds.has(s.id));
    if (eligibleForBoth && missedBoth) {
      alerts.push({
        sasaran_id: sasaran.id,
        sasaran_nama: sasaran.nama,
        tipe: 'tidak_hadir',
        pesan: `${sasaran.nama} tidak hadir pada 2 sesi Posyandu berturut-turut (${lastTwo[1].tanggal} dan ${lastTwo[0].tanggal}). Kader disarankan melakukan kunjungan rumah.`,
      });
    }
  }

  return alerts;
}
