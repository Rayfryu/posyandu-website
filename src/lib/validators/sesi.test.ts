import { describe, expect, it } from 'vitest';
import { bukaSesiSchema, daftarHadirSchema } from './sesi';

describe('Validator Sesi Posyandu & Meja 1', () => {
  it('memvalidasi tanggal sesi berformat YYYY-MM-DD', () => {
    expect(bukaSesiSchema.safeParse({ tanggal: '2026-11-28', keterangan: 'Posyandu Rutin' }).success).toBe(true);
    expect(bukaSesiSchema.safeParse({ tanggal: '28-11-2026' }).success).toBe(false);
  });

  it('memvalidasi payload daftar hadir Meja 1', () => {
    expect(daftarHadirSchema.safeParse({ sesi_id: 'sesi-1', sasaran_id: 'sasaran-1' }).success).toBe(true);
    expect(daftarHadirSchema.safeParse({ sesi_id: '', sasaran_id: 'sasaran-1' }).success).toBe(false);
  });
});
