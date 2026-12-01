import { z } from 'zod';
import type { TipePeringatan } from '../types';

export const TIPE_PERINGATAN_VALUES: TipePeringatan[] = [
  'bgm',
  'dua_kali_tidak_naik',
  'stunting',
  'gizi_kurang',
  'imunisasi_terlewat',
  'tidak_hadir',
];

export const TIPE_PERINGATAN_LABELS: Record<TipePeringatan, string> = {
  bgm: 'Bawah Garis Merah (BGM)',
  dua_kali_tidak_naik: '2T (2x Tidak Naik)',
  stunting: 'Indikasi Stunting (TB/U)',
  gizi_kurang: 'Gizi Kurang / Buruk (BB/TB)',
  imunisasi_terlewat: 'Imunisasi Terlewat',
  tidak_hadir: 'Tidak Hadir 2x Berturut',
};

export const handlePeringatanSchema = z.object({
  status: z.enum(['baru', 'ditangani']),
  catatan_penanganan: z.string().trim().max(500).optional().default(''),
});

export const adminCreateUserSchema = z
  .object({
    nama: z.string().trim().min(2, 'Nama minimal 2 karakter').max(100),
    role: z.enum(['admin', 'kader', 'bidan', 'orang_tua']),
    email: z.string().trim().email('Format email tidak valid').optional().or(z.literal('')),
    no_hp: z.string().trim().max(25).optional().or(z.literal('')),
    password: z
      .string()
      .min(6, 'Kata sandi / PIN minimal 6 karakter')
      .max(100)
      .optional()
      .or(z.literal('')),
    must_change_password: z.boolean().default(true),
  })
  .superRefine((val, ctx) => {
    if (val.role !== 'orang_tua' && !val.email) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['email'],
        message: 'Email wajib diisi untuk akun staf (Admin, Kader, atau Bidan).',
      });
    }
    if (val.role === 'orang_tua' && !val.no_hp) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['no_hp'],
        message: 'Nomor HP wajib diisi untuk akun Orang Tua.',
      });
    }
  });

export const toggleUserStatusSchema = z.object({
  aktif: z.boolean(),
});

export const resetUserPasswordSchema = z.object({
  newPassword: z
    .string()
    .min(6, 'Kata sandi / PIN baru minimal 6 karakter')
    .max(100)
    .optional()
    .or(z.literal('')),
});

export type AdminCreateUserInput = z.infer<typeof adminCreateUserSchema>;
