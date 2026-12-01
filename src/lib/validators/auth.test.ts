import { describe, expect, it } from 'vitest';
import {
  buildParentSyntheticEmail,
  changePasswordSchema,
  maskNik,
  normalizePhoneNumber,
  parentLoginSchema,
  staffLoginSchema,
} from './auth';

describe('Validator & Utilitas Autentikasi SIPOSYANDU', () => {
  it('menormalisasi nomor HP Indonesia dengan benar', () => {
    expect(normalizePhoneNumber('0812-3456-7890')).toBe('081234567890');
    expect(normalizePhoneNumber('+62 812 3456 7890')).toBe('081234567890');
    expect(normalizePhoneNumber('81234567890')).toBe('081234567890');
  });

  it('membentuk email sintetis orang tua secara konsisten', () => {
    expect(buildParentSyntheticEmail('+62 812-3456-7890')).toBe(
      '081234567890@ortu.posyandu.local'
    );
  });

  it('menyamarkan NIK menjadi format aman untuk privasi', () => {
    expect(maskNik('3201010101240001')).toBe('3201********0001');
  });

  it('memvalidasi form login staf dan orang tua dengan benar', () => {
    expect(staffLoginSchema.safeParse({ email: 'kader@posyandu.local', password: 'secret12' }).success).toBe(true);
    expect(staffLoginSchema.safeParse({ email: 'bukan-email', password: '123' }).success).toBe(false);

    expect(parentLoginSchema.safeParse({ no_hp: '081234567890', password: '123456' }).success).toBe(true);
    expect(parentLoginSchema.safeParse({ no_hp: '12345', password: '123456' }).success).toBe(false);
  });

  it('mewajibkan kata sandi baru berbeda dan minimal 8 karakter', () => {
    expect(
      changePasswordSchema.safeParse({
        currentPassword: 'password123',
        newPassword: 'password123',
        confirmPassword: 'password123',
      }).success
    ).toBe(false);

    expect(
      changePasswordSchema.safeParse({
        currentPassword: '123456',
        newPassword: 'sandiBaruAman99',
        confirmPassword: 'sandiBaruAman99',
      }).success
    ).toBe(true);
  });
});
