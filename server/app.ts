import 'dotenv/config';
import crypto from 'node:crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import {
  clearSessionCookie,
  createRateLimiter,
  parseCookies,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  signSessionToken,
  verifyMutationOrigin,
  verifySessionToken,
  type SessionPayload,
} from './auth';
import { previewStore } from './store';
import {
  createSupabaseAdminClient,
  createSupabaseAnonServerClient,
  getSupabaseEnv,
} from '../src/lib/supabase/server';
import {
  buildParentSyntheticEmail,
  changePasswordSchema,
  maskNik,
  normalizePhoneNumber,
  parentLoginSchema,
  staffLoginSchema,
} from '../src/lib/validators/auth';
import { posyanduSettingsSchema } from '../src/lib/validators/posyandu';
import {
  createParentAccountSchema,
  sasaranImportItemSchema,
  sasaranInputSchema,
} from '../src/lib/validators/sasaran';
import { bukaSesiSchema, daftarHadirSchema } from '../src/lib/validators/sesi';
import {
  pengukuranInputSchema,
  updateKbmRuleSchema,
  whoLmsImportSchema,
} from '../src/lib/validators/pengukuran';
import {
  catatImunisasiSchema,
  catatPemeriksaanIbuSchema,
  catatVitaminSchema,
  imunisasiMasterInputSchema,
  selesaiMeja5Schema,
} from '../src/lib/validators/meja5';
import {
  artikelInputSchema,
  buatSlugArtikel,
  konselingInputSchema,
  pengumumanInputSchema,
  rekomendasikanArtikelUntukKunjungan,
} from '../src/lib/validators/fase7';
import {
  adminCreateUserSchema,
  handlePeringatanSchema,
  resetUserPasswordSchema,
  toggleUserStatusSchema,
} from '../src/lib/validators/fase8';
import {
  buildLaporanSkdn,
  evaluasiPeringatanBalita,
  evaluasiStatusImunisasi,
  evaluasiStatusNT,
  hitungKurvaReferensiLms,
  hitungUmurBulan,
  hitungZScoreLMS,
  interpolasiLms,
  isBGM,
  klasifikasiBBU,
  klasifikasiBBTB,
  klasifikasiTBU,
  normalizeBulanParam,
  sesuaikanTinggiUntukLms,
  type WhoLmsRow,
} from '../src/lib/health';
import type {
  ArtikelRecord,
  BalitaDetail,
  HasilGiziRecord,
  IbuDetail,
  ImunisasiBalitaSummary,
  ImunisasiMasterRecord,
  ImunisasiRiwayatRecord,
  KbmRuleRow,
  KmsMeasurementPoint,
  KonselingMeja4Record,
  KunjunganProgres,
  LaporanSkdnResponse,
  ManagedUserRecord,
  Meja2QueueItem,
  Meja4QueueItem,
  Meja5QueueItem,
  ParentAccountResult,
  PemeriksaanIbuRecord,
  PengukuranRecord,
  PengumumanRecord,
  PeringatanRecord,
  PortalChildSummary,
  PortalSummaryResponse,
  PosyanduSettings,
  SasaranRecord,
  SesiPosyandu,
  StatusNTKode,
  UserProfile,
  UserRole,
  VitaminRiwayatRecord,
  WhoLmsBreakdown,
} from '../src/lib/types';

async function fetchAllWhoLmsRows(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  jenisKelamin?: 'L' | 'P'
): Promise<WhoLmsRow[]> {
  const pageSize = 1000;
  const allRows: WhoLmsRow[] = [];
  let offset = 0;

  while (true) {
    let query = admin
      .from('who_lms')
      .select('id, indikator, jenis_kelamin, acuan, nilai_acuan, L, M, S')
      .order('id', { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (jenisKelamin) {
      query = query.eq('jenis_kelamin', jenisKelamin);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Gagal membaca tabel who_lms: ${error.message}`);
    }
    if (!data || data.length === 0) break;

    for (const r of data) {
      allRows.push({
        indikator: r.indikator,
        jenis_kelamin: r.jenis_kelamin,
        acuan: r.acuan,
        nilai_acuan: Number(r.nilai_acuan),
        L: Number(r.L),
        M: Number(r.M),
        S: Number(r.S),
      });
    }

    if (data.length < pageSize) break;
    offset += pageSize;
  }

  return allRows;
}

const OFFICIAL_WHO_LMS_SOURCES: Array<{
  indikator: WhoLmsRow['indikator'];
  jenis_kelamin: WhoLmsRow['jenis_kelamin'];
  acuan: WhoLmsRow['acuan'];
  url: string;
}> = [
  {
    indikator: 'bbu',
    jenis_kelamin: 'L',
    acuan: 'umur_bulan',
    url: 'https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators/weight-for-age/wfa_boys_0-to-5-years_zscores.xlsx',
  },
  {
    indikator: 'bbu',
    jenis_kelamin: 'P',
    acuan: 'umur_bulan',
    url: 'https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators/weight-for-age/wfa_girls_0-to-5-years_zscores.xlsx',
  },
  {
    indikator: 'tbu',
    jenis_kelamin: 'L',
    acuan: 'umur_bulan',
    url: 'https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators/length-height-for-age/lhfa_boys_0-to-2-years_zscores.xlsx',
  },
  {
    indikator: 'tbu',
    jenis_kelamin: 'L',
    acuan: 'umur_bulan',
    url: 'https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators/length-height-for-age/lhfa_boys_2-to-5-years_zscores.xlsx',
  },
  {
    indikator: 'tbu',
    jenis_kelamin: 'P',
    acuan: 'umur_bulan',
    url: 'https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators/length-height-for-age/lhfa_girls_0-to-2-years_zscores.xlsx',
  },
  {
    indikator: 'tbu',
    jenis_kelamin: 'P',
    acuan: 'umur_bulan',
    url: 'https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators/length-height-for-age/lhfa_girls_2-to-5-years_zscores.xlsx',
  },
  {
    indikator: 'bbtb',
    jenis_kelamin: 'L',
    acuan: 'tinggi_cm',
    url: 'https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators/weight-for-length-height/wfl_boys_0-to-2-years_zscores.xlsx',
  },
  {
    indikator: 'bbtb',
    jenis_kelamin: 'L',
    acuan: 'tinggi_cm',
    url: 'https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators/weight-for-length-height/wfh_boys_2-to-5-years_zscores.xlsx',
  },
  {
    indikator: 'bbtb',
    jenis_kelamin: 'P',
    acuan: 'tinggi_cm',
    url: 'https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators/weight-for-length-height/wfl_girls_0-to-2-years_zscores.xlsx',
  },
  {
    indikator: 'bbtb',
    jenis_kelamin: 'P',
    acuan: 'tinggi_cm',
    url: 'https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators/weight-for-length-height/wfh_girls_2-to-5-years_zscores.xlsx',
  },
];

async function fetchOfficialWhoLmsFromWhoInt(): Promise<WhoLmsRow[]> {
  const dedup = new Map<string, WhoLmsRow>();

  await Promise.all(
    OFFICIAL_WHO_LMS_SOURCES.map(async (src) => {
      const response = await fetch(src.url);
      if (!response.ok) {
        throw new Error(`WHO server merespons ${response.status} untuk ${src.url.split('/').pop()}`);
      }
      const buffer = await response.arrayBuffer();
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer);
      const sheet = workbook.worksheets[0];
      if (!sheet) return;

      const headerRow = sheet.getRow(1);
      const colCount = Math.max(headerRow.cellCount, sheet.columnCount || 0);
      let iX = -1;
      let iL = -1;
      let iM = -1;
      let iS = -1;
      for (let c = 1; c <= colCount; c++) {
        const name = String(headerRow.getCell(c).value ?? '')
          .trim()
          .toLowerCase();
        if (name === 'month' || name === 'length' || name === 'height') iX = c;
        else if (name === 'l') iL = c;
        else if (name === 'm') iM = c;
        else if (name === 's') iS = c;
      }
      if (iX === -1 || iL === -1 || iM === -1 || iS === -1) return;

      for (let r = 2; r <= sheet.rowCount; r++) {
        const row = sheet.getRow(r);
        const x = Number(row.getCell(iX).value);
        const L = Number(row.getCell(iL).value);
        const M = Number(row.getCell(iM).value);
        const S = Number(row.getCell(iS).value);
        if (![x, L, M, S].every(Number.isFinite) || M <= 0 || S <= 0) continue;
        if (src.acuan === 'umur_bulan' && (x < 0 || x > 60)) continue;

        const roundedAcuan = Math.round(x * 100) / 100;
        const key = `${src.indikator}|${src.jenis_kelamin}|${src.acuan}|${roundedAcuan.toFixed(2)}`;
        dedup.set(key, {
          indikator: src.indikator,
          jenis_kelamin: src.jenis_kelamin,
          acuan: src.acuan,
          nilai_acuan: roundedAcuan,
          L,
          M,
          S,
        });
      }
    })
  );

  return Array.from(dedup.values());
}

function computeBalitaZScoresFromLms(
  lmsGender: WhoLmsRow[],
  umurBulan: number,
  bbKg: number | null,
  tbCm: number | null,
  caraUkur: 'berbaring' | 'berdiri' | null
) {
  let z_bbu: number | null = null;
  let z_tbu: number | null = null;
  let z_bbtb: number | null = null;

  if (lmsGender.length > 0 && bbKg !== null) {
    const bbuLms = interpolasiLms(
      lmsGender.filter((r) => r.indikator === 'bbu' && r.acuan === 'umur_bulan'),
      umurBulan
    );
    if (bbuLms) z_bbu = hitungZScoreLMS(bbKg, bbuLms);
  }

  if (lmsGender.length > 0 && tbCm !== null) {
    const tbAdj = sesuaikanTinggiUntukLms(tbCm, umurBulan, caraUkur);
    const tbuLms = interpolasiLms(
      lmsGender.filter((r) => r.indikator === 'tbu' && r.acuan === 'umur_bulan'),
      umurBulan
    );
    if (tbuLms) z_tbu = hitungZScoreLMS(tbAdj, tbuLms);

    if (bbKg !== null) {
      const bbtbLms = interpolasiLms(
        lmsGender.filter((r) => r.indikator === 'bbtb' && r.acuan === 'tinggi_cm'),
        tbAdj
      );
      if (bbtbLms) z_bbtb = hitungZScoreLMS(bbKg, bbtbLms);
    }
  }

  return {
    z_bbu,
    z_tbu,
    z_bbtb,
    status_bbu: klasifikasiBBU(z_bbu),
    status_tbu: klasifikasiTBU(z_tbu),
    status_bbtb: klasifikasiBBTB(z_bbtb),
    flag_bgm: isBGM(z_bbu),
  };
}

const bootstrapSchema = z.object({
  nama: z.string().trim().min(3, 'Nama lengkap minimal 3 karakter').max(100),
  email: z.string().trim().email('Format email tidak valid'),
  password: z.string().min(8, 'Kata sandi minimal 8 karakter').max(72),
  includeDemoRoles: z.boolean().default(true),
});

const statusUpdateSchema = z.object({
  status_aktif: z.boolean(),
});

const importBatchSchema = z.object({
  rows: z.array(sasaranImportItemSchema).min(1, 'Minimal 1 baris data valid untuk diimpor').max(500),
});

interface AuthenticatedRequest extends Request {
  session?: SessionPayload;
  userProfile?: UserProfile;
}

const DEFAULT_SETTINGS: PosyanduSettings = {
  id: '00000000-0000-0000-0000-000000000001',
  nama_posyandu: 'Posyandu Melati 01',
  alamat: 'Jl. Balai Desa No. 12, RT 02 / RW 01',
  desa: 'Sukamaju',
  kecamatan: 'Cibeunying',
  puskesmas_pembina: 'Puskesmas Sukamaju',
  logo_url: null,
};

async function fetchSettings(): Promise<PosyanduSettings> {
  const env = getSupabaseEnv();
  if (!env.isConfigured) {
    return previewStore.getSettings();
  }
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from('posyandu_settings')
    .select('id, nama_posyandu, alamat, desa, kecamatan, puskesmas_pembina, logo_url, updated_at')
    .limit(1)
    .maybeSingle();

  if (error || !data) {
    return DEFAULT_SETTINGS;
  }
  return data as PosyanduSettings;
}

async function resolveSessionUser(req: AuthenticatedRequest): Promise<UserProfile | null> {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;

  const session = verifySessionToken(token);
  if (!session) return null;

  req.session = session;

  const env = getSupabaseEnv();
  if (!env.isConfigured) {
    if (session.mode !== 'preview') return null;
    const profile =
      previewStore.getUserById(session.userId) ??
      previewStore.ensureDemoUserById(session.userId);
    req.userProfile = profile ?? undefined;
    return profile;
  }

  if (session.mode !== 'supabase') return null;

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from('profiles')
    .select('id, nama, role, no_hp, must_change_password, aktif')
    .eq('id', session.userId)
    .maybeSingle();

  if (error || !data || !data.aktif) {
    return null;
  }

  const profile: UserProfile = {
    id: data.id,
    nama: data.nama,
    role: data.role as UserRole,
    no_hp: data.no_hp,
    email: null,
    must_change_password: Boolean(data.must_change_password),
    aktif: Boolean(data.aktif),
  };
  req.userProfile = profile;
  return profile;
}

function requireAuth(allowedRoles?: UserRole[]) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const user = await resolveSessionUser(req);
      if (!user) {
        res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.' });
        return;
      }
      if (allowedRoles && !allowedRoles.includes(user.role)) {
        res.status(403).json({ error: 'Anda tidak memiliki hak akses untuk tindakan ini.' });
        return;
      }
      next();
    } catch {
      res.status(500).json({ error: 'Terjadi kesalahan saat memverifikasi sesi.' });
    }
  };
}

async function createOrLinkParentSupabase(
  staffUserId: string,
  input: { sasaran_id: string; nama_orang_tua: string; no_hp: string }
): Promise<ParentAccountResult> {
  const admin = createSupabaseAdminClient();
  const normalizedPhone = normalizePhoneNumber(input.no_hp);
  const syntheticEmail = buildParentSyntheticEmail(normalizedPhone);

  const { data: child, error: childErr } = await admin
    .from('sasaran')
    .select('id, nama, no_hp')
    .eq('id', input.sasaran_id)
    .maybeSingle();

  if (childErr || !child) {
    throw new Error('SASARAN_NOT_FOUND');
  }

  if (!child.no_hp) {
    await admin.from('sasaran').update({ no_hp: normalizedPhone }).eq('id', child.id);
  }

  // Cek apakah akun orang tua dengan no_hp tersebut sudah ada di profiles
  const { data: existingProfile } = await admin
    .from('profiles')
    .select('id, nama, role, no_hp')
    .eq('no_hp', normalizedPhone)
    .maybeSingle();

  if (existingProfile) {
    if (existingProfile.role !== 'orang_tua') {
      throw new Error('PHONE_USED_BY_STAFF');
    }

    const { data: existingLinks } = await admin
      .from('parent_links')
      .select('id, sasaran_id, sasaran(status_aktif)')
      .eq('user_id', existingProfile.id);

    const hasAnyActiveChild = (existingLinks ?? []).some((row) => {
      const s = Array.isArray(row.sasaran) ? row.sasaran[0] : row.sasaran;
      return Boolean((s as { status_aktif?: boolean } | null)?.status_aktif);
    });

    if (!hasAnyActiveChild) {
      await admin.from('parent_links').delete().eq('user_id', existingProfile.id);
      await admin.from('profiles').delete().eq('id', existingProfile.id);
      await admin.auth.admin.deleteUser(existingProfile.id);
    } else {
      await admin
        .from('parent_links')
        .upsert(
          {
            user_id: existingProfile.id,
            sasaran_id: child.id,
            created_by: staffUserId,
          },
          { onConflict: 'user_id,sasaran_id' }
        );

      await admin.from('audit_log').insert({
        user_id: staffUserId,
        aksi: 'LINK_PARENT_ACCOUNT',
        tabel: 'parent_links',
        record_id: child.id,
        created_by: staffUserId,
      });

      return {
        user_id: existingProfile.id,
        nama: existingProfile.nama,
        no_hp: normalizedPhone,
        sasaran_id: child.id,
        sasaran_nama: child.nama,
        sudah_ada_sebelumnya: true,
        pin_awal: null,
      };
    }
  }

  // Buat akun baru di Supabase Auth lewat Service Role
  const pinAwal = crypto.randomInt(100000, 1000000).toString();
  let { data: createdAuth, error: createAuthErr } = await admin.auth.admin.createUser({
    email: syntheticEmail,
    password: pinAwal,
    email_confirm: true,
    user_metadata: {
      nama: input.nama_orang_tua,
      role: 'orang_tua',
    },
  });

  // Jika masih ada user yatim di auth.users tanpa baris profiles/anak aktif, bersihkan lalu buat ulang
  if ((createAuthErr || !createdAuth.user) && createAuthErr?.message?.toLowerCase().includes('already')) {
    let page = 1;
    let orphanAuthId: string | null = null;
    while (!orphanAuthId) {
      const { data: listData } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      const batch = listData?.users ?? [];
      const found = batch.find((u) => u.email?.toLowerCase() === syntheticEmail);
      if (found) {
        orphanAuthId = found.id;
        break;
      }
      if (batch.length < 200) break;
      page += 1;
    }

    if (orphanAuthId) {
      const { count: linkCount } = await admin
        .from('parent_links')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', orphanAuthId);
      if ((linkCount ?? 0) === 0) {
        await admin.from('profiles').delete().eq('id', orphanAuthId);
        await admin.auth.admin.deleteUser(orphanAuthId);
        const retryRes = await admin.auth.admin.createUser({
          email: syntheticEmail,
          password: pinAwal,
          email_confirm: true,
          user_metadata: {
            nama: input.nama_orang_tua,
            role: 'orang_tua',
          },
        });
        createdAuth = retryRes.data;
        createAuthErr = retryRes.error;
      }
    }
  }

  if (createAuthErr || !createdAuth.user) {
    throw new Error('SUPABASE_CREATE_USER_FAILED');
  }

  const newUserId = createdAuth.user.id;
  const { error: profErr } = await admin.from('profiles').insert({
    id: newUserId,
    nama: input.nama_orang_tua,
    role: 'orang_tua',
    no_hp: normalizedPhone,
    must_change_password: true,
    aktif: true,
    created_by: staffUserId,
  });

  if (profErr) {
    await admin.auth.admin.deleteUser(newUserId);
    throw new Error('SUPABASE_PROFILE_INSERT_FAILED');
  }

  await admin.from('parent_links').insert({
    user_id: newUserId,
    sasaran_id: child.id,
    created_by: staffUserId,
  });

  await admin.from('audit_log').insert({
    user_id: staffUserId,
    aksi: 'CREATE_PARENT_ACCOUNT',
    tabel: 'profiles',
    record_id: newUserId,
    created_by: staffUserId,
  });

  return {
    user_id: newUserId,
    nama: input.nama_orang_tua,
    no_hp: normalizedPhone,
    sasaran_id: child.id,
    sasaran_nama: child.nama,
    sudah_ada_sebelumnya: false,
    pin_awal: pinAwal,
  };
}

async function cleanupOrphanParentUsersSupabase(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  staffUserId: string,
  candidateUserIds: string[]
): Promise<void> {
  const uniqueIds = Array.from(new Set(candidateUserIds.filter(Boolean)));
  for (const parentUserId of uniqueIds) {
    const { data: prof } = await admin
      .from('profiles')
      .select('id, role')
      .eq('id', parentUserId)
      .maybeSingle();

    if (!prof || prof.role !== 'orang_tua') continue;

    const { count } = await admin
      .from('parent_links')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', parentUserId);

    if ((count ?? 0) === 0) {
      await admin.from('profiles').delete().eq('id', parentUserId);
      await admin.auth.admin.deleteUser(parentUserId);
      await admin.from('audit_log').insert({
        user_id: staffUserId,
        aksi: 'DELETE_ORPHAN_PARENT_ACCOUNT',
        tabel: 'profiles',
        record_id: parentUserId,
        created_by: staffUserId,
      });
    }
  }
}

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  const authRateLimiter = createRateLimiter(12, 5 * 60 * 1000);
  const accountCreateRateLimiter = createRateLimiter(30, 5 * 60 * 1000);

  // Terapkan guard CSRF untuk seluruh mutasi /api/*
  app.use('/api', verifyMutationOrigin);

  // ==========================================================================
  // AUTH & SETTINGS (FASE 1)
  // ==========================================================================

  app.get('/api/auth/me', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const env = getSupabaseEnv();
      const user = await resolveSessionUser(req);
      const settings = await fetchSettings();

      let needsInitialAdminSetup = !env.isConfigured && !previewStore.hasAnyAdmin();
      let supabaseSchemaMissing = false;
      let supabaseUrlWarning: string | null = null;

      if (env.isConfigured) {
        const admin = createSupabaseAdminClient();
        const { count, error } = await admin
          .from('profiles')
          .select('id', { count: 'exact', head: true })
          .eq('role', 'admin');

        if (error) {
          console.error('[auth/me] profiles query error:', error.code, error.message);
          supabaseSchemaMissing = true;
          needsInitialAdminSetup = false;
        } else {
          needsInitialAdminSetup = (count ?? 0) === 0;
        }

        const { error: authHealthErr } = await admin.auth.admin.listUsers({
          page: 1,
          perPage: 1,
        });
        if (authHealthErr) {
          console.error('[auth/me] auth admin error:', authHealthErr.message);
          supabaseUrlWarning = authHealthErr.message;
        }
      }

      res.json({
        user,
        settings,
        mode: env.isConfigured ? 'supabase' : 'preview',
        needsInitialAdminSetup,
        supabaseSchemaMissing,
        supabaseUrlWarning,
      });
    } catch {
      res.status(500).json({ error: 'Gagal memuat status aplikasi.' });
    }
  });

  app.post('/api/auth/bootstrap', authRateLimiter, async (req: Request, res: Response) => {
    const env = getSupabaseEnv();
    const parsed = bootstrapSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Data aktivasi tidak valid.',
      });
      return;
    }

    if (!env.isConfigured) {
      try {
        const { admin, sampleCreated } = previewStore.bootstrapInitialAdmin(parsed.data);
        const token = signSessionToken({
          userId: admin.id,
          role: admin.role,
          mode: 'preview',
          exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
        });
        setSessionCookie(res, token);
        res.status(201).json({ user: admin, sampleCreated });
      } catch (err) {
        if (err instanceof Error && err.message === 'ADMIN_ALREADY_EXISTS') {
          res.status(403).json({ error: 'Akun admin awal sudah dibuat sebelumnya.' });
          return;
        }
        res.status(500).json({ error: 'Gagal menyiapkan akun admin awal.' });
      }
      return;
    }

    // Mode Supabase: hanya diizinkan jika belum ada satupun admin di public.profiles
    try {
      const admin = createSupabaseAdminClient();
      const { count, error: countErr } = await admin
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'admin');

      if (countErr) {
        res.status(400).json({
          error:
            'Tabel Supabase belum siap. Jalankan /supabase/migrations/001_init.sql di SQL Editor Supabase terlebih dahulu.',
        });
        return;
      }

      if ((count ?? 0) > 0) {
        res.status(403).json({ error: 'Akun admin awal sudah ada di Supabase.' });
        return;
      }

      const createRoleUser = async (params: {
        email: string;
        password: string;
        nama: string;
        role: UserRole;
        no_hp: string | null;
        must_change_password: boolean;
      }): Promise<UserProfile> => {
        const { data: created, error: authErr } = await admin.auth.admin.createUser({
          email: params.email,
          password: params.password,
          email_confirm: true,
          user_metadata: { nama: params.nama, role: params.role },
        });
        if (authErr || !created.user) {
          throw new Error(authErr?.message || 'Gagal membuat user Supabase Auth.');
        }

        const { error: profErr } = await admin.from('profiles').upsert(
          {
            id: created.user.id,
            nama: params.nama,
            role: params.role,
            no_hp: params.no_hp,
            must_change_password: params.must_change_password,
            aktif: true,
          },
          { onConflict: 'id' }
        );
        if (profErr) {
          throw new Error('Gagal menyimpan profil pengguna di tabel profiles.');
        }

        return {
          id: created.user.id,
          nama: params.nama,
          role: params.role,
          no_hp: params.no_hp,
          email: params.email,
          must_change_password: params.must_change_password,
          aktif: true,
        };
      };

      const adminProfile = await createRoleUser({
        email: parsed.data.email.toLowerCase(),
        password: parsed.data.password,
        nama: parsed.data.nama,
        role: 'admin',
        no_hp: '081200000001',
        must_change_password: false,
      });

      let sampleCreated = false;
      if (parsed.data.includeDemoRoles) {
        try {
          await createRoleUser({
            email: 'kader@posyandu.local',
            password: parsed.data.password,
            nama: 'Ibu Siti Aminah',
            role: 'kader',
            no_hp: '081200000002',
            must_change_password: false,
          });
          await createRoleUser({
            email: 'bidan@posyandu.local',
            password: parsed.data.password,
            nama: 'Bidan Ratna Dewi, A.Md.Keb',
            role: 'bidan',
            no_hp: '081200000003',
            must_change_password: false,
          });
          await createRoleUser({
            email: buildParentSyntheticEmail('081234567890'),
            password: parsed.data.password,
            nama: 'Ibu Rahmawati (Orang Tua)',
            role: 'orang_tua',
            no_hp: '081234567890',
            must_change_password: true,
          });
          sampleCreated = true;
        } catch {
          // Jangan gagalkan bootstrap admin jika akun contoh kebetulan sudah ada
        }
      }

      const anonClient = createSupabaseAnonServerClient();
      const { data: loginData } = await anonClient.auth.signInWithPassword({
        email: parsed.data.email.toLowerCase(),
        password: parsed.data.password,
      });

      const token = signSessionToken({
        userId: adminProfile.id,
        role: adminProfile.role,
        mode: 'supabase',
        supabaseAccessToken: loginData.session?.access_token,
        exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
      });
      setSessionCookie(res, token);
      res.status(201).json({ user: adminProfile, sampleCreated });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal menyiapkan akun admin awal di Supabase.',
      });
    }
  });

  app.post('/api/auth/login', authRateLimiter, async (req: Request, res: Response) => {
    const loginType = req.body?.loginType === 'orang_tua' ? 'orang_tua' : 'staff';
    const env = getSupabaseEnv();

    if (loginType === 'staff') {
      const parsed = staffLoginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data masuk tidak valid.' });
        return;
      }

      if (!env.isConfigured) {
        const user = previewStore.authenticateByEmail(parsed.data.email, parsed.data.password);
        if (!user || user.role === 'orang_tua') {
          res.status(401).json({ error: 'Email atau kata sandi staf tidak sesuai.' });
          return;
        }
        const token = signSessionToken({
          userId: user.id,
          role: user.role,
          mode: 'preview',
          exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
        });
        setSessionCookie(res, token);
        res.json({ user });
        return;
      }

      try {
        const anonClient = createSupabaseAnonServerClient();
        const { data: authData, error: authErr } = await anonClient.auth.signInWithPassword({
          email: parsed.data.email,
          password: parsed.data.password,
        });
        if (authErr || !authData.user || !authData.session) {
          res.status(401).json({ error: 'Email atau kata sandi staf tidak sesuai.' });
          return;
        }

        const admin = createSupabaseAdminClient();
        const { data: profile, error: profErr } = await admin
          .from('profiles')
          .select('id, nama, role, no_hp, must_change_password, aktif')
          .eq('id', authData.user.id)
          .maybeSingle();

        if (profErr || !profile || !profile.aktif || profile.role === 'orang_tua') {
          res.status(403).json({ error: 'Akun ini tidak memiliki akses staf aktif.' });
          return;
        }

        const userProfile: UserProfile = {
          id: profile.id,
          nama: profile.nama,
          role: profile.role as UserRole,
          no_hp: profile.no_hp,
          email: authData.user.email ?? null,
          must_change_password: Boolean(profile.must_change_password),
          aktif: Boolean(profile.aktif),
        };

        const token = signSessionToken({
          userId: userProfile.id,
          role: userProfile.role,
          mode: 'supabase',
          supabaseAccessToken: authData.session.access_token,
          exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
        });
        setSessionCookie(res, token);
        res.json({ user: userProfile });
      } catch {
        res.status(500).json({ error: 'Gagal menghubungi layanan autentikasi.' });
      }
      return;
    }

    const parsed = parentLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data masuk tidak valid.' });
      return;
    }

    if (!env.isConfigured) {
      const user = previewStore.authenticateParentByPhone(parsed.data.no_hp, parsed.data.password);
      if (!user) {
        res.status(401).json({ error: 'Nomor HP atau PIN/kata sandi tidak sesuai.' });
        return;
      }
      const token = signSessionToken({
        userId: user.id,
        role: user.role,
        mode: 'preview',
        exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
      });
      setSessionCookie(res, token);
      res.json({ user });
      return;
    }

    try {
      const syntheticEmail = buildParentSyntheticEmail(parsed.data.no_hp);
      const anonClient = createSupabaseAnonServerClient();
      const { data: authData, error: authErr } = await anonClient.auth.signInWithPassword({
        email: syntheticEmail,
        password: parsed.data.password,
      });
      if (authErr || !authData.user || !authData.session) {
        res.status(401).json({ error: 'Nomor HP atau PIN/kata sandi tidak sesuai.' });
        return;
      }

      const admin = createSupabaseAdminClient();
      const { data: profile, error: profErr } = await admin
        .from('profiles')
        .select('id, nama, role, no_hp, must_change_password, aktif')
        .eq('id', authData.user.id)
        .maybeSingle();

      if (profErr || !profile || !profile.aktif || profile.role !== 'orang_tua') {
        res.status(403).json({ error: 'Akun orang tua tidak aktif atau tidak ditemukan.' });
        return;
      }

      const userProfile: UserProfile = {
        id: profile.id,
        nama: profile.nama,
        role: 'orang_tua',
        no_hp: profile.no_hp,
        email: null,
        must_change_password: Boolean(profile.must_change_password),
        aktif: Boolean(profile.aktif),
      };

      const token = signSessionToken({
        userId: userProfile.id,
        role: userProfile.role,
        mode: 'supabase',
        supabaseAccessToken: authData.session.access_token,
        exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
      });
      setSessionCookie(res, token);
      res.json({ user: userProfile });
    } catch {
      res.status(500).json({ error: 'Gagal menghubungi layanan autentikasi.' });
    }
  });

  const demoLoginSchema = z.object({
    role: z.enum(['admin', 'bidan', 'kader', 'orang_tua']),
  });

  app.post('/api/auth/demo-login', authRateLimiter, async (req: Request, res: Response) => {
    const env = getSupabaseEnv();
    if (env.isConfigured) {
      res.status(403).json({
        error: 'Login demo instan dinonaktifkan saat aplikasi terhubung ke Supabase.',
      });
      return;
    }

    const parsed = demoLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Peran demo tidak valid.' });
      return;
    }

    const user = previewStore.ensureDemoUser(parsed.data.role);
    const token = signSessionToken({
      userId: user.id,
      role: user.role,
      mode: 'preview',
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });
    setSessionCookie(res, token);
    res.json({ user });
  });

  app.post(
    '/api/auth/change-password',
    authRateLimiter,
    requireAuth(),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = changePasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Kata sandi baru tidak memenuhi syarat.',
        });
        return;
      }

      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          const updated = previewStore.changePassword(
            user.id,
            parsed.data.currentPassword,
            parsed.data.newPassword
          );
          res.json({ user: updated });
        } catch (err) {
          if (err instanceof Error && err.message === 'INVALID_CURRENT_PASSWORD') {
            res.status(400).json({ error: 'Kata sandi saat ini tidak sesuai.' });
            return;
          }
          res.status(500).json({ error: 'Gagal memperbarui kata sandi.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { data: authUserData, error: authUserErr } = await admin.auth.admin.getUserById(user.id);
        if (authUserErr || !authUserData.user?.email) {
          res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
          return;
        }

        const anonClient = createSupabaseAnonServerClient();
        const { error: verifyErr } = await anonClient.auth.signInWithPassword({
          email: authUserData.user.email,
          password: parsed.data.currentPassword,
        });
        if (verifyErr) {
          res.status(400).json({ error: 'Kata sandi saat ini tidak sesuai.' });
          return;
        }

        const { error: updateAuthErr } = await admin.auth.admin.updateUserById(user.id, {
          password: parsed.data.newPassword,
        });
        if (updateAuthErr) {
          res.status(500).json({ error: 'Gagal memperbarui kata sandi di autentikasi.' });
          return;
        }

        await admin
          .from('profiles')
          .update({ must_change_password: false })
          .eq('id', user.id);

        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'CHANGE_PASSWORD',
          tabel: 'profiles',
          record_id: user.id,
          created_by: user.id,
        });

        res.json({ user: { ...user, must_change_password: false } });
      } catch {
        res.status(500).json({ error: 'Gagal memperbarui kata sandi.' });
      }
    }
  );

  app.post('/api/auth/logout', (_req: Request, res: Response) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/settings', requireAuth(), async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const settings = await fetchSettings();
      res.json({ settings });
    } catch {
      res.status(500).json({ error: 'Gagal memuat pengaturan posyandu.' });
    }
  });

  app.put(
    '/api/settings',
    requireAuth(['admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = posyanduSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Data pengaturan posyandu tidak valid.',
        });
        return;
      }

      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        const updated = previewStore.updateSettings(user.id, user.role, parsed.data);
        res.json({ settings: updated });
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const current = await fetchSettings();
        const { data, error } = await admin
          .from('posyandu_settings')
          .update({ ...parsed.data })
          .eq('id', current.id)
          .select('id, nama_posyandu, alamat, desa, kecamatan, puskesmas_pembina, logo_url, updated_at')
          .single();

        if (error || !data) {
          res.status(500).json({ error: 'Gagal menyimpan pengaturan posyandu.' });
          return;
        }

        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'UPDATE_SETTINGS',
          tabel: 'posyandu_settings',
          record_id: data.id,
          created_by: user.id,
        });

        res.json({ settings: data });
      } catch {
        res.status(500).json({ error: 'Gagal menyimpan pengaturan posyandu.' });
      }
    }
  );

  // ==========================================================================
  // DATA SASARAN & AKUN ORANG TUA (FASE 2)
  // ==========================================================================

  app.get(
    '/api/sasaran',
    requireAuth(['admin', 'kader', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const kategori = typeof req.query.kategori === 'string' ? req.query.kategori : 'semua';
      const rt = typeof req.query.rt === 'string' ? req.query.rt : 'semua';
      const rw = typeof req.query.rw === 'string' ? req.query.rw : 'semua';
      const status = typeof req.query.status === 'string' ? req.query.status : 'aktif';

      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json(previewStore.listSasaran({ q, kategori, rt, rw, status }));
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { data: rows, error } = await admin
          .from('sasaran')
          .select(
            `
            id, kategori, nik, nama, jenis_kelamin, tgl_lahir, alamat, rt, rw, no_hp, status_aktif, created_at, updated_at,
            balita_detail (*),
            ibu_detail (*),
            parent_links (
              user_id,
              profiles ( id, nama, no_hp, must_change_password, aktif )
            )
          `
          )
          .order('nama', { ascending: true });

        if (error || !rows) {
          res.status(500).json({ error: 'Gagal memuat data sasaran.' });
          return;
        }

        const rtSet = new Set<string>();
        const rwSet = new Set<string>();
        const counts = { total_aktif: 0, balita: 0, ibu_hamil: 0, ibu_nifas: 0, lansia: 0 };

        const hydrated: SasaranRecord[] = rows.map((raw) => {
          if (raw.rt) rtSet.add(raw.rt);
          if (raw.rw) rwSet.add(raw.rw);
          if (raw.status_aktif) {
            counts.total_aktif += 1;
            const kat = raw.kategori as keyof typeof counts;
            if (kat in counts) counts[kat] += 1;
          }

          const balitaArr = Array.isArray(raw.balita_detail)
            ? raw.balita_detail
            : raw.balita_detail
              ? [raw.balita_detail]
              : [];
          const ibuArr = Array.isArray(raw.ibu_detail)
            ? raw.ibu_detail
            : raw.ibu_detail
              ? [raw.ibu_detail]
              : [];
          const links = Array.isArray(raw.parent_links) ? raw.parent_links : [];
          interface RawProfileJoin {
            id: string;
            nama: string;
            no_hp: string | null;
            must_change_password: boolean;
            aktif: boolean;
          }
          const firstLink = links[0] as
            | { profiles?: RawProfileJoin | RawProfileJoin[] | null }
            | undefined;
          const profileObj = firstLink?.profiles
            ? Array.isArray(firstLink.profiles)
              ? firstLink.profiles[0]
              : firstLink.profiles
            : null;

          return {
            id: raw.id,
            kategori: raw.kategori,
            nik: raw.nik,
            nama: raw.nama,
            jenis_kelamin: raw.jenis_kelamin,
            tgl_lahir: raw.tgl_lahir,
            alamat: raw.alamat,
            rt: raw.rt,
            rw: raw.rw,
            no_hp: raw.no_hp,
            status_aktif: raw.status_aktif,
            created_at: raw.created_at,
            updated_at: raw.updated_at,
            balita_detail: (balitaArr[0] as BalitaDetail | undefined) ?? null,
            ibu_detail: (ibuArr[0] as IbuDetail | undefined) ?? null,
            parent_account: profileObj
              ? {
                  user_id: profileObj.id,
                  nama: profileObj.nama,
                  no_hp: profileObj.no_hp || '',
                  must_change_password: Boolean(profileObj.must_change_password),
                  aktif: Boolean(profileObj.aktif),
                }
              : null,
          };
        });

        const ql = q.trim().toLowerCase();
        const items = hydrated.filter((r) => {
          if (status === 'aktif' && !r.status_aktif) return false;
          if (status === 'nonaktif' && r.status_aktif) return false;
          if (kategori !== 'semua' && r.kategori !== kategori) return false;
          if (rt !== 'semua' && r.rt !== rt) return false;
          if (rw !== 'semua' && r.rw !== rw) return false;
          if (ql) {
            const mNama = r.nama.toLowerCase().includes(ql);
            const mNik = r.nik.includes(ql);
            const mIbu = r.balita_detail?.nama_ibu.toLowerCase().includes(ql) ?? false;
            if (!mNama && !mNik && !mIbu) return false;
          }
          return true;
        });

        res.json({
          items,
          rtOptions: Array.from(rtSet).sort(),
          rwOptions: Array.from(rwSet).sort(),
          counts,
        });
      } catch {
        res.status(500).json({ error: 'Gagal memuat data sasaran.' });
      }
    }
  );

  app.post(
    '/api/sasaran',
    requireAuth(['admin', 'kader', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const normalizedBody =
        req.body && typeof req.body === 'object'
          ? {
              ...req.body,
              balita_detail: req.body.kategori === 'balita' ? req.body.balita_detail : null,
              ibu_detail:
                req.body.kategori === 'ibu_hamil' || req.body.kategori === 'ibu_nifas'
                  ? req.body.ibu_detail
                  : null,
            }
          : req.body;
      const parsed = sasaranInputSchema.safeParse(normalizedBody);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Data sasaran tidak valid.',
        });
        return;
      }

      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          const result = previewStore.createSasaran(user.id, parsed.data);
          res.status(201).json(result);
        } catch (err) {
          if (err instanceof Error && err.message === 'DUPLICATE_NIK') {
            res.status(409).json({ error: 'NIK sudah terdaftar pada sistem.' });
            return;
          }
          if (err instanceof Error && err.message === 'PHONE_USED_BY_STAFF') {
            res.status(409).json({ error: 'Nomor HP sudah digunakan oleh akun staf.' });
            return;
          }
          res.status(500).json({ error: 'Gagal menyimpan data sasaran.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const normalizedPhone = parsed.data.no_hp
          ? normalizePhoneNumber(parsed.data.no_hp)
          : null;

        const { data: inserted, error: insertErr } = await admin
          .from('sasaran')
          .insert({
            kategori: parsed.data.kategori,
            nik: parsed.data.nik,
            nama: parsed.data.nama,
            jenis_kelamin: parsed.data.jenis_kelamin,
            tgl_lahir: parsed.data.tgl_lahir,
            alamat: parsed.data.alamat,
            rt: parsed.data.rt,
            rw: parsed.data.rw,
            no_hp: normalizedPhone || null,
            status_aktif: parsed.data.status_aktif,
            created_by: user.id,
          })
          .select()
          .single();

        if (insertErr || !inserted) {
          if (insertErr?.code === '23505') {
            res.status(409).json({ error: 'NIK sudah terdaftar pada sistem.' });
            return;
          }
          console.error('[POST /api/sasaran] sasaran insert error:', insertErr?.code, insertErr?.message);
          res.status(500).json({ error: 'Gagal menyimpan data sasaran.' });
          return;
        }

        if (parsed.data.kategori === 'balita' && parsed.data.balita_detail) {
          const { error: balitaErr } = await admin.from('balita_detail').insert({
            sasaran_id: inserted.id,
            ...parsed.data.balita_detail,
            created_by: user.id,
          });
          if (balitaErr) {
            console.error('[POST /api/sasaran] balita_detail insert error:', balitaErr.code, balitaErr.message);
            await admin.from('sasaran').delete().eq('id', inserted.id);
            res.status(500).json({ error: 'Gagal menyimpan detail data balita.' });
            return;
          }
        } else if (
          (parsed.data.kategori === 'ibu_hamil' || parsed.data.kategori === 'ibu_nifas') &&
          parsed.data.ibu_detail
        ) {
          const { error: ibuErr } = await admin.from('ibu_detail').insert({
            sasaran_id: inserted.id,
            ...parsed.data.ibu_detail,
            created_by: user.id,
          });
          if (ibuErr) {
            console.error('[POST /api/sasaran] ibu_detail insert error:', ibuErr.code, ibuErr.message);
            await admin.from('sasaran').delete().eq('id', inserted.id);
            res.status(500).json({ error: 'Gagal menyimpan detail data kehamilan/nifas.' });
            return;
          }
        }

        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'CREATE_SASARAN',
          tabel: 'sasaran',
          record_id: inserted.id,
          created_by: user.id,
        });

        let parentAccount: ParentAccountResult | null = null;
        if (parsed.data.kategori === 'balita' && parsed.data.buat_akun_ortu && normalizedPhone) {
          parentAccount = await createOrLinkParentSupabase(user.id, {
            sasaran_id: inserted.id,
            nama_orang_tua: parsed.data.balita_detail?.nama_ibu || `Orang Tua ${inserted.nama}`,
            no_hp: normalizedPhone,
          });
        }

        res.status(201).json({ item: inserted, parentAccount });
      } catch (err) {
        if (err instanceof Error && err.message === 'PHONE_USED_BY_STAFF') {
          res.status(409).json({ error: 'Nomor HP sudah digunakan oleh akun staf.' });
          return;
        }
        res.status(500).json({ error: 'Gagal menyimpan data sasaran.' });
      }
    }
  );

  app.put(
    '/api/sasaran/:id',
    requireAuth(['admin', 'kader', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const sasaranId = req.params.id;
      const normalizedBody =
        req.body && typeof req.body === 'object'
          ? {
              ...req.body,
              balita_detail: req.body.kategori === 'balita' ? req.body.balita_detail : null,
              ibu_detail:
                req.body.kategori === 'ibu_hamil' || req.body.kategori === 'ibu_nifas'
                  ? req.body.ibu_detail
                  : null,
            }
          : req.body;
      const parsed = sasaranInputSchema.safeParse(normalizedBody);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Data sasaran tidak valid.',
        });
        return;
      }

      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          const item = previewStore.updateSasaran(user.id, sasaranId, parsed.data);
          res.json({ item });
        } catch (err) {
          if (err instanceof Error && err.message === 'NOT_FOUND') {
            res.status(404).json({ error: 'Data sasaran tidak ditemukan.' });
            return;
          }
          if (err instanceof Error && err.message === 'DUPLICATE_NIK') {
            res.status(409).json({ error: 'NIK sudah digunakan oleh sasaran lain.' });
            return;
          }
          res.status(500).json({ error: 'Gagal memperbarui data sasaran.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const normalizedPhone = parsed.data.no_hp
          ? normalizePhoneNumber(parsed.data.no_hp)
          : null;

        const { data: updated, error: updErr } = await admin
          .from('sasaran')
          .update({
            kategori: parsed.data.kategori,
            nik: parsed.data.nik,
            nama: parsed.data.nama,
            jenis_kelamin: parsed.data.jenis_kelamin,
            tgl_lahir: parsed.data.tgl_lahir,
            alamat: parsed.data.alamat,
            rt: parsed.data.rt,
            rw: parsed.data.rw,
            no_hp: normalizedPhone || null,
            status_aktif: parsed.data.status_aktif,
          })
          .eq('id', sasaranId)
          .select()
          .single();

        if (updErr) {
          if (updErr.code === '23505') {
            res.status(409).json({ error: 'NIK sudah digunakan oleh sasaran lain.' });
            return;
          }
          res.status(500).json({ error: 'Gagal memperbarui data sasaran.' });
          return;
        }

        if (parsed.data.kategori === 'balita' && parsed.data.balita_detail) {
          const { error: balitaErr } = await admin.from('balita_detail').upsert(
            {
              sasaran_id: sasaranId,
              ...parsed.data.balita_detail,
            },
            { onConflict: 'sasaran_id' }
          );
          if (balitaErr) {
            console.error('[PUT /api/sasaran] balita_detail upsert error:', balitaErr.code, balitaErr.message);
            res.status(500).json({ error: 'Gagal memperbarui detail data balita.' });
            return;
          }
        } else if (
          (parsed.data.kategori === 'ibu_hamil' || parsed.data.kategori === 'ibu_nifas') &&
          parsed.data.ibu_detail
        ) {
          const { error: ibuErr } = await admin.from('ibu_detail').upsert(
            {
              sasaran_id: sasaranId,
              ...parsed.data.ibu_detail,
            },
            { onConflict: 'sasaran_id' }
          );
          if (ibuErr) {
            console.error('[PUT /api/sasaran] ibu_detail upsert error:', ibuErr.code, ibuErr.message);
            res.status(500).json({ error: 'Gagal memperbarui detail data kehamilan/nifas.' });
            return;
          }
        }

        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'UPDATE_SASARAN',
          tabel: 'sasaran',
          record_id: sasaranId,
          created_by: user.id,
        });

        res.json({ item: updated });
      } catch {
        res.status(500).json({ error: 'Gagal memperbarui data sasaran.' });
      }
    }
  );

  app.patch(
    '/api/sasaran/:id/status',
    requireAuth(['admin', 'kader', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = statusUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Status aktif harus berupa boolean.' });
        return;
      }

      const user = req.userProfile!;
      const sasaranId = req.params.id;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          if (!parsed.data.status_aktif) {
            const item = previewStore.deleteSasaran(user.id, sasaranId);
            res.json({ deleted: true, item });
            return;
          }
          const item = previewStore.setSasaranStatus(user.id, sasaranId, true);
          res.json({ deleted: false, item });
        } catch {
          res.status(404).json({ error: 'Data sasaran tidak ditemukan.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();

        if (!parsed.data.status_aktif) {
          const { data: linkedParents } = await admin
            .from('parent_links')
            .select('user_id')
            .eq('sasaran_id', sasaranId);

          const { data: deleted, error: delErr } = await admin
            .from('sasaran')
            .delete()
            .eq('id', sasaranId)
            .select()
            .maybeSingle();

          if (delErr) {
            console.error('[PATCH /api/sasaran/:id/status delete] error:', delErr.code, delErr.message);
            res.status(500).json({ error: 'Gagal menghapus data sasaran dari database.' });
            return;
          }
          if (!deleted) {
            res.status(404).json({ error: 'Data sasaran tidak ditemukan.' });
            return;
          }

          await cleanupOrphanParentUsersSupabase(
            admin,
            user.id,
            (linkedParents ?? []).map((r) => r.user_id)
          );

          await admin.from('audit_log').insert({
            user_id: user.id,
            aksi: 'DELETE_SASARAN',
            tabel: 'sasaran',
            record_id: sasaranId,
            created_by: user.id,
          });

          res.json({ deleted: true, item: deleted });
          return;
        }

        const { data, error } = await admin
          .from('sasaran')
          .update({ status_aktif: true })
          .eq('id', sasaranId)
          .select()
          .single();

        if (error || !data) {
          res.status(404).json({ error: 'Data sasaran tidak ditemukan.' });
          return;
        }

        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'ACTIVATE_SASARAN',
          tabel: 'sasaran',
          record_id: sasaranId,
          created_by: user.id,
        });

        res.json({ deleted: false, item: data });
      } catch {
        res.status(500).json({ error: 'Gagal memperbarui status sasaran.' });
      }
    }
  );

  app.delete(
    '/api/sasaran/:id',
    requireAuth(['admin', 'kader', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.userProfile!;
      const sasaranId = req.params.id;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          const item = previewStore.deleteSasaran(user.id, sasaranId);
          res.json({ deleted: true, item });
        } catch {
          res.status(404).json({ error: 'Data sasaran tidak ditemukan.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { data: linkedParents } = await admin
          .from('parent_links')
          .select('user_id')
          .eq('sasaran_id', sasaranId);

        const { data: deleted, error: delErr } = await admin
          .from('sasaran')
          .delete()
          .eq('id', sasaranId)
          .select()
          .maybeSingle();

        if (delErr) {
          console.error('[DELETE /api/sasaran/:id] error:', delErr.code, delErr.message);
          res.status(500).json({ error: 'Gagal menghapus data sasaran dari database.' });
          return;
        }
        if (!deleted) {
          res.status(404).json({ error: 'Data sasaran tidak ditemukan.' });
          return;
        }

        await cleanupOrphanParentUsersSupabase(
          admin,
          user.id,
          (linkedParents ?? []).map((r) => r.user_id)
        );

        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'DELETE_SASARAN',
          tabel: 'sasaran',
          record_id: sasaranId,
          created_by: user.id,
        });

        res.json({ deleted: true, item: deleted });
      } catch {
        res.status(500).json({ error: 'Gagal menghapus data sasaran.' });
      }
    }
  );

  app.post(
    '/api/sasaran/import',
    requireAuth(['admin', 'kader', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = importBatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Data import tidak valid.',
        });
        return;
      }

      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        const result = previewStore.importSasaranBatch(user.id, parsed.data.rows);
        res.json(result);
        return;
      }

      const admin = createSupabaseAdminClient();
      const errors: Array<{ row: number; nik: string; message: string }> = [];
      let insertedCount = 0;

      for (let i = 0; i < parsed.data.rows.length; i++) {
        const row = parsed.data.rows[i];
        const normalizedPhone = row.no_hp ? normalizePhoneNumber(row.no_hp) : null;
        const { data: inserted, error: insErr } = await admin
          .from('sasaran')
          .insert({
            kategori: row.kategori,
            nik: row.nik,
            nama: row.nama,
            jenis_kelamin: row.jenis_kelamin,
            tgl_lahir: row.tgl_lahir,
            alamat: row.alamat,
            rt: row.rt,
            rw: row.rw,
            no_hp: normalizedPhone || null,
            status_aktif: true,
            created_by: user.id,
          })
          .select('id')
          .single();

        if (insErr || !inserted) {
          errors.push({
            row: i + 1,
            nik: row.nik,
            message: insErr?.code === '23505' ? 'NIK sudah terdaftar di database' : 'Gagal menyimpan baris',
          });
          continue;
        }

        if (row.kategori === 'balita') {
          await admin.from('balita_detail').insert({
            sasaran_id: inserted.id,
            nama_ibu: row.nama_ibu,
            nama_ayah: row.nama_ayah || '',
            no_kk: row.no_kk || '',
            anak_ke: row.anak_ke ?? null,
            bb_lahir_kg: row.bb_lahir_kg ?? null,
            pb_lahir_cm: row.pb_lahir_cm ?? null,
            punya_kms: row.punya_kms ?? true,
            created_by: user.id,
          });
        }
        insertedCount += 1;
      }

      await admin.from('audit_log').insert({
        user_id: user.id,
        aksi: 'IMPORT_SASARAN_EXCEL',
        tabel: 'sasaran',
        record_id: null,
        created_by: user.id,
      });

      res.json({ insertedCount, errors });
    }
  );

  // Route Handler server-side pembuatan akun orang tua (Service Role + PIN acak 6 digit)
  app.post(
    '/api/ortu/buat-akun',
    accountCreateRateLimiter,
    requireAuth(['admin', 'kader', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = createParentAccountSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Data pembuatan akun orang tua tidak valid.',
        });
        return;
      }

      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          const result = previewStore.createOrLinkParentAccount(user.id, parsed.data);
          res.status(201).json(result);
        } catch (err) {
          if (err instanceof Error && err.message === 'SASARAN_NOT_FOUND') {
            res.status(404).json({ error: 'Data anak tidak ditemukan.' });
            return;
          }
          if (err instanceof Error && err.message === 'PHONE_USED_BY_STAFF') {
            res.status(409).json({ error: 'Nomor HP ini sudah terdaftar untuk akun staf.' });
            return;
          }
          res.status(500).json({ error: 'Gagal membuat akun orang tua.' });
        }
        return;
      }

      try {
        const result = await createOrLinkParentSupabase(user.id, parsed.data);
        res.status(201).json(result);
      } catch (err) {
        if (err instanceof Error && err.message === 'SASARAN_NOT_FOUND') {
          res.status(404).json({ error: 'Data anak tidak ditemukan.' });
          return;
        }
        if (err instanceof Error && err.message === 'PHONE_USED_BY_STAFF') {
          res.status(409).json({ error: 'Nomor HP ini sudah terdaftar untuk akun staf.' });
          return;
        }
        res.status(500).json({ error: 'Gagal membuat akun orang tua di Supabase.' });
      }
    }
  );

  // ==========================================================================
  // SESI POSYANDU & MEJA 1 (FASE 3)
  // ==========================================================================

  app.get(
    '/api/sesi',
    requireAuth(['admin', 'kader', 'bidan']),
    async (_req: AuthenticatedRequest, res: Response) => {
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json(previewStore.getSesiOverview());
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { data: sessions, error: sesiErr } = await admin
          .from('sesi_posyandu')
          .select('id, tanggal, status, keterangan, created_at, updated_at')
          .order('tanggal', { ascending: false })
          .limit(10);

        if (sesiErr) {
          res.status(500).json({ error: 'Gagal memuat daftar sesi Posyandu.' });
          return;
        }

        const recentSessions = (sessions ?? []) as SesiPosyandu[];
        const activeSession = recentSessions.find((s) => s.status === 'dibuka') ?? null;

        const { count: totalSasaranAktif } = await admin
          .from('sasaran')
          .select('id', { count: 'exact', head: true })
          .eq('status_aktif', true);

        let visits: KunjunganProgres[] = [];
        if (activeSession) {
          const { data: rawVisits, error: visitErr } = await admin
            .from('kunjungan')
            .select(
              `
              id, sesi_id, sasaran_id, waktu_hadir, selesai_meja5,
              sasaran (
                id, kategori, nik, nama, jenis_kelamin, tgl_lahir, rt, rw,
                balita_detail ( nama_ibu )
              ),
              pengukuran ( id ),
              hasil_gizi ( id ),
              konseling_meja4 ( id ),
              imunisasi_riwayat ( id ),
              vitamin_riwayat ( id ),
              pemeriksaan_ibu ( id )
            `
            )
            .eq('sesi_id', activeSession.id)
            .order('waktu_hadir', { ascending: false });

          if (!visitErr && rawVisits) {
            visits = rawVisits.map((rv) => {
              const sObj = Array.isArray(rv.sasaran) ? rv.sasaran[0] : rv.sasaran;
              const balitaObj = sObj?.balita_detail
                ? Array.isArray(sObj.balita_detail)
                  ? sObj.balita_detail[0]
                  : sObj.balita_detail
                : null;
              const hasPengukuran = Array.isArray(rv.pengukuran)
                ? rv.pengukuran.length > 0
                : Boolean(rv.pengukuran);
              const hasHasilGizi = Array.isArray(rv.hasil_gizi)
                ? rv.hasil_gizi.length > 0
                : Boolean(rv.hasil_gizi);
              const hasKonseling = Array.isArray(rv.konseling_meja4)
                ? rv.konseling_meja4.length > 0
                : Boolean(rv.konseling_meja4);
              const hasImun = Array.isArray(rv.imunisasi_riwayat) && rv.imunisasi_riwayat.length > 0;
              const hasVit = Array.isArray(rv.vitamin_riwayat) && rv.vitamin_riwayat.length > 0;
              const hasIbu = Array.isArray(rv.pemeriksaan_ibu) && rv.pemeriksaan_ibu.length > 0;

              return {
                id: rv.id,
                sesi_id: rv.sesi_id,
                sasaran_id: rv.sasaran_id,
                waktu_hadir: rv.waktu_hadir,
                selesai_meja5: Boolean(rv.selesai_meja5),
                sudah_ditimbang: hasPengukuran,
                sudah_dicatat_kms: hasHasilGizi || hasPengukuran,
                sudah_konseling: hasKonseling,
                sudah_meja5: Boolean(rv.selesai_meja5) || hasImun || hasVit || hasIbu,
                sasaran: {
                  id: sObj.id,
                  kategori: sObj.kategori,
                  nik: sObj.nik,
                  nama: sObj.nama,
                  jenis_kelamin: sObj.jenis_kelamin,
                  tgl_lahir: sObj.tgl_lahir,
                  rt: sObj.rt,
                  rw: sObj.rw,
                  nama_ibu: balitaObj?.nama_ibu ?? null,
                },
              };
            });
          }
        }

        res.json({
          activeSession,
          recentSessions,
          totalSasaranAktif: totalSasaranAktif ?? 0,
          visits,
        });
      } catch {
        res.status(500).json({ error: 'Gagal memuat ringkasan sesi Posyandu.' });
      }
    }
  );

  app.post(
    '/api/sesi/buka',
    requireAuth(['admin', 'kader', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = bukaSesiSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Data pembukaan sesi tidak valid.',
        });
        return;
      }

      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          const session = previewStore.bukaSesi(user.id, parsed.data.tanggal, parsed.data.keterangan);
          res.status(201).json({ session });
        } catch (err) {
          if (err instanceof Error && err.message === 'ACTIVE_SESSION_EXISTS') {
            res.status(409).json({
              error: 'Masih ada sesi Posyandu yang dibuka. Tutup sesi tersebut terlebih dahulu.',
            });
            return;
          }
          if (err instanceof Error && err.message === 'DUPLICATE_DATE') {
            res.status(409).json({
              error: 'Sesi Posyandu untuk tanggal ini sudah pernah dibuat.',
            });
            return;
          }
          res.status(500).json({ error: 'Gagal membuka sesi Posyandu.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { data: openCheck } = await admin
          .from('sesi_posyandu')
          .select('id, tanggal')
          .eq('status', 'dibuka')
          .maybeSingle();

        if (openCheck) {
          res.status(409).json({
            error: `Masih ada sesi tanggal ${openCheck.tanggal} yang berstatus dibuka. Tutup sesi tersebut terlebih dahulu.`,
          });
          return;
        }

        const { data: created, error } = await admin
          .from('sesi_posyandu')
          .insert({
            tanggal: parsed.data.tanggal,
            status: 'dibuka',
            keterangan: parsed.data.keterangan || '',
            created_by: user.id,
          })
          .select()
          .single();

        if (error || !created) {
          if (error?.code === '23505') {
            res.status(409).json({
              error: 'Sesi Posyandu untuk tanggal tersebut sudah pernah dibuat atau masih ada sesi dibuka.',
            });
            return;
          }
          res.status(500).json({ error: 'Gagal membuka sesi Posyandu.' });
          return;
        }

        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'OPEN_SESI',
          tabel: 'sesi_posyandu',
          record_id: created.id,
          created_by: user.id,
        });

        res.status(201).json({ session: created });
      } catch {
        res.status(500).json({ error: 'Gagal membuka sesi Posyandu.' });
      }
    }
  );

  app.post(
    '/api/sesi/:id/tutup',
    requireAuth(['admin', 'kader', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const sesiId = req.params.id;
      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          const session = previewStore.tutupSesi(user.id, sesiId);
          res.json({ session });
        } catch {
          res.status(404).json({ error: 'Sesi Posyandu tidak ditemukan.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { data, error } = await admin
          .from('sesi_posyandu')
          .update({ status: 'ditutup' })
          .eq('id', sesiId)
          .select()
          .single();

        if (error || !data) {
          res.status(404).json({ error: 'Sesi Posyandu tidak ditemukan.' });
          return;
        }

        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'CLOSE_SESI',
          tabel: 'sesi_posyandu',
          record_id: sesiId,
          created_by: user.id,
        });

        res.json({ session: data });
      } catch {
        res.status(500).json({ error: 'Gagal menutup sesi Posyandu.' });
      }
    }
  );

  app.post(
    '/api/kunjungan',
    requireAuth(['admin', 'kader', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = daftarHadirSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Data pendaftaran kehadiran tidak valid.',
        });
        return;
      }

      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          const visit = previewStore.daftarHadir(
            user.id,
            parsed.data.sesi_id,
            parsed.data.sasaran_id
          );
          res.status(201).json({ visit });
        } catch (err) {
          if (err instanceof Error && err.message === 'NO_ACTIVE_SESSION') {
            res.status(400).json({ error: 'Belum ada sesi posyandu dibuka.' });
            return;
          }
          if (err instanceof Error && err.message === 'SASARAN_NOT_ACTIVE') {
            res.status(400).json({ error: 'Sasaran tidak ditemukan atau berstatus nonaktif.' });
            return;
          }
          if (err instanceof Error && err.message === 'ALREADY_REGISTERED') {
            res.status(409).json({ error: 'Sasaran sudah tercatat hadir pada sesi ini.' });
            return;
          }
          res.status(500).json({ error: 'Gagal mencatat kehadiran.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { data: sesi } = await admin
          .from('sesi_posyandu')
          .select('id, status')
          .eq('id', parsed.data.sesi_id)
          .maybeSingle();

        if (!sesi || sesi.status !== 'dibuka') {
          res.status(400).json({ error: 'Belum ada sesi posyandu dibuka.' });
          return;
        }

        const { data: sasaran } = await admin
          .from('sasaran')
          .select('id, status_aktif')
          .eq('id', parsed.data.sasaran_id)
          .maybeSingle();

        if (!sasaran || !sasaran.status_aktif) {
          res.status(400).json({ error: 'Sasaran tidak ditemukan atau berstatus nonaktif.' });
          return;
        }

        const { data: created, error } = await admin
          .from('kunjungan')
          .insert({
            sesi_id: parsed.data.sesi_id,
            sasaran_id: parsed.data.sasaran_id,
            created_by: user.id,
          })
          .select()
          .single();

        if (error || !created) {
          if (error?.code === '23505') {
            res.status(409).json({ error: 'Sasaran sudah tercatat hadir pada sesi ini.' });
            return;
          }
          res.status(500).json({ error: 'Gagal mencatat kehadiran.' });
          return;
        }

        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'REGISTER_MEJA1',
          tabel: 'kunjungan',
          record_id: created.id,
          created_by: user.id,
        });

        res.status(201).json({ visit: created });
      } catch {
        res.status(500).json({ error: 'Gagal mencatat kehadiran.' });
      }
    }
  );

  app.delete(
    '/api/kunjungan/:id',
    requireAuth(['admin', 'kader', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const kunjunganId = req.params.id;
      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          previewStore.batalHadir(user.id, kunjunganId);
          res.json({ ok: true });
        } catch (err) {
          if (err instanceof Error && err.message === 'NOT_FOUND') {
            res.status(404).json({ error: 'Catatan kehadiran tidak ditemukan.' });
            return;
          }
          if (err instanceof Error && err.message === 'SESSION_CLOSED') {
            res.status(400).json({ error: 'Sesi Posyandu sudah ditutup.' });
            return;
          }
          if (err instanceof Error && err.message === 'ALREADY_WEIGHED') {
            res.status(409).json({
              error: 'Kehadiran tidak dapat dibatalkan karena sudah ditimbang di Meja 2.',
            });
            return;
          }
          res.status(500).json({ error: 'Gagal membatalkan kehadiran.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { data: visit } = await admin
          .from('kunjungan')
          .select('id, sesi_id, sesi_posyandu ( status )')
          .eq('id', kunjunganId)
          .maybeSingle();

        if (!visit) {
          res.status(404).json({ error: 'Catatan kehadiran tidak ditemukan.' });
          return;
        }

        const sesiObj = Array.isArray(visit.sesi_posyandu)
          ? visit.sesi_posyandu[0]
          : visit.sesi_posyandu;
        if (!sesiObj || sesiObj.status !== 'dibuka') {
          res.status(400).json({ error: 'Sesi Posyandu sudah ditutup.' });
          return;
        }

        const { count: pengukuranCount } = await admin
          .from('pengukuran')
          .select('id', { count: 'exact', head: true })
          .eq('kunjungan_id', kunjunganId);

        if ((pengukuranCount ?? 0) > 0) {
          res.status(409).json({
            error: 'Kehadiran tidak dapat dibatalkan karena sudah ditimbang di Meja 2.',
          });
          return;
        }

        await admin.from('kunjungan').delete().eq('id', kunjunganId);
        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'CANCEL_MEJA1',
          tabel: 'kunjungan',
          record_id: kunjunganId,
          created_by: user.id,
        });

        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: 'Gagal membatalkan kehadiran.' });
      }
    }
  );

  // ==========================================================================
  // MEJA 2: PENIMBANGAN, Z-SCORE WHO, N/T KBM & REFERENSI (FASE 4)
  // ==========================================================================

  app.get(
    '/api/meja-2',
    requireAuth(['admin', 'kader', 'bidan']),
    async (_req: AuthenticatedRequest, res: Response) => {
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json(previewStore.getMeja2Overview());
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { data: activeSession } = await admin
          .from('sesi_posyandu')
          .select('id, tanggal, status, keterangan, created_at, updated_at')
          .eq('status', 'dibuka')
          .maybeSingle();

        const { count: whoLmsCount } = await admin
          .from('who_lms')
          .select('id', { count: 'exact', head: true });

        if (!activeSession) {
          res.json({
            activeSession: null,
            whoLmsCount: whoLmsCount ?? 0,
            queue: [],
          });
          return;
        }

        const { data: kbmRows } = await admin
          .from('kbm_rules')
          .select('umur_bulan, kbm_gram');
        const kbmMap = new Map<number, number>();
        for (const r of (kbmRows ?? []) as KbmRuleRow[]) {
          kbmMap.set(r.umur_bulan, r.kbm_gram);
        }

        const { data: rawVisits, error: visitErr } = await admin
          .from('kunjungan')
          .select(
            `
            id, sesi_id, sasaran_id, waktu_hadir,
            sasaran (
              id, kategori, nik, nama, jenis_kelamin, tgl_lahir, rt, rw,
              balita_detail ( nama_ibu )
            ),
            pengukuran (*),
            hasil_gizi (*)
          `
          )
          .eq('sesi_id', activeSession.id)
          .order('waktu_hadir', { ascending: true });

        if (visitErr || !rawVisits) {
          res.status(500).json({ error: 'Gagal memuat antrean Meja 2.' });
          return;
        }

        const balitaIds = rawVisits
          .map((rv) => {
            const sObj = Array.isArray(rv.sasaran) ? rv.sasaran[0] : rv.sasaran;
            return sObj?.kategori === 'balita' ? sObj.id : null;
          })
          .filter((id): id is string => Boolean(id));

        const prevBySasaran = new Map<
          string,
          { tanggal: string; bb_kg: number | null; tb_cm: number | null; status_nt: HasilGiziRecord['status_nt'] }
        >();

        if (balitaIds.length > 0) {
          const { data: prevVisits } = await admin
            .from('kunjungan')
            .select(
              `
              sasaran_id,
              sesi_posyandu!inner ( tanggal ),
              pengukuran ( bb_kg, tb_cm ),
              hasil_gizi ( status_nt )
            `
            )
            .in('sasaran_id', balitaIds)
            .neq('sesi_id', activeSession.id);

          for (const pv of prevVisits ?? []) {
            const sesiObj = Array.isArray(pv.sesi_posyandu)
              ? pv.sesi_posyandu[0]
              : pv.sesi_posyandu;
            const pengObj = Array.isArray(pv.pengukuran) ? pv.pengukuran[0] : pv.pengukuran;
            const hgObj = Array.isArray(pv.hasil_gizi) ? pv.hasil_gizi[0] : pv.hasil_gizi;
            if (!sesiObj?.tanggal || sesiObj.tanggal >= activeSession.tanggal) continue;
            if (!pengObj || pengObj.bb_kg === null || pengObj.bb_kg === undefined) continue;

            const existingBest = prevBySasaran.get(pv.sasaran_id);
            if (!existingBest || sesiObj.tanggal > existingBest.tanggal) {
              prevBySasaran.set(pv.sasaran_id, {
                tanggal: sesiObj.tanggal,
                bb_kg: Number(pengObj.bb_kg),
                tb_cm: pengObj.tb_cm !== null && pengObj.tb_cm !== undefined ? Number(pengObj.tb_cm) : null,
                status_nt: (hgObj?.status_nt as HasilGiziRecord['status_nt']) ?? null,
              });
            }
          }
        }

        const queue: Meja2QueueItem[] = rawVisits.map((rv) => {
          const sObj = Array.isArray(rv.sasaran) ? rv.sasaran[0] : rv.sasaran;
          const balitaObj = sObj?.balita_detail
            ? Array.isArray(sObj.balita_detail)
              ? sObj.balita_detail[0]
              : sObj.balita_detail
            : null;
          const pengObj = (Array.isArray(rv.pengukuran) ? rv.pengukuran[0] : rv.pengukuran) as
            | PengukuranRecord
            | undefined;
          const hgObj = (Array.isArray(rv.hasil_gizi) ? rv.hasil_gizi[0] : rv.hasil_gizi) as
            | HasilGiziRecord
            | undefined;

          const umur = hitungUmurBulan(sObj.tgl_lahir, activeSession.tanggal);
          const kbmKey = Math.min(60, Math.max(0, umur.bulanPenuh));
          const kbmGram = sObj.kategori === 'balita' ? (kbmMap.get(kbmKey) ?? 200) : null;

          return {
            kunjungan_id: rv.id,
            sesi_id: rv.sesi_id,
            waktu_hadir: rv.waktu_hadir,
            umur_bulan: umur.bulanPenuh,
            kbm_gram: kbmGram,
            sasaran: {
              id: sObj.id,
              kategori: sObj.kategori,
              nik: sObj.nik,
              nama: sObj.nama,
              jenis_kelamin: sObj.jenis_kelamin,
              tgl_lahir: sObj.tgl_lahir,
              rt: sObj.rt,
              rw: sObj.rw,
              nama_ibu: balitaObj?.nama_ibu ?? null,
            },
            previousMeasurement:
              sObj.kategori === 'balita' ? (prevBySasaran.get(sObj.id) ?? null) : null,
            currentMeasurement: pengObj
              ? {
                  ...pengObj,
                  bb_kg: pengObj.bb_kg !== null ? Number(pengObj.bb_kg) : null,
                  tb_cm: pengObj.tb_cm !== null ? Number(pengObj.tb_cm) : null,
                  lingkar_kepala_cm:
                    pengObj.lingkar_kepala_cm !== null ? Number(pengObj.lingkar_kepala_cm) : null,
                  lila_cm: pengObj.lila_cm !== null ? Number(pengObj.lila_cm) : null,
                  tfu_cm: pengObj.tfu_cm !== null ? Number(pengObj.tfu_cm) : null,
                }
              : null,
            currentHasilGizi: hgObj
              ? {
                  ...hgObj,
                  z_bbu: hgObj.z_bbu !== null ? Number(hgObj.z_bbu) : null,
                  z_tbu: hgObj.z_tbu !== null ? Number(hgObj.z_tbu) : null,
                  z_bbtb: hgObj.z_bbtb !== null ? Number(hgObj.z_bbtb) : null,
                }
              : null,
          };
        });

        res.json({
          activeSession: activeSession as SesiPosyandu,
          whoLmsCount: whoLmsCount ?? 0,
          queue,
        });
      } catch {
        res.status(500).json({ error: 'Gagal memuat data Meja 2.' });
      }
    }
  );

  app.post(
    '/api/pengukuran',
    requireAuth(['admin', 'kader', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = pengukuranInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Data pengukuran tidak valid.',
        });
        return;
      }

      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          const result = previewStore.upsertPengukuran(user.id, parsed.data);
          res.json(result);
        } catch (err) {
          if (err instanceof Error && err.message === 'KUNJUNGAN_NOT_FOUND') {
            res.status(404).json({ error: 'Data kunjungan Meja 1 tidak ditemukan.' });
            return;
          }
          if (err instanceof Error && err.message === 'SESSION_CLOSED') {
            res.status(400).json({ error: 'Sesi Posyandu sudah ditutup.' });
            return;
          }
          res.status(500).json({ error: 'Gagal menyimpan hasil pengukuran.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { data: visit, error: visitErr } = await admin
          .from('kunjungan')
          .select(
            `
            id, sesi_id, sasaran_id,
            sesi_posyandu ( id, tanggal, status ),
            sasaran ( id, kategori, jenis_kelamin, tgl_lahir )
          `
          )
          .eq('id', parsed.data.kunjungan_id)
          .maybeSingle();

        if (visitErr || !visit) {
          res.status(404).json({ error: 'Data kunjungan Meja 1 tidak ditemukan.' });
          return;
        }

        const sesiObj = Array.isArray(visit.sesi_posyandu)
          ? visit.sesi_posyandu[0]
          : visit.sesi_posyandu;
        const sasaranObj = Array.isArray(visit.sasaran) ? visit.sasaran[0] : visit.sasaran;

        if (!sesiObj || sesiObj.status !== 'dibuka') {
          res.status(400).json({ error: 'Sesi Posyandu sudah ditutup.' });
          return;
        }
        if (!sasaranObj) {
          res.status(404).json({ error: 'Data sasaran tidak ditemukan.' });
          return;
        }

        const { data: savedPengukuran, error: upsertErr } = await admin
          .from('pengukuran')
          .upsert(
            {
              kunjungan_id: visit.id,
              bb_kg: parsed.data.bb_kg,
              tb_cm: parsed.data.tb_cm,
              cara_ukur: parsed.data.cara_ukur,
              lingkar_kepala_cm: parsed.data.lingkar_kepala_cm,
              lila_cm: parsed.data.lila_cm,
              tekanan_darah_sistol: parsed.data.tekanan_darah_sistol,
              tekanan_darah_diastol: parsed.data.tekanan_darah_diastol,
              gula_darah: parsed.data.gula_darah,
              tfu_cm: parsed.data.tfu_cm,
              djj: parsed.data.djj,
              catatan: parsed.data.catatan ?? '',
              created_by: user.id,
            },
            { onConflict: 'kunjungan_id' }
          )
          .select()
          .single();

        if (upsertErr || !savedPengukuran) {
          res.status(500).json({ error: 'Gagal menyimpan hasil pengukuran.' });
          return;
        }

        let savedHasilGizi: HasilGiziRecord | null = null;
        let whoLmsMissing = false;

        if (sasaranObj.kategori === 'balita') {
          const { bulanPenuh } = hitungUmurBulan(sasaranObj.tgl_lahir, sesiObj.tanggal);

          const typedLms = await fetchAllWhoLmsRows(
            admin,
            sasaranObj.jenis_kelamin as 'L' | 'P'
          );

          whoLmsMissing = typedLms.length === 0;

          const { z_bbu, z_tbu, z_bbtb } = computeBalitaZScoresFromLms(
            typedLms,
            bulanPenuh,
            parsed.data.bb_kg,
            parsed.data.tb_cm,
            parsed.data.cara_ukur
          );

          // Ambil pengukuran sebelumnya untuk evaluasi N/T/O/B
          const { data: prevVisits } = await admin
            .from('kunjungan')
            .select(
              `
              id,
              sesi_posyandu!inner ( tanggal ),
              pengukuran ( bb_kg ),
              hasil_gizi ( status_nt )
            `
            )
            .eq('sasaran_id', sasaranObj.id)
            .neq('id', visit.id);

          let prevBest: {
            tanggal: string;
            bb_kg: number | null;
            status_nt: HasilGiziRecord['status_nt'];
          } | null = null;

          for (const pv of prevVisits ?? []) {
            const ps = Array.isArray(pv.sesi_posyandu)
              ? pv.sesi_posyandu[0]
              : pv.sesi_posyandu;
            const pp = Array.isArray(pv.pengukuran) ? pv.pengukuran[0] : pv.pengukuran;
            const ph = Array.isArray(pv.hasil_gizi) ? pv.hasil_gizi[0] : pv.hasil_gizi;
            if (!ps?.tanggal || ps.tanggal >= sesiObj.tanggal) continue;
            if (!pp || pp.bb_kg === null || pp.bb_kg === undefined) continue;
            if (!prevBest || ps.tanggal > prevBest.tanggal) {
              prevBest = {
                tanggal: ps.tanggal,
                bb_kg: Number(pp.bb_kg),
                status_nt: (ph?.status_nt as HasilGiziRecord['status_nt']) ?? null,
              };
            }
          }

          const kbmKey = Math.min(60, Math.max(0, bulanPenuh));
          const { data: kbmRow } = await admin
            .from('kbm_rules')
            .select('kbm_gram')
            .eq('umur_bulan', kbmKey)
            .maybeSingle();

          const nt =
            parsed.data.bb_kg !== null
              ? evaluasiStatusNT({
                  bbSekarangKg: parsed.data.bb_kg,
                  tanggalSekarang: sesiObj.tanggal,
                  umurBulanSekarang: bulanPenuh,
                  kbmGram: kbmRow?.kbm_gram ?? 200,
                  pengukuranSebelumnya: prevBest,
                })
              : null;

          const { data: upsertedHg, error: hgErr } = await admin
            .from('hasil_gizi')
            .upsert(
              {
                kunjungan_id: visit.id,
                umur_bulan: bulanPenuh,
                z_bbu,
                z_tbu,
                z_bbtb,
                status_bbu: klasifikasiBBU(z_bbu),
                status_tbu: klasifikasiTBU(z_tbu),
                status_bbtb: klasifikasiBBTB(z_bbtb),
                kenaikan_bb_gram: nt?.kenaikan_bb_gram ?? null,
                status_nt: nt?.status_nt ?? null,
                flag_2t: nt?.flag_2t ?? false,
                flag_bgm: isBGM(z_bbu),
                dihitung_at: new Date().toISOString(),
                created_by: user.id,
              },
              { onConflict: 'kunjungan_id' }
            )
            .select()
            .single();

          if (!hgErr && upsertedHg) {
            savedHasilGizi = {
              ...upsertedHg,
              z_bbu: upsertedHg.z_bbu !== null ? Number(upsertedHg.z_bbu) : null,
              z_tbu: upsertedHg.z_tbu !== null ? Number(upsertedHg.z_tbu) : null,
              z_bbtb: upsertedHg.z_bbtb !== null ? Number(upsertedHg.z_bbtb) : null,
            } as HasilGiziRecord;
          }
        }

        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'RECORD_PENGUKURAN',
          tabel: 'pengukuran',
          record_id: savedPengukuran.id,
          created_by: user.id,
        });

        res.json({
          pengukuran: savedPengukuran,
          hasilGizi: savedHasilGizi,
          whoLmsMissing,
        });
      } catch {
        res.status(500).json({ error: 'Gagal menyimpan hasil pengukuran.' });
      }
    }
  );

  app.get(
    '/api/referensi/status',
    requireAuth(['admin', 'kader', 'bidan']),
    async (_req: AuthenticatedRequest, res: Response) => {
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json(previewStore.getReferensiStatus());
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const [
          { count: whoLmsCount },
          { data: kbmRules },
          { count: imunisasiCount },
          { count: bbuL },
          { count: bbuP },
          { count: tbuL },
          { count: tbuP },
          { count: bbtbL },
          { count: bbtbP },
        ] = await Promise.all([
          admin.from('who_lms').select('id', { count: 'exact', head: true }),
          admin
            .from('kbm_rules')
            .select('umur_bulan, kbm_gram')
            .order('umur_bulan', { ascending: true }),
          admin.from('imunisasi_master').select('id', { count: 'exact', head: true }),
          admin
            .from('who_lms')
            .select('id', { count: 'exact', head: true })
            .eq('indikator', 'bbu')
            .eq('jenis_kelamin', 'L'),
          admin
            .from('who_lms')
            .select('id', { count: 'exact', head: true })
            .eq('indikator', 'bbu')
            .eq('jenis_kelamin', 'P'),
          admin
            .from('who_lms')
            .select('id', { count: 'exact', head: true })
            .eq('indikator', 'tbu')
            .eq('jenis_kelamin', 'L'),
          admin
            .from('who_lms')
            .select('id', { count: 'exact', head: true })
            .eq('indikator', 'tbu')
            .eq('jenis_kelamin', 'P'),
          admin
            .from('who_lms')
            .select('id', { count: 'exact', head: true })
            .eq('indikator', 'bbtb')
            .eq('jenis_kelamin', 'L'),
          admin
            .from('who_lms')
            .select('id', { count: 'exact', head: true })
            .eq('indikator', 'bbtb')
            .eq('jenis_kelamin', 'P'),
        ]);

        const whoLmsBreakdown: WhoLmsBreakdown = {
          bbu_L: bbuL ?? 0,
          bbu_P: bbuP ?? 0,
          tbu_L: tbuL ?? 0,
          tbu_P: tbuP ?? 0,
          bbtb_L: bbtbL ?? 0,
          bbtb_P: bbtbP ?? 0,
        };

        res.json({
          whoLmsCount: whoLmsCount ?? 0,
          whoLmsBreakdown,
          kbmRules: (kbmRules ?? []) as KbmRuleRow[],
          imunisasiCount: imunisasiCount ?? 0,
        });
      } catch {
        res.status(500).json({ error: 'Gagal memuat status tabel referensi medis.' });
      }
    }
  );

  async function upsertWhoLmsAndRecalculateSupabase(
    admin: ReturnType<typeof createSupabaseAdminClient>,
    userId: string,
    rows: WhoLmsRow[]
  ): Promise<{ importedCount: number; recalculatedCount: number }> {
    const dedupMap = new Map<string, WhoLmsRow>();
    for (const r of rows) {
      const roundedAcuan = Math.round(r.nilai_acuan * 100) / 100;
      const key = `${r.indikator}|${r.jenis_kelamin}|${r.acuan}|${roundedAcuan.toFixed(2)}`;
      dedupMap.set(key, { ...r, nilai_acuan: roundedAcuan });
    }
    const uniqueRows = Array.from(dedupMap.values());

    const chunkSize = 500;
    for (let i = 0; i < uniqueRows.length; i += chunkSize) {
      const chunk = uniqueRows.slice(i, i + chunkSize).map((r) => ({
        indikator: r.indikator,
        jenis_kelamin: r.jenis_kelamin,
        acuan: r.acuan,
        nilai_acuan: r.nilai_acuan,
        L: r.L,
        M: r.M,
        S: r.S,
        created_by: userId,
      }));
      const { error } = await admin
        .from('who_lms')
        .upsert(chunk, { onConflict: 'indikator,jenis_kelamin,acuan,nilai_acuan' });
      if (error) {
        throw new Error(`Gagal menyimpan baris WHO LMS: ${error.message}`);
      }
    }

    let recalculatedCount = 0;
    const allLms = await fetchAllWhoLmsRows(admin);
    const { data: visitRows } = await admin
      .from('kunjungan')
      .select(
        `
        id,
        sasaran!inner ( kategori, jenis_kelamin, tgl_lahir ),
        sesi_posyandu!inner ( tanggal ),
        pengukuran!inner ( bb_kg, tb_cm, cara_ukur ),
        hasil_gizi ( id, umur_bulan, z_bbu, z_tbu, z_bbtb, status_bbu, status_tbu, status_bbtb, kenaikan_bb_gram, status_nt, flag_2t, flag_bgm )
      `
      )
      .eq('sasaran.kategori', 'balita');

    if (visitRows && visitRows.length > 0 && allLms.length > 0) {
      const nowIso = new Date().toISOString();
      const hgUpserts: Array<Record<string, unknown>> = [];

      for (const vr of visitRows) {
        const sasObj = Array.isArray(vr.sasaran) ? vr.sasaran[0] : vr.sasaran;
        const sesiObj = Array.isArray(vr.sesi_posyandu)
          ? vr.sesi_posyandu[0]
          : vr.sesi_posyandu;
        const pengObj = Array.isArray(vr.pengukuran) ? vr.pengukuran[0] : vr.pengukuran;
        const hgObj = Array.isArray(vr.hasil_gizi) ? vr.hasil_gizi[0] : vr.hasil_gizi;
        if (!sasObj || !sesiObj?.tanggal || !pengObj) continue;

        const lmsGender = allLms.filter((r) => r.jenis_kelamin === sasObj.jenis_kelamin);
        if (lmsGender.length === 0) continue;

        const { bulanPenuh } = hitungUmurBulan(sasObj.tgl_lahir, sesiObj.tanggal);
        const bbKg = pengObj.bb_kg !== null ? Number(pengObj.bb_kg) : null;
        const tbCm = pengObj.tb_cm !== null ? Number(pengObj.tb_cm) : null;
        const computed = computeBalitaZScoresFromLms(
          lmsGender,
          bulanPenuh,
          bbKg,
          tbCm,
          (pengObj.cara_ukur as 'berbaring' | 'berdiri' | null) ?? null
        );

        const nextZ_bbu =
          computed.z_bbu ??
          (hgObj?.z_bbu !== null && hgObj?.z_bbu !== undefined ? Number(hgObj.z_bbu) : null);
        const nextZ_tbu =
          computed.z_tbu ??
          (hgObj?.z_tbu !== null && hgObj?.z_tbu !== undefined ? Number(hgObj.z_tbu) : null);
        const nextZ_bbtb =
          computed.z_bbtb ??
          (hgObj?.z_bbtb !== null && hgObj?.z_bbtb !== undefined ? Number(hgObj.z_bbtb) : null);

        hgUpserts.push({
          kunjungan_id: vr.id,
          umur_bulan: hgObj?.umur_bulan ?? bulanPenuh,
          z_bbu: nextZ_bbu,
          z_tbu: nextZ_tbu,
          z_bbtb: nextZ_bbtb,
          status_bbu: computed.status_bbu ?? hgObj?.status_bbu ?? null,
          status_tbu: computed.status_tbu ?? hgObj?.status_tbu ?? null,
          status_bbtb: computed.status_bbtb ?? hgObj?.status_bbtb ?? null,
          kenaikan_bb_gram: hgObj?.kenaikan_bb_gram ?? null,
          status_nt: hgObj?.status_nt ?? null,
          flag_2t: Boolean(hgObj?.flag_2t),
          flag_bgm: nextZ_bbu !== null ? isBGM(nextZ_bbu) : Boolean(hgObj?.flag_bgm),
          dihitung_at: nowIso,
          created_by: userId,
        });
      }

      for (let i = 0; i < hgUpserts.length; i += 200) {
        const batch = hgUpserts.slice(i, i + 200);
        const { error: hgUpsertErr } = await admin
          .from('hasil_gizi')
          .upsert(batch, { onConflict: 'kunjungan_id' });
        if (!hgUpsertErr) {
          recalculatedCount += batch.length;
        }
      }
    }

    await admin.from('audit_log').insert({
      user_id: userId,
      aksi: 'IMPORT_WHO_LMS',
      tabel: 'who_lms',
      record_id: null,
      created_by: userId,
    });

    return { importedCount: uniqueRows.length, recalculatedCount };
  }

  app.post(
    '/api/referensi/who-lms/import',
    requireAuth(['admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = whoLmsImportSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Format baris WHO LMS tidak valid.',
        });
        return;
      }

      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        const result = previewStore.importWhoLms(user.id, parsed.data.rows);
        res.json(result);
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const result = await upsertWhoLmsAndRecalculateSupabase(admin, user.id, parsed.data.rows);
        res.json(result);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Gagal mengimpor data WHO LMS.',
        });
      }
    }
  );

  app.post(
    '/api/referensi/who-lms/sync-official',
    requireAuth(['admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.userProfile!;
      const env = getSupabaseEnv();

      try {
        const officialRows = await fetchOfficialWhoLmsFromWhoInt();
        if (officialRows.length === 0) {
          res.status(502).json({ error: 'Tidak ada baris valid dari tabel resmi WHO.' });
          return;
        }

        if (!env.isConfigured) {
          const result = previewStore.importWhoLms(user.id, officialRows);
          res.json(result);
          return;
        }

        const admin = createSupabaseAdminClient();
        const result = await upsertWhoLmsAndRecalculateSupabase(admin, user.id, officialRows);
        res.json(result);
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal mengunduh dan menyinkronkan standar WHO resmi.',
        });
      }
    }
  );

  app.put(
    '/api/referensi/kbm-rules',
    requireAuth(['admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = updateKbmRuleSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Aturan KBM tidak valid.',
        });
        return;
      }

      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        const updated = previewStore.updateKbmRules(user.id, parsed.data.rules);
        res.json({ kbmRules: updated });
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const rows = parsed.data.rules.map((r) => ({
          umur_bulan: r.umur_bulan,
          kbm_gram: r.kbm_gram,
          created_by: user.id,
        }));
        const { error } = await admin
          .from('kbm_rules')
          .upsert(rows, { onConflict: 'umur_bulan' });

        if (error) {
          res.status(500).json({ error: 'Gagal memperbarui aturan KBM.' });
          return;
        }

        const { data: latest } = await admin
          .from('kbm_rules')
          .select('umur_bulan, kbm_gram')
          .order('umur_bulan', { ascending: true });

        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'UPDATE_KBM_RULES',
          tabel: 'kbm_rules',
          record_id: null,
          created_by: user.id,
        });

        res.json({ kbmRules: (latest ?? []) as KbmRuleRow[] });
      } catch {
        res.status(500).json({ error: 'Gagal memperbarui aturan KBM.' });
      }
    }
  );

  // ==========================================================================
  // MEJA 3: KMS DIGITAL (FASE 5)
  // ==========================================================================

  app.get(
    '/api/kms/:id',
    requireAuth(['admin', 'kader', 'bidan', 'orang_tua']),
    async (req: AuthenticatedRequest, res: Response) => {
      const sasaranId = req.params.id;
      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        if (
          user.role === 'orang_tua' &&
          !previewStore.isParentLinkedToSasaran(user.id, sasaranId)
        ) {
          res.status(403).json({ error: 'Anda tidak memiliki akses ke KMS anak ini.' });
          return;
        }
        try {
          res.json(previewStore.getKmsDetail(sasaranId));
        } catch {
          res.status(404).json({ error: 'Data KMS balita tidak ditemukan.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        if (user.role === 'orang_tua') {
          const { data: linkRow } = await admin
            .from('parent_links')
            .select('id')
            .eq('user_id', user.id)
            .eq('sasaran_id', sasaranId)
            .maybeSingle();

          if (!linkRow) {
            res.status(403).json({ error: 'Anda tidak memiliki akses ke KMS anak ini.' });
            return;
          }
        }

        const { data: childRow, error: childErr } = await admin
          .from('sasaran')
          .select(
            `
            id, kategori, nik, nama, jenis_kelamin, tgl_lahir, alamat, rt, rw, no_hp, status_aktif, created_at, updated_at,
            balita_detail (*)
          `
          )
          .eq('id', sasaranId)
          .maybeSingle();

        if (childErr || !childRow || childRow.kategori !== 'balita') {
          res.status(404).json({ error: 'Data KMS balita tidak ditemukan.' });
          return;
        }

        const balitaObj = Array.isArray(childRow.balita_detail)
          ? childRow.balita_detail[0]
          : childRow.balita_detail;

        const child: SasaranRecord = {
          id: childRow.id,
          kategori: childRow.kategori,
          nik: childRow.nik,
          nama: childRow.nama,
          jenis_kelamin: childRow.jenis_kelamin,
          tgl_lahir: childRow.tgl_lahir,
          alamat: childRow.alamat,
          rt: childRow.rt,
          rw: childRow.rw,
          no_hp: childRow.no_hp,
          status_aktif: childRow.status_aktif,
          created_at: childRow.created_at,
          updated_at: childRow.updated_at,
          balita_detail: (balitaObj as BalitaDetail | undefined) ?? null,
          ibu_detail: null,
        };

        const [typedLms, { data: kbmRows }, { data: visitRows }] = await Promise.all([
          fetchAllWhoLmsRows(admin, child.jenis_kelamin as 'L' | 'P'),
          admin.from('kbm_rules').select('umur_bulan, kbm_gram'),
          admin
            .from('kunjungan')
            .select(
              `
              id, sesi_id,
              sesi_posyandu!inner ( tanggal ),
              pengukuran (*),
              hasil_gizi (*)
            `
            )
            .eq('sasaran_id', sasaranId),
        ]);

        const kbmMap = new Map<number, number>();
        for (const r of (kbmRows ?? []) as KbmRuleRow[]) {
          kbmMap.set(r.umur_bulan, r.kbm_gram);
        }

        const history: KmsMeasurementPoint[] = [];
        for (const vr of visitRows ?? []) {
          const sesiObj = Array.isArray(vr.sesi_posyandu)
            ? vr.sesi_posyandu[0]
            : vr.sesi_posyandu;
          const pengObj = Array.isArray(vr.pengukuran) ? vr.pengukuran[0] : vr.pengukuran;
          const hgObj = Array.isArray(vr.hasil_gizi) ? vr.hasil_gizi[0] : vr.hasil_gizi;
          if (!sesiObj?.tanggal || !pengObj) continue;

          const umurBulan =
            hgObj?.umur_bulan ?? hitungUmurBulan(child.tgl_lahir, sesiObj.tanggal).bulanPenuh;
          const kbmKey = Math.min(60, Math.max(0, umurBulan));
          const bbKg = pengObj.bb_kg !== null ? Number(pengObj.bb_kg) : null;
          const tbCm = pengObj.tb_cm !== null ? Number(pengObj.tb_cm) : null;
          const caraUkur = (pengObj.cara_ukur as 'berbaring' | 'berdiri' | null) ?? null;

          const storedZ_bbu =
            hgObj?.z_bbu !== null && hgObj?.z_bbu !== undefined ? Number(hgObj.z_bbu) : null;
          const storedZ_tbu =
            hgObj?.z_tbu !== null && hgObj?.z_tbu !== undefined ? Number(hgObj.z_tbu) : null;
          const storedZ_bbtb =
            hgObj?.z_bbtb !== null && hgObj?.z_bbtb !== undefined ? Number(hgObj.z_bbtb) : null;

          const fallbackZ =
            typedLms.length > 0 &&
            ((bbKg !== null && storedZ_bbu === null) ||
              (tbCm !== null && (storedZ_tbu === null || (bbKg !== null && storedZ_bbtb === null))))
              ? computeBalitaZScoresFromLms(typedLms, umurBulan, bbKg, tbCm, caraUkur)
              : null;

          const z_bbu = storedZ_bbu ?? fallbackZ?.z_bbu ?? null;
          const z_tbu = storedZ_tbu ?? fallbackZ?.z_tbu ?? null;
          const z_bbtb = storedZ_bbtb ?? fallbackZ?.z_bbtb ?? null;

          history.push({
            kunjungan_id: vr.id,
            sesi_id: vr.sesi_id,
            tanggal: sesiObj.tanggal,
            umur_bulan: umurBulan,
            bb_kg: bbKg,
            tb_cm: tbCm,
            cara_ukur: caraUkur,
            lingkar_kepala_cm:
              pengObj.lingkar_kepala_cm !== null ? Number(pengObj.lingkar_kepala_cm) : null,
            lila_cm: pengObj.lila_cm !== null ? Number(pengObj.lila_cm) : null,
            catatan: pengObj.catatan ?? '',
            kbm_gram: kbmMap.get(kbmKey) ?? 200,
            z_bbu,
            z_tbu,
            z_bbtb,
            status_bbu: hgObj?.status_bbu ?? (z_bbu !== null ? klasifikasiBBU(z_bbu) : null),
            status_tbu: hgObj?.status_tbu ?? (z_tbu !== null ? klasifikasiTBU(z_tbu) : null),
            status_bbtb: hgObj?.status_bbtb ?? (z_bbtb !== null ? klasifikasiBBTB(z_bbtb) : null),
            kenaikan_bb_gram: hgObj?.kenaikan_bb_gram ?? null,
            status_nt: (hgObj?.status_nt as KmsMeasurementPoint['status_nt']) ?? null,
            flag_2t: Boolean(hgObj?.flag_2t),
            flag_bgm: Boolean(hgObj?.flag_bgm) || isBGM(z_bbu),
          });
        }

        history.sort((a, b) => a.tanggal.localeCompare(b.tanggal));

        res.json({
          child,
          whoLmsCount: typedLms.length,
          lmsBands: {
            bbu: hitungKurvaReferensiLms(
              typedLms.filter((r) => r.indikator === 'bbu' && r.acuan === 'umur_bulan')
            ),
            tbu: hitungKurvaReferensiLms(
              typedLms.filter((r) => r.indikator === 'tbu' && r.acuan === 'umur_bulan')
            ),
            bbtb: hitungKurvaReferensiLms(
              typedLms.filter((r) => r.indikator === 'bbtb' && r.acuan === 'tinggi_cm')
            ),
          },
          history,
        });
      } catch {
        res.status(500).json({ error: 'Gagal memuat data KMS Digital.' });
      }
    }
  );

  // ==========================================================================
  // MEJA 5 & IMUNISASI (FASE 6 — TULIS KHUSUS BIDAN & ADMIN)
  // ==========================================================================

  app.get(
    '/api/meja-5',
    requireAuth(['admin', 'kader', 'bidan']),
    async (_req: AuthenticatedRequest, res: Response) => {
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json(previewStore.getMeja5Overview());
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const [{ data: masterRows }, { data: activeSession }] = await Promise.all([
          admin
            .from('imunisasi_master')
            .select('id, kode, nama, umur_min_bulan, umur_maks_bulan, urutan, keterangan')
            .order('urutan', { ascending: true }),
          admin
            .from('sesi_posyandu')
            .select('id, tanggal, status, keterangan, created_at, updated_at')
            .eq('status', 'dibuka')
            .maybeSingle(),
        ]);

        const imunisasiMaster = (masterRows ?? []) as ImunisasiMasterRecord[];
        if (!activeSession) {
          res.json({ activeSession: null, imunisasiMaster, queue: [] });
          return;
        }

        const { data: rawVisits, error: visitErr } = await admin
          .from('kunjungan')
          .select(
            `
            id, sesi_id, sasaran_id, waktu_hadir, selesai_meja5,
            sasaran (
              id, kategori, nik, nama, jenis_kelamin, tgl_lahir, rt, rw,
              balita_detail ( nama_ibu )
            ),
            pengukuran (*),
            hasil_gizi (*),
            pemeriksaan_ibu (*)
          `
          )
          .eq('sesi_id', activeSession.id)
          .order('waktu_hadir', { ascending: true });

        if (visitErr || !rawVisits) {
          res.status(500).json({ error: 'Gagal memuat antrean Meja 5.' });
          return;
        }

        const sasaranIds = rawVisits.map((rv) => rv.sasaran_id);
        let imHistoryAll: ImunisasiRiwayatRecord[] = [];
        let vitHistoryAll: VitaminRiwayatRecord[] = [];

        if (sasaranIds.length > 0) {
          const [{ data: imRows }, { data: vitRows }] = await Promise.all([
            admin
              .from('imunisasi_riwayat')
              .select('id, sasaran_id, imunisasi_id, tanggal_diberikan, kunjungan_id, diberikan_oleh, batch_no')
              .in('sasaran_id', sasaranIds)
              .order('tanggal_diberikan', { ascending: false }),
            admin
              .from('vitamin_riwayat')
              .select('id, sasaran_id, jenis, tanggal, kunjungan_id')
              .in('sasaran_id', sasaranIds)
              .order('tanggal', { ascending: false }),
          ]);
          imHistoryAll = (imRows ?? []) as ImunisasiRiwayatRecord[];
          vitHistoryAll = (vitRows ?? []) as VitaminRiwayatRecord[];
        }

        const queue: Meja5QueueItem[] = rawVisits.map((rv) => {
          const sObj = Array.isArray(rv.sasaran) ? rv.sasaran[0] : rv.sasaran;
          const balitaObj = sObj?.balita_detail
            ? Array.isArray(sObj.balita_detail)
              ? sObj.balita_detail[0]
              : sObj.balita_detail
            : null;
          const pengObj = (Array.isArray(rv.pengukuran) ? rv.pengukuran[0] : rv.pengukuran) as
            | PengukuranRecord
            | undefined;
          const hgObj = (Array.isArray(rv.hasil_gizi) ? rv.hasil_gizi[0] : rv.hasil_gizi) as
            | HasilGiziRecord
            | undefined;
          const ibuObj = (Array.isArray(rv.pemeriksaan_ibu)
            ? rv.pemeriksaan_ibu[0]
            : rv.pemeriksaan_ibu) as PemeriksaanIbuRecord | undefined;

          const umur = hitungUmurBulan(sObj.tgl_lahir, activeSession.tanggal);
          return {
            kunjungan_id: rv.id,
            sesi_id: rv.sesi_id,
            waktu_hadir: rv.waktu_hadir,
            selesai_meja5: Boolean(rv.selesai_meja5),
            umur_bulan: umur.bulanPenuh,
            sasaran: {
              id: sObj.id,
              kategori: sObj.kategori,
              nik: sObj.nik,
              nama: sObj.nama,
              jenis_kelamin: sObj.jenis_kelamin,
              tgl_lahir: sObj.tgl_lahir,
              rt: sObj.rt,
              rw: sObj.rw,
              nama_ibu: balitaObj?.nama_ibu ?? null,
            },
            pengukuran: pengObj
              ? {
                  ...pengObj,
                  bb_kg: pengObj.bb_kg !== null ? Number(pengObj.bb_kg) : null,
                  tb_cm: pengObj.tb_cm !== null ? Number(pengObj.tb_cm) : null,
                  lingkar_kepala_cm:
                    pengObj.lingkar_kepala_cm !== null ? Number(pengObj.lingkar_kepala_cm) : null,
                  lila_cm: pengObj.lila_cm !== null ? Number(pengObj.lila_cm) : null,
                  tfu_cm: pengObj.tfu_cm !== null ? Number(pengObj.tfu_cm) : null,
                }
              : null,
            hasilGizi: hgObj
              ? {
                  ...hgObj,
                  z_bbu: hgObj.z_bbu !== null ? Number(hgObj.z_bbu) : null,
                  z_tbu: hgObj.z_tbu !== null ? Number(hgObj.z_tbu) : null,
                  z_bbtb: hgObj.z_bbtb !== null ? Number(hgObj.z_bbtb) : null,
                }
              : null,
            imunisasiRiwayat: imHistoryAll.filter((r) => r.sasaran_id === sObj.id),
            vitaminRiwayat: vitHistoryAll.filter((r) => r.sasaran_id === sObj.id),
            pemeriksaanIbu: ibuObj ?? null,
          };
        });

        res.json({
          activeSession: activeSession as SesiPosyandu,
          imunisasiMaster,
          queue,
        });
      } catch {
        res.status(500).json({ error: 'Gagal memuat data Meja 5.' });
      }
    }
  );

  app.post(
    '/api/meja-5/imunisasi',
    requireAuth(['admin', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = catatImunisasiSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Data pencatatan imunisasi tidak valid.',
        });
        return;
      }

      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          const record = previewStore.catatImunisasi(user.id, user.role, parsed.data);
          res.status(201).json({ record });
        } catch (err) {
          if (err instanceof Error && err.message === 'FORBIDDEN') {
            res.status(403).json({ error: 'Hanya Bidan atau Admin yang dapat mencatat imunisasi.' });
            return;
          }
          res.status(400).json({ error: 'Gagal mencatat imunisasi.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { data: inserted, error } = await admin
          .from('imunisasi_riwayat')
          .insert({
            sasaran_id: parsed.data.sasaran_id,
            imunisasi_id: parsed.data.imunisasi_id,
            tanggal_diberikan: parsed.data.tanggal_diberikan,
            kunjungan_id: parsed.data.kunjungan_id || null,
            diberikan_oleh: user.id,
            batch_no: parsed.data.batch_no || null,
            created_by: user.id,
          })
          .select()
          .single();

        if (error || !inserted) {
          res.status(500).json({ error: 'Gagal menyimpan riwayat imunisasi.' });
          return;
        }

        if (parsed.data.kunjungan_id) {
          await admin
            .from('kunjungan')
            .update({ selesai_meja5: true })
            .eq('id', parsed.data.kunjungan_id);
        }

        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'RECORD_IMUNISASI',
          tabel: 'imunisasi_riwayat',
          record_id: inserted.id,
          created_by: user.id,
        });

        res.status(201).json({ record: inserted });
      } catch {
        res.status(500).json({ error: 'Gagal menyimpan riwayat imunisasi.' });
      }
    }
  );

  app.delete(
    '/api/meja-5/imunisasi/:id',
    requireAuth(['admin', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const id = req.params.id;
      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          previewStore.hapusImunisasi(user.id, user.role, id);
          res.json({ ok: true });
        } catch {
          res.status(404).json({ error: 'Catatan imunisasi tidak ditemukan.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        await admin.from('imunisasi_riwayat').delete().eq('id', id);
        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'DELETE_IMUNISASI',
          tabel: 'imunisasi_riwayat',
          record_id: id,
          created_by: user.id,
        });
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: 'Gagal menghapus catatan imunisasi.' });
      }
    }
  );

  app.post(
    '/api/meja-5/vitamin',
    requireAuth(['admin', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = catatVitaminSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Data vitamin/obat cacing tidak valid.',
        });
        return;
      }

      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          const record = previewStore.catatVitamin(user.id, user.role, parsed.data);
          res.status(201).json({ record });
        } catch {
          res.status(400).json({ error: 'Gagal mencatat vitamin/obat cacing.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { data: inserted, error } = await admin
          .from('vitamin_riwayat')
          .insert({
            sasaran_id: parsed.data.sasaran_id,
            jenis: parsed.data.jenis,
            tanggal: parsed.data.tanggal,
            kunjungan_id: parsed.data.kunjungan_id || null,
            created_by: user.id,
          })
          .select()
          .single();

        if (error || !inserted) {
          res.status(500).json({ error: 'Gagal menyimpan catatan vitamin.' });
          return;
        }

        if (parsed.data.kunjungan_id) {
          await admin
            .from('kunjungan')
            .update({ selesai_meja5: true })
            .eq('id', parsed.data.kunjungan_id);
        }

        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'RECORD_VITAMIN',
          tabel: 'vitamin_riwayat',
          record_id: inserted.id,
          created_by: user.id,
        });

        res.status(201).json({ record: inserted });
      } catch {
        res.status(500).json({ error: 'Gagal menyimpan catatan vitamin.' });
      }
    }
  );

  app.delete(
    '/api/meja-5/vitamin/:id',
    requireAuth(['admin', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const id = req.params.id;
      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          previewStore.hapusVitamin(user.id, user.role, id);
          res.json({ ok: true });
        } catch {
          res.status(404).json({ error: 'Catatan vitamin tidak ditemukan.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        await admin.from('vitamin_riwayat').delete().eq('id', id);
        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'DELETE_VITAMIN',
          tabel: 'vitamin_riwayat',
          record_id: id,
          created_by: user.id,
        });
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: 'Gagal menghapus catatan vitamin.' });
      }
    }
  );

  app.post(
    '/api/meja-5/pemeriksaan-ibu',
    requireAuth(['admin', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = catatPemeriksaanIbuSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Data pemeriksaan ibu tidak valid.',
        });
        return;
      }

      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          const record = previewStore.catatPemeriksaanIbu(user.id, user.role, parsed.data);
          res.json({ record });
        } catch {
          res.status(400).json({ error: 'Gagal menyimpan pemeriksaan ibu.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { data: existing } = await admin
          .from('pemeriksaan_ibu')
          .select('id')
          .eq('kunjungan_id', parsed.data.kunjungan_id)
          .maybeSingle();

        let saved: PemeriksaanIbuRecord | null = null;
        if (existing) {
          const { data: updated, error } = await admin
            .from('pemeriksaan_ibu')
            .update({
              jenis: parsed.data.jenis,
              data_hasil: parsed.data.data_hasil,
              tablet_fe_diberikan: parsed.data.tablet_fe_diberikan,
              rujukan: parsed.data.rujukan,
              tujuan_rujukan: parsed.data.tujuan_rujukan || '',
            })
            .eq('id', existing.id)
            .select()
            .single();
          if (error || !updated) {
            res.status(500).json({ error: 'Gagal memperbarui pemeriksaan ibu.' });
            return;
          }
          saved = updated as PemeriksaanIbuRecord;
        } else {
          const { data: inserted, error } = await admin
            .from('pemeriksaan_ibu')
            .insert({
              kunjungan_id: parsed.data.kunjungan_id,
              jenis: parsed.data.jenis,
              data_hasil: parsed.data.data_hasil,
              tablet_fe_diberikan: parsed.data.tablet_fe_diberikan,
              rujukan: parsed.data.rujukan,
              tujuan_rujukan: parsed.data.tujuan_rujukan || '',
              created_by: user.id,
            })
            .select()
            .single();
          if (error || !inserted) {
            res.status(500).json({ error: 'Gagal menyimpan pemeriksaan ibu.' });
            return;
          }
          saved = inserted as PemeriksaanIbuRecord;
        }

        await admin
          .from('kunjungan')
          .update({ selesai_meja5: true })
          .eq('id', parsed.data.kunjungan_id);

        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'RECORD_PEMERIKSAAN_IBU',
          tabel: 'pemeriksaan_ibu',
          record_id: saved.id,
          created_by: user.id,
        });

        res.json({ record: saved });
      } catch {
        res.status(500).json({ error: 'Gagal menyimpan pemeriksaan ibu.' });
      }
    }
  );

  app.post(
    '/api/meja-5/selesai',
    requireAuth(['admin', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = selesaiMeja5Schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Permintaan status Meja 5 tidak valid.' });
        return;
      }

      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          previewStore.setSelesaiMeja5(
            user.id,
            user.role,
            parsed.data.kunjungan_id,
            parsed.data.selesai
          );
          res.json({ ok: true });
        } catch {
          res.status(404).json({ error: 'Kunjungan tidak ditemukan.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { error } = await admin
          .from('kunjungan')
          .update({ selesai_meja5: parsed.data.selesai })
          .eq('id', parsed.data.kunjungan_id);

        if (error) {
          res.status(500).json({ error: 'Gagal memperbarui status Meja 5.' });
          return;
        }

        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'TOGGLE_SELESAI_MEJA5',
          tabel: 'kunjungan',
          record_id: parsed.data.kunjungan_id,
          created_by: user.id,
        });
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: 'Gagal memperbarui status Meja 5.' });
      }
    }
  );

  app.get(
    '/api/imunisasi',
    requireAuth(['admin', 'kader', 'bidan']),
    async (_req: AuthenticatedRequest, res: Response) => {
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json(previewStore.getImunisasiOverview());
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const [{ data: masterRows }, { data: balitaRows }, { data: riwayatRows }] =
          await Promise.all([
            admin
              .from('imunisasi_master')
              .select('id, kode, nama, umur_min_bulan, umur_maks_bulan, urutan, keterangan')
              .order('urutan', { ascending: true }),
            admin
              .from('sasaran')
              .select(
                `
                id, kategori, nik, nama, jenis_kelamin, tgl_lahir, alamat, rt, rw, no_hp, status_aktif, created_at, updated_at,
                balita_detail (*)
              `
              )
              .eq('kategori', 'balita')
              .eq('status_aktif', true)
              .order('nama', { ascending: true }),
            admin
              .from('imunisasi_riwayat')
              .select('id, sasaran_id, imunisasi_id, tanggal_diberikan, kunjungan_id, diberikan_oleh, batch_no')
              .order('tanggal_diberikan', { ascending: false }),
          ]);

        const today = new Date().toISOString().slice(0, 10);
        const allRiwayat = (riwayatRows ?? []) as ImunisasiRiwayatRecord[];

        const balitaList: ImunisasiBalitaSummary[] = (balitaRows ?? []).map((raw) => {
          const balitaObj = Array.isArray(raw.balita_detail)
            ? raw.balita_detail[0]
            : raw.balita_detail;
          const sasaran: SasaranRecord = {
            id: raw.id,
            kategori: raw.kategori,
            nik: raw.nik,
            nama: raw.nama,
            jenis_kelamin: raw.jenis_kelamin,
            tgl_lahir: raw.tgl_lahir,
            alamat: raw.alamat,
            rt: raw.rt,
            rw: raw.rw,
            no_hp: raw.no_hp,
            status_aktif: raw.status_aktif,
            created_at: raw.created_at,
            updated_at: raw.updated_at,
            balita_detail: (balitaObj as BalitaDetail | undefined) ?? null,
            ibu_detail: null,
          };
          return {
            sasaran,
            umur_bulan: hitungUmurBulan(raw.tgl_lahir, today).bulanPenuh,
            riwayat: allRiwayat.filter((r) => r.sasaran_id === raw.id),
          };
        });

        res.json({
          master: (masterRows ?? []) as ImunisasiMasterRecord[],
          balitaList,
        });
      } catch {
        res.status(500).json({ error: 'Gagal memuat data jadwal & riwayat imunisasi.' });
      }
    }
  );

  app.post(
    '/api/imunisasi/master',
    requireAuth(['admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = imunisasiMasterInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Data master imunisasi tidak valid.',
        });
        return;
      }

      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        const record = previewStore.upsertImunisasiMaster(user.id, parsed.data);
        res.json({ record });
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const payload = {
          kode: parsed.data.kode.toUpperCase(),
          nama: parsed.data.nama,
          umur_min_bulan: parsed.data.umur_min_bulan,
          umur_maks_bulan: Math.max(parsed.data.umur_min_bulan, parsed.data.umur_maks_bulan),
          urutan: parsed.data.urutan,
          keterangan: parsed.data.keterangan ?? '',
          created_by: user.id,
        };

        const { data: saved, error } = parsed.data.id
          ? await admin
              .from('imunisasi_master')
              .update(payload)
              .eq('id', parsed.data.id)
              .select()
              .single()
          : await admin
              .from('imunisasi_master')
              .upsert(payload, { onConflict: 'kode' })
              .select()
              .single();

        if (error || !saved) {
          res.status(500).json({ error: 'Gagal menyimpan master jadwal imunisasi.' });
          return;
        }

        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'UPSERT_IMUNISASI_MASTER',
          tabel: 'imunisasi_master',
          record_id: saved.id,
          created_by: user.id,
        });

        res.json({ record: saved });
      } catch {
        res.status(500).json({ error: 'Gagal menyimpan master jadwal imunisasi.' });
      }
    }
  );

  // ==========================================================================
  // MEJA 4 KONSELING, ARTIKEL & PENGUMUMAN (FASE 7)
  // ==========================================================================

  app.get(
    '/api/meja-4',
    requireAuth(['admin', 'kader', 'bidan']),
    async (_req: AuthenticatedRequest, res: Response) => {
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json(previewStore.getMeja4Overview());
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { data: activeSession } = await admin
          .from('sesi_posyandu')
          .select('id, tanggal, status, keterangan, created_at, updated_at')
          .eq('status', 'dibuka')
          .maybeSingle();

        if (!activeSession) {
          res.json({ activeSession: null, queue: [] });
          return;
        }

        const [{ data: rawVisits, error: visitErr }, { data: artikelRows }, { data: masterRows }] =
          await Promise.all([
            admin
              .from('kunjungan')
              .select(
                `
                id, sesi_id, sasaran_id, waktu_hadir,
                sasaran (
                  id, kategori, nik, nama, jenis_kelamin, tgl_lahir, rt, rw,
                  balita_detail ( nama_ibu )
                ),
                pengukuran (*),
                hasil_gizi (*),
                konseling_meja4 (*)
              `
              )
              .eq('sesi_id', activeSession.id)
              .order('waktu_hadir', { ascending: true }),
            admin
              .from('artikel')
              .select('*')
              .eq('terbit', true)
              .order('updated_at', { ascending: false }),
            admin
              .from('imunisasi_master')
              .select('id, kode, nama, umur_min_bulan, umur_maks_bulan, urutan, keterangan')
              .order('urutan', { ascending: true }),
          ]);

        if (visitErr || !rawVisits) {
          res.status(500).json({ error: 'Gagal memuat antrean Meja 4.' });
          return;
        }

        const balitaIds = rawVisits
          .map((rv) => {
            const sObj = Array.isArray(rv.sasaran) ? rv.sasaran[0] : rv.sasaran;
            return sObj?.kategori === 'balita' ? sObj.id : null;
          })
          .filter((id): id is string => Boolean(id));

        let imHistoryAll: ImunisasiRiwayatRecord[] = [];
        if (balitaIds.length > 0) {
          const { data: imRows } = await admin
            .from('imunisasi_riwayat')
            .select('id, sasaran_id, imunisasi_id, tanggal_diberikan, kunjungan_id, diberikan_oleh, batch_no')
            .in('sasaran_id', balitaIds);
          imHistoryAll = (imRows ?? []) as ImunisasiRiwayatRecord[];
        }

        const publishedArticles = (artikelRows ?? []) as ArtikelRecord[];
        const masterList = (masterRows ?? []) as ImunisasiMasterRecord[];

        const queue: Meja4QueueItem[] = rawVisits.map((rv) => {
          const sObj = Array.isArray(rv.sasaran) ? rv.sasaran[0] : rv.sasaran;
          const balitaObj = sObj?.balita_detail
            ? Array.isArray(sObj.balita_detail)
              ? sObj.balita_detail[0]
              : sObj.balita_detail
            : null;
          const pengObj = (Array.isArray(rv.pengukuran) ? rv.pengukuran[0] : rv.pengukuran) as
            | PengukuranRecord
            | undefined;
          const hgObj = (Array.isArray(rv.hasil_gizi) ? rv.hasil_gizi[0] : rv.hasil_gizi) as
            | HasilGiziRecord
            | undefined;
          const konsObj = (Array.isArray(rv.konseling_meja4)
            ? rv.konseling_meja4[0]
            : rv.konseling_meja4) as KonselingMeja4Record | undefined;

          const umur = hitungUmurBulan(sObj.tgl_lahir, activeSession.tanggal);
          const typedPeng = pengObj
            ? {
                ...pengObj,
                bb_kg: pengObj.bb_kg !== null ? Number(pengObj.bb_kg) : null,
                tb_cm: pengObj.tb_cm !== null ? Number(pengObj.tb_cm) : null,
                lingkar_kepala_cm:
                  pengObj.lingkar_kepala_cm !== null ? Number(pengObj.lingkar_kepala_cm) : null,
                lila_cm: pengObj.lila_cm !== null ? Number(pengObj.lila_cm) : null,
                tfu_cm: pengObj.tfu_cm !== null ? Number(pengObj.tfu_cm) : null,
              }
            : null;
          const typedHg = hgObj
            ? {
                ...hgObj,
                z_bbu: hgObj.z_bbu !== null ? Number(hgObj.z_bbu) : null,
                z_tbu: hgObj.z_tbu !== null ? Number(hgObj.z_tbu) : null,
                z_bbtb: hgObj.z_bbtb !== null ? Number(hgObj.z_bbtb) : null,
              }
            : null;

          let adaImunisasiTerlewatAtauDue = false;
          if (sObj.kategori === 'balita') {
            const ev = evaluasiStatusImunisasi(
              umur.bulanPenuh,
              masterList,
              imHistoryAll.filter((r) => r.sasaran_id === sObj.id)
            );
            adaImunisasiTerlewatAtauDue = ev.some(
              (e) => e.status === 'terlewat' || e.status === 'direkomendasikan_sekarang'
            );
          }

          const { alasanRekomendasi, rekomendasiArtikel } = rekomendasikanArtikelUntukKunjungan({
            kategoriSasaran: sObj.kategori,
            umurBulan: umur.bulanPenuh,
            pengukuran: typedPeng,
            hasilGizi: typedHg,
            adaImunisasiTerlewatAtauDue,
            artikelTerbit: publishedArticles,
          });

          return {
            kunjungan_id: rv.id,
            sesi_id: rv.sesi_id,
            waktu_hadir: rv.waktu_hadir,
            umur_bulan: umur.bulanPenuh,
            sasaran: {
              id: sObj.id,
              kategori: sObj.kategori,
              nik: sObj.nik,
              nama: sObj.nama,
              jenis_kelamin: sObj.jenis_kelamin,
              tgl_lahir: sObj.tgl_lahir,
              rt: sObj.rt,
              rw: sObj.rw,
              nama_ibu: balitaObj?.nama_ibu ?? null,
            },
            pengukuran: typedPeng,
            hasilGizi: typedHg,
            konseling: konsObj ?? null,
            alasanRekomendasi,
            rekomendasiArtikel,
          };
        });

        res.json({ activeSession: activeSession as SesiPosyandu, queue });
      } catch {
        res.status(500).json({ error: 'Gagal memuat data Meja 4.' });
      }
    }
  );

  app.post(
    '/api/meja-4/konseling',
    requireAuth(['admin', 'kader', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = konselingInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Data konseling Meja 4 tidak valid.',
        });
        return;
      }

      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          const record = previewStore.upsertKonselingMeja4(user.id, parsed.data);
          res.json({ record });
        } catch {
          res.status(404).json({ error: 'Data kunjungan tidak ditemukan.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { data: existing } = await admin
          .from('konseling_meja4')
          .select('id')
          .eq('kunjungan_id', parsed.data.kunjungan_id)
          .maybeSingle();

        let saved: KonselingMeja4Record | null = null;
        if (existing) {
          const { data: updated, error } = await admin
            .from('konseling_meja4')
            .update({
              topik: parsed.data.topik,
              catatan: parsed.data.catatan ?? '',
              rujukan: parsed.data.rujukan,
              tujuan_rujukan: parsed.data.rujukan ? parsed.data.tujuan_rujukan ?? '' : '',
            })
            .eq('id', existing.id)
            .select()
            .single();
          if (error || !updated) {
            res.status(500).json({ error: 'Gagal memperbarui catatan konseling.' });
            return;
          }
          saved = updated as KonselingMeja4Record;
        } else {
          const { data: inserted, error } = await admin
            .from('konseling_meja4')
            .insert({
              kunjungan_id: parsed.data.kunjungan_id,
              topik: parsed.data.topik,
              catatan: parsed.data.catatan ?? '',
              rujukan: parsed.data.rujukan,
              tujuan_rujukan: parsed.data.rujukan ? parsed.data.tujuan_rujukan ?? '' : '',
              created_by: user.id,
            })
            .select()
            .single();
          if (error || !inserted) {
            res.status(500).json({ error: 'Gagal menyimpan catatan konseling.' });
            return;
          }
          saved = inserted as KonselingMeja4Record;
        }

        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'RECORD_KONSELING_MEJA4',
          tabel: 'konseling_meja4',
          record_id: saved.id,
          created_by: user.id,
        });

        res.json({ record: saved });
      } catch {
        res.status(500).json({ error: 'Gagal menyimpan catatan konseling.' });
      }
    }
  );

  app.get(
    '/api/artikel',
    requireAuth(['admin', 'kader', 'bidan', 'orang_tua']),
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.userProfile!;
      const includeDrafts = user.role !== 'orang_tua';
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        res.json({ items: previewStore.listArtikel(includeDrafts) });
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        let query = admin
          .from('artikel')
          .select('*')
          .order('updated_at', { ascending: false });
        if (!includeDrafts) {
          query = query.eq('terbit', true);
        }
        const { data, error } = await query;
        if (error) {
          res.status(500).json({ error: 'Gagal memuat artikel penyuluhan.' });
          return;
        }
        res.json({ items: (data ?? []) as ArtikelRecord[] });
      } catch {
        res.status(500).json({ error: 'Gagal memuat artikel penyuluhan.' });
      }
    }
  );

  app.post(
    '/api/artikel',
    requireAuth(['admin', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = artikelInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Data artikel tidak valid.',
        });
        return;
      }

      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        const item = previewStore.createArtikel(user.id, user.role, parsed.data);
        res.status(201).json({ item });
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const baseSlug = parsed.data.slug || buatSlugArtikel(parsed.data.judul);
        const { data: existingSlug } = await admin
          .from('artikel')
          .select('id')
          .eq('slug', baseSlug)
          .maybeSingle();
        const finalSlug = existingSlug ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

        const { data: inserted, error } = await admin
          .from('artikel')
          .insert({
            judul: parsed.data.judul,
            slug: finalSlug,
            kategori: parsed.data.kategori,
            isi: parsed.data.isi,
            gambar_url: parsed.data.gambar_url ?? null,
            terbit: parsed.data.terbit,
            created_by: user.id,
          })
          .select()
          .single();

        if (error || !inserted) {
          res.status(500).json({ error: 'Gagal menyimpan artikel baru.' });
          return;
        }

        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'CREATE_ARTIKEL',
          tabel: 'artikel',
          record_id: inserted.id,
          created_by: user.id,
        });
        res.status(201).json({ item: inserted });
      } catch {
        res.status(500).json({ error: 'Gagal menyimpan artikel baru.' });
      }
    }
  );

  app.put(
    '/api/artikel/:id',
    requireAuth(['admin', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = artikelInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Data artikel tidak valid.',
        });
        return;
      }

      const id = req.params.id;
      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          const item = previewStore.updateArtikel(user.id, user.role, id, parsed.data);
          res.json({ item });
        } catch {
          res.status(404).json({ error: 'Artikel tidak ditemukan.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const baseSlug = parsed.data.slug || buatSlugArtikel(parsed.data.judul);
        const { data: conflict } = await admin
          .from('artikel')
          .select('id')
          .eq('slug', baseSlug)
          .neq('id', id)
          .maybeSingle();
        const finalSlug = conflict ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

        const { data: updated, error } = await admin
          .from('artikel')
          .update({
            judul: parsed.data.judul,
            slug: finalSlug,
            kategori: parsed.data.kategori,
            isi: parsed.data.isi,
            gambar_url: parsed.data.gambar_url ?? null,
            terbit: parsed.data.terbit,
          })
          .eq('id', id)
          .select()
          .single();

        if (error || !updated) {
          res.status(404).json({ error: 'Artikel tidak ditemukan atau gagal diperbarui.' });
          return;
        }

        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'UPDATE_ARTIKEL',
          tabel: 'artikel',
          record_id: id,
          created_by: user.id,
        });
        res.json({ item: updated });
      } catch {
        res.status(500).json({ error: 'Gagal memperbarui artikel.' });
      }
    }
  );

  app.delete(
    '/api/artikel/:id',
    requireAuth(['admin', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const id = req.params.id;
      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          previewStore.deleteArtikel(user.id, user.role, id);
          res.json({ ok: true });
        } catch {
          res.status(404).json({ error: 'Artikel tidak ditemukan.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        await admin.from('artikel').delete().eq('id', id);
        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'DELETE_ARTIKEL',
          tabel: 'artikel',
          record_id: id,
          created_by: user.id,
        });
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: 'Gagal menghapus artikel.' });
      }
    }
  );

  app.post(
    '/api/artikel/seed-contoh',
    requireAuth(['admin', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.userProfile!;
      const env = getSupabaseEnv();
      const starters = previewStore.listArtikel(true);

      if (!env.isConfigured) {
        res.json({ insertedCount: 0, items: starters });
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        let insertedCount = 0;
        for (const a of starters) {
          const { error } = await admin.from('artikel').upsert(
            {
              judul: a.judul,
              slug: a.slug,
              kategori: a.kategori,
              isi: a.isi,
              gambar_url: null,
              terbit: true,
              created_by: user.id,
            },
            { onConflict: 'slug' }
          );
          if (!error) insertedCount += 1;
        }
        res.json({ insertedCount });
      } catch {
        res.status(500).json({ error: 'Gagal memuat contoh artikel penyuluhan.' });
      }
    }
  );

  app.get(
    '/api/pengumuman',
    requireAuth(['admin', 'kader', 'bidan', 'orang_tua']),
    async (_req: AuthenticatedRequest, res: Response) => {
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json({ items: previewStore.listPengumuman() });
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { data, error } = await admin
          .from('pengumuman')
          .select('*')
          .order('created_at', { ascending: false });
        if (error) {
          res.status(500).json({ error: 'Gagal memuat pengumuman & jadwal.' });
          return;
        }
        res.json({ items: (data ?? []) as PengumumanRecord[] });
      } catch {
        res.status(500).json({ error: 'Gagal memuat pengumuman & jadwal.' });
      }
    }
  );

  app.post(
    '/api/pengumuman',
    requireAuth(['admin', 'kader', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = pengumumanInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Data pengumuman tidak valid.',
        });
        return;
      }

      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        const item = previewStore.createPengumuman(user.id, parsed.data);
        res.status(201).json({ item });
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { data: inserted, error } = await admin
          .from('pengumuman')
          .insert({
            judul: parsed.data.judul,
            isi: parsed.data.isi,
            jenis: parsed.data.jenis,
            tanggal_kegiatan: parsed.data.tanggal_kegiatan ?? null,
            tampil_sampai: parsed.data.tampil_sampai ?? null,
            created_by: user.id,
          })
          .select()
          .single();
        if (error || !inserted) {
          res.status(500).json({ error: 'Gagal menyimpan pengumuman.' });
          return;
        }

        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'CREATE_PENGUMUMAN',
          tabel: 'pengumuman',
          record_id: inserted.id,
          created_by: user.id,
        });
        res.status(201).json({ item: inserted });
      } catch {
        res.status(500).json({ error: 'Gagal menyimpan pengumuman.' });
      }
    }
  );

  app.put(
    '/api/pengumuman/:id',
    requireAuth(['admin', 'kader', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = pengumumanInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Data pengumuman tidak valid.',
        });
        return;
      }

      const id = req.params.id;
      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          const item = previewStore.updatePengumuman(user.id, id, parsed.data);
          res.json({ item });
        } catch {
          res.status(404).json({ error: 'Pengumuman tidak ditemukan.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { data: updated, error } = await admin
          .from('pengumuman')
          .update({
            judul: parsed.data.judul,
            isi: parsed.data.isi,
            jenis: parsed.data.jenis,
            tanggal_kegiatan: parsed.data.tanggal_kegiatan ?? null,
            tampil_sampai: parsed.data.tampil_sampai ?? null,
          })
          .eq('id', id)
          .select()
          .single();

        if (error || !updated) {
          res.status(404).json({ error: 'Pengumuman tidak ditemukan.' });
          return;
        }
        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'UPDATE_PENGUMUMAN',
          tabel: 'pengumuman',
          record_id: id,
          created_by: user.id,
        });
        res.json({ item: updated });
      } catch {
        res.status(500).json({ error: 'Gagal memperbarui pengumuman.' });
      }
    }
  );

  app.delete(
    '/api/pengumuman/:id',
    requireAuth(['admin', 'kader', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const id = req.params.id;
      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          previewStore.deletePengumuman(user.id, id);
          res.json({ ok: true });
        } catch {
          res.status(404).json({ error: 'Pengumuman tidak ditemukan.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        await admin.from('pengumuman').delete().eq('id', id);
        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'DELETE_PENGUMUMAN',
          tabel: 'pengumuman',
          record_id: id,
          created_by: user.id,
        });
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: 'Gagal menghapus pengumuman.' });
      }
    }
  );

  // ==========================================================================
  // PERINGATAN OTOMATIS, MANAJEMEN PENGGUNA & DASHBOARD (FASE 8)
  // ==========================================================================

  async function syncAndFetchPeringatanSupabase(): Promise<PeringatanRecord[]> {
    const admin = createSupabaseAdminClient();
    const today = new Date().toISOString().slice(0, 10);

    const [
      { data: balitaRows },
      { data: sessionsRows },
      { data: visitRows },
      { data: masterRows },
      { data: imRiwRows },
      { data: existingAlerts },
    ] = await Promise.all([
      admin
        .from('sasaran')
        .select('id, nama, kategori, tgl_lahir, rt, rw, status_aktif')
        .eq('kategori', 'balita')
        .eq('status_aktif', true),
      admin
        .from('sesi_posyandu')
        .select('id, tanggal')
        .order('tanggal', { ascending: false })
        .limit(20),
      admin
        .from('kunjungan')
        .select(
          `
          id, sesi_id, sasaran_id,
          sesi_posyandu ( tanggal ),
          hasil_gizi ( status_nt, flag_2t, flag_bgm, z_bbu, z_tbu, z_bbtb )
        `
        ),
      admin
        .from('imunisasi_master')
        .select('id, kode, nama, umur_min_bulan, umur_maks_bulan, urutan, keterangan')
        .order('urutan', { ascending: true }),
      admin
        .from('imunisasi_riwayat')
        .select('id, sasaran_id, imunisasi_id, tanggal_diberikan, kunjungan_id, diberikan_oleh, batch_no'),
      admin.from('peringatan').select('*'),
    ]);

    const allSessionsDesc = (sessionsRows ?? []) as Array<{ id: string; tanggal: string }>;
    const imunMaster = (masterRows ?? []) as ImunisasiMasterRecord[];
    const allImRiw = (imRiwRows ?? []) as ImunisasiRiwayatRecord[];
    const existingList = (existingAlerts ?? []) as PeringatanRecord[];

    const visitsBySasaran = new Map<string, typeof visitRows>();
    for (const v of visitRows ?? []) {
      const list = visitsBySasaran.get(v.sasaran_id) ?? [];
      list.push(v);
      visitsBySasaran.set(v.sasaran_id, list);
    }

    for (const s of balitaRows ?? []) {
      const sVisits = visitsBySasaran.get(s.id) ?? [];
      const attendedSessionIds = new Set(sVisits.map((v) => v.sesi_id));
      const weighedVisitsDesc = sVisits
        .map((v) => {
          const sesiObj = Array.isArray(v.sesi_posyandu) ? v.sesi_posyandu[0] : v.sesi_posyandu;
          const hgObj = Array.isArray(v.hasil_gizi) ? v.hasil_gizi[0] : v.hasil_gizi;
          if (!sesiObj?.tanggal || !hgObj) return null;
          return {
            sesi_id: v.sesi_id,
            tanggal: sesiObj.tanggal,
            status_nt: (hgObj.status_nt as StatusNTKode | null) ?? null,
            flag_2t: Boolean(hgObj.flag_2t),
            flag_bgm: Boolean(hgObj.flag_bgm),
            z_bbu: hgObj.z_bbu !== null ? Number(hgObj.z_bbu) : null,
            z_tbu: hgObj.z_tbu !== null ? Number(hgObj.z_tbu) : null,
            z_bbtb: hgObj.z_bbtb !== null ? Number(hgObj.z_bbtb) : null,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .sort((a, b) => b.tanggal.localeCompare(a.tanggal));

      const candidates = evaluasiPeringatanBalita({
        sasaran: {
          id: s.id,
          nama: s.nama,
          kategori: s.kategori,
          tgl_lahir: s.tgl_lahir,
          status_aktif: Boolean(s.status_aktif),
        },
        weighedVisitsDesc,
        attendedSessionIds,
        allSessionsDesc,
        imunisasiMaster: imunMaster,
        imunisasiRiwayat: allImRiw.filter((r) => r.sasaran_id === s.id),
        referenceDate: today,
      });

      for (const c of candidates) {
        const openRow = existingList.find(
          (p) => p.sasaran_id === c.sasaran_id && p.tipe === c.tipe && p.status === 'baru'
        );
        if (openRow) {
          if (openRow.pesan !== c.pesan) {
            await admin.from('peringatan').update({ pesan: c.pesan }).eq('id', openRow.id);
          }
          continue;
        }
        const handledToday = existingList.some(
          (p) =>
            p.sasaran_id === c.sasaran_id &&
            p.tipe === c.tipe &&
            p.status === 'ditangani' &&
            p.updated_at.slice(0, 10) === today
        );
        if (handledToday) continue;

        await admin.from('peringatan').insert({
          sasaran_id: c.sasaran_id,
          tipe: c.tipe,
          pesan: c.pesan,
          status: 'baru',
          dibuat_oleh_sistem: true,
        });
      }
    }

    const { data: refreshed } = await admin
      .from('peringatan')
      .select(
        `
        *,
        sasaran ( nama, kategori, rt, rw ),
        handler:profiles!peringatan_ditangani_oleh_fkey ( nama )
      `
      )
      .order('status', { ascending: true })
      .order('created_at', { ascending: false });

    return (refreshed ?? []).map((row) => {
      const sObj = Array.isArray(row.sasaran) ? row.sasaran[0] : row.sasaran;
      const hObj = Array.isArray(row.handler) ? row.handler[0] : row.handler;
      return {
        id: row.id,
        sasaran_id: row.sasaran_id,
        sasaran_nama: sObj?.nama ?? 'Sasaran',
        sasaran_kategori: sObj?.kategori,
        sasaran_rt: sObj?.rt,
        sasaran_rw: sObj?.rw,
        tipe: row.tipe,
        pesan: row.pesan,
        status: row.status,
        dibuat_oleh_sistem: Boolean(row.dibuat_oleh_sistem),
        ditangani_oleh: row.ditangani_oleh,
        ditangani_oleh_nama: hObj?.nama ?? null,
        catatan_penanganan: row.catatan_penanganan ?? '',
        created_at: row.created_at,
        updated_at: row.updated_at,
      } as PeringatanRecord;
    });
  }

  app.get(
    '/api/peringatan',
    requireAuth(['admin', 'kader', 'bidan']),
    async (_req: AuthenticatedRequest, res: Response) => {
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json({ items: previewStore.syncAndListPeringatan() });
        return;
      }
      try {
        const items = await syncAndFetchPeringatanSupabase();
        res.json({ items });
      } catch {
        res.status(500).json({ error: 'Gagal memuat daftar peringatan kesehatan.' });
      }
    }
  );

  app.patch(
    '/api/peringatan/:id',
    requireAuth(['admin', 'kader', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = handlePeringatanSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data penanganan peringatan tidak valid.' });
        return;
      }

      const id = req.params.id;
      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          const item = previewStore.updatePeringatanStatus(
            user.id,
            id,
            parsed.data.status,
            parsed.data.catatan_penanganan ?? ''
          );
          res.json({ item });
        } catch {
          res.status(404).json({ error: 'Peringatan tidak ditemukan.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { data: updated, error } = await admin
          .from('peringatan')
          .update({
            status: parsed.data.status,
            ditangani_oleh: parsed.data.status === 'ditangani' ? user.id : null,
            catatan_penanganan: parsed.data.catatan_penanganan ?? '',
          })
          .eq('id', id)
          .select()
          .single();

        if (error || !updated) {
          res.status(404).json({ error: 'Peringatan tidak ditemukan.' });
          return;
        }
        await admin.from('audit_log').insert({
          user_id: user.id,
          aksi: 'HANDLE_PERINGATAN',
          tabel: 'peringatan',
          record_id: id,
          created_by: user.id,
        });
        res.json({ item: updated });
      } catch {
        res.status(500).json({ error: 'Gagal memperbarui status peringatan.' });
      }
    }
  );

  app.get(
    '/api/pengguna',
    requireAuth(['admin']),
    async (_req: AuthenticatedRequest, res: Response) => {
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json({ items: previewStore.listManagedUsers() });
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const [{ data: profiles, error: profErr }, { data: authUsers }, { data: links }] =
          await Promise.all([
            admin
              .from('profiles')
              .select('id, nama, role, no_hp, must_change_password, aktif, created_at')
              .order('role', { ascending: true })
              .order('nama', { ascending: true }),
            admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
            admin
              .from('parent_links')
              .select('user_id, sasaran ( id, nama )'),
          ]);

        if (profErr) {
          res.status(500).json({ error: 'Gagal memuat daftar pengguna.' });
          return;
        }

        const emailById = new Map<string, string>();
        for (const au of authUsers?.users ?? []) {
          if (au.email) emailById.set(au.id, au.email);
        }

        const childrenByUser = new Map<string, Array<{ id: string; nama: string }>>();
        for (const l of links ?? []) {
          const sObj = Array.isArray(l.sasaran) ? l.sasaran[0] : l.sasaran;
          if (!sObj) continue;
          const arr = childrenByUser.get(l.user_id) ?? [];
          arr.push({ id: sObj.id, nama: sObj.nama });
          childrenByUser.set(l.user_id, arr);
        }

        const items: ManagedUserRecord[] = (profiles ?? []).map((p) => ({
          id: p.id,
          nama: p.nama,
          role: p.role as UserRole,
          no_hp: p.no_hp,
          email: emailById.get(p.id) ?? null,
          must_change_password: Boolean(p.must_change_password),
          aktif: Boolean(p.aktif),
          created_at: p.created_at,
          linked_children: childrenByUser.get(p.id) ?? [],
        }));

        res.json({ items });
      } catch {
        res.status(500).json({ error: 'Gagal memuat daftar pengguna.' });
      }
    }
  );

  app.post(
    '/api/pengguna',
    accountCreateRateLimiter,
    requireAuth(['admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = adminCreateUserSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Data pengguna tidak valid.',
        });
        return;
      }

      const actor = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          const result = previewStore.createManagedUser(actor.id, parsed.data);
          res.status(201).json(result);
        } catch (err) {
          if (err instanceof Error && (err.message === 'EMAIL_EXISTS' || err.message === 'PHONE_EXISTS')) {
            res.status(409).json({ error: 'Email atau nomor HP sudah digunakan pengguna lain.' });
            return;
          }
          res.status(500).json({ error: 'Gagal membuat akun pengguna.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const normPhone = parsed.data.no_hp ? normalizePhoneNumber(parsed.data.no_hp) : null;
        const email =
          parsed.data.role === 'orang_tua'
            ? buildParentSyntheticEmail(normPhone!)
            : parsed.data.email!.toLowerCase();

        const generatedSecret =
          parsed.data.password && parsed.data.password.trim().length >= 6
            ? parsed.data.password.trim()
            : parsed.data.role === 'orang_tua'
              ? String(crypto.randomInt(100000, 999999))
              : crypto.randomBytes(5).toString('hex');

        const { data: createdAuth, error: authErr } = await admin.auth.admin.createUser({
          email,
          password: generatedSecret,
          email_confirm: true,
          user_metadata: { nama: parsed.data.nama, role: parsed.data.role },
        });

        if (authErr || !createdAuth.user) {
          res.status(409).json({
            error: authErr?.message?.includes('already')
              ? 'Email atau nomor HP tersebut sudah terdaftar.'
              : 'Gagal membuat akun pengguna di Supabase Auth.',
          });
          return;
        }

        const { error: profErr } = await admin.from('profiles').upsert(
          {
            id: createdAuth.user.id,
            nama: parsed.data.nama,
            role: parsed.data.role,
            no_hp: normPhone,
            must_change_password: parsed.data.must_change_password,
            aktif: true,
          },
          { onConflict: 'id' }
        );

        if (profErr) {
          res.status(500).json({ error: 'Akun auth dibuat tetapi profil gagal disimpan.' });
          return;
        }

        await admin.from('audit_log').insert({
          user_id: actor.id,
          aksi: 'CREATE_USER',
          tabel: 'profiles',
          record_id: createdAuth.user.id,
          created_by: actor.id,
        });

        const userProfile: ManagedUserRecord = {
          id: createdAuth.user.id,
          nama: parsed.data.nama,
          role: parsed.data.role,
          no_hp: normPhone,
          email,
          must_change_password: parsed.data.must_change_password,
          aktif: true,
          linked_children: [],
        };

        res.status(201).json({
          user: userProfile,
          temporarySecret: parsed.data.password?.trim() ? null : generatedSecret,
        });
      } catch {
        res.status(500).json({ error: 'Gagal membuat akun pengguna.' });
      }
    }
  );

  app.patch(
    '/api/pengguna/:id/status',
    requireAuth(['admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = toggleUserStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Status aktif harus berupa boolean.' });
        return;
      }

      const actor = req.userProfile!;
      const targetId = req.params.id;
      if (actor.id === targetId && !parsed.data.aktif) {
        res.status(400).json({ error: 'Anda tidak dapat menonaktifkan akun Anda sendiri.' });
        return;
      }

      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          const user = previewStore.toggleUserStatus(actor.id, targetId, parsed.data.aktif);
          res.json({ user });
        } catch {
          res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { data: updated, error } = await admin
          .from('profiles')
          .update({ aktif: parsed.data.aktif })
          .eq('id', targetId)
          .select('id, nama, role, no_hp, must_change_password, aktif')
          .single();

        if (error || !updated) {
          res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
          return;
        }
        await admin.from('audit_log').insert({
          user_id: actor.id,
          aksi: parsed.data.aktif ? 'ACTIVATE_USER' : 'DEACTIVATE_USER',
          tabel: 'profiles',
          record_id: targetId,
          created_by: actor.id,
        });
        res.json({ user: updated });
      } catch {
        res.status(500).json({ error: 'Gagal memperbarui status pengguna.' });
      }
    }
  );

  app.post(
    '/api/pengguna/:id/reset-password',
    requireAuth(['admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = resetUserPasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Format kata sandi baru tidak valid.',
        });
        return;
      }

      const actor = req.userProfile!;
      const targetId = req.params.id;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        try {
          const result = previewStore.resetUserPassword(
            actor.id,
            targetId,
            parsed.data.newPassword || undefined
          );
          res.json(result);
        } catch {
          res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        }
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const { data: targetProfile } = await admin
          .from('profiles')
          .select('id, nama, role, no_hp, aktif')
          .eq('id', targetId)
          .maybeSingle();

        if (!targetProfile) {
          res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
          return;
        }

        const secret =
          parsed.data.newPassword && parsed.data.newPassword.trim().length >= 6
            ? parsed.data.newPassword.trim()
            : targetProfile.role === 'orang_tua'
              ? String(crypto.randomInt(100000, 999999))
              : crypto.randomBytes(5).toString('hex');

        const { error: authErr } = await admin.auth.admin.updateUserById(targetId, {
          password: secret,
        });
        if (authErr) {
          res.status(500).json({ error: 'Gagal mereset kata sandi di Supabase Auth.' });
          return;
        }

        await admin
          .from('profiles')
          .update({ must_change_password: true })
          .eq('id', targetId);

        await admin.from('audit_log').insert({
          user_id: actor.id,
          aksi: 'RESET_USER_PASSWORD',
          tabel: 'profiles',
          record_id: targetId,
          created_by: actor.id,
        });

        res.json({
          user: {
            ...targetProfile,
            must_change_password: true,
          },
          temporarySecret: secret,
        });
      } catch {
        res.status(500).json({ error: 'Gagal mereset kata sandi pengguna.' });
      }
    }
  );

  app.get(
    '/api/dashboard',
    requireAuth(['admin', 'kader', 'bidan']),
    async (_req: AuthenticatedRequest, res: Response) => {
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json(previewStore.getDashboardData());
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const today = new Date().toISOString().slice(0, 10);

        const [
          { data: activeSession },
          { data: sasaranRows },
          { count: penggunaAktif },
          { count: whoLmsCount },
          { data: pengumumanRows },
          peringatanList,
        ] = await Promise.all([
          admin
            .from('sesi_posyandu')
            .select('id, tanggal, status, keterangan, created_at, updated_at')
            .eq('status', 'dibuka')
            .maybeSingle(),
          admin.from('sasaran').select('id, kategori').eq('status_aktif', true),
          admin
            .from('profiles')
            .select('id', { count: 'exact', head: true })
            .eq('aktif', true),
          admin.from('who_lms').select('id', { count: 'exact', head: true }),
          admin
            .from('pengumuman')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(10),
          syncAndFetchPeringatanSupabase(),
        ]);

        let hadirSesiIni = 0;
        let sudahTimbangSesiIni = 0;
        let sudahKonselingSesiIni = 0;
        let selesaiMeja5SesiIni = 0;

        if (activeSession) {
          const { data: visits } = await admin
            .from('kunjungan')
            .select('id, selesai_meja5, pengukuran ( id ), konseling_meja4 ( id )')
            .eq('sesi_id', activeSession.id);
          hadirSesiIni = visits?.length ?? 0;
          for (const v of visits ?? []) {
            const hasPeng = Array.isArray(v.pengukuran)
              ? v.pengukuran.length > 0
              : Boolean(v.pengukuran);
            const hasKons = Array.isArray(v.konseling_meja4)
              ? v.konseling_meja4.length > 0
              : Boolean(v.konseling_meja4);
            if (hasPeng) sudahTimbangSesiIni += 1;
            if (hasKons) sudahKonselingSesiIni += 1;
            if (v.selesai_meja5) selesaiMeja5SesiIni += 1;
          }
        }

        const sasList = sasaranRows ?? [];
        const totalBalita = sasList.filter((s) => s.kategori === 'balita').length;
        const totalIbu = sasList.filter(
          (s) => s.kategori === 'ibu_hamil' || s.kategori === 'ibu_nifas'
        ).length;
        const totalLansia = sasList.filter((s) => s.kategori === 'lansia').length;

        const recentBaru = peringatanList.filter((p) => p.status === 'baru');
        const imunSet = new Set(
          recentBaru.filter((p) => p.tipe === 'imunisasi_terlewat').map((p) => p.sasaran_id)
        );

        const upcomingPengumuman = ((pengumumanRows ?? []) as PengumumanRecord[])
          .filter((p) => !p.tampil_sampai || p.tampil_sampai >= today)
          .slice(0, 3);

        res.json({
          activeSession: (activeSession as SesiPosyandu | null) ?? null,
          counts: {
            totalSasaranAktif: sasList.length,
            totalBalita,
            totalIbu,
            totalLansia,
            hadirSesiIni,
            sudahTimbangSesiIni,
            sudahKonselingSesiIni,
            selesaiMeja5SesiIni,
            peringatanBaru: recentBaru.length,
            imunisasiTerlewatBalita: imunSet.size,
            penggunaAktif: penggunaAktif ?? 0,
            whoLmsCount: whoLmsCount ?? 0,
          },
          recentPeringatan: recentBaru.slice(0, 6),
          upcomingPengumuman,
        });
      } catch {
        res.status(500).json({ error: 'Gagal memuat ringkasan dashboard.' });
      }
    }
  );

  // ==========================================================================
  // LAPORAN BULANAN SKDN & EXPORT EXCEL (FASE 9)
  // ==========================================================================

  function sanitizeExcelCell(val: unknown): string | number {
    if (typeof val === 'number') return Number.isFinite(val) ? val : '';
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (/^[=+\-@\t\r]/.test(str)) {
      return `'${str}`;
    }
    return str;
  }

  async function buildLaporanSkdnSupabase(bulanRaw?: string): Promise<LaporanSkdnResponse> {
    const admin = createSupabaseAdminClient();
    const bulan = normalizeBulanParam(bulanRaw);

    const [
      { data: bidanRows },
      { data: sasaranRows },
      { data: sesiRows },
      { data: visitRows },
      { data: imunMasterRows },
      { data: imunRiwRows },
      { data: vitRiwRows },
    ] = await Promise.all([
      admin
        .from('profiles')
        .select('nama, role')
        .eq('aktif', true)
        .in('role', ['bidan', 'admin']),
      admin.from('sasaran').select('*, balita_detail (*)'),
      admin.from('sesi_posyandu').select('*').order('tanggal', { ascending: false }),
      admin
        .from('kunjungan')
        .select(
          `
          id, sesi_id, sasaran_id,
          pengukuran (*),
          hasil_gizi (*),
          pemeriksaan_ibu (*),
          konseling_meja4 ( rujukan )
        `
        ),
      admin.from('imunisasi_master').select('*').order('urutan', { ascending: true }),
      admin.from('imunisasi_riwayat').select('*'),
      admin.from('vitamin_riwayat').select('*'),
    ]);

    const bidan =
      (bidanRows ?? []).find((b) => b.role === 'bidan') ?? (bidanRows ?? [])[0];

    const sasaranList: SasaranRecord[] = (sasaranRows ?? []).map((row) => {
      const bd = Array.isArray(row.balita_detail) ? row.balita_detail[0] : row.balita_detail;
      return {
        id: row.id,
        kategori: row.kategori,
        nik: row.nik,
        nama: row.nama,
        jenis_kelamin: row.jenis_kelamin,
        tgl_lahir: row.tgl_lahir,
        alamat: row.alamat ?? '',
        rt: row.rt ?? '',
        rw: row.rw ?? '',
        no_hp: row.no_hp,
        status_aktif: Boolean(row.status_aktif),
        created_at: row.created_at,
        updated_at: row.updated_at,
        balita_detail: bd
          ? {
              id: bd.id,
              sasaran_id: bd.sasaran_id,
              nama_ibu: bd.nama_ibu ?? '',
              nama_ayah: bd.nama_ayah ?? '',
              no_kk: bd.no_kk ?? '',
              anak_ke: bd.anak_ke ?? null,
              bb_lahir_kg: bd.bb_lahir_kg !== null ? Number(bd.bb_lahir_kg) : null,
              pb_lahir_cm: bd.pb_lahir_cm !== null ? Number(bd.pb_lahir_cm) : null,
              punya_kms: Boolean(bd.punya_kms),
            }
          : null,
      } as SasaranRecord;
    });

    const kunjunganList = (visitRows ?? []).map((v) => {
      const pRaw = Array.isArray(v.pengukuran) ? v.pengukuran[0] : v.pengukuran;
      const hgRaw = Array.isArray(v.hasil_gizi) ? v.hasil_gizi[0] : v.hasil_gizi;
      const ibuRaw = Array.isArray(v.pemeriksaan_ibu) ? v.pemeriksaan_ibu[0] : v.pemeriksaan_ibu;
      const konsRaw = Array.isArray(v.konseling_meja4) ? v.konseling_meja4[0] : v.konseling_meja4;

      return {
        id: v.id,
        sesi_id: v.sesi_id,
        sasaran_id: v.sasaran_id,
        pengukuran: pRaw
          ? ({
              ...pRaw,
              bb_kg: pRaw.bb_kg !== null && pRaw.bb_kg !== undefined ? Number(pRaw.bb_kg) : null,
              tb_cm: pRaw.tb_cm !== null && pRaw.tb_cm !== undefined ? Number(pRaw.tb_cm) : null,
            } as PengukuranRecord)
          : null,
        hasilGizi: hgRaw
          ? ({
              ...hgRaw,
              z_bbu: hgRaw.z_bbu !== null && hgRaw.z_bbu !== undefined ? Number(hgRaw.z_bbu) : null,
              z_tbu: hgRaw.z_tbu !== null && hgRaw.z_tbu !== undefined ? Number(hgRaw.z_tbu) : null,
              z_bbtb:
                hgRaw.z_bbtb !== null && hgRaw.z_bbtb !== undefined ? Number(hgRaw.z_bbtb) : null,
            } as HasilGiziRecord)
          : null,
        pemeriksaanIbu: (ibuRaw as PemeriksaanIbuRecord | undefined) ?? null,
        konselingRujukan: Boolean(konsRaw?.rujukan),
      };
    });

    return buildLaporanSkdn({
      bulan,
      bidanNama: bidan?.nama || 'Bidan Desa',
      sasaranList,
      sesiList: (sesiRows ?? []) as SesiPosyandu[],
      kunjunganList,
      imunisasiMaster: (imunMasterRows ?? []) as ImunisasiMasterRecord[],
      imunisasiRiwayat: (imunRiwRows ?? []) as ImunisasiRiwayatRecord[],
      vitaminRiwayat: (vitRiwRows ?? []) as VitaminRiwayatRecord[],
    });
  }

  app.get(
    '/api/laporan',
    requireAuth(['admin', 'kader', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const bulan = normalizeBulanParam(
        typeof req.query.bulan === 'string' ? req.query.bulan : undefined
      );
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json(previewStore.getLaporanSkdn(bulan));
        return;
      }

      try {
        const report = await buildLaporanSkdnSupabase(bulan);
        res.json(report);
      } catch {
        res.status(500).json({ error: 'Gagal menyusun laporan SKDN bulanan.' });
      }
    }
  );

  app.get(
    '/api/laporan/export-excel',
    requireAuth(['admin', 'kader', 'bidan']),
    async (req: AuthenticatedRequest, res: Response) => {
      const bulan = normalizeBulanParam(
        typeof req.query.bulan === 'string' ? req.query.bulan : undefined
      );
      const user = req.userProfile!;
      const env = getSupabaseEnv();

      try {
        let report: LaporanSkdnResponse;
        let settings: PosyanduSettings;

        if (!env.isConfigured) {
          report = previewStore.getLaporanSkdn(bulan);
          settings = previewStore.getSettings();
          previewStore.addAuditLog(user.id, 'EXPORT_LAPORAN_EXCEL', 'laporan', bulan);
        } else {
          const admin = createSupabaseAdminClient();
          const [rep, setRes] = await Promise.all([
            buildLaporanSkdnSupabase(bulan),
            admin.from('posyandu_settings').select('*').limit(1).maybeSingle(),
          ]);
          report = rep;
          settings = (setRes.data as PosyanduSettings) ?? {
            id: 'default',
            nama_posyandu: 'Posyandu',
            alamat: '',
            desa: '',
            kecamatan: '',
            puskesmas_pembina: '',
            logo_url: null,
          };
          await admin.from('audit_log').insert({
            user_id: user.id,
            aksi: 'EXPORT_LAPORAN_EXCEL',
            tabel: 'laporan',
            record_id: bulan,
            created_by: user.id,
          });
        }

        const wb = new ExcelJS.Workbook();
        wb.creator = 'SIPOSYANDU';
        wb.created = new Date();

        // Sheet 1: Ringkasan SKDN
        const wsSummary = wb.addWorksheet('Ringkasan SKDN');
        wsSummary.columns = [
          { width: 36 },
          { width: 22 },
          { width: 32 },
        ];

        wsSummary.addRow([sanitizeExcelCell(`LAPORAN BULANAN SKDN - ${settings.nama_posyandu}`)]);
        wsSummary.getRow(1).font = { bold: true, size: 14 };
        wsSummary.addRow([
          sanitizeExcelCell(
            `Desa ${settings.desa || '-'}, Kec. ${settings.kecamatan || '-'} | ${settings.puskesmas_pembina || '-'}`
          ),
        ]);
        wsSummary.addRow([sanitizeExcelCell(`Periode Laporan: ${report.labelBulan}`)]);
        wsSummary.addRow([]);

        const hdr1 = wsSummary.addRow(['Indikator SKDN & Layanan', 'Nilai', 'Keterangan']);
        hdr1.font = { bold: true };

        const summaryRows: Array<[string, string | number, string]> = [
          ['S (Jumlah Seluruh Balita 0-59 bln)', report.counts.S, 'Sasaran aktif pada akhir bulan'],
          ['K (Balita Memiliki KMS/Buku KIA)', report.counts.K, `${report.counts.persenKS}% dari S`],
          ['D (Balita Datang & Ditimbang)', report.counts.D, `${report.counts.persenDS}% cakupan D/S`],
          ['N (Balita Naik Berat Badan)', report.counts.N, `${report.counts.persenND}% pencapaian N/D`],
          ['Status T (Tidak Naik)', report.counts.statusT, 'Kenaikan BB < KBM'],
          ['Status O (Tidak Timbang Bulan Lalu)', report.counts.statusO, 'Tidak ada pembanding bulan lalu'],
          ['Status B (Baru Pertama Timbang)', report.counts.statusB, 'Kunjungan timbang pertama'],
          ['Balita BGM (BB/U < -3 SD)', report.counts.bgmCount, 'Bawah Garis Merah'],
          ['Balita 2T (2x Berturut Tidak Naik)', report.counts.duaTCount, 'Perlu tindak lanjut segera'],
          ['Balita Indikasi Stunting (TB/U)', report.counts.stuntingCount, 'Pendek / Sangat Pendek'],
          ['Balita Gizi Kurang / Buruk (BB/TB)', report.counts.giziKurangCount, 'Z-score BB/TB < -2 SD'],
          ['Ibu Hamil Hadir', report.counts.ibuHamilHadir, 'Kunjungan ANC'],
          ['Ibu Nifas Hadir', report.counts.ibuNifasHadir, 'Kunjungan PNC'],
          ['Lansia Hadir', report.counts.lansiaHadir, 'Pemeriksaan Lansia'],
          ['Vitamin / Fe / Obat Cacing Diberikan', report.counts.vitaminCount, 'Layanan Meja 5 bulan ini'],
          ['Rujukan Dicatat', report.counts.rujukanCount, 'Meja 4 & Meja 5'],
        ];
        for (const r of summaryRows) {
          wsSummary.addRow(r.map(sanitizeExcelCell));
        }
        wsSummary.addRow([]);
        wsSummary.addRow(['Mengetahui,', '', 'Dicatat oleh,']);
        wsSummary.addRow([
          sanitizeExcelCell(report.bidanNama),
          '',
          sanitizeExcelCell(user.nama),
        ]);

        // Sheet 2: Daftar Balita S & Hasil Penimbangan
        const wsChildren = wb.addWorksheet('Daftar Balita SKDN');
        wsChildren.columns = [
          { width: 26 },
          { width: 10 },
          { width: 12 },
          { width: 12 },
          { width: 22 },
          { width: 10 },
          { width: 12 },
          { width: 12 },
          { width: 12 },
          { width: 12 },
          { width: 22 },
          { width: 20 },
          { width: 20 },
          { width: 14 },
        ];
        const hdr2 = wsChildren.addRow([
          'Nama Balita',
          'JK',
          'Umur (bln)',
          'RT/RW',
          'Nama Ibu',
          'KMS (K)',
          'Ditimbang (D)',
          'BB (kg)',
          'TB (cm)',
          'Status N/T',
          'Status BB/U',
          'Status TB/U',
          'Status BB/TB',
          'Catatan BGM/2T',
        ]);
        hdr2.font = { bold: true };

        for (const row of report.drilldown.S) {
          const flags = [row.flag_bgm ? 'BGM' : '', row.flag_2t ? '2T' : '']
            .filter(Boolean)
            .join(', ');
          wsChildren.addRow(
            [
              row.nama,
              row.jenis_kelamin,
              row.umur_bulan,
              `RT ${row.rt}/RW ${row.rw}`,
              row.nama_ibu ?? '-',
              row.punya_kms ? 'Ya' : 'Tidak',
              row.ditimbang ? 'Ya' : 'Tidak',
              row.bb_kg ?? '-',
              row.tb_cm ?? '-',
              row.status_nt ?? '-',
              row.status_bbu ?? '-',
              row.status_tbu ?? '-',
              row.status_bbtb ?? '-',
              flags || '-',
            ].map(sanitizeExcelCell)
          );
        }

        // Sheet 3: Cakupan Imunisasi
        const wsImun = wb.addWorksheet('Cakupan Imunisasi');
        wsImun.columns = [
          { width: 16 },
          { width: 34 },
          { width: 20 },
          { width: 20 },
        ];
        const hdr3 = wsImun.addRow([
          'Kode',
          'Nama Imunisasi',
          'Diberikan Bulan Ini',
          'Total Kumulatif',
        ]);
        hdr3.font = { bold: true };
        for (const im of report.imunisasiStats) {
          wsImun.addRow(
            [im.kode, im.nama, im.jumlahBulanIni, im.jumlahKumulatif].map(sanitizeExcelCell)
          );
        }

        const buffer = await wb.xlsx.writeBuffer();
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="Laporan_SKDN_${bulan}.xlsx"`
        );
        res.send(Buffer.from(buffer));
      } catch {
        res.status(500).json({ error: 'Gagal mengekspor laporan ke Excel.' });
      }
    }
  );

  // ==========================================================================
  // PORTAL ORANG TUA (FASE 10 — STRICT PARENT_LINKS ISOLATION)
  // ==========================================================================

  app.get(
    '/api/portal/summary',
    requireAuth(['orang_tua']),
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.userProfile!;
      const env = getSupabaseEnv();

      if (!env.isConfigured) {
        res.json(previewStore.getParentPortalSummary(user.id));
        return;
      }

      try {
        const admin = createSupabaseAdminClient();
        const today = new Date().toISOString().slice(0, 10);

        const [
          { data: linkRows, error: linkErr },
          { data: activeSession },
          { data: pengumumanRows },
          { data: artikelRows },
          { data: masterRows },
        ] = await Promise.all([
          admin
            .from('parent_links')
            .select(
              `
              sasaran_id,
              sasaran (
                id, kategori, nik, nama, jenis_kelamin, tgl_lahir, rt, rw, status_aktif,
                balita_detail ( nama_ibu, punya_kms )
              )
            `
            )
            .eq('user_id', user.id),
          admin
            .from('sesi_posyandu')
            .select('id, tanggal, status, keterangan, created_at, updated_at')
            .eq('status', 'dibuka')
            .maybeSingle(),
          admin
            .from('pengumuman')
            .select('*')
            .order('tanggal_kegiatan', { ascending: false, nullsFirst: false })
            .order('created_at', { ascending: false }),
          admin
            .from('artikel')
            .select('*')
            .eq('terbit', true)
            .order('updated_at', { ascending: false }),
          admin.from('imunisasi_master').select('*').order('urutan', { ascending: true }),
        ]);

        if (linkErr) {
          res.status(500).json({ error: 'Gagal memuat data anak tertaut.' });
          return;
        }

        const publishedArticles = (artikelRows ?? []) as ArtikelRecord[];
        const masterList = (masterRows ?? []) as ImunisasiMasterRecord[];
        const masterMap = new Map(masterList.map((m) => [m.id, m]));

        const linkedChildren = (linkRows ?? [])
          .map((l) => (Array.isArray(l.sasaran) ? l.sasaran[0] : l.sasaran))
          .filter((s): s is NonNullable<typeof s> => Boolean(s && s.kategori === 'balita'));

        const childIds = linkedChildren.map((c) => c.id);

        const [visitsRes, imunRes, vitRes] =
          childIds.length > 0
            ? await Promise.all([
                admin
                  .from('kunjungan')
                  .select(
                    `
                    id, sasaran_id, waktu_hadir,
                    sesi_posyandu ( tanggal ),
                    pengukuran (*),
                    hasil_gizi (*),
                    konseling_meja4 (*)
                  `
                  )
                  .in('sasaran_id', childIds),
                admin
                  .from('imunisasi_riwayat')
                  .select('*')
                  .in('sasaran_id', childIds)
                  .order('tanggal_diberikan', { ascending: false }),
                admin
                  .from('vitamin_riwayat')
                  .select('*')
                  .in('sasaran_id', childIds)
                  .order('tanggal', { ascending: false }),
              ])
            : [{ data: [] }, { data: [] }, { data: [] }];

        const children: PortalChildSummary[] = linkedChildren
          .map((c) => {
            const bd = Array.isArray(c.balita_detail) ? c.balita_detail[0] : c.balita_detail;
            const umur = hitungUmurBulan(c.tgl_lahir, today);

            const childVisits = (visitsRes.data ?? [])
              .filter((v) => v.sasaran_id === c.id)
              .map((v) => {
                const sObj = Array.isArray(v.sesi_posyandu)
                  ? v.sesi_posyandu[0]
                  : v.sesi_posyandu;
                return {
                  ...v,
                  tanggal: sObj?.tanggal ?? v.waktu_hadir.slice(0, 10),
                };
              })
              .sort((a, b) => b.tanggal.localeCompare(a.tanggal));

            let latestMeasurement: PortalChildSummary['latestMeasurement'] = null;
            let latestPengObj: PengukuranRecord | null = null;
            let latestHgObj: HasilGiziRecord | null = null;
            for (const cv of childVisits) {
              const pRaw = Array.isArray(cv.pengukuran) ? cv.pengukuran[0] : cv.pengukuran;
              if (pRaw) {
                const hgRaw = Array.isArray(cv.hasil_gizi) ? cv.hasil_gizi[0] : cv.hasil_gizi;
                latestPengObj = {
                  ...pRaw,
                  bb_kg: pRaw.bb_kg !== null ? Number(pRaw.bb_kg) : null,
                  tb_cm: pRaw.tb_cm !== null ? Number(pRaw.tb_cm) : null,
                } as PengukuranRecord;
                latestHgObj = hgRaw
                  ? ({
                      ...hgRaw,
                      z_bbu: hgRaw.z_bbu !== null ? Number(hgRaw.z_bbu) : null,
                      z_tbu: hgRaw.z_tbu !== null ? Number(hgRaw.z_tbu) : null,
                      z_bbtb: hgRaw.z_bbtb !== null ? Number(hgRaw.z_bbtb) : null,
                    } as HasilGiziRecord)
                  : null;
                latestMeasurement = {
                  tanggal: cv.tanggal,
                  bb_kg: latestPengObj.bb_kg,
                  tb_cm: latestPengObj.tb_cm,
                  kenaikan_bb_gram: latestHgObj?.kenaikan_bb_gram ?? null,
                  status_nt: latestHgObj?.status_nt ?? null,
                  z_bbu: latestHgObj?.z_bbu ?? null,
                  z_tbu: latestHgObj?.z_tbu ?? null,
                  z_bbtb: latestHgObj?.z_bbtb ?? null,
                  status_bbu: latestHgObj?.status_bbu ?? null,
                  status_tbu: latestHgObj?.status_tbu ?? null,
                  status_bbtb: latestHgObj?.status_bbtb ?? null,
                  flag_2t: Boolean(latestHgObj?.flag_2t),
                  flag_bgm: Boolean(latestHgObj?.flag_bgm),
                };
                break;
              }
            }

            let latestKonseling: PortalChildSummary['latestKonseling'] = null;
            for (const cv of childVisits) {
              const konsRaw = Array.isArray(cv.konseling_meja4)
                ? cv.konseling_meja4[0]
                : cv.konseling_meja4;
              if (konsRaw) {
                latestKonseling = {
                  tanggal: cv.tanggal,
                  topik: konsRaw.topik,
                  catatan: konsRaw.catatan ?? '',
                  rujukan: Boolean(konsRaw.rujukan),
                  tujuan_rujukan: konsRaw.tujuan_rujukan ?? '',
                };
                break;
              }
            }

            const imRiw = ((imunRes.data ?? []) as ImunisasiRiwayatRecord[]).filter(
              (r) => r.sasaran_id === c.id
            );
            const imEval = evaluasiStatusImunisasi(umur.bulanPenuh, masterList, imRiw);
            const terlewatList = imEval
              .filter((e) => e.status === 'terlewat')
              .map((e) => e.nama);
            const berikutnyaList = imEval
              .filter((e) => e.status === 'direkomendasikan_sekarang')
              .map((e) => e.nama);
            const sudahCount = imEval.filter((e) => e.status === 'sudah_diberikan').length;

            const vitTerbaru = ((vitRes.data ?? []) as VitaminRiwayatRecord[])
              .filter((v) => v.sasaran_id === c.id)
              .slice(0, 4)
              .map((v) => ({ jenis: v.jenis, tanggal: v.tanggal }));

            const { rekomendasiArtikel } = rekomendasikanArtikelUntukKunjungan({
              kategoriSasaran: 'balita',
              umurBulan: umur.bulanPenuh,
              pengukuran: latestPengObj,
              hasilGizi: latestHgObj,
              adaImunisasiTerlewatAtauDue:
                terlewatList.length > 0 || berikutnyaList.length > 0,
              artikelTerbit: publishedArticles,
            });

            return {
              id: c.id,
              nama: c.nama,
              jenis_kelamin: c.jenis_kelamin,
              tgl_lahir: c.tgl_lahir,
              umur_bulan: umur.bulanPenuh,
              rt: c.rt,
              rw: c.rw,
              nama_ibu: bd?.nama_ibu ?? null,
              nik_masked: maskNik(c.nik),
              punya_kms: Boolean(bd?.punya_kms),
              latestMeasurement,
              latestKonseling,
              imunisasiSummary: {
                sudahCount,
                totalMaster: masterList.length,
                terlewatList,
                berikutnyaList,
                riwayatTerbaru: imRiw.slice(0, 5).map((r) => {
                  const m = masterMap.get(r.imunisasi_id);
                  return {
                    kode: m?.kode ?? '-',
                    nama: m?.nama ?? 'Imunisasi',
                    tanggal_diberikan: r.tanggal_diberikan,
                  };
                }),
              },
              vitaminTerbaru: vitTerbaru,
              rekomendasiArtikel,
            };
          })
          .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));

        const payload: PortalSummaryResponse = {
          children,
          activeSession: (activeSession as SesiPosyandu | null) ?? null,
          pengumuman: (pengumumanRows ?? []) as PengumumanRecord[],
          artikel: publishedArticles,
        };
        res.json(payload);
      } catch {
        res.status(500).json({ error: 'Gagal memuat ringkasan portal orang tua.' });
      }
    }
  );

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  return app;
}
