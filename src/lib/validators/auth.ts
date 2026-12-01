import { z } from 'zod';

/**
 * Normalisasi nomor HP Indonesia menjadi format 08... (hanya digit).
 * Contoh: "+62 812-3456-7890" -> "081234567890"
 */
export function normalizePhoneNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('62')) {
    return '0' + digits.slice(2);
  }
  if (digits.startsWith('8')) {
    return '0' + digits;
  }
  return digits;
}

/**
 * Email sintetis untuk login orang tua di Supabase Auth.
 */
export function buildParentSyntheticEmail(noHp: string): string {
  const normalized = normalizePhoneNumber(noHp);
  return `${normalized}@ortu.posyandu.local`;
}

/**
 * Samarkan NIK untuk privasi: 3201********1234
 */
export function maskNik(nik: string): string {
  if (!nik || nik.length < 8) return '****************';
  return `${nik.slice(0, 4)}********${nik.slice(-4)}`;
}

export const staffLoginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Email wajib diisi')
    .email('Format email tidak valid'),
  password: z
    .string()
    .min(6, 'Kata sandi minimal 6 karakter'),
});

export const parentLoginSchema = z.object({
  no_hp: z
    .string()
    .trim()
    .min(9, 'Nomor HP minimal 9 digit')
    .max(16, 'Nomor HP maksimal 16 karakter')
    .refine((val) => {
      const norm = normalizePhoneNumber(val);
      return /^08[0-9]{7,13}$/.test(norm);
    }, 'Format nomor HP tidak valid (contoh: 081234567890)'),
  password: z
    .string()
    .min(6, 'PIN / kata sandi minimal 6 karakter'),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Kata sandi saat ini wajib diisi'),
    newPassword: z
      .string()
      .min(8, 'Kata sandi baru minimal 8 karakter')
      .max(72, 'Kata sandi maksimal 72 karakter'),
    confirmPassword: z.string().min(1, 'Konfirmasi kata sandi wajib diisi'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Konfirmasi kata sandi tidak cocok',
    path: ['confirmPassword'],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: 'Kata sandi baru harus berbeda dari kata sandi sementara',
    path: ['newPassword'],
  });

export type StaffLoginInput = z.infer<typeof staffLoginSchema>;
export type ParentLoginInput = z.infer<typeof parentLoginSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
