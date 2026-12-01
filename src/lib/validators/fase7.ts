import { z } from 'zod';
import type {
  ArtikelRecord,
  HasilGiziRecord,
  JenisPengumuman,
  KategoriArtikel,
  KategoriSasaran,
  PengukuranRecord,
} from '../types';

export const KATEGORI_ARTIKEL_VALUES: KategoriArtikel[] = [
  'gizi',
  'mpasi',
  'asi',
  'imunisasi',
  'lainnya',
];

export const KATEGORI_ARTIKEL_LABELS: Record<KategoriArtikel, string> = {
  gizi: 'Gizi & Tumbuh Kembang',
  mpasi: 'MPASI',
  asi: 'ASI Eksklusif',
  imunisasi: 'Imunisasi',
  lainnya: 'Kesehatan Ibu & Keluarga',
};

export const JENIS_PENGUMUMAN_VALUES: JenisPengumuman[] = ['kegiatan', 'pmt', 'info'];

export const JENIS_PENGUMUMAN_LABELS: Record<JenisPengumuman, string> = {
  kegiatan: 'Jadwal Kegiatan Posyandu',
  pmt: 'Jadwal Pemberian Makanan Tambahan (PMT)',
  info: 'Informasi Umum',
};

export const konselingInputSchema = z.object({
  kunjungan_id: z.string().trim().min(1, 'Kunjungan wajib dipilih'),
  topik: z.string().trim().min(2, 'Topik konseling minimal 2 karakter').max(150),
  catatan: z.string().trim().max(1000).optional().default(''),
  rujukan: z.boolean().default(false),
  tujuan_rujukan: z.string().trim().max(150).optional().default(''),
});

export function buatSlugArtikel(judul: string): string {
  const base = judul
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 70);
  return base || 'artikel-posyandu';
}

export const artikelInputSchema = z.object({
  judul: z.string().trim().min(3, 'Judul artikel minimal 3 karakter').max(180),
  slug: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v && v.length > 0 ? buatSlugArtikel(v) : '')),
  kategori: z.enum(['gizi', 'mpasi', 'asi', 'imunisasi', 'lainnya']),
  isi: z.string().trim().min(10, 'Isi artikel minimal 10 karakter').max(20000),
  gambar_url: z
    .string()
    .trim()
    .max(500)
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  terbit: z.boolean().default(true),
});

const optionalDateSchema = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null))
  .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), {
    message: 'Format tanggal harus YYYY-MM-DD',
  });

export const pengumumanInputSchema = z.object({
  judul: z.string().trim().min(3, 'Judul pengumuman minimal 3 karakter').max(180),
  isi: z.string().trim().min(5, 'Isi pengumuman minimal 5 karakter').max(5000),
  jenis: z.enum(['kegiatan', 'pmt', 'info']),
  tanggal_kegiatan: optionalDateSchema,
  tampil_sampai: optionalDateSchema,
});

export function rekomendasikanArtikelUntukKunjungan(params: {
  kategoriSasaran: KategoriSasaran;
  umurBulan: number;
  pengukuran: PengukuranRecord | null;
  hasilGizi: HasilGiziRecord | null;
  adaImunisasiTerlewatAtauDue?: boolean;
  artikelTerbit: ArtikelRecord[];
}): { alasanRekomendasi: string[]; rekomendasiArtikel: ArtikelRecord[] } {
  const alasan: string[] = [];
  const prioritasKategori = new Set<KategoriArtikel>();

  const { kategoriSasaran, umurBulan, pengukuran, hasilGizi, adaImunisasiTerlewatAtauDue } =
    params;

  if (kategoriSasaran === 'balita') {
    if (umurBulan < 6) {
      prioritasKategori.add('asi');
      alasan.push('Usia 0–5 bulan: fokus ASI eksklusif & teknik menyusui');
    } else if (umurBulan <= 24) {
      prioritasKategori.add('mpasi');
      alasan.push('Usia 6–24 bulan: pemenuhan MPASI bergizi & protein hewani');
    }

    if (hasilGizi?.flag_2t) {
      prioritasKategori.add('gizi');
      prioritasKategori.add('mpasi');
      alasan.push('Terdeteksi 2T: konseling kejar tumbuh & evaluasi pola makan');
    } else if (hasilGizi?.status_nt === 'T') {
      prioritasKategori.add('gizi');
      alasan.push('Berat badan Tidak Naik (T): tingkatkan frekuensi & kalori makanan');
    }

    if (hasilGizi?.flag_bgm) {
      prioritasKategori.add('gizi');
      alasan.push('Status BGM (BB/U < -3 SD): rujuk evaluasi gizi bersama Bidan');
    }

    if (
      hasilGizi?.status_tbu &&
      (hasilGizi.status_tbu.toLowerCase().includes('pendek') ||
        hasilGizi.status_tbu.toLowerCase().includes('stunt'))
    ) {
      prioritasKategori.add('gizi');
      prioritasKategori.add('mpasi');
      alasan.push('Indikasi pendek (TB/U): edukasi pencegahan stunting & protein hewani');
    }

    if (adaImunisasiTerlewatAtauDue) {
      prioritasKategori.add('imunisasi');
      alasan.push('Ada imunisasi terjadwal/terlewat: edukasi kelengkapan imunisasi');
    }

    if (prioritasKategori.size === 0) {
      prioritasKategori.add('gizi');
      alasan.push('Pemantauan tumbuh kembang rutin balita sehat');
    }
  } else if (kategoriSasaran === 'ibu_hamil' || kategoriSasaran === 'ibu_nifas') {
    if (pengukuran?.lila_cm !== null && pengukuran?.lila_cm !== undefined && pengukuran.lila_cm < 23.5) {
      prioritasKategori.add('gizi');
      alasan.push('LiLA < 23,5 cm (risiko KEK): anjurkan PMT & makanan tinggi protein');
    }
    if (kategoriSasaran === 'ibu_nifas') {
      prioritasKategori.add('asi');
      alasan.push('Masa nifas: pendampingan menyusui dini & nutrisi ibu menyusui');
    }
    prioritasKategori.add('lainnya');
    alasan.push('Kesehatan ibu, kepatuhan Tablet Tambah Darah (Fe), dan tanda bahaya');
  } else {
    prioritasKategori.add('lainnya');
    prioritasKategori.add('gizi');
    if (
      pengukuran &&
      ((pengukuran.tekanan_darah_sistol !== null && pengukuran.tekanan_darah_sistol >= 140) ||
        (pengukuran.tekanan_darah_diastol !== null && pengukuran.tekanan_darah_diastol >= 90))
    ) {
      alasan.push('Tekanan darah tinggi: edukasi diet rendah garam & kontrol rutin');
    } else {
      alasan.push('Pola makan seimbang & aktivitas fisik aman untuk lansia');
    }
  }

  const rekomendasiArtikel = params.artikelTerbit
    .filter((a) => a.terbit && prioritasKategori.has(a.kategori))
    .slice(0, 4);

  return {
    alasanRekomendasi: alasan,
    rekomendasiArtikel,
  };
}

export type KonselingInput = z.infer<typeof konselingInputSchema>;
export type ArtikelInput = z.infer<typeof artikelInputSchema>;
export type PengumumanInput = z.infer<typeof pengumumanInputSchema>;
