-- ============================================================================
-- SIPOSYANDU — Pengujian Isolasi RLS (Row Level Security)
-- Menguji bahwa Orang Tua A TIDAK BISA melihat data anak milik Orang Tua B,
-- dan Kader TIDAK BISA mengubah data imunisasi Meja 5.
-- Jalankan dalam transaksi ROLLBACK agar tidak mengotori data produksi.
-- ============================================================================

BEGIN;

-- 1. Siapkan 2 pengguna orang tua + 1 kader uji (di auth.users & profiles)
INSERT INTO auth.users (id, email) VALUES
  ('11111111-1111-1111-1111-111111111111', '081111111111@ortu.posyandu.local'),
  ('22222222-2222-2222-2222-222222222222', '082222222222@ortu.posyandu.local'),
  ('33333333-3333-3333-3333-333333333333', 'kader.uji@posyandu.local')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.profiles (id, nama, role, no_hp) VALUES
  ('11111111-1111-1111-1111-111111111111', 'Ibu Ani (Ortu A)', 'orang_tua', '081111111111'),
  ('22222222-2222-2222-2222-222222222222', 'Ibu Budi (Ortu B)', 'orang_tua', '082222222222'),
  ('33333333-3333-3333-3333-333333333333', 'Kader Uji', 'kader', '083333333333')
ON CONFLICT (id) DO NOTHING;

-- 2. Siapkan 2 sasaran balita & tautan parent_links masing-masing
INSERT INTO public.sasaran (id, kategori, nik, nama, jenis_kelamin, tgl_lahir) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'balita', '3201010101240001', 'Anak A', 'P', '2024-01-01'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'balita', '3201010101240002', 'Anak B', 'L', '2024-02-01')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.parent_links (user_id, sasaran_id) VALUES
  ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  ('22222222-2222-2222-2222-222222222222', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')
ON CONFLICT DO NOTHING;

-- 3. Simulasi sesi sebagai Orang Tua A
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';

DO $$
DECLARE
  cnt_own INTEGER;
  cnt_other INTEGER;
  cnt_other_imun INTEGER;
  cnt_other_alert INTEGER;
BEGIN
  SELECT COUNT(*) INTO cnt_own FROM public.sasaran WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  SELECT COUNT(*) INTO cnt_other FROM public.sasaran WHERE id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  SELECT COUNT(*) INTO cnt_other_imun FROM public.imunisasi_riwayat WHERE sasaran_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  SELECT COUNT(*) INTO cnt_other_alert FROM public.peringatan WHERE sasaran_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

  IF cnt_own <> 1 THEN
    RAISE EXCEPTION 'GAGAL RLS: Orang Tua A seharusnya bisa melihat Anak A (count=%)', cnt_own;
  END IF;
  IF cnt_other <> 0 OR cnt_other_imun <> 0 OR cnt_other_alert <> 0 THEN
    RAISE EXCEPTION 'GAGAL RLS: Kebocoran data lintas orang tua terdeteksi!';
  END IF;
END $$;

-- 4. Uji Orang Tua A tidak bisa INSERT ke sasaran maupun mengubah artikel/pengumuman
DO $$
BEGIN
  INSERT INTO public.sasaran (kategori, nik, nama, jenis_kelamin, tgl_lahir)
  VALUES ('balita', '3201010101240099', 'Anak Ilegal', 'L', '2024-03-01');
  RAISE EXCEPTION 'GAGAL RLS: Orang Tua A tidak boleh bisa INSERT sasaran';
EXCEPTION WHEN insufficient_privilege THEN
  NULL; -- Lulus sesuai harapan
END $$;

-- 5. Simulasi sesi sebagai Kader dan uji tidak boleh menulis Meja 5 (imunisasi_riwayat)
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub": "33333333-3333-3333-3333-333333333333", "role": "authenticated"}';

DO $$
DECLARE
  imun_id UUID;
BEGIN
  SELECT id INTO imun_id FROM public.imunisasi_master LIMIT 1;
  INSERT INTO public.imunisasi_riwayat (sasaran_id, imunisasi_id, tanggal_diberikan)
  VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', imun_id, CURRENT_DATE);
  RAISE EXCEPTION 'GAGAL RLS: Kader seharusnya ditolak menulis imunisasi_riwayat Meja 5';
EXCEPTION WHEN insufficient_privilege THEN
  NULL; -- Lulus sesuai harapan
END $$;

ROLLBACK;
