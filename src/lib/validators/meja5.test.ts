import { describe, expect, it } from 'vitest';
import {
  catatImunisasiSchema,
  catatPemeriksaanIbuSchema,
  catatVitaminSchema,
  imunisasiMasterInputSchema,
} from './meja5';

describe('meja5 validators', () => {
  it('memvalidasi pencatatan imunisasi dengan tanggal YYYY-MM-DD', () => {
    const valid = catatImunisasiSchema.safeParse({
      sasaran_id: 'abc',
      imunisasi_id: 'bcg-1',
      tanggal_diberikan: '2026-05-15',
      batch_no: 'BATCH-01',
    });
    expect(valid.success).toBe(true);

    const invalid = catatImunisasiSchema.safeParse({
      sasaran_id: 'abc',
      imunisasi_id: 'bcg-1',
      tanggal_diberikan: '15-05-2026',
    });
    expect(invalid.success).toBe(false);
  });

  it('memvalidasi jenis vitamin dan obat cacing', () => {
    expect(
      catatVitaminSchema.safeParse({
        sasaran_id: 'abc',
        jenis: 'vit_a_merah',
        tanggal: '2026-08-10',
      }).success
    ).toBe(true);
    expect(
      catatVitaminSchema.safeParse({
        sasaran_id: 'abc',
        jenis: 'lainnya',
        tanggal: '2026-08-10',
      }).success
    ).toBe(false);
  });

  it('memvalidasi pemeriksaan ANC/Nifas dan batas HB', () => {
    const res = catatPemeriksaanIbuSchema.safeParse({
      kunjungan_id: 'k1',
      jenis: 'anc',
      tablet_fe_diberikan: 30,
      rujukan: true,
      tujuan_rujukan: 'Puskesmas Sukamaju',
      data_hasil: {
        keluhan: 'Pusing ringan',
        hb_gdl: '10.8',
        protein_urin: 'Negatif',
      },
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.data_hasil.hb_gdl).toBe(10.8);
    }

    const masterOk = imunisasiMasterInputSchema.safeParse({
      kode: 'BCG',
      nama: 'BCG',
      umur_min_bulan: 0,
      umur_maks_bulan: 1,
      urutan: 2,
    });
    expect(masterOk.success).toBe(true);
  });
});
