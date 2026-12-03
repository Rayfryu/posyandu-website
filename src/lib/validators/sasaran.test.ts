import { describe, expect, it } from 'vitest';
import {
  createParentAccountSchema,
  nikSchema,
  sasaranImportItemSchema,
  sasaranInputSchema,
} from './sasaran';

describe('Validator Data Sasaran & Akun Orang Tua', () => {
  it('memvalidasi NIK tepat 16 digit angka', () => {
    expect(nikSchema.safeParse('3201010101240001').success).toBe(true);
    expect(nikSchema.safeParse('320101010124000').success).toBe(false);
    expect(nikSchema.safeParse('320101010124000A').success).toBe(false);
  });

  it('mewajibkan jenis_kelamin P untuk ibu_hamil dan balita_detail untuk balita', () => {
    expect(
      sasaranInputSchema.safeParse({
        kategori: 'ibu_hamil',
        nik: '3201010101950002',
        nama: 'Ibu Sari',
        jenis_kelamin: 'L',
        tgl_lahir: '1995-04-12',
        alamat: 'Jl. Melati No. 5',
        rt: '01',
        rw: '02',
      }).success
    ).toBe(false);

    expect(
      sasaranInputSchema.safeParse({
        kategori: 'ibu_hamil',
        nik: '3201010101950002',
        nama: 'Ibu Sari',
        jenis_kelamin: 'P',
        tgl_lahir: '1995-04-12',
        alamat: 'Jl. Melati No. 5',
        rt: '01',
        rw: '02',
        no_hp: '',
        status_aktif: true,
        balita_detail: null,
        ibu_detail: {
          hpht: '',
          hpl: '',
          gravida: Number.NaN,
          para: Number.NaN,
          tgl_persalinan: '',
          golongan_darah: '',
        },
        buat_akun_ortu: false,
      }).success
    ).toBe(true);

    expect(
      sasaranInputSchema.safeParse({
        kategori: 'balita',
        nik: '3201010101240003',
        nama: 'Adit Pratama',
        jenis_kelamin: 'L',
        tgl_lahir: '2024-05-10',
        alamat: 'Jl. Melati No. 5',
        rt: '01',
        rw: '02',
        balita_detail: {
          nama_ibu: 'Ibu Sari',
          punya_kms: true,
        },
      }).success
    ).toBe(true);
  });

  it('mewajibkan nomor HP valid saat opsi buat_akun_ortu aktif', () => {
    const res = sasaranInputSchema.safeParse({
      kategori: 'balita',
      nik: '3201010101240004',
      nama: 'Nadia Putri',
      jenis_kelamin: 'P',
      tgl_lahir: '2024-06-15',
      alamat: 'Jl. Kenanga No. 2',
      rt: '02',
      rw: '01',
      no_hp: '',
      buat_akun_ortu: true,
      balita_detail: { nama_ibu: 'Ibu Rina', punya_kms: true },
    });
    expect(res.success).toBe(false);
  });

  it('memvalidasi pembuatan akun orang tua dan baris import Excel', () => {
    expect(
      createParentAccountSchema.safeParse({
        sasaran_id: 'sasaran-1',
        nama_orang_tua: 'Ibu Rina',
        no_hp: '+62 812-9988-7766',
      }).success
    ).toBe(true);

    expect(
      sasaranImportItemSchema.safeParse({
        kategori: 'balita',
        nik: '3201010101240005',
        nama: 'Bima Sakti',
        jenis_kelamin: 'L',
        tgl_lahir: '2024-03-20',
        alamat: 'Kp. Sukamaju',
        rt: '03',
        rw: '01',
        nama_ibu: 'Ibu Dewi',
      }).success
    ).toBe(true);
  });

  it('menghapus HPL dan HPHT secara otomatis saat kategori ibu_nifas serta menghapus tgl_persalinan untuk ibu_hamil', () => {
    const nifas = sasaranInputSchema.safeParse({
      kategori: 'ibu_nifas',
      nik: '3201010101960008',
      nama: 'Ibu Rahma',
      jenis_kelamin: 'P',
      tgl_lahir: '1996-08-12',
      alamat: 'Jl. Anggrek No. 4',
      rt: '01',
      rw: '02',
      ibu_detail: {
        hpht: '2025-11-01',
        hpl: '2026-08-08',
        gravida: 2,
        para: 2,
        tgl_persalinan: '2026-08-05',
        golongan_darah: 'O',
      },
    });
    expect(nifas.success).toBe(true);
    if (nifas.success) {
      expect(nifas.data.ibu_detail?.hpht).toBeNull();
      expect(nifas.data.ibu_detail?.hpl).toBeNull();
      expect(nifas.data.ibu_detail?.tgl_persalinan).toBe('2026-08-05');
      expect(nifas.data.ibu_detail?.golongan_darah).toBe('O');
    }

    const hamil = sasaranInputSchema.safeParse({
      kategori: 'ibu_hamil',
      nik: '3201010101970009',
      nama: 'Ibu Maya',
      jenis_kelamin: 'P',
      tgl_lahir: '1997-02-20',
      alamat: 'Jl. Flamboyan No. 9',
      rt: '02',
      rw: '03',
      ibu_detail: {
        hpht: '2026-01-10',
        hpl: '2026-10-17',
        gravida: 1,
        para: 0,
        tgl_persalinan: '2026-10-15',
        golongan_darah: 'A',
      },
    });
    expect(hamil.success).toBe(true);
    if (hamil.success) {
      expect(hamil.data.ibu_detail?.hpht).toBe('2026-01-10');
      expect(hamil.data.ibu_detail?.hpl).toBe('2026-10-17');
      expect(hamil.data.ibu_detail?.tgl_persalinan).toBeNull();
    }
  });
});
