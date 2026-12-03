import { z } from 'zod';
import { normalizePhoneNumber } from './auth';

export const KATEGORI_SASARAN_VALUES = ['balita', 'ibu_hamil', 'ibu_nifas', 'lansia'] as const;

export const KATEGORI_LABELS: Record<(typeof KATEGORI_SASARAN_VALUES)[number], string> = {
  balita: 'Balita',
  ibu_hamil: 'Ibu Hamil',
  ibu_nifas: 'Ibu Nifas',
  lansia: 'Lansia',
};

export const nikSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{16}$/, 'NIK harus tepat 16 digit angka');

export const optionalPhoneSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v) => (v ? v.trim() : ''))
  .refine(
    (v) => {
      if (!v) return true;
      const norm = normalizePhoneNumber(v);
      return /^08[0-9]{7,13}$/.test(norm);
    },
    { message: 'Format nomor HP tidak valid (contoh: 081234567890)' }
  );

export const balitaDetailInputSchema = z.object({
  nama_ibu: z.string().trim().min(2, 'Nama ibu wajib diisi (minimal 2 karakter)').max(120),
  nama_ayah: z.string().trim().max(120).optional().default(''),
  no_kk: z
    .string()
    .trim()
    .optional()
    .default('')
    .refine((v) => v === '' || /^[0-9]{16}$/.test(v), {
      message: 'Nomor KK harus 16 digit angka atau dikosongkan',
    }),
  anak_ke: z
    .union([z.number().int().min(1).max(20), z.nan(), z.null()])
    .optional()
    .transform((v) => (typeof v === 'number' && !Number.isNaN(v) ? v : null)),
  bb_lahir_kg: z
    .union([
      z
        .number()
        .min(0.5, 'Berat lahir minimal 0,5 kg')
        .max(7.0, 'Berat lahir maksimal 7,0 kg'),
      z.nan(),
      z.null(),
    ])
    .optional()
    .transform((v) => (typeof v === 'number' && !Number.isNaN(v) ? v : null)),
  pb_lahir_cm: z
    .union([
      z
        .number()
        .min(30, 'Panjang lahir minimal 30 cm')
        .max(65, 'Panjang lahir maksimal 65 cm'),
      z.nan(),
      z.null(),
    ])
    .optional()
    .transform((v) => (typeof v === 'number' && !Number.isNaN(v) ? v : null)),
  punya_kms: z.boolean().default(true),
});

export const ibuDetailInputSchema = z.object({
  hpht: z.string().trim().optional().nullable().transform((v) => (v ? v : null)),
  hpl: z.string().trim().optional().nullable().transform((v) => (v ? v : null)),
  gravida: z
    .union([z.number().int().min(1).max(20), z.nan(), z.null()])
    .optional()
    .transform((v) => (typeof v === 'number' && !Number.isNaN(v) ? v : null)),
  para: z
    .union([z.number().int().min(0).max(20), z.nan(), z.null()])
    .optional()
    .transform((v) => (typeof v === 'number' && !Number.isNaN(v) ? v : null)),
  tgl_persalinan: z.string().trim().optional().nullable().transform((v) => (v ? v : null)),
  golongan_darah: z
    .enum(['', 'A', 'B', 'AB', 'O'])
    .optional()
    .nullable()
    .transform((v) => (v ? v : null)),
});

export const sasaranInputSchema = z
  .object({
    kategori: z.enum(KATEGORI_SASARAN_VALUES),
    nik: nikSchema,
    nama: z.string().trim().min(2, 'Nama lengkap minimal 2 karakter').max(120),
    jenis_kelamin: z.enum(['L', 'P']),
    tgl_lahir: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal lahir harus berformat YYYY-MM-DD')
      .refine((v) => {
        const d = new Date(`${v}T00:00:00Z`);
        if (Number.isNaN(d.getTime())) return false;
        const today = new Date();
        return d <= today && d.getUTCFullYear() >= 1915;
      }, 'Tanggal lahir tidak valid atau berada di masa depan'),
    alamat: z.string().trim().min(3, 'Alamat minimal 3 karakter').max(250),
    rt: z.string().trim().min(1, 'RT wajib diisi').max(5),
    rw: z.string().trim().min(1, 'RW wajib diisi').max(5),
    no_hp: optionalPhoneSchema,
    status_aktif: z.boolean().default(true),
    balita_detail: balitaDetailInputSchema.optional().nullable(),
    ibu_detail: ibuDetailInputSchema.optional().nullable(),
    buat_akun_ortu: z.boolean().optional().default(false),
  })
  .superRefine((val, ctx) => {
    if ((val.kategori === 'ibu_hamil' || val.kategori === 'ibu_nifas') && val.jenis_kelamin !== 'P') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['jenis_kelamin'],
        message: 'Kategori ibu hamil/nifas harus berjenis kelamin Perempuan (P)',
      });
    }
    if (val.kategori === 'balita' && !val.balita_detail) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['balita_detail'],
        message: 'Detail balita (minimal nama ibu) wajib diisi',
      });
    }
    if (val.buat_akun_ortu && val.kategori === 'balita') {
      if (!val.no_hp || !/^08[0-9]{7,13}$/.test(normalizePhoneNumber(val.no_hp))) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['no_hp'],
          message: 'Nomor HP orang tua wajib diisi dengan benar untuk membuat akun',
        });
      }
    }
  })
  .transform((val) => {
    if (val.kategori === 'ibu_nifas' && val.ibu_detail) {
      return {
        ...val,
        ibu_detail: {
          ...val.ibu_detail,
          hpht: null,
          hpl: null,
        },
      };
    }
    if (val.kategori === 'ibu_hamil' && val.ibu_detail) {
      return {
        ...val,
        ibu_detail: {
          ...val.ibu_detail,
          tgl_persalinan: null,
        },
      };
    }
    return val;
  });

export const createParentAccountSchema = z.object({
  sasaran_id: z.string().trim().min(1, 'Sasaran balita wajib dipilih'),
  nama_orang_tua: z.string().trim().min(2, 'Nama orang tua minimal 2 karakter').max(120),
  no_hp: z
    .string()
    .trim()
    .refine(
      (v) => /^08[0-9]{7,13}$/.test(normalizePhoneNumber(v)),
      'Format nomor HP tidak valid (contoh: 081234567890)'
    ),
});

export const sasaranImportItemSchema = z
  .object({
    kategori: z.enum(KATEGORI_SASARAN_VALUES),
    nik: nikSchema,
    nama: z.string().trim().min(2, 'Nama wajib diisi').max(120),
    jenis_kelamin: z.enum(['L', 'P']),
    tgl_lahir: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal lahir harus YYYY-MM-DD'),
    alamat: z.string().trim().min(2, 'Alamat wajib diisi').max(250),
    rt: z.string().trim().min(1, 'RT wajib diisi').max(5),
    rw: z.string().trim().min(1, 'RW wajib diisi').max(5),
    no_hp: optionalPhoneSchema,
    nama_ibu: z.string().trim().max(120).optional().default(''),
    nama_ayah: z.string().trim().max(120).optional().default(''),
    no_kk: z
      .string()
      .trim()
      .optional()
      .default('')
      .refine((v) => v === '' || /^[0-9]{16}$/.test(v), 'No KK harus 16 digit atau kosong'),
    anak_ke: z.number().int().min(1).max(20).nullable().optional().default(null),
    bb_lahir_kg: z.number().min(0.5).max(7.0).nullable().optional().default(null),
    pb_lahir_cm: z.number().min(30).max(65).nullable().optional().default(null),
    punya_kms: z.boolean().optional().default(true),
  })
  .superRefine((val, ctx) => {
    if ((val.kategori === 'ibu_hamil' || val.kategori === 'ibu_nifas') && val.jenis_kelamin !== 'P') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['jenis_kelamin'],
        message: 'Ibu hamil/nifas harus berjenis kelamin P',
      });
    }
    if (val.kategori === 'balita' && val.nama_ibu.trim().length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['nama_ibu'],
        message: 'Nama ibu wajib diisi untuk sasaran balita',
      });
    }
  });

export type SasaranInput = z.infer<typeof sasaranInputSchema>;
export type CreateParentAccountInput = z.infer<typeof createParentAccountSchema>;
export type SasaranImportItem = z.infer<typeof sasaranImportItemSchema>;
