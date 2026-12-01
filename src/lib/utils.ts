import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { format } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import type { UserRole } from './types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatTanggalIndonesia(date: Date | string, pattern = 'd MMMM yyyy'): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return format(d, pattern, { locale: idLocale });
}

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin Posyandu',
  kader: 'Kader Posyandu',
  bidan: 'Bidan Desa',
  orang_tua: 'Orang Tua',
};

export function getDefaultRouteForRole(role: UserRole): string {
  if (role === 'orang_tua') {
    return '/beranda';
  }
  return '/dashboard';
}
