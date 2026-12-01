/**
 * Evaluasi status jadwal imunisasi anak berdasarkan umur bulan dan riwayat yang sudah diberikan.
 * VERIFIKASI dengan bidan/Permenkes sebelum dipakai nyata.
 */

export interface ImunisasiMasterItem {
  id: string;
  kode: string;
  nama: string;
  umur_min_bulan: number;
  umur_maks_bulan: number;
  urutan: number;
  keterangan?: string;
}

export interface ImunisasiRiwayatItem {
  imunisasi_id: string;
  tanggal_diberikan: string;
}

export type StatusJadwalImunisasi =
  | 'sudah_diberikan'
  | 'direkomendasikan_sekarang'
  | 'terlewat'
  | 'belum_waktunya';

export interface EvaluasiImunisasiItem extends ImunisasiMasterItem {
  status: StatusJadwalImunisasi;
  tanggal_diberikan: string | null;
}

export function evaluasiStatusImunisasi(
  umurBulan: number,
  masterList: ImunisasiMasterItem[],
  riwayatList: ImunisasiRiwayatItem[]
): EvaluasiImunisasiItem[] {
  const givenMap = new Map<string, string>();
  for (const r of riwayatList) {
    if (!givenMap.has(r.imunisasi_id)) {
      givenMap.set(r.imunisasi_id, r.tanggal_diberikan);
    }
  }

  return [...masterList]
    .sort((a, b) => a.urutan - b.urutan)
    .map((m) => {
      const tglDiberikan = givenMap.get(m.id) ?? null;
      let status: StatusJadwalImunisasi;

      if (tglDiberikan) {
        status = 'sudah_diberikan';
      } else if (umurBulan < m.umur_min_bulan) {
        status = 'belum_waktunya';
      } else if (umurBulan <= m.umur_maks_bulan) {
        status = 'direkomendasikan_sekarang';
      } else {
        status = 'terlewat';
      }

      return {
        ...m,
        status,
        tanggal_diberikan: tglDiberikan,
      };
    });
}
