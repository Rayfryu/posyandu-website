-- ============================================================================
-- SIPOSYANDU — Migration 001: Skema Database, RLS, Fungsi Helper & Seed Awal
-- Single-Posyandu Schema (tanpa tenant_id)
-- Jalankan file ini di SQL Editor Supabase Anda.
-- ============================================================================

-- Ekstensi UUID
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. TIPE ENUM
-- ============================================================================
DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM ('admin', 'kader', 'bidan', 'orang_tua');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.kategori_sasaran AS ENUM ('balita', 'ibu_hamil', 'ibu_nifas', 'lansia');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.jenis_kelamin AS ENUM ('L', 'P');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.status_sesi AS ENUM ('dibuka', 'ditutup');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.cara_ukur AS ENUM ('berbaring', 'berdiri');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.indikator_lms AS ENUM ('bbu', 'tbu', 'bbtb');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.acuan_lms AS ENUM ('umur_bulan', 'tinggi_cm');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.status_nt_kode AS ENUM ('N', 'T', 'O', 'B');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.jenis_vitamin AS ENUM ('vit_a_biru', 'vit_a_merah', 'obat_cacing', 'tablet_fe', 'vit_a_nifas');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.jenis_pemeriksaan_ibu AS ENUM ('anc', 'nifas');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.tipe_peringatan AS ENUM (
    'dua_kali_tidak_naik',
    'tidak_hadir',
    'imunisasi_terlewat',
    'stunting',
    'gizi_kurang',
    'bgm'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.status_peringatan AS ENUM ('baru', 'ditangani');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.jenis_pengumuman AS ENUM ('kegiatan', 'pmt', 'info');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.kategori_artikel AS ENUM ('gizi', 'mpasi', 'asi', 'imunisasi', 'lainnya');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================================================================
-- 2. TRIGGER FUNCTION UNTUK updated_at
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 3. TABEL UTAMA
-- ============================================================================

-- Pengaturan Posyandu (hanya 1 baris untuk satu posyandu)
CREATE TABLE IF NOT EXISTS public.posyandu_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  singleton_guard BOOLEAN NOT NULL DEFAULT TRUE UNIQUE CHECK (singleton_guard = TRUE),
  nama_posyandu TEXT NOT NULL DEFAULT 'Posyandu Melati 01',
  alamat TEXT NOT NULL DEFAULT '',
  desa TEXT NOT NULL DEFAULT '',
  kecamatan TEXT NOT NULL DEFAULT '',
  puskesmas_pembina TEXT NOT NULL DEFAULT '',
  logo_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Profil pengguna (terhubung ke auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nama TEXT NOT NULL,
  role public.user_role NOT NULL DEFAULT 'orang_tua',
  no_hp TEXT,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  aktif BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Sasaran (balita, ibu hamil, ibu nifas, lansia)
CREATE TABLE IF NOT EXISTS public.sasaran (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kategori public.kategori_sasaran NOT NULL,
  nik VARCHAR(16) NOT NULL UNIQUE CHECK (nik ~ '^[0-9]{16}$'),
  nama TEXT NOT NULL,
  jenis_kelamin public.jenis_kelamin NOT NULL,
  tgl_lahir DATE NOT NULL,
  alamat TEXT NOT NULL DEFAULT '',
  rt VARCHAR(5) NOT NULL DEFAULT '',
  rw VARCHAR(5) NOT NULL DEFAULT '',
  no_hp TEXT,
  status_aktif BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Detail Balita
CREATE TABLE IF NOT EXISTS public.balita_detail (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sasaran_id UUID NOT NULL UNIQUE REFERENCES public.sasaran(id) ON DELETE CASCADE,
  nama_ibu TEXT NOT NULL,
  nama_ayah TEXT NOT NULL DEFAULT '',
  no_kk VARCHAR(16) CHECK (no_kk IS NULL OR no_kk = '' OR no_kk ~ '^[0-9]{16}$'),
  anak_ke INTEGER CHECK (anak_ke IS NULL OR anak_ke >= 1),
  bb_lahir_kg NUMERIC(4,2) CHECK (bb_lahir_kg IS NULL OR (bb_lahir_kg >= 0.5 AND bb_lahir_kg <= 7.0)),
  pb_lahir_cm NUMERIC(4,1) CHECK (pb_lahir_cm IS NULL OR (pb_lahir_cm >= 30 AND pb_lahir_cm <= 65)),
  punya_kms BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Detail Ibu Hamil / Nifas
CREATE TABLE IF NOT EXISTS public.ibu_detail (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sasaran_id UUID NOT NULL UNIQUE REFERENCES public.sasaran(id) ON DELETE CASCADE,
  hpht DATE,
  hpl DATE,
  gravida INTEGER CHECK (gravida IS NULL OR gravida >= 1),
  para INTEGER CHECK (para IS NULL OR para >= 0),
  tgl_persalinan DATE,
  golongan_darah VARCHAR(5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Tautan Orang Tua -> Anak (1 orang tua bisa punya banyak anak)
CREATE TABLE IF NOT EXISTS public.parent_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sasaran_id UUID NOT NULL REFERENCES public.sasaran(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE (user_id, sasaran_id)
);

-- Sesi Hari Posyandu (maksimal 1 sesi berstatus 'dibuka' pada satu waktu)
CREATE TABLE IF NOT EXISTS public.sesi_posyandu (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tanggal DATE NOT NULL UNIQUE,
  status public.status_sesi NOT NULL DEFAULT 'dibuka',
  keterangan TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sesi_satu_dibuka
  ON public.sesi_posyandu (status)
  WHERE status = 'dibuka';

-- Kunjungan (Meja 1 - Pendaftaran)
CREATE TABLE IF NOT EXISTS public.kunjungan (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sesi_id UUID NOT NULL REFERENCES public.sesi_posyandu(id) ON DELETE CASCADE,
  sasaran_id UUID NOT NULL REFERENCES public.sasaran(id) ON DELETE CASCADE,
  waktu_hadir TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  selesai_meja5 BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE (sesi_id, sasaran_id)
);

-- Pengukuran (Meja 2 - Penimbangan & Pengukuran)
CREATE TABLE IF NOT EXISTS public.pengukuran (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kunjungan_id UUID NOT NULL UNIQUE REFERENCES public.kunjungan(id) ON DELETE CASCADE,
  bb_kg NUMERIC(5,2) CHECK (bb_kg IS NULL OR (bb_kg >= 0.5 AND bb_kg <= 200)),
  tb_cm NUMERIC(5,1) CHECK (tb_cm IS NULL OR (tb_cm >= 30 AND tb_cm <= 220)),
  cara_ukur public.cara_ukur,
  lingkar_kepala_cm NUMERIC(4,1) CHECK (lingkar_kepala_cm IS NULL OR (lingkar_kepala_cm >= 20 AND lingkar_kepala_cm <= 65)),
  lila_cm NUMERIC(4,1) CHECK (lila_cm IS NULL OR (lila_cm >= 8 AND lila_cm <= 60)),
  tekanan_darah_sistol INTEGER CHECK (tekanan_darah_sistol IS NULL OR (tekanan_darah_sistol >= 50 AND tekanan_darah_sistol <= 280)),
  tekanan_darah_diastol INTEGER CHECK (tekanan_darah_diastol IS NULL OR (tekanan_darah_diastol >= 30 AND tekanan_darah_diastol <= 180)),
  gula_darah INTEGER CHECK (gula_darah IS NULL OR (gula_darah >= 20 AND gula_darah <= 800)),
  tfu_cm NUMERIC(4,1) CHECK (tfu_cm IS NULL OR (tfu_cm >= 5 AND tfu_cm <= 50)),
  djj INTEGER CHECK (djj IS NULL OR (djj >= 60 AND djj <= 220)),
  catatan TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Hasil Gizi Snapshot (Meja 3 - Pencatatan / KMS)
CREATE TABLE IF NOT EXISTS public.hasil_gizi (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kunjungan_id UUID NOT NULL UNIQUE REFERENCES public.kunjungan(id) ON DELETE CASCADE,
  umur_bulan INTEGER NOT NULL CHECK (umur_bulan >= 0),
  z_bbu NUMERIC(5,2),
  z_tbu NUMERIC(5,2),
  z_bbtb NUMERIC(5,2),
  status_bbu TEXT,
  status_tbu TEXT,
  status_bbtb TEXT,
  kenaikan_bb_gram INTEGER,
  status_nt public.status_nt_kode,
  flag_2t BOOLEAN NOT NULL DEFAULT FALSE,
  flag_bgm BOOLEAN NOT NULL DEFAULT FALSE,
  dihitung_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Tabel Referensi WHO LMS (editable oleh admin)
-- VERIFIKASI dengan bidan/Permenkes sebelum dipakai nyata
CREATE TABLE IF NOT EXISTS public.who_lms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  indikator public.indikator_lms NOT NULL,
  jenis_kelamin public.jenis_kelamin NOT NULL,
  acuan public.acuan_lms NOT NULL,
  nilai_acuan NUMERIC(6,2) NOT NULL,
  "L" NUMERIC(10,6) NOT NULL,
  "M" NUMERIC(10,6) NOT NULL,
  "S" NUMERIC(10,6) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE (indikator, jenis_kelamin, acuan, nilai_acuan)
);

-- Tabel Referensi Kenaikan Berat Badan Minimal (KBM)
-- VERIFIKASI dengan bidan/Permenkes sebelum dipakai nyata
CREATE TABLE IF NOT EXISTS public.kbm_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  umur_bulan INTEGER NOT NULL UNIQUE CHECK (umur_bulan >= 0 AND umur_bulan <= 60),
  kbm_gram INTEGER NOT NULL CHECK (kbm_gram >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Master Jadwal Imunisasi
-- VERIFIKASI dengan bidan/Permenkes sebelum dipakai nyata
CREATE TABLE IF NOT EXISTS public.imunisasi_master (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode TEXT NOT NULL UNIQUE,
  nama TEXT NOT NULL,
  umur_min_bulan INTEGER NOT NULL CHECK (umur_min_bulan >= 0),
  umur_maks_bulan INTEGER NOT NULL CHECK (umur_maks_bulan >= umur_min_bulan),
  urutan INTEGER NOT NULL DEFAULT 1,
  keterangan TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Riwayat Imunisasi (Meja 5 - Bidan/Admin)
CREATE TABLE IF NOT EXISTS public.imunisasi_riwayat (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sasaran_id UUID NOT NULL REFERENCES public.sasaran(id) ON DELETE CASCADE,
  imunisasi_id UUID NOT NULL REFERENCES public.imunisasi_master(id) ON DELETE RESTRICT,
  tanggal_diberikan DATE NOT NULL,
  kunjungan_id UUID REFERENCES public.kunjungan(id) ON DELETE SET NULL,
  diberikan_oleh UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  batch_no TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Riwayat Vitamin & Obat Cacing (Meja 5 - Bidan/Admin)
CREATE TABLE IF NOT EXISTS public.vitamin_riwayat (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sasaran_id UUID NOT NULL REFERENCES public.sasaran(id) ON DELETE CASCADE,
  jenis public.jenis_vitamin NOT NULL,
  tanggal DATE NOT NULL,
  kunjungan_id UUID REFERENCES public.kunjungan(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Konseling Meja 4
CREATE TABLE IF NOT EXISTS public.konseling_meja4 (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kunjungan_id UUID NOT NULL REFERENCES public.kunjungan(id) ON DELETE CASCADE,
  topik TEXT NOT NULL,
  catatan TEXT DEFAULT '',
  rujukan BOOLEAN NOT NULL DEFAULT FALSE,
  tujuan_rujukan TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Pemeriksaan Ibu (Meja 5 - Bidan/Admin)
CREATE TABLE IF NOT EXISTS public.pemeriksaan_ibu (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kunjungan_id UUID NOT NULL REFERENCES public.kunjungan(id) ON DELETE CASCADE,
  jenis public.jenis_pemeriksaan_ibu NOT NULL,
  data_hasil JSONB NOT NULL DEFAULT '{}'::jsonb,
  tablet_fe_diberikan INTEGER NOT NULL DEFAULT 0,
  rujukan BOOLEAN NOT NULL DEFAULT FALSE,
  tujuan_rujukan TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Peringatan Kesehatan Otomatis
CREATE TABLE IF NOT EXISTS public.peringatan (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sasaran_id UUID NOT NULL REFERENCES public.sasaran(id) ON DELETE CASCADE,
  tipe public.tipe_peringatan NOT NULL,
  pesan TEXT NOT NULL,
  status public.status_peringatan NOT NULL DEFAULT 'baru',
  dibuat_oleh_sistem BOOLEAN NOT NULL DEFAULT TRUE,
  ditangani_oleh UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  catatan_penanganan TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Pengumuman & Jadwal Posyandu
CREATE TABLE IF NOT EXISTS public.pengumuman (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  judul TEXT NOT NULL,
  isi TEXT NOT NULL,
  jenis public.jenis_pengumuman NOT NULL DEFAULT 'info',
  tanggal_kegiatan DATE,
  tampil_sampai DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Artikel Penyuluhan (Markdown)
CREATE TABLE IF NOT EXISTS public.artikel (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  judul TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  kategori public.kategori_artikel NOT NULL DEFAULT 'lainnya',
  isi TEXT NOT NULL,
  gambar_url TEXT,
  terbit BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Audit Log Perubahan Data Medis
CREATE TABLE IF NOT EXISTS public.audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  aksi TEXT NOT NULL,
  tabel TEXT NOT NULL,
  record_id UUID,
  waktu TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- ============================================================================
-- 4. INDEX PENCARIAN & FOREIGN KEY
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_sasaran_nama ON public.sasaran (nama);
CREATE INDEX IF NOT EXISTS idx_sasaran_nik ON public.sasaran (nik);
CREATE INDEX IF NOT EXISTS idx_sasaran_kategori_aktif ON public.sasaran (kategori, status_aktif);
CREATE INDEX IF NOT EXISTS idx_parent_links_user ON public.parent_links (user_id);
CREATE INDEX IF NOT EXISTS idx_parent_links_sasaran ON public.parent_links (sasaran_id);
CREATE INDEX IF NOT EXISTS idx_kunjungan_sesi ON public.kunjungan (sesi_id);
CREATE INDEX IF NOT EXISTS idx_kunjungan_sasaran ON public.kunjungan (sasaran_id);
CREATE INDEX IF NOT EXISTS idx_imunisasi_riwayat_sasaran ON public.imunisasi_riwayat (sasaran_id);
CREATE INDEX IF NOT EXISTS idx_vitamin_riwayat_sasaran ON public.vitamin_riwayat (sasaran_id);
CREATE INDEX IF NOT EXISTS idx_peringatan_sasaran_status ON public.peringatan (sasaran_id, status);
CREATE INDEX IF NOT EXISTS idx_audit_log_waktu ON public.audit_log (waktu DESC);

-- ============================================================================
-- 5. TRIGGER updated_at UNTUK SEMUA TABEL
-- ============================================================================
DO $$
DECLARE
  t TEXT;
BEGIN
  FOR t IN SELECT unnest(ARRAY[
    'posyandu_settings', 'profiles', 'sasaran', 'balita_detail', 'ibu_detail',
    'parent_links', 'sesi_posyandu', 'kunjungan', 'pengukuran', 'hasil_gizi',
    'who_lms', 'kbm_rules', 'imunisasi_master', 'imunisasi_riwayat',
    'vitamin_riwayat', 'konseling_meja4', 'pemeriksaan_ibu', 'peringatan',
    'pengumuman', 'artikel', 'audit_log'
  ])
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      t, t
    );
  END LOOP;
END $$;

-- ============================================================================
-- 6. FUNGSI HELPER RLS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.auth_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid() AND aktif = TRUE LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.auth_role() IN ('admin', 'kader', 'bidan'), FALSE);
$$;

CREATE OR REPLACE FUNCTION public.is_parent_of(target_sasaran_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.parent_links pl
    JOIN public.profiles p ON p.id = pl.user_id
    WHERE pl.user_id = auth.uid()
      AND p.aktif = TRUE
      AND pl.sasaran_id = target_sasaran_id
  );
$$;

-- ============================================================================
-- 7. AKTIFKAN ROW LEVEL SECURITY (RLS) DI SEMUA TABEL
-- ============================================================================
ALTER TABLE public.posyandu_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sasaran ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.balita_detail ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ibu_detail ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parent_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sesi_posyandu ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kunjungan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pengukuran ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hasil_gizi ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.who_lms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kbm_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.imunisasi_master ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.imunisasi_riwayat ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vitamin_riwayat ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.konseling_meja4 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pemeriksaan_ibu ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.peringatan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pengumuman ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artikel ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

-- posyandu_settings: semua yang login bisa baca; hanya admin bisa ubah
CREATE POLICY "settings_select_authenticated" ON public.posyandu_settings
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "settings_admin_all" ON public.posyandu_settings
  FOR ALL TO authenticated USING (public.auth_role() = 'admin') WITH CHECK (public.auth_role() = 'admin');

-- profiles: staf bisa lihat semua profil; user biasa hanya profil sendiri; hanya admin bisa tulis/kelola
CREATE POLICY "profiles_select_own_or_staff" ON public.profiles
  FOR SELECT TO authenticated USING (id = auth.uid() OR public.is_staff());
CREATE POLICY "profiles_admin_all" ON public.profiles
  FOR ALL TO authenticated USING (public.auth_role() = 'admin') WITH CHECK (public.auth_role() = 'admin');

-- sasaran: staf akses penuh; orang_tua hanya SELECT anak/dirinya via parent_links
CREATE POLICY "sasaran_staff_all" ON public.sasaran
  FOR ALL TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
CREATE POLICY "sasaran_parent_select" ON public.sasaran
  FOR SELECT TO authenticated USING (public.auth_role() = 'orang_tua' AND public.is_parent_of(id));

-- balita_detail: staf akses penuh; orang_tua hanya SELECT via parent_links
CREATE POLICY "balita_staff_all" ON public.balita_detail
  FOR ALL TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
CREATE POLICY "balita_parent_select" ON public.balita_detail
  FOR SELECT TO authenticated USING (public.auth_role() = 'orang_tua' AND public.is_parent_of(sasaran_id));

-- ibu_detail: staf akses penuh; orang_tua hanya SELECT via parent_links
CREATE POLICY "ibu_staff_all" ON public.ibu_detail
  FOR ALL TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
CREATE POLICY "ibu_parent_select" ON public.ibu_detail
  FOR SELECT TO authenticated USING (public.auth_role() = 'orang_tua' AND public.is_parent_of(sasaran_id));

-- parent_links: staf bisa kelola; orang_tua hanya baca tautan miliknya
CREATE POLICY "parent_links_staff_all" ON public.parent_links
  FOR ALL TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
CREATE POLICY "parent_links_own_select" ON public.parent_links
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- sesi_posyandu: semua authenticated bisa baca; staf bisa kelola
CREATE POLICY "sesi_select_authenticated" ON public.sesi_posyandu
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "sesi_staff_write" ON public.sesi_posyandu
  FOR ALL TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());

-- kunjungan: staf akses penuh; orang_tua hanya SELECT kunjungan anak terkait
CREATE POLICY "kunjungan_staff_all" ON public.kunjungan
  FOR ALL TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
CREATE POLICY "kunjungan_parent_select" ON public.kunjungan
  FOR SELECT TO authenticated USING (public.auth_role() = 'orang_tua' AND public.is_parent_of(sasaran_id));

-- pengukuran: staf akses penuh; orang_tua hanya SELECT via kunjungan -> sasaran_id
CREATE POLICY "pengukuran_staff_all" ON public.pengukuran
  FOR ALL TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
CREATE POLICY "pengukuran_parent_select" ON public.pengukuran
  FOR SELECT TO authenticated USING (
    public.auth_role() = 'orang_tua' AND EXISTS (
      SELECT 1 FROM public.kunjungan k WHERE k.id = kunjungan_id AND public.is_parent_of(k.sasaran_id)
    )
  );

-- hasil_gizi: staf akses penuh; orang_tua hanya SELECT via kunjungan -> sasaran_id
CREATE POLICY "hasil_gizi_staff_all" ON public.hasil_gizi
  FOR ALL TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
CREATE POLICY "hasil_gizi_parent_select" ON public.hasil_gizi
  FOR SELECT TO authenticated USING (
    public.auth_role() = 'orang_tua' AND EXISTS (
      SELECT 1 FROM public.kunjungan k WHERE k.id = kunjungan_id AND public.is_parent_of(k.sasaran_id)
    )
  );

-- Tabel referensi: SELECT untuk semua authenticated, tulis HANYA admin
CREATE POLICY "who_lms_select_all" ON public.who_lms
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "who_lms_admin_write" ON public.who_lms
  FOR ALL TO authenticated USING (public.auth_role() = 'admin') WITH CHECK (public.auth_role() = 'admin');

CREATE POLICY "kbm_rules_select_all" ON public.kbm_rules
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "kbm_rules_admin_write" ON public.kbm_rules
  FOR ALL TO authenticated USING (public.auth_role() = 'admin') WITH CHECK (public.auth_role() = 'admin');

CREATE POLICY "imunisasi_master_select_all" ON public.imunisasi_master
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "imunisasi_master_admin_write" ON public.imunisasi_master
  FOR ALL TO authenticated USING (public.auth_role() = 'admin') WITH CHECK (public.auth_role() = 'admin');

-- Meja 5 (imunisasi_riwayat, vitamin_riwayat, pemeriksaan_ibu):
-- Kader HANYA BOLEH MELIHAT; Bidan dan Admin bisa tulis; Orang tua hanya SELECT anak sendiri.
CREATE POLICY "imunisasi_riwayat_staff_select" ON public.imunisasi_riwayat
  FOR SELECT TO authenticated USING (public.is_staff());
CREATE POLICY "imunisasi_riwayat_bidan_admin_write" ON public.imunisasi_riwayat
  FOR ALL TO authenticated
  USING (public.auth_role() IN ('admin', 'bidan'))
  WITH CHECK (public.auth_role() IN ('admin', 'bidan'));
CREATE POLICY "imunisasi_riwayat_parent_select" ON public.imunisasi_riwayat
  FOR SELECT TO authenticated USING (public.auth_role() = 'orang_tua' AND public.is_parent_of(sasaran_id));

CREATE POLICY "vitamin_riwayat_staff_select" ON public.vitamin_riwayat
  FOR SELECT TO authenticated USING (public.is_staff());
CREATE POLICY "vitamin_riwayat_bidan_admin_write" ON public.vitamin_riwayat
  FOR ALL TO authenticated
  USING (public.auth_role() IN ('admin', 'bidan'))
  WITH CHECK (public.auth_role() IN ('admin', 'bidan'));
CREATE POLICY "vitamin_riwayat_parent_select" ON public.vitamin_riwayat
  FOR SELECT TO authenticated USING (public.auth_role() = 'orang_tua' AND public.is_parent_of(sasaran_id));

CREATE POLICY "pemeriksaan_ibu_staff_select" ON public.pemeriksaan_ibu
  FOR SELECT TO authenticated USING (public.is_staff());
CREATE POLICY "pemeriksaan_ibu_bidan_admin_write" ON public.pemeriksaan_ibu
  FOR ALL TO authenticated
  USING (public.auth_role() IN ('admin', 'bidan'))
  WITH CHECK (public.auth_role() IN ('admin', 'bidan'));
CREATE POLICY "pemeriksaan_ibu_parent_select" ON public.pemeriksaan_ibu
  FOR SELECT TO authenticated USING (
    public.auth_role() = 'orang_tua' AND EXISTS (
      SELECT 1 FROM public.kunjungan k WHERE k.id = kunjungan_id AND public.is_parent_of(k.sasaran_id)
    )
  );

-- konseling_meja4: staf akses penuh; orang_tua SELECT via kunjungan -> sasaran_id
CREATE POLICY "konseling_staff_all" ON public.konseling_meja4
  FOR ALL TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
CREATE POLICY "konseling_parent_select" ON public.konseling_meja4
  FOR SELECT TO authenticated USING (
    public.auth_role() = 'orang_tua' AND EXISTS (
      SELECT 1 FROM public.kunjungan k WHERE k.id = kunjungan_id AND public.is_parent_of(k.sasaran_id)
    )
  );

-- peringatan: staf akses penuh; orang_tua SELECT peringatan milik anaknya saja
CREATE POLICY "peringatan_staff_all" ON public.peringatan
  FOR ALL TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
CREATE POLICY "peringatan_parent_select" ON public.peringatan
  FOR SELECT TO authenticated USING (public.auth_role() = 'orang_tua' AND public.is_parent_of(sasaran_id));

-- pengumuman: semua authenticated bisa baca; staf bisa kelola
CREATE POLICY "pengumuman_select_all" ON public.pengumuman
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "pengumuman_staff_write" ON public.pengumuman
  FOR ALL TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());

-- artikel: terbit=true bisa dibaca semua; staf bisa baca draft; admin & bidan bisa CRUD
CREATE POLICY "artikel_select_published_or_staff" ON public.artikel
  FOR SELECT TO authenticated USING (terbit = TRUE OR public.is_staff());
CREATE POLICY "artikel_bidan_admin_write" ON public.artikel
  FOR ALL TO authenticated
  USING (public.auth_role() IN ('admin', 'bidan'))
  WITH CHECK (public.auth_role() IN ('admin', 'bidan'));

-- audit_log: staf bisa INSERT (melalui server/aksi), hanya admin & bidan bisa SELECT
CREATE POLICY "audit_log_admin_bidan_select" ON public.audit_log
  FOR SELECT TO authenticated USING (public.auth_role() IN ('admin', 'bidan'));
CREATE POLICY "audit_log_staff_insert" ON public.audit_log
  FOR INSERT TO authenticated WITH CHECK (public.is_staff());

-- ============================================================================
-- 8. SEED DATA AWAL
-- ============================================================================

-- 8a. Pengaturan Posyandu default
INSERT INTO public.posyandu_settings (
  singleton_guard, nama_posyandu, alamat, desa, kecamatan, puskesmas_pembina
) VALUES (
  TRUE,
  'Posyandu Melati 01',
  'Jl. Balai Desa No. 12, RT 02 / RW 01',
  'Sukamaju',
  'Cibeunying',
  'Puskesmas Sukamaju'
) ON CONFLICT (singleton_guard) DO NOTHING;

-- 8b. Aturan Kenaikan Berat Badan Minimal (KBM) dalam gram
-- VERIFIKASI dengan bidan/Permenkes sebelum dipakai nyata (Sumber acuan: Buku KIA / Kemenkes RI)
INSERT INTO public.kbm_rules (umur_bulan, kbm_gram) VALUES
  (0, 0),
  (1, 800),
  (2, 900),
  (3, 800),
  (4, 600),
  (5, 500),
  (6, 400),
  (7, 300),
  (8, 300),
  (9, 300),
  (10, 300),
  (11, 300)
ON CONFLICT (umur_bulan) DO NOTHING;

INSERT INTO public.kbm_rules (umur_bulan, kbm_gram)
SELECT gs, 200
FROM generate_series(12, 60) AS gs
ON CONFLICT (umur_bulan) DO NOTHING;

-- 8c. Master Jadwal Imunisasi Dasar & Lanjutan Program Kemenkes RI
-- VERIFIKASI dengan bidan/Permenkes sebelum dipakai nyata
INSERT INTO public.imunisasi_master (kode, nama, umur_min_bulan, umur_maks_bulan, urutan, keterangan) VALUES
  ('HB0', 'Hepatitis B (HB-0)', 0, 0, 1, 'Diberikan pada bayi baru lahir usia < 24 jam s.d. 7 hari'),
  ('BCG', 'BCG', 0, 1, 2, 'Mencegah tuberkulosis berat pada bayi'),
  ('OPV1', 'Polio Tetes 1 (OPV-1)', 1, 2, 3, 'Polio oral dosis ke-1'),
  ('DPT1', 'DPT-HB-Hib 1', 2, 3, 4, 'Difteri, Pertusis, Tetanus, Hepatitis B, Hib dosis 1'),
  ('OPV2', 'Polio Tetes 2 (OPV-2)', 2, 3, 5, 'Polio oral dosis ke-2'),
  ('PCV1', 'PCV 1', 2, 3, 6, 'Pneumokokus konjugat dosis 1'),
  ('RV1', 'Rotavirus 1', 2, 3, 7, 'Mencegah diare rotavirus dosis 1'),
  ('DPT2', 'DPT-HB-Hib 2', 3, 4, 8, 'DPT-HB-Hib dosis 2'),
  ('OPV3', 'Polio Tetes 3 (OPV-3)', 3, 4, 9, 'Polio oral dosis ke-3'),
  ('PCV2', 'PCV 2', 3, 4, 10, 'Pneumokokus konjugat dosis 2'),
  ('RV2', 'Rotavirus 2', 3, 4, 11, 'Rotavirus dosis 2'),
  ('DPT3', 'DPT-HB-Hib 3', 4, 6, 12, 'DPT-HB-Hib dosis 3'),
  ('OPV4', 'Polio Tetes 4 (OPV-4)', 4, 6, 13, 'Polio oral dosis ke-4'),
  ('IPV1', 'Polio Suntik 1 (IPV-1)', 4, 6, 14, 'Inactivated Polio Vaccine dosis 1'),
  ('RV3', 'Rotavirus 3', 4, 6, 15, 'Rotavirus dosis 3'),
  ('MR1', 'Campak-Rubela (MR-1)', 9, 11, 16, 'Campak & Rubela dosis 1'),
  ('IPV2', 'Polio Suntik 2 (IPV-2)', 9, 11, 17, 'IPV dosis 2'),
  ('PCV3', 'PCV 3', 12, 15, 18, 'Pneumokokus dosis lanjutan'),
  ('DPT4', 'DPT-HB-Hib Lanjutan', 18, 24, 19, 'Booster DPT-HB-Hib usia baduta'),
  ('MR2', 'Campak-Rubela Lanjutan (MR-2)', 18, 24, 20, 'Booster Campak-Rubela usia baduta')
ON CONFLICT (kode) DO NOTHING;

-- Catatan WHO LMS:
-- Tabel public.who_lms sengaja tidak diisi angka karangan.
-- Impor dataset resmi WHO Child Growth Standards (wfa, lhfa/hfa, wfh/wfl) melalui menu Admin atau script seed resmi.
-- VERIFIKASI dengan bidan/Permenkes sebelum dipakai nyata.
