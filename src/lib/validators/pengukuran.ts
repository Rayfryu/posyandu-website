import { z } from 'zod';

const optionalNumber = (min: number, max: number, label: string) =>
  z.preprocess(
    (val) => {
      if (val === '' || val === null || val === undefined || Number.isNaN(val)) {
        return null;
      }
      return typeof val === 'string' ? Number(val) : val;
    },
    z
      .number({ message: `${label} harus berupa angka` })
      .min(min, `${label} minimal ${min}`)
      .max(max, `${label} maksimal ${max}`)
      .nullable()
  );

export const pengukuranInputSchema = z.object({
  kunjungan_id: z.string().trim().min(1, 'Kunjungan wajib dipilih'),
  bb_kg: optionalNumber(0.5, 200, 'Berat badan (kg)'),
  tb_cm: optionalNumber(30, 220, 'Tinggi/panjang badan (cm)'),
  cara_ukur: z.enum(['berbaring', 'berdiri']).nullable().optional().default(null),
  lingkar_kepala_cm: optionalNumber(20, 65, 'Lingkar kepala (cm)'),
  lila_cm: optionalNumber(8, 60, 'LiLA (cm)'),
  tekanan_darah_sistol: optionalNumber(50, 280, 'Tekanan darah sistol'),
  tekanan_darah_diastol: optionalNumber(30, 180, 'Tekanan darah diastol'),
  gula_darah: optionalNumber(20, 800, 'Gula darah'),
  tfu_cm: optionalNumber(5, 50, 'Tinggi fundus uteri (cm)'),
  djj: optionalNumber(60, 220, 'Detak jantung janin (bpm)'),
  catatan: z.string().trim().max(500, 'Catatan maksimal 500 karakter').optional().default(''),
});

export type PengukuranInput = z.infer<typeof pengukuranInputSchema>;

export const whoLmsRowSchema = z.object({
  indikator: z.enum(['bbu', 'tbu', 'bbtb']),
  jenis_kelamin: z.enum(['L', 'P']),
  acuan: z.enum(['umur_bulan', 'tinggi_cm']),
  nilai_acuan: z.coerce.number().min(0).max(200),
  L: z.coerce.number().finite(),
  M: z.coerce.number().positive(),
  S: z.coerce.number().positive(),
});

export const whoLmsImportSchema = z.object({
  rows: z.array(whoLmsRowSchema).min(1, 'Minimal 1 baris data WHO LMS').max(5000),
});

export const updateKbmRuleSchema = z.object({
  rules: z
    .array(
      z.object({
        umur_bulan: z.number().int().min(0).max(60),
        kbm_gram: z.number().int().min(0).max(3000),
      })
    )
    .min(1),
});
