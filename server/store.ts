import crypto from 'node:crypto';
import type {
  ArtikelRecord,
  BalitaDetail,
  HasilGiziRecord,
  IbuDetail,
  ImunisasiBalitaSummary,
  ImunisasiMasterRecord,
  ImunisasiOverviewResponse,
  ImunisasiRiwayatRecord,
  KategoriSasaran,
  KbmRuleRow,
  KmsDetailResponse,
  KmsMeasurementPoint,
  KonselingMeja4Record,
  KunjunganProgres,
  LaporanSkdnResponse,
  ManagedUserRecord,
  Meja2QueueItem,
  Meja4QueueItem,
  Meja5QueueItem,
  ParentAccountResult,
  ParentLinkSummary,
  PemeriksaanIbuRecord,
  PengukuranRecord,
  PengumumanRecord,
  PeringatanRecord,
  PortalChildSummary,
  PortalSummaryResponse,
  PosyanduSettings,
  ReferensiStatusResponse,
  SasaranRecord,
  SesiPosyandu,
  StaffDashboardResponse,
  StatusPeringatan,
  UserProfile,
  UserRole,
  VitaminRiwayatRecord,
  WhoLmsBreakdown,
} from '../src/lib/types';
import type {
  CatatImunisasiInput,
  CatatPemeriksaanIbuInput,
  CatatVitaminInput,
  ImunisasiMasterInput,
} from '../src/lib/validators/meja5';
import {
  buatSlugArtikel,
  rekomendasikanArtikelUntukKunjungan,
  type ArtikelInput,
  type KonselingInput,
  type PengumumanInput,
} from '../src/lib/validators/fase7';
import type { AdminCreateUserInput } from '../src/lib/validators/fase8';
import { hashPasswordScrypt, verifyPasswordScrypt } from './auth';
import {
  buildParentSyntheticEmail,
  maskNik,
  normalizePhoneNumber,
} from '../src/lib/validators/auth';
import type {
  CreateParentAccountInput,
  SasaranImportItem,
  SasaranInput,
} from '../src/lib/validators/sasaran';
import type { PengukuranInput } from '../src/lib/validators/pengukuran';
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
  sesuaikanTinggiUntukLms,
  type WhoLmsRow,
} from '../src/lib/health';

export interface PreviewUserRecord extends UserProfile {
  passwordHash: string;
}

export interface AuditLogEntry {
  id: string;
  user_id: string | null;
  aksi: string;
  tabel: string;
  record_id: string | null;
  waktu: string;
}

interface InternalSasaranRow {
  id: string;
  kategori: KategoriSasaran;
  nik: string;
  nama: string;
  jenis_kelamin: 'L' | 'P';
  tgl_lahir: string;
  alamat: string;
  rt: string;
  rw: string;
  no_hp: string | null;
  status_aktif: boolean;
  created_at: string;
  updated_at: string;
}

export class PreviewMemoryStore {
  private users: Map<string, PreviewUserRecord> = new Map();
  private sasaran: Map<string, InternalSasaranRow> = new Map();
  private balitaDetails: Map<string, BalitaDetail> = new Map();
  private ibuDetails: Map<string, IbuDetail> = new Map();
  private parentLinks: Array<{ user_id: string; sasaran_id: string }> = [];
  private sesiPosyandu: Map<string, SesiPosyandu> = new Map();
  private kunjungan: Map<
    string,
    {
      id: string;
      sesi_id: string;
      sasaran_id: string;
      waktu_hadir: string;
      selesai_meja5: boolean;
      sudah_ditimbang: boolean;
      sudah_dicatat_kms: boolean;
      sudah_konseling: boolean;
    }
  > = new Map();
  private pengukuran: Map<string, PengukuranRecord> = new Map(); // key = kunjungan_id
  private hasilGizi: Map<string, HasilGiziRecord> = new Map(); // key = kunjungan_id
  private whoLms: WhoLmsRow[] = [];
  // VERIFIKASI dengan bidan/Permenkes sebelum dipakai nyata
  private kbmRules: Map<number, number> = new Map();
  // VERIFIKASI dengan bidan/Permenkes sebelum dipakai nyata
  private imunisasiMaster: Map<string, ImunisasiMasterRecord> = new Map();
  private imunisasiRiwayat: Map<string, ImunisasiRiwayatRecord> = new Map();
  private vitaminRiwayat: Map<string, VitaminRiwayatRecord> = new Map();
  private pemeriksaanIbu: Map<string, PemeriksaanIbuRecord> = new Map(); // key = kunjungan_id
  private konselingMeja4: Map<string, KonselingMeja4Record> = new Map(); // key = kunjungan_id
  private artikel: Map<string, ArtikelRecord> = new Map();
  private pengumuman: Map<string, PengumumanRecord> = new Map();
  private peringatan: Map<string, PeringatanRecord> = new Map();

  private settings: PosyanduSettings = {
    id: '00000000-0000-0000-0000-000000000001',
    nama_posyandu: 'Posyandu Melati 01',
    alamat: 'Jl. Balai Desa No. 12, RT 02 / RW 01',
    desa: 'Sukamaju',
    kecamatan: 'Cibeunying',
    puskesmas_pembina: 'Puskesmas Sukamaju',
    logo_url: null,
    updated_at: new Date().toISOString(),
  };
  private auditLogs: AuditLogEntry[] = [];

  constructor() {
    this.seedInitialSasaran();
    this.seedInitialKbmRules();
    this.seedInitialImunisasiMaster();
    this.seedInitialArtikelDanPengumuman();
  }

  private seedInitialArtikelDanPengumuman() {
    const now = new Date().toISOString();
    const articles: Array<Omit<ArtikelRecord, 'id' | 'created_at' | 'updated_at'>> = [
      {
        judul: 'ASI Eksklusif 0–6 Bulan: Bekal Terbaik Daya Tahan Bayi',
        slug: 'asi-eksklusif-0-6-bulan',
        kategori: 'asi',
        isi: `# Mengapa ASI Eksklusif Penting?\n\nBayi usia 0 sampai 6 bulan hanya memerlukan **ASI saja** tanpa air putih, madu, teh, atau makanan tambahan lainnya.\n\n## Manfaat Utama\n- Melindungi bayi dari diare dan infeksi saluran napas.\n- Mendukung kecukupan kenaikan berat badan setiap bulan.\n- Memperkuat ikatan kasih sayang ibu dan bayi.\n\n> Susui bayi sesuai kemauannya (*on demand*), minimal 8–12 kali dalam 24 jam.`,
        gambar_url: null,
        terbit: true,
      },
      {
        judul: 'MPASI Kaya Protein Hewani untuk Cegah Stunting',
        slug: 'mpasi-kaya-protein-hewani',
        kategori: 'mpasi',
        isi: `# Prinsip MPASI Mulai Usia 6 Bulan\n\nMemasuki usia 6 bulan, ASI saja tidak lagi mencukupi kebutuhan energi dan zat besi bayi. Berikan **MPASI lengkap** sejak hari pertama.\n\n## Komponen Menu Harian\n1. **Makanan pokok**: nasi, kentang, atau ubi yang dilumatkan sesuai usia.\n2. **Protein hewani wajib setiap makan**: telur, ikan kembung/lele, daging ayam, atau hati ayam.\n3. **Lemak tambahan**: minyak goreng bersih, santan, atau mentega untuk menambah kalori.\n4. **Sayur dan buah** dalam porsi pengenalan.\n\n> Pastikan tekstur bertahap: lumat halus (6–8 bln), cincang kasar (9–11 bln), dan makanan keluarga (12+ bln).`,
        gambar_url: null,
        terbit: true,
      },
      {
        judul: 'Cara Mengejar Berat Badan Anak Jika Status T atau 2T',
        slug: 'mengejar-berat-badan-anak-t-2t',
        kategori: 'gizi',
        isi: `# Apa Arti Status T di KMS?\n\nStatus **T (Tidak Naik)** berarti kenaikan berat badan anak bulan ini belum mencapai Kenaikan Berat Badan Minimal (KBM) sesuai usianya. Jika terjadi 2 kali berturut-turut (**2T**), anak perlu pendampingan gizi segera.\n\n## Langkah Praktis di Rumah\n- Tambahkan porsi **protein hewani** dan sumber lemak sehat di setiap piring makan.\n- Berikan makanan selingan padat gizi 2 kali sehari (misal puding telur, perkedel tahu-daging, pisang santan).\n- Pastikan anak tidak sedang demam, batuk, atau cacingan — segera periksa ke **Bidan** jika nafsu makan turun terus.`,
        gambar_url: null,
        terbit: true,
      },
      {
        judul: 'Mengapa Imunisasi Dasar & Lanjutan Tidak Boleh Terlewat?',
        slug: 'imunisasi-dasar-lanjutan-lengkap',
        kategori: 'imunisasi',
        isi: `# Perlindungan Dini Penyakit Berbahaya\n\nImunisasi melatih daya tahan tubuh anak mengenali kuman penyebab TBC berat, difteri, pertusis, polio, campak, dan radang paru.\n\n## Jika Ada Jadwal Terlewat\n- **Jangan khawatir dan jangan diulang dari awal.**\n- Bawa buku KIA saat hari Posyandu agar Bidan dapat memberikan **imunisasi kejar** sesuai usia anak saat ini.`,
        gambar_url: null,
        terbit: true,
      },
      {
        judul: 'Nutrisi Ibu Hamil, Tablet Fe, dan Pencegahan KEK',
        slug: 'nutrisi-ibu-hamil-tablet-fe-kek',
        kategori: 'lainnya',
        isi: `# Menjaga Kesehatan Ibu & Janin\n\nIbu hamil membutuhkan tambahan energi, protein, dan zat besi untuk pertumbuhan janin serta mencegah anemia dan Kekurangan Energi Kronis (KEK, LiLA < 23,5 cm).\n\n## Anjuran Penting\n- Minum **1 tablet Tambah Darah (Fe)** setiap hari minimal 90 tablet selama kehamilan (lebih baik diminum malam hari dengan air putih atau jeruk, hindari teh/kopi).\n- Periksa rutin tekanan darah, berat badan, dan gerak janin di Posyandu atau Puskesmas.`,
        gambar_url: null,
        terbit: true,
      },
    ];

    articles.forEach((a, idx) => {
      const id = `30000000-0000-0000-0000-${String(idx + 1).padStart(12, '0')}`;
      this.artikel.set(id, { id, ...a, created_at: now, updated_at: now });
    });

    const futureDate = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    const announcements: Array<Omit<PengumumanRecord, 'id' | 'created_at' | 'updated_at'>> = [
      {
        judul: 'Jadwal Posyandu Rutin & Bulan Vitamin A',
        isi: 'Diharapkan seluruh orang tua balita, ibu hamil, dan lansia hadir mulai pukul 08.00 WIB dengan membawa Buku KIA / Kartu Anak.',
        jenis: 'kegiatan',
        tanggal_kegiatan: futureDate,
        tampil_sampai: futureDate,
      },
      {
        judul: 'Menu PMT Lokal Bulan Ini: Telur Rebus & Bubur Kacang Hijau',
        isi: 'Setiap balita yang hadir dan selesai ditimbang akan mendapatkan PMT tinggi protein hewani dan nabati.',
        jenis: 'pmt',
        tanggal_kegiatan: futureDate,
        tampil_sampai: futureDate,
      },
    ];

    announcements.forEach((p, idx) => {
      const id = `40000000-0000-0000-0000-${String(idx + 1).padStart(12, '0')}`;
      this.pengumuman.set(id, { id, ...p, created_at: now, updated_at: now });
    });
  }

  private seedInitialImunisasiMaster() {
    // VERIFIKASI dengan bidan/Permenkes sebelum dipakai nyata
    const items: Array<Omit<ImunisasiMasterRecord, 'id'>> = [
      { kode: 'HB0', nama: 'Hepatitis B (HB-0)', umur_min_bulan: 0, umur_maks_bulan: 0, urutan: 1, keterangan: 'Diberikan pada bayi baru lahir usia < 24 jam s.d. 7 hari' },
      { kode: 'BCG', nama: 'BCG', umur_min_bulan: 0, umur_maks_bulan: 1, urutan: 2, keterangan: 'Mencegah tuberkulosis berat pada bayi' },
      { kode: 'OPV1', nama: 'Polio Tetes 1 (OPV-1)', umur_min_bulan: 1, umur_maks_bulan: 2, urutan: 3, keterangan: 'Polio oral dosis ke-1' },
      { kode: 'DPT1', nama: 'DPT-HB-Hib 1', umur_min_bulan: 2, umur_maks_bulan: 3, urutan: 4, keterangan: 'Difteri, Pertusis, Tetanus, Hepatitis B, Hib dosis 1' },
      { kode: 'OPV2', nama: 'Polio Tetes 2 (OPV-2)', umur_min_bulan: 2, umur_maks_bulan: 3, urutan: 5, keterangan: 'Polio oral dosis ke-2' },
      { kode: 'PCV1', nama: 'PCV 1', umur_min_bulan: 2, umur_maks_bulan: 3, urutan: 6, keterangan: 'Pneumokokus konjugat dosis 1' },
      { kode: 'RV1', nama: 'Rotavirus 1', umur_min_bulan: 2, umur_maks_bulan: 3, urutan: 7, keterangan: 'Mencegah diare rotavirus dosis 1' },
      { kode: 'DPT2', nama: 'DPT-HB-Hib 2', umur_min_bulan: 3, umur_maks_bulan: 4, urutan: 8, keterangan: 'DPT-HB-Hib dosis 2' },
      { kode: 'OPV3', nama: 'Polio Tetes 3 (OPV-3)', umur_min_bulan: 3, umur_maks_bulan: 4, urutan: 9, keterangan: 'Polio oral dosis ke-3' },
      { kode: 'PCV2', nama: 'PCV 2', umur_min_bulan: 3, umur_maks_bulan: 4, urutan: 10, keterangan: 'Pneumokokus konjugat dosis 2' },
      { kode: 'RV2', nama: 'Rotavirus 2', umur_min_bulan: 3, umur_maks_bulan: 4, urutan: 11, keterangan: 'Rotavirus dosis 2' },
      { kode: 'DPT3', nama: 'DPT-HB-Hib 3', umur_min_bulan: 4, umur_maks_bulan: 6, urutan: 12, keterangan: 'DPT-HB-Hib dosis 3' },
      { kode: 'OPV4', nama: 'Polio Tetes 4 (OPV-4)', umur_min_bulan: 4, umur_maks_bulan: 6, urutan: 13, keterangan: 'Polio oral dosis ke-4' },
      { kode: 'IPV1', nama: 'Polio Suntik 1 (IPV-1)', umur_min_bulan: 4, umur_maks_bulan: 6, urutan: 14, keterangan: 'Inactivated Polio Vaccine dosis 1' },
      { kode: 'RV3', nama: 'Rotavirus 3', umur_min_bulan: 4, umur_maks_bulan: 6, urutan: 15, keterangan: 'Rotavirus dosis 3' },
      { kode: 'MR1', nama: 'Campak-Rubela (MR-1)', umur_min_bulan: 9, umur_maks_bulan: 11, urutan: 16, keterangan: 'Campak & Rubela dosis 1' },
      { kode: 'IPV2', nama: 'Polio Suntik 2 (IPV-2)', umur_min_bulan: 9, umur_maks_bulan: 11, urutan: 17, keterangan: 'IPV dosis 2' },
      { kode: 'PCV3', nama: 'PCV 3', umur_min_bulan: 12, umur_maks_bulan: 15, urutan: 18, keterangan: 'Pneumokokus dosis lanjutan' },
      { kode: 'DPT4', nama: 'DPT-HB-Hib Lanjutan', umur_min_bulan: 18, umur_maks_bulan: 24, urutan: 19, keterangan: 'Booster DPT-HB-Hib usia baduta' },
      { kode: 'MR2', nama: 'Campak-Rubela Lanjutan (MR-2)', umur_min_bulan: 18, umur_maks_bulan: 24, urutan: 20, keterangan: 'Booster Campak-Rubela usia baduta' },
    ];
    items.forEach((item, idx) => {
      const id = `20000000-0000-0000-0000-${String(idx + 1).padStart(12, '0')}`;
      this.imunisasiMaster.set(id, { id, ...item });
    });
  }

  private seedInitialKbmRules() {
    // VERIFIKASI dengan bidan/Permenkes sebelum dipakai nyata (Sumber acuan: Buku KIA / Kemenkes RI)
    const initial: Array<[number, number]> = [
      [0, 0],
      [1, 800],
      [2, 900],
      [3, 800],
      [4, 600],
      [5, 500],
      [6, 400],
      [7, 300],
      [8, 300],
      [9, 300],
      [10, 300],
      [11, 300],
    ];
    for (const [m, g] of initial) {
      this.kbmRules.set(m, g);
    }
    for (let m = 12; m <= 60; m++) {
      this.kbmRules.set(m, 200);
    }
  }

  private seedInitialSasaran() {
    const now = new Date().toISOString();
    const sampleBalita: Array<{
      row: InternalSasaranRow;
      detail: Omit<BalitaDetail, 'sasaran_id'>;
    }> = [
      {
        row: {
          id: '10000000-0000-0000-0000-000000000001',
          kategori: 'balita',
          nik: '3201015204240001',
          nama: 'Alya Putri Rahmawati',
          jenis_kelamin: 'P',
          tgl_lahir: '2024-04-12',
          alamat: 'Jl. Melati No. 4',
          rt: '01',
          rw: '01',
          no_hp: '081234567890',
          status_aktif: true,
          created_at: now,
          updated_at: now,
        },
        detail: {
          nama_ibu: 'Ibu Rahmawati',
          nama_ayah: 'Bapak Hendra',
          no_kk: '3201010101180001',
          anak_ke: 1,
          bb_lahir_kg: 3.1,
          pb_lahir_cm: 49.0,
          punya_kms: true,
        },
      },
      {
        row: {
          id: '10000000-0000-0000-0000-000000000002',
          kategori: 'balita',
          nik: '3201011508230002',
          nama: 'Bima Pratama',
          jenis_kelamin: 'L',
          tgl_lahir: '2023-08-15',
          alamat: 'Jl. Kenanga No. 11',
          rt: '02',
          rw: '01',
          no_hp: '081355667788',
          status_aktif: true,
          created_at: now,
          updated_at: now,
        },
        detail: {
          nama_ibu: 'Ibu Nurhayati',
          nama_ayah: 'Bapak Wahyu',
          no_kk: '3201010101190004',
          anak_ke: 2,
          bb_lahir_kg: 3.3,
          pb_lahir_cm: 50.0,
          punya_kms: true,
        },
      },
      {
        row: {
          id: '10000000-0000-0000-0000-000000000003',
          kategori: 'balita',
          nik: '3201012201250003',
          nama: 'Nadia Azzahra',
          jenis_kelamin: 'P',
          tgl_lahir: '2025-01-22',
          alamat: 'Kp. Sukamaju No. 8',
          rt: '03',
          rw: '01',
          no_hp: '085211223344',
          status_aktif: true,
          created_at: now,
          updated_at: now,
        },
        detail: {
          nama_ibu: 'Ibu Lilis Suryani',
          nama_ayah: 'Bapak Dede',
          no_kk: '3201010101200007',
          anak_ke: 1,
          bb_lahir_kg: 2.9,
          pb_lahir_cm: 48.0,
          punya_kms: true,
        },
      },
    ];

    for (const item of sampleBalita) {
      this.sasaran.set(item.row.id, item.row);
      this.balitaDetails.set(item.row.id, {
        sasaran_id: item.row.id,
        ...item.detail,
      });
    }

    const ibuHamilId = '10000000-0000-0000-0000-000000000004';
    this.sasaran.set(ibuHamilId, {
      id: ibuHamilId,
      kategori: 'ibu_hamil',
      nik: '3201014506960004',
      nama: 'Ny. Kartika Sari',
      jenis_kelamin: 'P',
      tgl_lahir: '1996-06-05',
      alamat: 'Jl. Melati No. 19',
      rt: '02',
      rw: '01',
      no_hp: '081399887700',
      status_aktif: true,
      created_at: now,
      updated_at: now,
    });
    this.ibuDetails.set(ibuHamilId, {
      sasaran_id: ibuHamilId,
      hpht: '2026-04-10',
      hpl: '2027-01-17',
      gravida: 2,
      para: 1,
      tgl_persalinan: null,
      golongan_darah: 'O',
    });

    const lansiaId = '10000000-0000-0000-0000-000000000005';
    this.sasaran.set(lansiaId, {
      id: lansiaId,
      kategori: 'lansia',
      nik: '3201010305580005',
      nama: 'Bp. Sutisna',
      jenis_kelamin: 'L',
      tgl_lahir: '1958-05-03',
      alamat: 'Jl. Balai Desa No. 3',
      rt: '01',
      rw: '01',
      no_hp: null,
      status_aktif: true,
      created_at: now,
      updated_at: now,
    });
  }

  hasAnyAdmin(): boolean {
    for (const u of this.users.values()) {
      if (u.role === 'admin') return true;
    }
    return false;
  }

  bootstrapInitialAdmin(params: {
    nama: string;
    email: string;
    password: string;
    includeDemoRoles: boolean;
    parentSamplePin?: string;
  }): { admin: UserProfile; sampleCreated: boolean } {
    if (this.hasAnyAdmin()) {
      throw new Error('ADMIN_ALREADY_EXISTS');
    }

    const adminId = crypto.randomUUID();
    const adminRecord: PreviewUserRecord = {
      id: adminId,
      nama: params.nama,
      email: params.email.toLowerCase(),
      no_hp: '081200000001',
      role: 'admin',
      must_change_password: false,
      aktif: true,
      passwordHash: hashPasswordScrypt(params.password),
    };
    this.users.set(adminId, adminRecord);

    let sampleCreated = false;
    if (params.includeDemoRoles) {
      const kaderId = crypto.randomUUID();
      this.users.set(kaderId, {
        id: kaderId,
        nama: 'Ibu Siti Aminah',
        email: 'kader@posyandu.local',
        no_hp: '081200000002',
        role: 'kader',
        must_change_password: false,
        aktif: true,
        passwordHash: hashPasswordScrypt(params.password),
      });

      const bidanId = crypto.randomUUID();
      this.users.set(bidanId, {
        id: bidanId,
        nama: 'Bidan Ratna Dewi, A.Md.Keb',
        email: 'bidan@posyandu.local',
        no_hp: '081200000003',
        role: 'bidan',
        must_change_password: false,
        aktif: true,
        passwordHash: hashPasswordScrypt(params.password),
      });

      const parentId = crypto.randomUUID();
      const parentPhone = '081234567890';
      const parentPassword = params.parentSamplePin || params.password;
      this.users.set(parentId, {
        id: parentId,
        nama: 'Ibu Rahmawati (Orang Tua)',
        email: buildParentSyntheticEmail(parentPhone),
        no_hp: parentPhone,
        role: 'orang_tua',
        must_change_password: true,
        aktif: true,
        passwordHash: hashPasswordScrypt(parentPassword),
      });

      // Tautkan balita contoh Alya ke akun orang tua contoh
      this.parentLinks.push({
        user_id: parentId,
        sasaran_id: '10000000-0000-0000-0000-000000000001',
      });

      sampleCreated = true;
    }

    this.addAuditLog(adminId, 'BOOTSTRAP_ADMIN', 'profiles', adminId);
    return { admin: this.toPublicProfile(adminRecord), sampleCreated };
  }

  authenticateByEmail(email: string, password: string): UserProfile | null {
    const normalized = email.trim().toLowerCase();
    for (const user of this.users.values()) {
      if (user.email?.toLowerCase() === normalized && user.aktif) {
        if (verifyPasswordScrypt(password, user.passwordHash)) {
          return this.toPublicProfile(user);
        }
        return null;
      }
    }
    return null;
  }

  authenticateParentByPhone(noHp: string, password: string): UserProfile | null {
    const normalizedPhone = normalizePhoneNumber(noHp);
    const syntheticEmail = buildParentSyntheticEmail(normalizedPhone);
    for (const user of this.users.values()) {
      if (
        user.role === 'orang_tua' &&
        user.aktif &&
        (user.no_hp === normalizedPhone || user.email?.toLowerCase() === syntheticEmail)
      ) {
        if (verifyPasswordScrypt(password, user.passwordHash)) {
          return this.toPublicProfile(user);
        }
        return null;
      }
    }
    return null;
  }

  getUserById(id: string): UserProfile | null {
    const user = this.users.get(id);
    if (!user || !user.aktif) return null;
    return this.toPublicProfile(user);
  }

  ensureDemoUser(role: UserRole): UserProfile {
    const definitions: Record<
      UserRole,
      { id: string; nama: string; email: string; no_hp: string }
    > = {
      admin: {
        id: 'demo-admin-0001',
        nama: 'Admin Demo Posyandu',
        email: 'admin@posyandu.local',
        no_hp: '081200000001',
      },
      bidan: {
        id: 'demo-bidan-0002',
        nama: 'Bidan Ratna Dewi, A.Md.Keb',
        email: 'bidan@posyandu.local',
        no_hp: '081200000003',
      },
      kader: {
        id: 'demo-kader-0003',
        nama: 'Ibu Siti Aminah',
        email: 'kader@posyandu.local',
        no_hp: '081200000002',
      },
      orang_tua: {
        id: 'demo-ortu-0004',
        nama: 'Ibu Rahmawati (Orang Tua)',
        email: buildParentSyntheticEmail('081234567890'),
        no_hp: '081234567890',
      },
    };

    const def = definitions[role];
    const existing = this.users.get(def.id);
    if (existing) {
      return this.toPublicProfile(existing);
    }

    const record: PreviewUserRecord = {
      id: def.id,
      nama: def.nama,
      email: def.email,
      no_hp: def.no_hp,
      role,
      must_change_password: false,
      aktif: true,
      passwordHash: hashPasswordScrypt(crypto.randomBytes(24).toString('hex')),
    };
    this.users.set(def.id, record);

    if (
      role === 'orang_tua' &&
      !this.parentLinks.some(
        (l) => l.user_id === def.id && l.sasaran_id === '10000000-0000-0000-0000-000000000001'
      )
    ) {
      this.parentLinks.push({
        user_id: def.id,
        sasaran_id: '10000000-0000-0000-0000-000000000001',
      });
    }

    return this.toPublicProfile(record);
  }

  ensureDemoUserById(id: string): UserProfile | null {
    if (id === 'demo-admin-0001') return this.ensureDemoUser('admin');
    if (id === 'demo-bidan-0002') return this.ensureDemoUser('bidan');
    if (id === 'demo-kader-0003') return this.ensureDemoUser('kader');
    if (id === 'demo-ortu-0004') return this.ensureDemoUser('orang_tua');
    return null;
  }

  changePassword(userId: string, currentPassword: string, newPassword: string): UserProfile {
    const user = this.users.get(userId);
    if (!user || !user.aktif) {
      throw new Error('USER_NOT_FOUND');
    }
    if (!verifyPasswordScrypt(currentPassword, user.passwordHash)) {
      throw new Error('INVALID_CURRENT_PASSWORD');
    }
    user.passwordHash = hashPasswordScrypt(newPassword);
    user.must_change_password = false;
    this.addAuditLog(userId, 'CHANGE_PASSWORD', 'profiles', userId);
    return this.toPublicProfile(user);
  }

  getSettings(): PosyanduSettings {
    return { ...this.settings };
  }

  updateSettings(
    userId: string,
    role: UserRole,
    input: Omit<PosyanduSettings, 'id' | 'logo_url' | 'updated_at'>
  ): PosyanduSettings {
    if (role !== 'admin') {
      throw new Error('FORBIDDEN');
    }
    this.settings = {
      ...this.settings,
      ...input,
      updated_at: new Date().toISOString(),
    };
    this.addAuditLog(userId, 'UPDATE_SETTINGS', 'posyandu_settings', this.settings.id);
    return { ...this.settings };
  }

  // ==========================================================================
  // SASARAN & AKUN ORANG TUA (FASE 2)
  // ==========================================================================

  private hydrateSasaran(row: InternalSasaranRow): SasaranRecord {
    const balita_detail = this.balitaDetails.get(row.id) ?? null;
    const ibu_detail = this.ibuDetails.get(row.id) ?? null;
    const link = this.parentLinks.find((pl) => pl.sasaran_id === row.id);
    let parent_account: ParentLinkSummary | null = null;
    if (link) {
      const parentUser = this.users.get(link.user_id);
      if (parentUser) {
        parent_account = {
          user_id: parentUser.id,
          nama: parentUser.nama,
          no_hp: parentUser.no_hp || '',
          must_change_password: parentUser.must_change_password,
          aktif: parentUser.aktif,
        };
      }
    }
    return {
      ...row,
      balita_detail,
      ibu_detail,
      parent_account,
    };
  }

  listSasaran(filters?: {
    q?: string;
    kategori?: string;
    rt?: string;
    rw?: string;
    status?: string;
  }) {
    const allRows = Array.from(this.sasaran.values());
    const rtSet = new Set<string>();
    const rwSet = new Set<string>();
    const counts = {
      total_aktif: 0,
      balita: 0,
      ibu_hamil: 0,
      ibu_nifas: 0,
      lansia: 0,
    };

    for (const r of allRows) {
      if (r.rt) rtSet.add(r.rt);
      if (r.rw) rwSet.add(r.rw);
      if (r.status_aktif) {
        counts.total_aktif += 1;
        counts[r.kategori] += 1;
      }
    }

    const q = (filters?.q || '').trim().toLowerCase();
    const filtered = allRows
      .filter((r) => {
        if (filters?.status === 'aktif' && !r.status_aktif) return false;
        if (filters?.status === 'nonaktif' && r.status_aktif) return false;
        if (filters?.kategori && filters.kategori !== 'semua' && r.kategori !== filters.kategori) {
          return false;
        }
        if (filters?.rt && filters.rt !== 'semua' && r.rt !== filters.rt) return false;
        if (filters?.rw && filters.rw !== 'semua' && r.rw !== filters.rw) return false;
        if (q) {
          const matchNama = r.nama.toLowerCase().includes(q);
          const matchNik = r.nik.includes(q);
          const balita = this.balitaDetails.get(r.id);
          const matchIbu = balita ? balita.nama_ibu.toLowerCase().includes(q) : false;
          if (!matchNama && !matchNik && !matchIbu) return false;
        }
        return true;
      })
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
      .map((r) => this.hydrateSasaran(r));

    return {
      items: filtered,
      rtOptions: Array.from(rtSet).sort(),
      rwOptions: Array.from(rwSet).sort(),
      counts,
    };
  }

  createSasaran(
    userId: string,
    input: SasaranInput
  ): { item: SasaranRecord; parentAccount: ParentAccountResult | null } {
    for (const existing of this.sasaran.values()) {
      if (existing.nik === input.nik) {
        throw new Error('DUPLICATE_NIK');
      }
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const normalizedPhone = input.no_hp ? normalizePhoneNumber(input.no_hp) : null;

    const row: InternalSasaranRow = {
      id,
      kategori: input.kategori,
      nik: input.nik,
      nama: input.nama,
      jenis_kelamin: input.jenis_kelamin,
      tgl_lahir: input.tgl_lahir,
      alamat: input.alamat,
      rt: input.rt,
      rw: input.rw,
      no_hp: normalizedPhone || null,
      status_aktif: input.status_aktif ?? true,
      created_at: now,
      updated_at: now,
    };
    this.sasaran.set(id, row);

    if (input.kategori === 'balita' && input.balita_detail) {
      this.balitaDetails.set(id, {
        sasaran_id: id,
        nama_ibu: input.balita_detail.nama_ibu,
        nama_ayah: input.balita_detail.nama_ayah || '',
        no_kk: input.balita_detail.no_kk || '',
        anak_ke: input.balita_detail.anak_ke ?? null,
        bb_lahir_kg: input.balita_detail.bb_lahir_kg ?? null,
        pb_lahir_cm: input.balita_detail.pb_lahir_cm ?? null,
        punya_kms: input.balita_detail.punya_kms ?? true,
      });
    }

    if ((input.kategori === 'ibu_hamil' || input.kategori === 'ibu_nifas') && input.ibu_detail) {
      this.ibuDetails.set(id, {
        sasaran_id: id,
        hpht: input.kategori === 'ibu_hamil' ? input.ibu_detail.hpht ?? null : null,
        hpl: input.kategori === 'ibu_hamil' ? input.ibu_detail.hpl ?? null : null,
        gravida: input.ibu_detail.gravida ?? null,
        para: input.ibu_detail.para ?? null,
        tgl_persalinan:
          input.kategori === 'ibu_nifas' ? input.ibu_detail.tgl_persalinan ?? null : null,
        golongan_darah: input.ibu_detail.golongan_darah ?? null,
      });
    }

    this.addAuditLog(userId, 'CREATE_SASARAN', 'sasaran', id);

    let parentAccount: ParentAccountResult | null = null;
    if (input.kategori === 'balita' && input.buat_akun_ortu && normalizedPhone) {
      parentAccount = this.createOrLinkParentAccount(userId, {
        sasaran_id: id,
        nama_orang_tua: input.balita_detail?.nama_ibu || `Orang Tua ${input.nama}`,
        no_hp: normalizedPhone,
      });
    }

    return { item: this.hydrateSasaran(row), parentAccount };
  }

  updateSasaran(userId: string, id: string, input: SasaranInput): SasaranRecord {
    const existing = this.sasaran.get(id);
    if (!existing) {
      throw new Error('NOT_FOUND');
    }

    for (const other of this.sasaran.values()) {
      if (other.id !== id && other.nik === input.nik) {
        throw new Error('DUPLICATE_NIK');
      }
    }

    const normalizedPhone = input.no_hp ? normalizePhoneNumber(input.no_hp) : null;
    const updated: InternalSasaranRow = {
      ...existing,
      kategori: input.kategori,
      nik: input.nik,
      nama: input.nama,
      jenis_kelamin: input.jenis_kelamin,
      tgl_lahir: input.tgl_lahir,
      alamat: input.alamat,
      rt: input.rt,
      rw: input.rw,
      no_hp: normalizedPhone || null,
      status_aktif: input.status_aktif ?? existing.status_aktif,
      updated_at: new Date().toISOString(),
    };
    this.sasaran.set(id, updated);

    if (input.kategori === 'balita' && input.balita_detail) {
      this.balitaDetails.set(id, {
        sasaran_id: id,
        nama_ibu: input.balita_detail.nama_ibu,
        nama_ayah: input.balita_detail.nama_ayah || '',
        no_kk: input.balita_detail.no_kk || '',
        anak_ke: input.balita_detail.anak_ke ?? null,
        bb_lahir_kg: input.balita_detail.bb_lahir_kg ?? null,
        pb_lahir_cm: input.balita_detail.pb_lahir_cm ?? null,
        punya_kms: input.balita_detail.punya_kms ?? true,
      });
      this.ibuDetails.delete(id);
    } else if (input.kategori === 'ibu_hamil' || input.kategori === 'ibu_nifas') {
      this.balitaDetails.delete(id);
      if (input.ibu_detail) {
        this.ibuDetails.set(id, {
          sasaran_id: id,
          hpht: input.kategori === 'ibu_hamil' ? input.ibu_detail.hpht ?? null : null,
          hpl: input.kategori === 'ibu_hamil' ? input.ibu_detail.hpl ?? null : null,
          gravida: input.ibu_detail.gravida ?? null,
          para: input.ibu_detail.para ?? null,
          tgl_persalinan:
            input.kategori === 'ibu_nifas' ? input.ibu_detail.tgl_persalinan ?? null : null,
          golongan_darah: input.ibu_detail.golongan_darah ?? null,
        });
      }
    } else {
      this.balitaDetails.delete(id);
      this.ibuDetails.delete(id);
    }

    this.addAuditLog(userId, 'UPDATE_SASARAN', 'sasaran', id);
    return this.hydrateSasaran(updated);
  }

  deleteSasaran(userId: string, id: string): SasaranRecord {
    const existing = this.sasaran.get(id);
    if (!existing) {
      throw new Error('NOT_FOUND');
    }
    const snapshot = this.hydrateSasaran(existing);

    const linkedParentIds = Array.from(
      new Set(
        this.parentLinks.filter((l) => l.sasaran_id === id).map((l) => l.user_id)
      )
    );

    this.sasaran.delete(id);
    this.balitaDetails.delete(id);
    this.ibuDetails.delete(id);
    this.parentLinks = this.parentLinks.filter((l) => l.sasaran_id !== id);

    for (const parentUserId of linkedParentIds) {
      const parentUser = this.users.get(parentUserId);
      if (parentUser && parentUser.role === 'orang_tua') {
        const stillHasLinks = this.parentLinks.some((l) => l.user_id === parentUserId);
        if (!stillHasLinks) {
          this.users.delete(parentUserId);
          this.addAuditLog(userId, 'DELETE_ORPHAN_PARENT_ACCOUNT', 'profiles', parentUserId);
        }
      }
    }

    for (const [kId, k] of this.kunjungan.entries()) {
      if (k.sasaran_id === id) {
        this.kunjungan.delete(kId);
        this.pengukuran.delete(kId);
        this.hasilGizi.delete(kId);
        this.pemeriksaanIbu.delete(kId);
        this.konselingMeja4.delete(kId);
      }
    }

    for (const [imId, im] of this.imunisasiRiwayat.entries()) {
      if (im.sasaran_id === id) {
        this.imunisasiRiwayat.delete(imId);
      }
    }

    for (const [vitId, vit] of this.vitaminRiwayat.entries()) {
      if (vit.sasaran_id === id) {
        this.vitaminRiwayat.delete(vitId);
      }
    }

    for (const [perId, per] of this.peringatan.entries()) {
      if (per.sasaran_id === id) {
        this.peringatan.delete(perId);
      }
    }

    this.addAuditLog(userId, 'DELETE_SASARAN', 'sasaran', id);
    return snapshot;
  }

  setSasaranStatus(userId: string, id: string, status_aktif: boolean): SasaranRecord {
    if (!status_aktif) {
      return this.deleteSasaran(userId, id);
    }
    const existing = this.sasaran.get(id);
    if (!existing) {
      throw new Error('NOT_FOUND');
    }
    const updated: InternalSasaranRow = {
      ...existing,
      status_aktif: true,
      updated_at: new Date().toISOString(),
    };
    this.sasaran.set(id, updated);
    this.addAuditLog(userId, 'ACTIVATE_SASARAN', 'sasaran', id);
    return this.hydrateSasaran(updated);
  }

  importSasaranBatch(
    userId: string,
    items: SasaranImportItem[]
  ): { insertedCount: number; errors: Array<{ row: number; nik: string; message: string }> } {
    const errors: Array<{ row: number; nik: string; message: string }> = [];
    let insertedCount = 0;

    items.forEach((item, index) => {
      try {
        this.createSasaran(userId, {
          kategori: item.kategori,
          nik: item.nik,
          nama: item.nama,
          jenis_kelamin: item.jenis_kelamin,
          tgl_lahir: item.tgl_lahir,
          alamat: item.alamat,
          rt: item.rt,
          rw: item.rw,
          no_hp: item.no_hp || '',
          status_aktif: true,
          buat_akun_ortu: false,
          balita_detail:
            item.kategori === 'balita'
              ? {
                  nama_ibu: item.nama_ibu,
                  nama_ayah: item.nama_ayah || '',
                  no_kk: item.no_kk || '',
                  anak_ke: item.anak_ke ?? null,
                  bb_lahir_kg: item.bb_lahir_kg ?? null,
                  pb_lahir_cm: item.pb_lahir_cm ?? null,
                  punya_kms: item.punya_kms ?? true,
                }
              : null,
          ibu_detail: null,
        });
        insertedCount += 1;
      } catch (err) {
        errors.push({
          row: index + 1,
          nik: item.nik,
          message:
            err instanceof Error && err.message === 'DUPLICATE_NIK'
              ? 'NIK sudah terdaftar di database'
              : 'Gagal menyimpan baris ini',
        });
      }
    });

    return { insertedCount, errors };
  }

  createOrLinkParentAccount(
    staffUserId: string,
    input: CreateParentAccountInput
  ): ParentAccountResult {
    const child = this.sasaran.get(input.sasaran_id);
    if (!child) {
      throw new Error('SASARAN_NOT_FOUND');
    }

    const normalizedPhone = normalizePhoneNumber(input.no_hp);
    const syntheticEmail = buildParentSyntheticEmail(normalizedPhone);

    // Perbarui no_hp sasaran jika belum ada
    if (!child.no_hp) {
      child.no_hp = normalizedPhone;
      child.updated_at = new Date().toISOString();
    }

    // Cek apakah akun orang tua dengan nomor HP tersebut sudah ada
    let existingParent: PreviewUserRecord | undefined;
    for (const u of this.users.values()) {
      if (u.no_hp === normalizedPhone || u.email?.toLowerCase() === syntheticEmail) {
        if (u.role !== 'orang_tua') {
          throw new Error('PHONE_USED_BY_STAFF');
        }
        existingParent = u;
        break;
      }
    }

    if (existingParent) {
      const hasAnyActiveChild = this.parentLinks.some(
        (pl) =>
          pl.user_id === existingParent!.id && Boolean(this.sasaran.get(pl.sasaran_id)?.status_aktif)
      );

      if (!hasAnyActiveChild) {
        this.parentLinks = this.parentLinks.filter((pl) => pl.user_id !== existingParent!.id);
        this.users.delete(existingParent.id);
        existingParent = undefined;
      } else {
        const alreadyLinked = this.parentLinks.some(
          (pl) => pl.user_id === existingParent!.id && pl.sasaran_id === child.id
        );
        if (!alreadyLinked) {
          this.parentLinks.push({ user_id: existingParent.id, sasaran_id: child.id });
        }
        this.addAuditLog(staffUserId, 'LINK_PARENT_ACCOUNT', 'parent_links', child.id);
        return {
          user_id: existingParent.id,
          nama: existingParent.nama,
          no_hp: normalizedPhone,
          sasaran_id: child.id,
          sasaran_nama: child.nama,
          sudah_ada_sebelumnya: true,
          pin_awal: null,
        };
      }
    }

    // Buat akun baru dengan PIN acak 6 digit
    const pinAwal = crypto.randomInt(100000, 1000000).toString();
    const newParentId = crypto.randomUUID();
    const newParent: PreviewUserRecord = {
      id: newParentId,
      nama: input.nama_orang_tua,
      email: syntheticEmail,
      no_hp: normalizedPhone,
      role: 'orang_tua',
      must_change_password: true,
      aktif: true,
      passwordHash: hashPasswordScrypt(pinAwal),
    };

    this.users.set(newParentId, newParent);
    this.parentLinks.push({ user_id: newParentId, sasaran_id: child.id });
    this.addAuditLog(staffUserId, 'CREATE_PARENT_ACCOUNT', 'profiles', newParentId);

    return {
      user_id: newParentId,
      nama: newParent.nama,
      no_hp: normalizedPhone,
      sasaran_id: child.id,
      sasaran_nama: child.nama,
      sudah_ada_sebelumnya: false,
      pin_awal: pinAwal,
    };
  }

  // ==========================================================================
  // SESI POSYANDU & MEJA 1 (FASE 3)
  // ==========================================================================

  getSesiOverview() {
    const allSessions = Array.from(this.sesiPosyandu.values()).sort((a, b) =>
      b.tanggal.localeCompare(a.tanggal)
    );
    const activeSession = allSessions.find((s) => s.status === 'dibuka') ?? null;
    const totalSasaranAktif = Array.from(this.sasaran.values()).filter((s) => s.status_aktif).length;

    const visits: KunjunganProgres[] = activeSession
      ? Array.from(this.kunjungan.values())
          .filter((k) => k.sesi_id === activeSession.id)
          .sort((a, b) => b.waktu_hadir.localeCompare(a.waktu_hadir))
          .map((k) => {
            const s = this.sasaran.get(k.sasaran_id)!;
            const balita = this.balitaDetails.get(k.sasaran_id);
            return {
              id: k.id,
              sesi_id: k.sesi_id,
              sasaran_id: k.sasaran_id,
              waktu_hadir: k.waktu_hadir,
              selesai_meja5: k.selesai_meja5,
              sudah_ditimbang: k.sudah_ditimbang,
              sudah_dicatat_kms: k.sudah_dicatat_kms,
              sudah_konseling: k.sudah_konseling,
              sudah_meja5: k.selesai_meja5,
              sasaran: {
                id: s.id,
                kategori: s.kategori,
                nik: s.nik,
                nama: s.nama,
                jenis_kelamin: s.jenis_kelamin,
                tgl_lahir: s.tgl_lahir,
                rt: s.rt,
                rw: s.rw,
                nama_ibu: balita?.nama_ibu ?? null,
              },
            };
          })
      : [];

    return {
      activeSession,
      recentSessions: allSessions.slice(0, 10),
      totalSasaranAktif,
      visits,
    };
  }

  bukaSesi(userId: string, tanggal: string, keterangan: string): SesiPosyandu {
    for (const s of this.sesiPosyandu.values()) {
      if (s.status === 'dibuka') {
        throw new Error('ACTIVE_SESSION_EXISTS');
      }
      if (s.tanggal === tanggal) {
        throw new Error('DUPLICATE_DATE');
      }
    }
    const now = new Date().toISOString();
    const newSession: SesiPosyandu = {
      id: crypto.randomUUID(),
      tanggal,
      status: 'dibuka',
      keterangan,
      created_at: now,
      updated_at: now,
    };
    this.sesiPosyandu.set(newSession.id, newSession);
    this.addAuditLog(userId, 'OPEN_SESI', 'sesi_posyandu', newSession.id);
    return newSession;
  }

  tutupSesi(userId: string, sesiId: string): SesiPosyandu {
    const existing = this.sesiPosyandu.get(sesiId);
    if (!existing) {
      throw new Error('NOT_FOUND');
    }
    const updated: SesiPosyandu = {
      ...existing,
      status: 'ditutup',
      updated_at: new Date().toISOString(),
    };
    this.sesiPosyandu.set(sesiId, updated);
    this.addAuditLog(userId, 'CLOSE_SESI', 'sesi_posyandu', sesiId);
    return updated;
  }

  daftarHadir(userId: string, sesiId: string, sasaranId: string): KunjunganProgres {
    const sesi = this.sesiPosyandu.get(sesiId);
    if (!sesi || sesi.status !== 'dibuka') {
      throw new Error('NO_ACTIVE_SESSION');
    }
    const sasaran = this.sasaran.get(sasaranId);
    if (!sasaran || !sasaran.status_aktif) {
      throw new Error('SASARAN_NOT_ACTIVE');
    }
    for (const k of this.kunjungan.values()) {
      if (k.sesi_id === sesiId && k.sasaran_id === sasaranId) {
        throw new Error('ALREADY_REGISTERED');
      }
    }

    const now = new Date().toISOString();
    const visit = {
      id: crypto.randomUUID(),
      sesi_id: sesiId,
      sasaran_id: sasaranId,
      waktu_hadir: now,
      selesai_meja5: false,
      sudah_ditimbang: false,
      sudah_dicatat_kms: false,
      sudah_konseling: false,
    };
    this.kunjungan.set(visit.id, visit);
    this.addAuditLog(userId, 'REGISTER_MEJA1', 'kunjungan', visit.id);

    const balita = this.balitaDetails.get(sasaranId);
    return {
      ...visit,
      sudah_meja5: false,
      sasaran: {
        id: sasaran.id,
        kategori: sasaran.kategori,
        nik: sasaran.nik,
        nama: sasaran.nama,
        jenis_kelamin: sasaran.jenis_kelamin,
        tgl_lahir: sasaran.tgl_lahir,
        rt: sasaran.rt,
        rw: sasaran.rw,
        nama_ibu: balita?.nama_ibu ?? null,
      },
    };
  }

  batalHadir(userId: string, kunjunganId: string): void {
    const visit = this.kunjungan.get(kunjunganId);
    if (!visit) {
      throw new Error('NOT_FOUND');
    }
    const sesi = this.sesiPosyandu.get(visit.sesi_id);
    if (!sesi || sesi.status !== 'dibuka') {
      throw new Error('SESSION_CLOSED');
    }
    if (visit.sudah_ditimbang) {
      throw new Error('ALREADY_WEIGHED');
    }
    this.kunjungan.delete(kunjunganId);
    this.addAuditLog(userId, 'CANCEL_MEJA1', 'kunjungan', kunjunganId);
  }

  // ==========================================================================
  // MEJA 2: PENIMBANGAN, HASIL GIZI & REFERENSI (FASE 4)
  // ==========================================================================

  private getPreviousBalitaMeasurement(sasaranId: string, currentSesiTanggal: string) {
    const candidates: Array<{
      tanggal: string;
      bb_kg: number | null;
      tb_cm: number | null;
      status_nt: HasilGiziRecord['status_nt'];
    }> = [];

    for (const k of this.kunjungan.values()) {
      if (k.sasaran_id !== sasaranId) continue;
      const sesi = this.sesiPosyandu.get(k.sesi_id);
      if (!sesi || sesi.tanggal >= currentSesiTanggal) continue;
      const p = this.pengukuran.get(k.id);
      if (!p || p.bb_kg === null) continue;
      const hg = this.hasilGizi.get(k.id);
      candidates.push({
        tanggal: sesi.tanggal,
        bb_kg: p.bb_kg,
        tb_cm: p.tb_cm,
        status_nt: hg?.status_nt ?? null,
      });
    }

    candidates.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    return candidates[0] ?? null;
  }

  getMeja2Overview(): {
    activeSession: SesiPosyandu | null;
    whoLmsCount: number;
    queue: Meja2QueueItem[];
  } {
    const activeSession =
      Array.from(this.sesiPosyandu.values()).find((s) => s.status === 'dibuka') ?? null;
    if (!activeSession) {
      return {
        activeSession: null,
        whoLmsCount: this.whoLms.length,
        queue: [],
      };
    }

    const visits = Array.from(this.kunjungan.values())
      .filter((k) => k.sesi_id === activeSession.id)
      .sort((a, b) => a.waktu_hadir.localeCompare(b.waktu_hadir));

    const queue: Meja2QueueItem[] = visits.map((k) => {
      const s = this.sasaran.get(k.sasaran_id)!;
      const balita = this.balitaDetails.get(k.sasaran_id);
      const umur = hitungUmurBulan(s.tgl_lahir, activeSession.tanggal);
      const kbmKey = Math.min(60, Math.max(0, umur.bulanPenuh));
      const kbmGram = s.kategori === 'balita' ? (this.kbmRules.get(kbmKey) ?? 200) : null;

      return {
        kunjungan_id: k.id,
        sesi_id: k.sesi_id,
        waktu_hadir: k.waktu_hadir,
        umur_bulan: umur.bulanPenuh,
        kbm_gram: kbmGram,
        sasaran: {
          id: s.id,
          kategori: s.kategori,
          nik: s.nik,
          nama: s.nama,
          jenis_kelamin: s.jenis_kelamin,
          tgl_lahir: s.tgl_lahir,
          rt: s.rt,
          rw: s.rw,
          nama_ibu: balita?.nama_ibu ?? null,
        },
        previousMeasurement:
          s.kategori === 'balita'
            ? this.getPreviousBalitaMeasurement(s.id, activeSession.tanggal)
            : null,
        currentMeasurement: this.pengukuran.get(k.id) ?? null,
        currentHasilGizi: this.hasilGizi.get(k.id) ?? null,
      };
    });

    return {
      activeSession,
      whoLmsCount: this.whoLms.length,
      queue,
    };
  }

  upsertPengukuran(
    userId: string,
    input: PengukuranInput
  ): {
    pengukuran: PengukuranRecord;
    hasilGizi: HasilGiziRecord | null;
    whoLmsMissing: boolean;
  } {
    const visit = this.kunjungan.get(input.kunjungan_id);
    if (!visit) {
      throw new Error('KUNJUNGAN_NOT_FOUND');
    }
    const sesi = this.sesiPosyandu.get(visit.sesi_id);
    if (!sesi || sesi.status !== 'dibuka') {
      throw new Error('SESSION_CLOSED');
    }
    const sasaran = this.sasaran.get(visit.sasaran_id);
    if (!sasaran) {
      throw new Error('SASARAN_NOT_FOUND');
    }

    const now = new Date().toISOString();
    const existing = this.pengukuran.get(visit.id);
    const savedMeasurement: PengukuranRecord = {
      id: existing?.id ?? crypto.randomUUID(),
      kunjungan_id: visit.id,
      bb_kg: input.bb_kg ?? null,
      tb_cm: input.tb_cm ?? null,
      cara_ukur: input.cara_ukur ?? null,
      lingkar_kepala_cm: input.lingkar_kepala_cm ?? null,
      lila_cm: input.lila_cm ?? null,
      tekanan_darah_sistol: input.tekanan_darah_sistol ?? null,
      tekanan_darah_diastol: input.tekanan_darah_diastol ?? null,
      gula_darah: input.gula_darah ?? null,
      tfu_cm: input.tfu_cm ?? null,
      djj: input.djj ?? null,
      catatan: input.catatan ?? '',
      created_at: existing?.created_at ?? now,
      updated_at: now,
    };
    this.pengukuran.set(visit.id, savedMeasurement);
    visit.sudah_ditimbang = true;

    let savedHasil: HasilGiziRecord | null = null;
    if (sasaran.kategori === 'balita') {
      const { bulanPenuh } = hitungUmurBulan(sasaran.tgl_lahir, sesi.tanggal);
      const lmsGender = this.whoLms.filter((r) => r.jenis_kelamin === sasaran.jenis_kelamin);

      let z_bbu: number | null = null;
      let z_tbu: number | null = null;
      let z_bbtb: number | null = null;

      if (lmsGender.length > 0 && savedMeasurement.bb_kg !== null) {
        const bbuLms = interpolasiLms(
          lmsGender.filter((r) => r.indikator === 'bbu' && r.acuan === 'umur_bulan'),
          bulanPenuh
        );
        if (bbuLms) z_bbu = hitungZScoreLMS(savedMeasurement.bb_kg, bbuLms);
      }

      if (lmsGender.length > 0 && savedMeasurement.tb_cm !== null) {
        const tbAdj = sesuaikanTinggiUntukLms(
          savedMeasurement.tb_cm,
          bulanPenuh,
          savedMeasurement.cara_ukur
        );
        const tbuLms = interpolasiLms(
          lmsGender.filter((r) => r.indikator === 'tbu' && r.acuan === 'umur_bulan'),
          bulanPenuh
        );
        if (tbuLms) z_tbu = hitungZScoreLMS(tbAdj, tbuLms);

        if (savedMeasurement.bb_kg !== null) {
          const bbtbLms = interpolasiLms(
            lmsGender.filter((r) => r.indikator === 'bbtb' && r.acuan === 'tinggi_cm'),
            tbAdj
          );
          if (bbtbLms) z_bbtb = hitungZScoreLMS(savedMeasurement.bb_kg, bbtbLms);
        }
      }

      const prev = this.getPreviousBalitaMeasurement(sasaran.id, sesi.tanggal);
      const kbmKey = Math.min(60, Math.max(0, bulanPenuh));
      const kbmGram = this.kbmRules.get(kbmKey) ?? 200;

      const nt =
        savedMeasurement.bb_kg !== null
          ? evaluasiStatusNT({
              bbSekarangKg: savedMeasurement.bb_kg,
              tanggalSekarang: sesi.tanggal,
              umurBulanSekarang: bulanPenuh,
              kbmGram,
              pengukuranSebelumnya: prev,
            })
          : null;

      const existingHg = this.hasilGizi.get(visit.id);
      savedHasil = {
        id: existingHg?.id ?? crypto.randomUUID(),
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
        dihitung_at: now,
      };
      this.hasilGizi.set(visit.id, savedHasil);
      visit.sudah_dicatat_kms = true;
    }

    this.addAuditLog(userId, 'RECORD_PENGUKURAN', 'pengukuran', savedMeasurement.id);
    return {
      pengukuran: savedMeasurement,
      hasilGizi: savedHasil,
      whoLmsMissing: this.whoLms.length === 0,
    };
  }

  isParentLinkedToSasaran(userId: string, sasaranId: string): boolean {
    return this.parentLinks.some((pl) => pl.user_id === userId && pl.sasaran_id === sasaranId);
  }

  private computeBalitaZScores(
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

  getKmsDetail(sasaranId: string): KmsDetailResponse {
    const raw = this.sasaran.get(sasaranId);
    if (!raw || raw.kategori !== 'balita') {
      throw new Error('NOT_FOUND');
    }

    const child = this.hydrateSasaran(raw);
    const lmsGender = this.whoLms.filter((r) => r.jenis_kelamin === child.jenis_kelamin);

    const history: KmsMeasurementPoint[] = [];
    for (const k of this.kunjungan.values()) {
      if (k.sasaran_id !== sasaranId) continue;
      const sesi = this.sesiPosyandu.get(k.sesi_id);
      const peng = this.pengukuran.get(k.id);
      if (!sesi || !peng) continue;
      const hg = this.hasilGizi.get(k.id);
      const umurBulan = hg?.umur_bulan ?? hitungUmurBulan(child.tgl_lahir, sesi.tanggal).bulanPenuh;
      const kbmKey = Math.min(60, Math.max(0, umurBulan));

      const fallbackZ =
        lmsGender.length > 0 &&
        ((peng.bb_kg !== null && hg?.z_bbu == null) ||
          (peng.tb_cm !== null && (hg?.z_tbu == null || (peng.bb_kg !== null && hg?.z_bbtb == null))))
          ? this.computeBalitaZScores(lmsGender, umurBulan, peng.bb_kg, peng.tb_cm, peng.cara_ukur)
          : null;

      const z_bbu = hg?.z_bbu ?? fallbackZ?.z_bbu ?? null;
      const z_tbu = hg?.z_tbu ?? fallbackZ?.z_tbu ?? null;
      const z_bbtb = hg?.z_bbtb ?? fallbackZ?.z_bbtb ?? null;

      history.push({
        kunjungan_id: k.id,
        sesi_id: k.sesi_id,
        tanggal: sesi.tanggal,
        umur_bulan: umurBulan,
        bb_kg: peng.bb_kg,
        tb_cm: peng.tb_cm,
        cara_ukur: peng.cara_ukur,
        lingkar_kepala_cm: peng.lingkar_kepala_cm,
        lila_cm: peng.lila_cm,
        catatan: peng.catatan,
        kbm_gram: this.kbmRules.get(kbmKey) ?? 200,
        z_bbu,
        z_tbu,
        z_bbtb,
        status_bbu: hg?.status_bbu ?? (z_bbu !== null ? klasifikasiBBU(z_bbu) : null),
        status_tbu: hg?.status_tbu ?? (z_tbu !== null ? klasifikasiTBU(z_tbu) : null),
        status_bbtb: hg?.status_bbtb ?? (z_bbtb !== null ? klasifikasiBBTB(z_bbtb) : null),
        kenaikan_bb_gram: hg?.kenaikan_bb_gram ?? null,
        status_nt: hg?.status_nt ?? null,
        flag_2t: hg?.flag_2t ?? false,
        flag_bgm: (hg?.flag_bgm ?? false) || isBGM(z_bbu),
      });
    }

    history.sort((a, b) => a.tanggal.localeCompare(b.tanggal));

    return {
      child,
      whoLmsCount: lmsGender.length,
      lmsBands: {
        bbu: hitungKurvaReferensiLms(
          lmsGender.filter((r) => r.indikator === 'bbu' && r.acuan === 'umur_bulan')
        ),
        tbu: hitungKurvaReferensiLms(
          lmsGender.filter((r) => r.indikator === 'tbu' && r.acuan === 'umur_bulan')
        ),
        bbtb: hitungKurvaReferensiLms(
          lmsGender.filter((r) => r.indikator === 'bbtb' && r.acuan === 'tinggi_cm')
        ),
      },
      history,
    };
  }

  getReferensiStatus(): ReferensiStatusResponse {
    const kbmRules: KbmRuleRow[] = Array.from(this.kbmRules.entries())
      .map(([umur_bulan, kbm_gram]) => ({ umur_bulan, kbm_gram }))
      .sort((a, b) => a.umur_bulan - b.umur_bulan);

    const whoLmsBreakdown: WhoLmsBreakdown = {
      bbu_L: 0,
      bbu_P: 0,
      tbu_L: 0,
      tbu_P: 0,
      bbtb_L: 0,
      bbtb_P: 0,
    };
    for (const r of this.whoLms) {
      const key = `${r.indikator}_${r.jenis_kelamin}` as keyof WhoLmsBreakdown;
      if (key in whoLmsBreakdown) {
        whoLmsBreakdown[key] += 1;
      }
    }

    return {
      whoLmsCount: this.whoLms.length,
      whoLmsBreakdown,
      kbmRules,
      imunisasiCount: this.imunisasiMaster.size,
    };
  }

  // ==========================================================================
  // MEJA 5 & IMUNISASI (FASE 6)
  // ==========================================================================

  getMeja5Overview(): {
    activeSession: SesiPosyandu | null;
    imunisasiMaster: ImunisasiMasterRecord[];
    queue: Meja5QueueItem[];
  } {
    const master = Array.from(this.imunisasiMaster.values()).sort((a, b) => a.urutan - b.urutan);
    const activeSession =
      Array.from(this.sesiPosyandu.values()).find((s) => s.status === 'dibuka') ?? null;

    if (!activeSession) {
      return { activeSession: null, imunisasiMaster: master, queue: [] };
    }

    const visits = Array.from(this.kunjungan.values())
      .filter((k) => k.sesi_id === activeSession.id)
      .sort((a, b) => a.waktu_hadir.localeCompare(b.waktu_hadir));

    const queue: Meja5QueueItem[] = visits.map((k) => {
      const s = this.sasaran.get(k.sasaran_id)!;
      const balita = this.balitaDetails.get(k.sasaran_id);
      const umur = hitungUmurBulan(s.tgl_lahir, activeSession.tanggal);

      const imHistory = Array.from(this.imunisasiRiwayat.values())
        .filter((r) => r.sasaran_id === s.id)
        .sort((a, b) => b.tanggal_diberikan.localeCompare(a.tanggal_diberikan));

      const vitHistory = Array.from(this.vitaminRiwayat.values())
        .filter((r) => r.sasaran_id === s.id)
        .sort((a, b) => b.tanggal.localeCompare(a.tanggal));

      return {
        kunjungan_id: k.id,
        sesi_id: k.sesi_id,
        waktu_hadir: k.waktu_hadir,
        selesai_meja5: k.selesai_meja5,
        umur_bulan: umur.bulanPenuh,
        sasaran: {
          id: s.id,
          kategori: s.kategori,
          nik: s.nik,
          nama: s.nama,
          jenis_kelamin: s.jenis_kelamin,
          tgl_lahir: s.tgl_lahir,
          rt: s.rt,
          rw: s.rw,
          nama_ibu: balita?.nama_ibu ?? null,
        },
        pengukuran: this.pengukuran.get(k.id) ?? null,
        hasilGizi: this.hasilGizi.get(k.id) ?? null,
        imunisasiRiwayat: imHistory,
        vitaminRiwayat: vitHistory,
        pemeriksaanIbu: this.pemeriksaanIbu.get(k.id) ?? null,
      };
    });

    return { activeSession, imunisasiMaster: master, queue };
  }

  catatImunisasi(
    userId: string,
    role: UserRole,
    input: CatatImunisasiInput
  ): ImunisasiRiwayatRecord {
    if (role !== 'admin' && role !== 'bidan') {
      throw new Error('FORBIDDEN');
    }
    const sasaran = this.sasaran.get(input.sasaran_id);
    if (!sasaran) throw new Error('SASARAN_NOT_FOUND');
    if (!this.imunisasiMaster.has(input.imunisasi_id)) throw new Error('IMUNISASI_NOT_FOUND');

    const record: ImunisasiRiwayatRecord = {
      id: crypto.randomUUID(),
      sasaran_id: input.sasaran_id,
      imunisasi_id: input.imunisasi_id,
      tanggal_diberikan: input.tanggal_diberikan,
      kunjungan_id: input.kunjungan_id ?? null,
      diberikan_oleh: userId,
      batch_no: input.batch_no || null,
    };
    this.imunisasiRiwayat.set(record.id, record);

    if (input.kunjungan_id) {
      const k = this.kunjungan.get(input.kunjungan_id);
      if (k) k.selesai_meja5 = true;
    }

    this.addAuditLog(userId, 'RECORD_IMUNISASI', 'imunisasi_riwayat', record.id);
    return record;
  }

  hapusImunisasi(userId: string, role: UserRole, id: string): void {
    if (role !== 'admin' && role !== 'bidan') {
      throw new Error('FORBIDDEN');
    }
    if (!this.imunisasiRiwayat.has(id)) throw new Error('NOT_FOUND');
    this.imunisasiRiwayat.delete(id);
    this.addAuditLog(userId, 'DELETE_IMUNISASI', 'imunisasi_riwayat', id);
  }

  catatVitamin(
    userId: string,
    role: UserRole,
    input: CatatVitaminInput
  ): VitaminRiwayatRecord {
    if (role !== 'admin' && role !== 'bidan') {
      throw new Error('FORBIDDEN');
    }
    if (!this.sasaran.has(input.sasaran_id)) throw new Error('SASARAN_NOT_FOUND');

    const record: VitaminRiwayatRecord = {
      id: crypto.randomUUID(),
      sasaran_id: input.sasaran_id,
      jenis: input.jenis,
      tanggal: input.tanggal,
      kunjungan_id: input.kunjungan_id ?? null,
    };
    this.vitaminRiwayat.set(record.id, record);

    if (input.kunjungan_id) {
      const k = this.kunjungan.get(input.kunjungan_id);
      if (k) k.selesai_meja5 = true;
    }

    this.addAuditLog(userId, 'RECORD_VITAMIN', 'vitamin_riwayat', record.id);
    return record;
  }

  hapusVitamin(userId: string, role: UserRole, id: string): void {
    if (role !== 'admin' && role !== 'bidan') {
      throw new Error('FORBIDDEN');
    }
    if (!this.vitaminRiwayat.has(id)) throw new Error('NOT_FOUND');
    this.vitaminRiwayat.delete(id);
    this.addAuditLog(userId, 'DELETE_VITAMIN', 'vitamin_riwayat', id);
  }

  catatPemeriksaanIbu(
    userId: string,
    role: UserRole,
    input: CatatPemeriksaanIbuInput
  ): PemeriksaanIbuRecord {
    if (role !== 'admin' && role !== 'bidan') {
      throw new Error('FORBIDDEN');
    }
    const visit = this.kunjungan.get(input.kunjungan_id);
    if (!visit) throw new Error('KUNJUNGAN_NOT_FOUND');

    const existing = this.pemeriksaanIbu.get(visit.id);
    const record: PemeriksaanIbuRecord = {
      id: existing?.id ?? crypto.randomUUID(),
      kunjungan_id: visit.id,
      jenis: input.jenis,
      data_hasil: input.data_hasil,
      tablet_fe_diberikan: input.tablet_fe_diberikan,
      rujukan: input.rujukan,
      tujuan_rujukan: input.tujuan_rujukan || '',
      created_at: existing?.created_at ?? new Date().toISOString(),
    };
    this.pemeriksaanIbu.set(visit.id, record);
    visit.selesai_meja5 = true;

    this.addAuditLog(userId, 'RECORD_PEMERIKSAAN_IBU', 'pemeriksaan_ibu', record.id);
    return record;
  }

  setSelesaiMeja5(userId: string, role: UserRole, kunjunganId: string, selesai: boolean): void {
    if (role !== 'admin' && role !== 'bidan') {
      throw new Error('FORBIDDEN');
    }
    const visit = this.kunjungan.get(kunjunganId);
    if (!visit) throw new Error('KUNJUNGAN_NOT_FOUND');
    visit.selesai_meja5 = selesai;
    this.addAuditLog(userId, 'TOGGLE_SELESAI_MEJA5', 'kunjungan', kunjunganId);
  }

  getImunisasiOverview(): ImunisasiOverviewResponse {
    const master = Array.from(this.imunisasiMaster.values()).sort((a, b) => a.urutan - b.urutan);
    const today = new Date().toISOString().slice(0, 10);
    const balitaList: ImunisasiBalitaSummary[] = Array.from(this.sasaran.values())
      .filter((s) => s.kategori === 'balita' && s.status_aktif)
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
      .map((s) => ({
        sasaran: this.hydrateSasaran(s),
        umur_bulan: hitungUmurBulan(s.tgl_lahir, today).bulanPenuh,
        riwayat: Array.from(this.imunisasiRiwayat.values())
          .filter((r) => r.sasaran_id === s.id)
          .sort((a, b) => b.tanggal_diberikan.localeCompare(a.tanggal_diberikan)),
      }));

    return { master, balitaList };
  }

  upsertImunisasiMaster(userId: string, input: ImunisasiMasterInput): ImunisasiMasterRecord {
    const id = input.id || crypto.randomUUID();
    const record: ImunisasiMasterRecord = {
      id,
      kode: input.kode.toUpperCase(),
      nama: input.nama,
      umur_min_bulan: input.umur_min_bulan,
      umur_maks_bulan: Math.max(input.umur_min_bulan, input.umur_maks_bulan),
      urutan: input.urutan,
      keterangan: input.keterangan ?? '',
    };
    this.imunisasiMaster.set(id, record);
    this.addAuditLog(userId, 'UPSERT_IMUNISASI_MASTER', 'imunisasi_master', id);
    return record;
  }

  importWhoLms(userId: string, rows: WhoLmsRow[]): { importedCount: number; recalculatedCount: number } {
    const keyOf = (r: WhoLmsRow) =>
      `${r.indikator}|${r.jenis_kelamin}|${r.acuan}|${Math.round(r.nilai_acuan * 100) / 100}`;
    const map = new Map<string, WhoLmsRow>();
    for (const existing of this.whoLms) {
      map.set(keyOf(existing), existing);
    }
    for (const row of rows) {
      map.set(keyOf(row), row);
    }
    this.whoLms = Array.from(map.values());

    let recalculatedCount = 0;
    const now = new Date().toISOString();
    for (const k of this.kunjungan.values()) {
      const sasaran = this.sasaran.get(k.sasaran_id);
      const sesi = this.sesiPosyandu.get(k.sesi_id);
      const peng = this.pengukuran.get(k.id);
      if (!sasaran || sasaran.kategori !== 'balita' || !sesi || !peng) continue;

      const lmsGender = this.whoLms.filter((r) => r.jenis_kelamin === sasaran.jenis_kelamin);
      const { bulanPenuh } = hitungUmurBulan(sasaran.tgl_lahir, sesi.tanggal);
      const computed = this.computeBalitaZScores(
        lmsGender,
        bulanPenuh,
        peng.bb_kg,
        peng.tb_cm,
        peng.cara_ukur
      );
      const existingHg = this.hasilGizi.get(k.id);
      const nextHg: HasilGiziRecord = {
        id: existingHg?.id ?? crypto.randomUUID(),
        kunjungan_id: k.id,
        umur_bulan: existingHg?.umur_bulan ?? bulanPenuh,
        z_bbu: computed.z_bbu ?? existingHg?.z_bbu ?? null,
        z_tbu: computed.z_tbu ?? existingHg?.z_tbu ?? null,
        z_bbtb: computed.z_bbtb ?? existingHg?.z_bbtb ?? null,
        status_bbu: computed.status_bbu ?? existingHg?.status_bbu ?? null,
        status_tbu: computed.status_tbu ?? existingHg?.status_tbu ?? null,
        status_bbtb: computed.status_bbtb ?? existingHg?.status_bbtb ?? null,
        kenaikan_bb_gram: existingHg?.kenaikan_bb_gram ?? null,
        status_nt: existingHg?.status_nt ?? null,
        flag_2t: existingHg?.flag_2t ?? false,
        flag_bgm: computed.z_bbu !== null ? computed.flag_bgm : existingHg?.flag_bgm ?? false,
        dihitung_at: now,
      };
      this.hasilGizi.set(k.id, nextHg);
      recalculatedCount += 1;
    }

    this.addAuditLog(userId, 'IMPORT_WHO_LMS', 'who_lms', null);
    return { importedCount: rows.length, recalculatedCount };
  }

  updateKbmRules(userId: string, rules: KbmRuleRow[]): KbmRuleRow[] {
    for (const r of rules) {
      this.kbmRules.set(r.umur_bulan, r.kbm_gram);
    }
    this.addAuditLog(userId, 'UPDATE_KBM_RULES', 'kbm_rules', null);
    return this.getReferensiStatus().kbmRules;
  }

  // ==========================================================================
  // MEJA 4 KONSELING, ARTIKEL & PENGUMUMAN (FASE 7)
  // ==========================================================================

  getMeja4Overview(): {
    activeSession: SesiPosyandu | null;
    queue: Meja4QueueItem[];
  } {
    const activeSession =
      Array.from(this.sesiPosyandu.values()).find((s) => s.status === 'dibuka') ?? null;
    if (!activeSession) {
      return { activeSession: null, queue: [] };
    }

    const publishedArticles = Array.from(this.artikel.values()).filter((a) => a.terbit);
    const masterList = Array.from(this.imunisasiMaster.values()).sort((a, b) => a.urutan - b.urutan);

    const visits = Array.from(this.kunjungan.values())
      .filter((k) => k.sesi_id === activeSession.id)
      .sort((a, b) => a.waktu_hadir.localeCompare(b.waktu_hadir));

    const queue: Meja4QueueItem[] = visits.map((k) => {
      const s = this.sasaran.get(k.sasaran_id)!;
      const balita = this.balitaDetails.get(k.sasaran_id);
      const umur = hitungUmurBulan(s.tgl_lahir, activeSession.tanggal);
      const peng = this.pengukuran.get(k.id) ?? null;
      const hg = this.hasilGizi.get(k.id) ?? null;

      let adaImunisasiTerlewatAtauDue = false;
      if (s.kategori === 'balita') {
        const imRiw = Array.from(this.imunisasiRiwayat.values()).filter(
          (r) => r.sasaran_id === s.id
        );
        const ev = evaluasiStatusImunisasi(umur.bulanPenuh, masterList, imRiw);
        adaImunisasiTerlewatAtauDue = ev.some(
          (e) => e.status === 'terlewat' || e.status === 'direkomendasikan_sekarang'
        );
      }

      const { alasanRekomendasi, rekomendasiArtikel } = rekomendasikanArtikelUntukKunjungan({
        kategoriSasaran: s.kategori,
        umurBulan: umur.bulanPenuh,
        pengukuran: peng,
        hasilGizi: hg,
        adaImunisasiTerlewatAtauDue,
        artikelTerbit: publishedArticles,
      });

      return {
        kunjungan_id: k.id,
        sesi_id: k.sesi_id,
        waktu_hadir: k.waktu_hadir,
        umur_bulan: umur.bulanPenuh,
        sasaran: {
          id: s.id,
          kategori: s.kategori,
          nik: s.nik,
          nama: s.nama,
          jenis_kelamin: s.jenis_kelamin,
          tgl_lahir: s.tgl_lahir,
          rt: s.rt,
          rw: s.rw,
          nama_ibu: balita?.nama_ibu ?? null,
        },
        pengukuran: peng,
        hasilGizi: hg,
        konseling: this.konselingMeja4.get(k.id) ?? null,
        alasanRekomendasi,
        rekomendasiArtikel,
      };
    });

    return { activeSession, queue };
  }

  upsertKonselingMeja4(userId: string, input: KonselingInput): KonselingMeja4Record {
    const visit = this.kunjungan.get(input.kunjungan_id);
    if (!visit) throw new Error('KUNJUNGAN_NOT_FOUND');

    const now = new Date().toISOString();
    const existing = this.konselingMeja4.get(visit.id);
    const record: KonselingMeja4Record = {
      id: existing?.id ?? crypto.randomUUID(),
      kunjungan_id: visit.id,
      topik: input.topik,
      catatan: input.catatan ?? '',
      rujukan: input.rujukan,
      tujuan_rujukan: input.rujukan ? input.tujuan_rujukan ?? '' : '',
      created_at: existing?.created_at ?? now,
      updated_at: now,
    };
    this.konselingMeja4.set(visit.id, record);
    visit.sudah_konseling = true;
    this.addAuditLog(userId, 'RECORD_KONSELING_MEJA4', 'konseling_meja4', record.id);
    return record;
  }

  listArtikel(includeDrafts: boolean): ArtikelRecord[] {
    return Array.from(this.artikel.values())
      .filter((a) => includeDrafts || a.terbit)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }

  createArtikel(userId: string, role: UserRole, input: ArtikelInput): ArtikelRecord {
    if (role !== 'admin' && role !== 'bidan') throw new Error('FORBIDDEN');
    const now = new Date().toISOString();
    const baseSlug = input.slug || buatSlugArtikel(input.judul);
    let uniqueSlug = baseSlug;
    let counter = 2;
    while (Array.from(this.artikel.values()).some((a) => a.slug === uniqueSlug)) {
      uniqueSlug = `${baseSlug}-${counter++}`;
    }

    const record: ArtikelRecord = {
      id: crypto.randomUUID(),
      judul: input.judul,
      slug: uniqueSlug,
      kategori: input.kategori,
      isi: input.isi,
      gambar_url: input.gambar_url ?? null,
      terbit: input.terbit,
      created_at: now,
      updated_at: now,
    };
    this.artikel.set(record.id, record);
    this.addAuditLog(userId, 'CREATE_ARTIKEL', 'artikel', record.id);
    return record;
  }

  updateArtikel(userId: string, role: UserRole, id: string, input: ArtikelInput): ArtikelRecord {
    if (role !== 'admin' && role !== 'bidan') throw new Error('FORBIDDEN');
    const existing = this.artikel.get(id);
    if (!existing) throw new Error('NOT_FOUND');

    const baseSlug = input.slug || buatSlugArtikel(input.judul);
    let uniqueSlug = baseSlug;
    let counter = 2;
    while (Array.from(this.artikel.values()).some((a) => a.id !== id && a.slug === uniqueSlug)) {
      uniqueSlug = `${baseSlug}-${counter++}`;
    }

    const updated: ArtikelRecord = {
      ...existing,
      judul: input.judul,
      slug: uniqueSlug,
      kategori: input.kategori,
      isi: input.isi,
      gambar_url: input.gambar_url ?? null,
      terbit: input.terbit,
      updated_at: new Date().toISOString(),
    };
    this.artikel.set(id, updated);
    this.addAuditLog(userId, 'UPDATE_ARTIKEL', 'artikel', id);
    return updated;
  }

  deleteArtikel(userId: string, role: UserRole, id: string): void {
    if (role !== 'admin' && role !== 'bidan') throw new Error('FORBIDDEN');
    if (!this.artikel.has(id)) throw new Error('NOT_FOUND');
    this.artikel.delete(id);
    this.addAuditLog(userId, 'DELETE_ARTIKEL', 'artikel', id);
  }

  listPengumuman(): PengumumanRecord[] {
    return Array.from(this.pengumuman.values()).sort((a, b) =>
      b.created_at.localeCompare(a.created_at)
    );
  }

  createPengumuman(userId: string, input: PengumumanInput): PengumumanRecord {
    const now = new Date().toISOString();
    const record: PengumumanRecord = {
      id: crypto.randomUUID(),
      judul: input.judul,
      isi: input.isi,
      jenis: input.jenis,
      tanggal_kegiatan: input.tanggal_kegiatan ?? null,
      tampil_sampai: input.tampil_sampai ?? null,
      created_at: now,
      updated_at: now,
    };
    this.pengumuman.set(record.id, record);
    this.addAuditLog(userId, 'CREATE_PENGUMUMAN', 'pengumuman', record.id);
    return record;
  }

  updatePengumuman(userId: string, id: string, input: PengumumanInput): PengumumanRecord {
    const existing = this.pengumuman.get(id);
    if (!existing) throw new Error('NOT_FOUND');
    const updated: PengumumanRecord = {
      ...existing,
      judul: input.judul,
      isi: input.isi,
      jenis: input.jenis,
      tanggal_kegiatan: input.tanggal_kegiatan ?? null,
      tampil_sampai: input.tampil_sampai ?? null,
      updated_at: new Date().toISOString(),
    };
    this.pengumuman.set(id, updated);
    this.addAuditLog(userId, 'UPDATE_PENGUMUMAN', 'pengumuman', id);
    return updated;
  }

  deletePengumuman(userId: string, id: string): void {
    if (!this.pengumuman.has(id)) throw new Error('NOT_FOUND');
    this.pengumuman.delete(id);
    this.addAuditLog(userId, 'DELETE_PENGUMUMAN', 'pengumuman', id);
  }

  // ==========================================================================
  // PERINGATAN OTOMATIS, MANAJEMEN PENGGUNA & DASHBOARD (FASE 8)
  // ==========================================================================

  syncAndListPeringatan(): PeringatanRecord[] {
    const today = new Date().toISOString().slice(0, 10);
    const now = new Date().toISOString();
    const allSessionsDesc = Array.from(this.sesiPosyandu.values())
      .map((s) => ({ id: s.id, tanggal: s.tanggal }))
      .sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    const imunMaster = Array.from(this.imunisasiMaster.values()).sort(
      (a, b) => a.urutan - b.urutan
    );

    const activeBalita = Array.from(this.sasaran.values()).filter(
      (s) => s.kategori === 'balita' && s.status_aktif
    );

    for (const s of activeBalita) {
      const visits = Array.from(this.kunjungan.values()).filter((k) => k.sasaran_id === s.id);
      const attendedSessionIds = new Set(visits.map((v) => v.sesi_id));
      const weighedVisitsDesc = visits
        .map((v) => {
          const sesi = this.sesiPosyandu.get(v.sesi_id);
          const hg = this.hasilGizi.get(v.id);
          if (!sesi || !hg) return null;
          return {
            sesi_id: sesi.id,
            tanggal: sesi.tanggal,
            status_nt: hg.status_nt,
            flag_2t: hg.flag_2t,
            flag_bgm: hg.flag_bgm,
            z_bbu: hg.z_bbu,
            z_tbu: hg.z_tbu,
            z_bbtb: hg.z_bbtb,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .sort((a, b) => b.tanggal.localeCompare(a.tanggal));

      const imRiw = Array.from(this.imunisasiRiwayat.values()).filter(
        (r) => r.sasaran_id === s.id
      );

      const candidates = evaluasiPeringatanBalita({
        sasaran: {
          id: s.id,
          nama: s.nama,
          kategori: s.kategori,
          tgl_lahir: s.tgl_lahir,
          status_aktif: s.status_aktif,
        },
        weighedVisitsDesc,
        attendedSessionIds,
        allSessionsDesc,
        imunisasiMaster: imunMaster,
        imunisasiRiwayat: imRiw,
        referenceDate: today,
      });

      for (const c of candidates) {
        const existingOpen = Array.from(this.peringatan.values()).find(
          (p) => p.sasaran_id === c.sasaran_id && p.tipe === c.tipe && p.status === 'baru'
        );
        if (existingOpen) {
          if (existingOpen.pesan !== c.pesan) {
            existingOpen.pesan = c.pesan;
            existingOpen.updated_at = now;
          }
          continue;
        }
        const recentlyHandledToday = Array.from(this.peringatan.values()).some(
          (p) =>
            p.sasaran_id === c.sasaran_id &&
            p.tipe === c.tipe &&
            p.status === 'ditangani' &&
            p.updated_at.slice(0, 10) === today
        );
        if (recentlyHandledToday) continue;

        const id = crypto.randomUUID();
        this.peringatan.set(id, {
          id,
          sasaran_id: c.sasaran_id,
          tipe: c.tipe,
          pesan: c.pesan,
          status: 'baru',
          dibuat_oleh_sistem: true,
          ditangani_oleh: null,
          catatan_penanganan: '',
          created_at: now,
          updated_at: now,
        });
      }
    }

    return Array.from(this.peringatan.values())
      .map((p) => {
        const s = this.sasaran.get(p.sasaran_id);
        const handler = p.ditangani_oleh ? this.users.get(p.ditangani_oleh) : null;
        return {
          ...p,
          sasaran_nama: s?.nama ?? 'Sasaran',
          sasaran_kategori: s?.kategori,
          sasaran_rt: s?.rt,
          sasaran_rw: s?.rw,
          ditangani_oleh_nama: handler?.nama ?? null,
        };
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'baru' ? -1 : 1;
        return b.created_at.localeCompare(a.created_at);
      });
  }

  updatePeringatanStatus(
    userId: string,
    id: string,
    status: StatusPeringatan,
    catatanPenanganan: string
  ): PeringatanRecord {
    const existing = this.peringatan.get(id);
    if (!existing) throw new Error('NOT_FOUND');
    const now = new Date().toISOString();
    const updated: PeringatanRecord = {
      ...existing,
      status,
      ditangani_oleh: status === 'ditangani' ? userId : null,
      catatan_penanganan: catatanPenanganan,
      updated_at: now,
    };
    this.peringatan.set(id, updated);
    this.addAuditLog(userId, 'HANDLE_PERINGATAN', 'peringatan', id);
    return updated;
  }

  listManagedUsers(): ManagedUserRecord[] {
    return Array.from(this.users.values())
      .map((u) => {
        const linked = this.parentLinks
          .filter((pl) => pl.user_id === u.id)
          .map((pl) => {
            const s = this.sasaran.get(pl.sasaran_id);
            return s ? { id: s.id, nama: s.nama } : null;
          })
          .filter((x): x is { id: string; nama: string } => Boolean(x));

        return {
          ...this.toPublicProfile(u),
          linked_children: linked,
        };
      })
      .sort((a, b) => a.role.localeCompare(b.role) || a.nama.localeCompare(b.nama, 'id'));
  }

  createManagedUser(
    adminId: string,
    input: AdminCreateUserInput
  ): { user: ManagedUserRecord; temporarySecret: string | null } {
    const normPhone = input.no_hp ? normalizePhoneNumber(input.no_hp) : null;
    const email =
      input.role === 'orang_tua'
        ? buildParentSyntheticEmail(normPhone!)
        : input.email!.toLowerCase();

    for (const u of this.users.values()) {
      if (u.email?.toLowerCase() === email) {
        throw new Error('EMAIL_EXISTS');
      }
      if (normPhone && u.no_hp && normalizePhoneNumber(u.no_hp) === normPhone) {
        throw new Error('PHONE_EXISTS');
      }
    }

    const generatedSecret =
      input.password && input.password.trim().length >= 6
        ? input.password.trim()
        : input.role === 'orang_tua'
          ? String(crypto.randomInt(100000, 999999))
          : crypto.randomBytes(5).toString('hex');

    const record: PreviewUserRecord = {
      id: crypto.randomUUID(),
      nama: input.nama,
      role: input.role,
      no_hp: normPhone,
      email,
      must_change_password: input.must_change_password,
      aktif: true,
      passwordHash: hashPasswordScrypt(generatedSecret),
    };
    this.users.set(record.id, record);
    this.addAuditLog(adminId, 'CREATE_USER', 'profiles', record.id);

    return {
      user: this.toPublicProfile(record),
      temporarySecret: input.password?.trim() ? null : generatedSecret,
    };
  }

  toggleUserStatus(adminId: string, targetId: string, aktif: boolean): ManagedUserRecord {
    if (adminId === targetId && !aktif) {
      throw new Error('CANNOT_DEACTIVATE_SELF');
    }
    const existing = this.users.get(targetId);
    if (!existing) throw new Error('NOT_FOUND');
    existing.aktif = aktif;
    this.users.set(targetId, existing);
    this.addAuditLog(adminId, aktif ? 'ACTIVATE_USER' : 'DEACTIVATE_USER', 'profiles', targetId);
    return this.toPublicProfile(existing);
  }

  resetUserPassword(
    adminId: string,
    targetId: string,
    newPassword?: string
  ): { user: ManagedUserRecord; temporarySecret: string } {
    const existing = this.users.get(targetId);
    if (!existing) throw new Error('NOT_FOUND');

    const secret =
      newPassword && newPassword.trim().length >= 6
        ? newPassword.trim()
        : existing.role === 'orang_tua'
          ? String(crypto.randomInt(100000, 999999))
          : crypto.randomBytes(5).toString('hex');

    existing.passwordHash = hashPasswordScrypt(secret);
    existing.must_change_password = true;
    this.users.set(targetId, existing);
    this.addAuditLog(adminId, 'RESET_USER_PASSWORD', 'profiles', targetId);
    return {
      user: this.toPublicProfile(existing),
      temporarySecret: secret,
    };
  }

  getDashboardData(): StaffDashboardResponse {
    const activeSession =
      Array.from(this.sesiPosyandu.values()).find((s) => s.status === 'dibuka') ?? null;
    const allActiveSasaran = Array.from(this.sasaran.values()).filter((s) => s.status_aktif);
    const totalBalita = allActiveSasaran.filter((s) => s.kategori === 'balita').length;
    const totalIbu = allActiveSasaran.filter(
      (s) => s.kategori === 'ibu_hamil' || s.kategori === 'ibu_nifas'
    ).length;
    const totalLansia = allActiveSasaran.filter((s) => s.kategori === 'lansia').length;

    const sessionVisits = activeSession
      ? Array.from(this.kunjungan.values()).filter((k) => k.sesi_id === activeSession.id)
      : [];

    const alerts = this.syncAndListPeringatan();
    const recentBaru = alerts.filter((a) => a.status === 'baru');
    const imunTerlewatSet = new Set(
      recentBaru.filter((a) => a.tipe === 'imunisasi_terlewat').map((a) => a.sasaran_id)
    );

    const today = new Date().toISOString().slice(0, 10);
    const upcomingPengumuman = this.listPengumuman()
      .filter((p) => !p.tampil_sampai || p.tampil_sampai >= today)
      .slice(0, 3);

    return {
      activeSession,
      counts: {
        totalSasaranAktif: allActiveSasaran.length,
        totalBalita,
        totalIbu,
        totalLansia,
        hadirSesiIni: sessionVisits.length,
        sudahTimbangSesiIni: sessionVisits.filter((v) => v.sudah_ditimbang).length,
        sudahKonselingSesiIni: sessionVisits.filter((v) => v.sudah_konseling).length,
        selesaiMeja5SesiIni: sessionVisits.filter((v) => v.selesai_meja5).length,
        peringatanBaru: recentBaru.length,
        imunisasiTerlewatBalita: imunTerlewatSet.size,
        penggunaAktif: Array.from(this.users.values()).filter((u) => u.aktif).length,
        whoLmsCount: this.whoLms.length,
      },
      recentPeringatan: recentBaru.slice(0, 6),
      upcomingPengumuman,
    };
  }

  getLaporanSkdn(bulanRaw?: string): LaporanSkdnResponse {
    const bidan =
      Array.from(this.users.values()).find((u) => u.role === 'bidan' && u.aktif) ??
      Array.from(this.users.values()).find((u) => u.role === 'admin' && u.aktif);
    const sasaranList = Array.from(this.sasaran.values()).map((s) => this.hydrateSasaran(s));
    const sesiList = Array.from(this.sesiPosyandu.values());
    const kunjunganList = Array.from(this.kunjungan.values()).map((k) => ({
      id: k.id,
      sesi_id: k.sesi_id,
      sasaran_id: k.sasaran_id,
      pengukuran: this.pengukuran.get(k.id) ?? null,
      hasilGizi: this.hasilGizi.get(k.id) ?? null,
      pemeriksaanIbu: this.pemeriksaanIbu.get(k.id) ?? null,
      konselingRujukan: Boolean(this.konselingMeja4.get(k.id)?.rujukan),
    }));

    return buildLaporanSkdn({
      bulan: bulanRaw || new Date().toISOString().slice(0, 7),
      bidanNama: bidan?.nama || 'Bidan Desa',
      sasaranList,
      sesiList,
      kunjunganList,
      imunisasiMaster: Array.from(this.imunisasiMaster.values()),
      imunisasiRiwayat: Array.from(this.imunisasiRiwayat.values()),
      vitaminRiwayat: Array.from(this.vitaminRiwayat.values()),
    });
  }

  getParentPortalSummary(userId: string): PortalSummaryResponse {
    const linkedIds = new Set(
      this.parentLinks.filter((pl) => pl.user_id === userId).map((pl) => pl.sasaran_id)
    );
    const today = new Date().toISOString().slice(0, 10);
    const masterList = Array.from(this.imunisasiMaster.values()).sort(
      (a, b) => a.urutan - b.urutan
    );
    const masterMap = new Map(masterList.map((m) => [m.id, m]));
    const publishedArticles = this.listArtikel(false);
    const sesiMap = new Map(Array.from(this.sesiPosyandu.values()).map((s) => [s.id, s]));

    const children: PortalChildSummary[] = [];

    for (const s of this.sasaran.values()) {
      if (!linkedIds.has(s.id) || s.kategori !== 'balita') continue;
      const bd = this.balitaDetails.get(s.id);
      const umur = hitungUmurBulan(s.tgl_lahir, today);

      const childVisits = Array.from(this.kunjungan.values())
        .filter((k) => k.sasaran_id === s.id)
        .map((k) => ({
          kunjungan: k,
          tanggal: sesiMap.get(k.sesi_id)?.tanggal ?? k.waktu_hadir.slice(0, 10),
        }))
        .sort((a, b) => b.tanggal.localeCompare(a.tanggal));

      let latestMeasurement: PortalChildSummary['latestMeasurement'] = null;
      let latestPengObj: PengukuranRecord | null = null;
      let latestHgObj: HasilGiziRecord | null = null;
      for (const cv of childVisits) {
        const p = this.pengukuran.get(cv.kunjungan.id);
        if (p) {
          const hg = this.hasilGizi.get(cv.kunjungan.id) ?? null;
          latestPengObj = p;
          latestHgObj = hg;
          latestMeasurement = {
            tanggal: cv.tanggal,
            bb_kg: p.bb_kg,
            tb_cm: p.tb_cm,
            kenaikan_bb_gram: hg?.kenaikan_bb_gram ?? null,
            status_nt: hg?.status_nt ?? null,
            z_bbu: hg?.z_bbu ?? null,
            z_tbu: hg?.z_tbu ?? null,
            z_bbtb: hg?.z_bbtb ?? null,
            status_bbu: hg?.status_bbu ?? null,
            status_tbu: hg?.status_tbu ?? null,
            status_bbtb: hg?.status_bbtb ?? null,
            flag_2t: Boolean(hg?.flag_2t),
            flag_bgm: Boolean(hg?.flag_bgm),
          };
          break;
        }
      }

      let latestKonseling: PortalChildSummary['latestKonseling'] = null;
      for (const cv of childVisits) {
        const kons = this.konselingMeja4.get(cv.kunjungan.id);
        if (kons) {
          latestKonseling = {
            tanggal: cv.tanggal,
            topik: kons.topik,
            catatan: kons.catatan,
            rujukan: kons.rujukan,
            tujuan_rujukan: kons.tujuan_rujukan,
          };
          break;
        }
      }

      const imRiw = Array.from(this.imunisasiRiwayat.values())
        .filter((r) => r.sasaran_id === s.id)
        .sort((a, b) => b.tanggal_diberikan.localeCompare(a.tanggal_diberikan));
      const imEval = evaluasiStatusImunisasi(umur.bulanPenuh, masterList, imRiw);

      const terlewatList = imEval
        .filter((e) => e.status === 'terlewat')
        .map((e) => e.nama);
      const berikutnyaList = imEval
        .filter((e) => e.status === 'direkomendasikan_sekarang')
        .map((e) => e.nama);
      const sudahCount = imEval.filter((e) => e.status === 'sudah_diberikan').length;

      const vitRiw = Array.from(this.vitaminRiwayat.values())
        .filter((v) => v.sasaran_id === s.id)
        .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
        .slice(0, 4)
        .map((v) => ({ jenis: v.jenis, tanggal: v.tanggal }));

      const { rekomendasiArtikel } = rekomendasikanArtikelUntukKunjungan({
        kategoriSasaran: s.kategori,
        umurBulan: umur.bulanPenuh,
        pengukuran: latestPengObj,
        hasilGizi: latestHgObj,
        adaImunisasiTerlewatAtauDue: terlewatList.length > 0 || berikutnyaList.length > 0,
        artikelTerbit: publishedArticles,
      });

      children.push({
        id: s.id,
        nama: s.nama,
        jenis_kelamin: s.jenis_kelamin,
        tgl_lahir: s.tgl_lahir,
        umur_bulan: umur.bulanPenuh,
        rt: s.rt,
        rw: s.rw,
        nama_ibu: bd?.nama_ibu ?? null,
        nik_masked: maskNik(s.nik),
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
        vitaminTerbaru: vitRiw,
        rekomendasiArtikel,
      });
    }

    children.sort((a, b) => a.nama.localeCompare(b.nama, 'id'));

    const activeSession =
      Array.from(this.sesiPosyandu.values()).find((s) => s.status === 'dibuka') ?? null;

    return {
      children,
      activeSession,
      pengumuman: this.listPengumuman(),
      artikel: publishedArticles,
    };
  }

  addAuditLog(userId: string | null, aksi: string, tabel: string, recordId: string | null) {
    this.auditLogs.unshift({
      id: crypto.randomUUID(),
      user_id: userId,
      aksi,
      tabel,
      record_id: recordId,
      waktu: new Date().toISOString(),
    });
    if (this.auditLogs.length > 500) {
      this.auditLogs.length = 500;
    }
  }

  private toPublicProfile(record: PreviewUserRecord): UserProfile {
    const { passwordHash: _ignored, ...profile } = record;
    return profile;
  }
}

export const previewStore = new PreviewMemoryStore();


