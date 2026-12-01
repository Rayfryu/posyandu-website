import { describe, expect, it } from 'vitest';
import type { ArtikelRecord } from '../types';
import {
  artikelInputSchema,
  buatSlugArtikel,
  konselingInputSchema,
  pengumumanInputSchema,
  rekomendasikanArtikelUntukKunjungan,
} from './fase7';

const SAMPLE_ARTIKEL: ArtikelRecord[] = [
  {
    id: 'a1',
    judul: 'Panduan ASI Eksklusif 0-6 Bulan',
    slug: 'asi-eksklusif',
    kategori: 'asi',
    isi: 'ASI eksklusif diberikan hingga 6 bulan tanpa tambahan cairan lain.',
    gambar_url: null,
    terbit: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'a2',
    judul: 'MPASI Kaya Protein Hewani',
    slug: 'mpasi-protein-hewani',
    kategori: 'mpasi',
    isi: 'Telur, ikan, dan hati ayam membantu mencegah stunting.',
    gambar_url: null,
    terbit: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'a3',
    judul: 'Draft Belum Terbit',
    slug: 'draft-gizi',
    kategori: 'gizi',
    isi: 'Ini adalah draft yang belum boleh direkomendasikan.',
    gambar_url: null,
    terbit: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
];

describe('validator fase 7 & rekomendasi artikel', () => {
  it('memvalidasi input konseling Meja 4 dan artikel', () => {
    const k = konselingInputSchema.parse({
      kunjungan_id: 'k-1',
      topik: 'Pemberian MPASI Tinggi Protein',
      catatan: 'Ibu memahami porsi makan 3x sehari',
      rujukan: false,
    });
    expect(k.topik).toBe('Pemberian MPASI Tinggi Protein');

    const a = artikelInputSchema.parse({
      judul: 'Menu Seimbang Balita 12 Bulan!',
      kategori: 'gizi',
      isi: 'Berikan makanan keluarga yang lembut dan kaya zat besi.',
      terbit: true,
    });
    expect(buatSlugArtikel(a.judul)).toBe('menu-seimbang-balita-12-bulan');

    const p = pengumumanInputSchema.parse({
      judul: 'Jadwal Posyandu Bulan Depan',
      isi: 'Hadir pukul 08.00 WIB membawa buku KIA.',
      jenis: 'kegiatan',
      tanggal_kegiatan: '2026-12-10',
      tampil_sampai: '',
    });
    expect(p.tampil_sampai).toBeNull();
  });

  it('merekomendasikan artikel ASI untuk bayi 3 bulan dan mengabaikan draft', () => {
    const res = rekomendasikanArtikelUntukKunjungan({
      kategoriSasaran: 'balita',
      umurBulan: 3,
      pengukuran: null,
      hasilGizi: null,
      artikelTerbit: SAMPLE_ARTIKEL,
    });
    expect(res.rekomendasiArtikel.map((a) => a.id)).toEqual(['a1']);
    expect(res.alasanRekomendasi[0]).toContain('ASI');
  });

  it('merekomendasikan MPASI saat terdeteksi 2T pada balita 14 bulan', () => {
    const res = rekomendasikanArtikelUntukKunjungan({
      kategoriSasaran: 'balita',
      umurBulan: 14,
      pengukuran: null,
      hasilGizi: {
        id: 'hg-1',
        kunjungan_id: 'k-1',
        umur_bulan: 14,
        z_bbu: -1.8,
        z_tbu: -1.5,
        z_bbtb: -1.4,
        status_bbu: 'Normal',
        status_tbu: 'Normal',
        status_bbtb: 'Gizi Baik',
        kenaikan_bb_gram: 50,
        status_nt: 'T',
        flag_2t: true,
        flag_bgm: false,
        dihitung_at: '2026-11-01T00:00:00Z',
      },
      artikelTerbit: SAMPLE_ARTIKEL,
    });
    expect(res.rekomendasiArtikel.some((a) => a.kategori === 'mpasi')).toBe(true);
    expect(res.alasanRekomendasi.some((r) => r.includes('2T'))).toBe(true);
  });
});
