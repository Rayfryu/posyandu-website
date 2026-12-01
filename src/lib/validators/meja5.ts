import { z } from 'zod';
import type { JenisVitamin } from '../types';

export const JENIS_VITAMIN_VALUES: JenisVitamin[] = [
  'vit_a_biru',
  'vit_a_merah',
  'obat_cacing',
  'tablet_fe',
  'vit_a_nifas',
];

export const JENIS_VITAMIN_LABELS: Record<JenisVitamin, string> = {
  vit_a_biru: 'Vitamin A Biru (6–11 bln)',
  vit_a_merah: 'Vitamin A Merah (12–59 bln)',
  obat_cacing: 'Obat Cacing (Albendazol)',
  tablet_fe: 'Tablet Tambah Darah (Fe)',
  vit_a_nifas: 'Vitamin A Ibu Nifas',
};

export const catatImunisasiSchema = z.object({
  sasaran_id: z.string().trim().min(1, 'Sasaran wajib dipilih'),
  imunisasi_id: z.string().trim().min(1, 'Jenis imunisasi wajib dipilih'),
  tanggal_diberikan: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal pemberian harus berformat YYYY-MM-DD'),
  kunjungan_id: z.string().trim().nullable().optional().default(null),
  batch_no: z.string().trim().max(60, 'Nomor batch maksimal 60 karakter').nullable().optional().default(null),
});

export const catatVitaminSchema = z.object({
  sasaran_id: z.string().trim().min(1, 'Sasaran wajib dipilih'),
  jenis: z.enum(['vit_a_biru', 'vit_a_merah', 'obat_cacing', 'tablet_fe', 'vit_a_nifas']),
  tanggal: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal pemberian harus berformat YYYY-MM-DD'),
  kunjungan_id: z.string().trim().nullable().optional().default(null),
});

export const catatPemeriksaanIbuSchema = z.object({
  kunjungan_id: z.string().trim().min(1, 'Kunjungan wajib dipilih'),
  jenis: z.enum(['anc', 'nifas']),
  tablet_fe_diberikan: z.coerce.number().int().min(0).max(180).default(0),
  rujukan: z.boolean().default(false),
  tujuan_rujukan: z.string().trim().max(150).optional().default(''),
  data_hasil: z
    .object({
      keluhan: z.string().trim().max(300).optional().default(''),
      hb_gdl: z.preprocess(
        (v) => (v === '' || v === null || v === undefined || Number.isNaN(v) ? null : Number(v)),
        z.number().min(3).max(22).nullable().optional().default(null)
      ),
      protein_urin: z.string().trim().max(30).optional().default(''),
      kondisi_ibu: z.string().trim().max(300).optional().default(''),
      tindakan: z.string().trim().max(300).optional().default(''),
    })
    .default({
      keluhan: '',
      hb_gdl: null,
      protein_urin: '',
      kondisi_ibu: '',
      tindakan: '',
    }),
});

export const selesaiMeja5Schema = z.object({
  kunjungan_id: z.string().trim().min(1, 'Kunjungan wajib dipilih'),
  selesai: z.boolean(),
});

export const imunisasiMasterInputSchema = z.object({
  id: z.string().trim().optional(),
  kode: z.string().trim().min(2, 'Kode minimal 2 karakter').max(20),
  nama: z.string().trim().min(2, 'Nama imunisasi minimal 2 karakter').max(120),
  umur_min_bulan: z.coerce.number().int().min(0).max(120),
  umur_maks_bulan: z.coerce.number().int().min(0).max(120),
  urutan: z.coerce.number().int().min(1).max(200),
  keterangan: z.string().trim().max(300).optional().default(''),
});

export type CatatImunisasiInput = z.infer<typeof catatImunisasiSchema>;
export type CatatVitaminInput = z.infer<typeof catatVitaminSchema>;
export type CatatPemeriksaanIbuInput = z.infer<typeof catatPemeriksaanIbuSchema>;
export type ImunisasiMasterInput = z.infer<typeof imunisasiMasterInputSchema>;
