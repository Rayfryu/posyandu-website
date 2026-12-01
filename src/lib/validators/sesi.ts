import { z } from 'zod';

export const bukaSesiSchema = z.object({
  tanggal: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal sesi harus berformat YYYY-MM-DD'),
  keterangan: z.string().trim().max(250, 'Keterangan maksimal 250 karakter').optional().default(''),
});

export const daftarHadirSchema = z.object({
  sesi_id: z.string().trim().min(1, 'Sesi Posyandu wajib dipilih'),
  sasaran_id: z.string().trim().min(1, 'Sasaran wajib dipilih'),
});

export type BukaSesiInput = z.infer<typeof bukaSesiSchema>;
export type DaftarHadirInput = z.infer<typeof daftarHadirSchema>;
