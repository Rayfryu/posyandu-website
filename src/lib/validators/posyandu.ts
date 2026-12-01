import { z } from 'zod';

export const posyanduSettingsSchema = z.object({
  nama_posyandu: z
    .string()
    .trim()
    .min(3, 'Nama posyandu minimal 3 karakter')
    .max(120, 'Nama posyandu maksimal 120 karakter'),
  alamat: z
    .string()
    .trim()
    .min(5, 'Alamat lengkap wajib diisi')
    .max(250, 'Alamat maksimal 250 karakter'),
  desa: z
    .string()
    .trim()
    .min(2, 'Nama desa/kelurahan wajib diisi')
    .max(100, 'Nama desa maksimal 100 karakter'),
  kecamatan: z
    .string()
    .trim()
    .min(2, 'Nama kecamatan wajib diisi')
    .max(100, 'Nama kecamatan maksimal 100 karakter'),
  puskesmas_pembina: z
    .string()
    .trim()
    .min(3, 'Nama puskesmas pembina wajib diisi')
    .max(120, 'Nama puskesmas maksimal 120 karakter'),
});

export type PosyanduSettingsInput = z.infer<typeof posyanduSettingsSchema>;
