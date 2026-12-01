import { describe, expect, it } from 'vitest';
import { evaluasiPeringatanBalita } from './peringatan';
import type { ImunisasiMasterRecord } from '../types';

const MASTER_SAMPLE: ImunisasiMasterRecord[] = [
  {
    id: 'm1',
    kode: 'HB0',
    nama: 'Hepatitis B 0',
    umur_min_bulan: 0,
    umur_maks_bulan: 0,
    urutan: 1,
    keterangan: '',
  },
  {
    id: 'm2',
    kode: 'BCG',
    nama: 'BCG',
    umur_min_bulan: 0,
    umur_maks_bulan: 1,
    urutan: 2,
    keterangan: '',
  },
];

describe('evaluasiPeringatanBalita', () => {
  it('mendeteksi 2T, BGM, stunting, gizi kurang, imunisasi terlewat, dan tidak hadir 2x', () => {
    const alerts = evaluasiPeringatanBalita({
      sasaran: {
        id: 'b1',
        nama: 'Bima',
        kategori: 'balita',
        tgl_lahir: '2025-01-01',
        status_aktif: true,
      },
      weighedVisitsDesc: [
        {
          sesi_id: 's0',
          tanggal: '2026-06-01',
          status_nt: 'T',
          flag_2t: true,
          flag_bgm: true,
          z_bbu: -3.2,
          z_tbu: -2.4,
          z_bbtb: -2.1,
        },
      ],
      attendedSessionIds: new Set(['s0']),
      allSessionsDesc: [
        { id: 's2', tanggal: '2026-08-01' },
        { id: 's1', tanggal: '2026-07-01' },
        { id: 's0', tanggal: '2026-06-01' },
      ],
      imunisasiMaster: MASTER_SAMPLE,
      imunisasiRiwayat: [],
      referenceDate: '2026-08-01',
    });

    const tipes = alerts.map((a) => a.tipe);
    expect(tipes).toContain('dua_kali_tidak_naik');
    expect(tipes).toContain('bgm');
    expect(tipes).toContain('stunting');
    expect(tipes).toContain('gizi_kurang');
    expect(tipes).toContain('imunisasi_terlewat');
    expect(tipes).toContain('tidak_hadir');
  });

  it('tidak memicu peringatan jika anak sehat, hadir rutin, dan imunisasi lengkap', () => {
    const alerts = evaluasiPeringatanBalita({
      sasaran: {
        id: 'b2',
        nama: 'Alya',
        kategori: 'balita',
        tgl_lahir: '2025-01-01',
        status_aktif: true,
      },
      weighedVisitsDesc: [
        {
          sesi_id: 's2',
          tanggal: '2026-08-01',
          status_nt: 'N',
          flag_2t: false,
          flag_bgm: false,
          z_bbu: 0.2,
          z_tbu: 0.1,
          z_bbtb: 0.0,
        },
      ],
      attendedSessionIds: new Set(['s2', 's1']),
      allSessionsDesc: [
        { id: 's2', tanggal: '2026-08-01' },
        { id: 's1', tanggal: '2026-07-01' },
      ],
      imunisasiMaster: MASTER_SAMPLE,
      imunisasiRiwayat: [
        {
          id: 'r1',
          sasaran_id: 'b2',
          imunisasi_id: 'm1',
          tanggal_diberikan: '2025-01-02',
          kunjungan_id: null,
          diberikan_oleh: null,
          batch_no: null,
        },
        {
          id: 'r2',
          sasaran_id: 'b2',
          imunisasi_id: 'm2',
          tanggal_diberikan: '2025-01-15',
          kunjungan_id: null,
          diberikan_oleh: null,
          batch_no: null,
        },
      ],
      referenceDate: '2026-08-01',
    });

    expect(alerts).toHaveLength(0);
  });
});
