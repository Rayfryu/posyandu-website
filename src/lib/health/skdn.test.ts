import { describe, expect, it } from 'vitest';
import { buildLaporanSkdn } from './skdn';
import type { SasaranRecord, SesiPosyandu } from '../types';

function makeBalita(id: string, nama: string, punyaKms: boolean, tglLahir = '2025-01-10'): SasaranRecord {
  return {
    id,
    kategori: 'balita',
    nik: '3201010101250001',
    nama,
    jenis_kelamin: 'L',
    tgl_lahir: tglLahir,
    alamat: 'Jl. Melati',
    rt: '01',
    rw: '01',
    no_hp: null,
    status_aktif: true,
    created_at: '2025-01-10T00:00:00Z',
    updated_at: '2025-01-10T00:00:00Z',
    balita_detail: {
      sasaran_id: id,
      nama_ibu: 'Ibu ' + nama,
      nama_ayah: 'Ayah',
      no_kk: '3201010101000001',
      anak_ke: 1,
      bb_lahir_kg: 3.2,
      pb_lahir_cm: 50,
      punya_kms: punyaKms,
    },
  };
}

describe('buildLaporanSkdn', () => {
  it('menghitung S, K, D, N, %D/S, %N/D, dan drilldown dengan akurat', () => {
    const sasaranList: SasaranRecord[] = [
      makeBalita('b1', 'Alya', true),
      makeBalita('b2', 'Bima', true),
      makeBalita('b3', 'Caca', false),
      makeBalita('b4', 'Dodi', true),
      // Anak lahir setelah bulan laporan -> tidak masuk S bulan 2026-10
      makeBalita('b5', 'Eko', true, '2026-11-05'),
    ];

    const sesiList: SesiPosyandu[] = [
      {
        id: 's1',
        tanggal: '2026-10-15',
        status: 'ditutup',
        keterangan: '',
        created_at: '2026-10-15T00:00:00Z',
        updated_at: '2026-10-15T00:00:00Z',
      },
    ];

    const report = buildLaporanSkdn({
      bulan: '2026-10',
      bidanNama: 'Bidan Sari',
      sasaranList,
      sesiList,
      kunjunganList: [
        {
          id: 'k1',
          sesi_id: 's1',
          sasaran_id: 'b1',
          pengukuran: {
            id: 'p1',
            kunjungan_id: 'k1',
            bb_kg: 11.2,
            tb_cm: 83,
            cara_ukur: 'berdiri',
            lingkar_kepala_cm: null,
            lila_cm: null,
            tekanan_darah_sistol: null,
            tekanan_darah_diastol: null,
            gula_darah: null,
            tfu_cm: null,
            djj: null,
            catatan: '',
            created_at: '2026-10-15T00:00:00Z',
            updated_at: '2026-10-15T00:00:00Z',
          },
          hasilGizi: {
            id: 'h1',
            kunjungan_id: 'k1',
            umur_bulan: 21,
            z_bbu: 0.2,
            z_tbu: 0.1,
            z_bbtb: 0.1,
            status_bbu: 'Normal',
            status_tbu: 'Normal',
            status_bbtb: 'Gizi Baik',
            kenaikan_bb_gram: 300,
            status_nt: 'N',
            flag_2t: false,
            flag_bgm: false,
            dihitung_at: '2026-10-15T00:00:00Z',
          },
          pemeriksaanIbu: null,
        },
        {
          id: 'k2',
          sesi_id: 's1',
          sasaran_id: 'b2',
          pengukuran: {
            id: 'p2',
            kunjungan_id: 'k2',
            bb_kg: 8.1,
            tb_cm: 76,
            cara_ukur: 'berbaring',
            lingkar_kepala_cm: null,
            lila_cm: null,
            tekanan_darah_sistol: null,
            tekanan_darah_diastol: null,
            gula_darah: null,
            tfu_cm: null,
            djj: null,
            catatan: '',
            created_at: '2026-10-15T00:00:00Z',
            updated_at: '2026-10-15T00:00:00Z',
          },
          hasilGizi: {
            id: 'h2',
            kunjungan_id: 'k2',
            umur_bulan: 21,
            z_bbu: -3.2,
            z_tbu: -2.4,
            z_bbtb: -2.1,
            status_bbu: 'Berat Badan Sangat Kurang',
            status_tbu: 'Pendek',
            status_bbtb: 'Gizi Kurang',
            kenaikan_bb_gram: 0,
            status_nt: 'T',
            flag_2t: true,
            flag_bgm: true,
            dihitung_at: '2026-10-15T00:00:00Z',
          },
          pemeriksaanIbu: null,
        },
      ],
      imunisasiMaster: [],
      imunisasiRiwayat: [],
      vitaminRiwayat: [],
    });

    expect(report.counts.S).toBe(4);
    expect(report.counts.K).toBe(3);
    expect(report.counts.D).toBe(2);
    expect(report.counts.N).toBe(1);
    expect(report.counts.persenDS).toBe(50);
    expect(report.counts.persenND).toBe(50);
    expect(report.counts.bgmCount).toBe(1);
    expect(report.counts.duaTCount).toBe(1);
    expect(report.counts.stuntingCount).toBe(1);
    expect(report.counts.giziKurangCount).toBe(1);
    expect(report.drilldown.tidakHadir.map((r) => r.sasaran_id)).toEqual(['b3', 'b4']);
    expect(report.trend6Bulan).toHaveLength(6);
    expect(report.trend6Bulan[5].bulan).toBe('2026-10');
  });
});
