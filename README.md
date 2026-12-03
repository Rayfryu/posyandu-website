# SIPOSYANDU — Sistem Informasi Posyandu Digital

Aplikasi web mobile-first pengganti buku register dan KMS kertas untuk **satu Posyandu**, mendukung alur pelayanan 5 Meja Posyandu, perhitungan z-score WHO, laporan SKDN, dan portal baca-saja untuk orang tua.

## Catatan Arsitektur & Asumsi
1. **Runtime AI Studio (Vite + React + Express)**: Project berjalan di server terpadu `server.ts` (Express + Vite middleware di port 3000) agar Route Handler server-side (`/api/*`) dan `SUPABASE_SERVICE_ROLE_KEY` tetap terisolasi aman di sisi server tanpa terekspos ke browser.
2. **Mode Ganda (Supabase & Mode Pratinjau Lokal)**:
   - Jika `VITE_SUPABASE_URL` (atau `NEXT_PUBLIC_SUPABASE_URL`), `VITE_SUPABASE_ANON_KEY`, dan `SUPABASE_SERVICE_ROLE_KEY` dikonfigurasi, seluruh autentikasi dan data berjalan ke **Supabase Auth & Postgres RLS**.
   - Jika variabel Supabase belum diisi saat pratinjau awal, server otomatis menggunakan **Mode Pratinjau Lokal** dengan halaman aktivasi admin pertama (tanpa kata sandi hardcoded) dan hashing kata sandi `scrypt` di server.
3. **Referensi Medis**: Nilai KBM dan jadwal imunisasi awal pada `001_init.sql` wajib **diverifikasi bersama bidan desa / Permenkes terbaru** sebelum dipakai pada layanan nyata. Data tabel WHO LMS (`who_lms`) tidak dikarang dari ingatan dan disiapkan untuk diimpor dari dataset resmi *WHO Child Growth Standards*.
4. **Pendekatan BGM**: Titik Bawah Garis Merah (BGM) menggunakan pendekatan `z-score BB/U < -3 SD` (Permenkes No. 2 Tahun 2020 tentang Standar Antropometri Anak).

## Cara Setup Supabase (Produksi)
1. Buat project baru di [Supabase](https://supabase.com).
2. Buka **SQL Editor**, salin dan jalankan seluruh isi file `/supabase/migrations/001_init.sql` untuk membuat tabel, fungsi helper RLS (`auth_role()`, `is_staff()`, `is_parent_of()`), policy keamanan, dan seed awal `kbm_rules` & `imunisasi_master`.
3. (Opsional) Uji isolasi RLS dengan menjalankan `/supabase/tests/rls_test.sql` di SQL Editor (menggunakan `BEGIN ... ROLLBACK`).
4. Buat user Admin pertama di **Authentication -> Users**, lalu masukkan barisnya ke tabel `public.profiles` dengan `role = 'admin'`, **atau** jalankan seeder CLI sekali pakai setelah `.env` terisi:
   ```bash
   SEED_STAFF_PASSWORD="PasswordKuatAnda123!" npm run seed:users
   ```
   *(Membuat/memperbarui akun `admin@posyandu.local`, `kader@posyandu.local`, dan `bidan@posyandu.local` ke Supabase Auth & `public.profiles` tanpa menyimpan password di kode).*
5. Isi environment variables berikut (lihat `.env.example`):
   - `VITE_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` *(khusus server, jangan pernah diberi prefix `VITE_` atau `NEXT_PUBLIC_`)*
   - `SESSION_SECRET` *(khusus server)*

## Menjalankan Lokal
```bash
npm install
npm run dev      # Menjalankan Express + Vite di http://localhost:3000
npm test         # Menjalankan unit test Vitest
npm run lint     # Pengecekan TypeScript strict
npm run build    # Build produksi
```

## Deploy ke Vercel
Project sudah dilengkapi `vercel.json` dan Serverless Function entrypoint `/api/index.ts`:
1. Pastikan Environment Variables berikut diisi di **Vercel Project Settings -> Environment Variables**:
   - `VITE_SUPABASE_URL` (atau `NEXT_PUBLIC_SUPABASE_URL`)
   - `VITE_SUPABASE_ANON_KEY` (atau `NEXT_PUBLIC_SUPABASE_ANON_KEY`)
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `SESSION_SECRET` (string acak minimal 32 karakter)
2. Mode Pratinjau Lokal (`PreviewMemoryStore`) bersifat in-memory dan tidak persisten di serverless Vercel, sehingga konfigurasi Supabase wajib diisi untuk hosting produksi.


## Status Pembangunan Bertahap
- [x] **Fase 1**: Setup project, tema pink mobile-first, layout staf & orang tua, autentikasi peran (Supabase + Pratinjau), perlindungan rute, pengaturan Posyandu, migration SQL + RLS + SQL test RLS.
- [x] **Fase 2**: Data Sasaran (CRUD, pencarian, filter RT/RW, nonaktif sasaran, import Excel dengan preview error) + pembuatan akun orang tua (PIN 6 digit sekali tampil).
- [x] **Fase 3**: Sesi Posyandu + Meja 1 (pendaftaran/kehadiran).
- [x] **Fase 4**: Fungsi kesehatan di `/lib/health` (+ unit test) & Meja 2 (penimbangan).
- [x] **Fase 5**: Meja 3 KMS digital (grafik Recharts & status gizi).
- [x] **Fase 6**: Meja 5 imunisasi, vitamin, pemeriksaan ibu/lansia.
- [x] **Fase 7**: Meja 4 konseling + artikel, pengumuman, jadwal.
- [x] **Fase 8**: Peringatan otomatis + manajemen pengguna + dashboard semua role.
- [x] **Fase 9**: Laporan SKDN + export Excel/PDF + cetak kartu anak & KMS.
- [x] **Fase 10**: Portal orang tua lengkap, uji RLS lanjutan, polishing UI.
