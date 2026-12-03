export type UserRole = 'admin' | 'kader' | 'bidan' | 'orang_tua';

export type KategoriSasaran = 'balita' | 'ibu_hamil' | 'ibu_nifas' | 'lansia';

export type JenisKelamin = 'L' | 'P';

export interface UserProfile {
  id: string;
  nama: string;
  role: UserRole;
  no_hp: string | null;
  email: string | null;
  must_change_password: boolean;
  aktif: boolean;
}

export interface PosyanduSettings {
  id: string;
  nama_posyandu: string;
  alamat: string;
  desa: string;
  kecamatan: string;
  puskesmas_pembina: string;
  logo_url: string | null;
  updated_at?: string;
}

export type AuthMode = 'supabase' | 'preview';

export interface AuthSessionResponse {
  user: UserProfile | null;
  settings: PosyanduSettings;
  mode: AuthMode;
}

export interface BalitaDetail {
  id?: string;
  sasaran_id: string;
  nama_ibu: string;
  nama_ayah: string;
  no_kk: string;
  anak_ke: number | null;
  bb_lahir_kg: number | null;
  pb_lahir_cm: number | null;
  punya_kms: boolean;
}

export interface IbuDetail {
  id?: string;
  sasaran_id: string;
  hpht: string | null;
  hpl: string | null;
  gravida: number | null;
  para: number | null;
  tgl_persalinan: string | null;
  golongan_darah: string | null;
}

export interface ParentLinkSummary {
  user_id: string;
  nama: string;
  no_hp: string;
  must_change_password: boolean;
  aktif: boolean;
}

export interface SasaranRecord {
  id: string;
  kategori: KategoriSasaran;
  nik: string;
  nama: string;
  jenis_kelamin: JenisKelamin;
  tgl_lahir: string;
  alamat: string;
  rt: string;
  rw: string;
  no_hp: string | null;
  status_aktif: boolean;
  created_at: string;
  updated_at: string;
  balita_detail?: BalitaDetail | null;
  ibu_detail?: IbuDetail | null;
  parent_account?: ParentLinkSummary | null;
}

export interface ParentAccountResult {
  user_id: string;
  nama: string;
  no_hp: string;
  sasaran_id: string;
  sasaran_nama: string;
  sudah_ada_sebelumnya: boolean;
  pin_awal: string | null;
}

export type StatusSesi = 'dibuka' | 'ditutup';

export interface SesiPosyandu {
  id: string;
  tanggal: string;
  status: StatusSesi;
  keterangan: string;
  created_at: string;
  updated_at: string;
}

export interface KunjunganProgres {
  id: string;
  sesi_id: string;
  sasaran_id: string;
  waktu_hadir: string;
  selesai_meja5: boolean;
  sudah_ditimbang: boolean;
  sudah_dicatat_kms: boolean;
  sudah_konseling: boolean;
  sudah_meja5: boolean;
  sasaran: {
    id: string;
    kategori: KategoriSasaran;
    nik: string;
    nama: string;
    jenis_kelamin: JenisKelamin;
    tgl_lahir: string;
    rt: string;
    rw: string;
    nama_ibu?: string | null;
  };
}

export type CaraUkur = 'berbaring' | 'berdiri';
export type StatusNTKode = 'N' | 'T' | 'O' | 'B';

export interface PengukuranRecord {
  id: string;
  kunjungan_id: string;
  bb_kg: number | null;
  tb_cm: number | null;
  cara_ukur: CaraUkur | null;
  lingkar_kepala_cm: number | null;
  lila_cm: number | null;
  tekanan_darah_sistol: number | null;
  tekanan_darah_diastol: number | null;
  gula_darah: number | null;
  tfu_cm: number | null;
  djj: number | null;
  catatan: string;
  created_at: string;
  updated_at: string;
}

export interface HasilGiziRecord {
  id: string;
  kunjungan_id: string;
  umur_bulan: number;
  z_bbu: number | null;
  z_tbu: number | null;
  z_bbtb: number | null;
  status_bbu: string | null;
  status_tbu: string | null;
  status_bbtb: string | null;
  kenaikan_bb_gram: number | null;
  status_nt: StatusNTKode | null;
  flag_2t: boolean;
  flag_bgm: boolean;
  dihitung_at: string;
}

export interface Meja2QueueItem {
  kunjungan_id: string;
  sesi_id: string;
  waktu_hadir: string;
  umur_bulan: number;
  kbm_gram: number | null;
  sasaran: {
    id: string;
    kategori: KategoriSasaran;
    nik: string;
    nama: string;
    jenis_kelamin: JenisKelamin;
    tgl_lahir: string;
    rt: string;
    rw: string;
    nama_ibu?: string | null;
  };
  previousMeasurement: {
    tanggal: string;
    bb_kg: number | null;
    tb_cm: number | null;
    status_nt: StatusNTKode | null;
  } | null;
  currentMeasurement: PengukuranRecord | null;
  currentHasilGizi: HasilGiziRecord | null;
}

export interface KbmRuleRow {
  umur_bulan: number;
  kbm_gram: number;
}

export interface WhoLmsBreakdown {
  bbu_L: number;
  bbu_P: number;
  tbu_L: number;
  tbu_P: number;
  bbtb_L: number;
  bbtb_P: number;
}

export interface ReferensiStatusResponse {
  whoLmsCount: number;
  whoLmsBreakdown?: WhoLmsBreakdown;
  kbmRules: KbmRuleRow[];
  imunisasiCount: number;
}

export interface KmsBandPointType {
  nilai_acuan: number;
  sd_neg3: number;
  sd_neg2: number;
  sd_neg1: number;
  sd_0: number;
  sd_pos1: number;
  sd_pos2: number;
  sd_pos3: number;
}

export interface KmsMeasurementPoint {
  kunjungan_id: string;
  sesi_id: string;
  tanggal: string;
  umur_bulan: number;
  bb_kg: number | null;
  tb_cm: number | null;
  cara_ukur: CaraUkur | null;
  lingkar_kepala_cm: number | null;
  lila_cm: number | null;
  catatan: string;
  kbm_gram: number | null;
  z_bbu: number | null;
  z_tbu: number | null;
  z_bbtb: number | null;
  status_bbu: string | null;
  status_tbu: string | null;
  status_bbtb: string | null;
  kenaikan_bb_gram: number | null;
  status_nt: StatusNTKode | null;
  flag_2t: boolean;
  flag_bgm: boolean;
}

export interface KmsDetailResponse {
  child: SasaranRecord;
  whoLmsCount: number;
  lmsBands: {
    bbu: KmsBandPointType[];
    tbu: KmsBandPointType[];
    bbtb: KmsBandPointType[];
  };
  history: KmsMeasurementPoint[];
}

export type JenisVitamin =
  | 'vit_a_biru'
  | 'vit_a_merah'
  | 'obat_cacing'
  | 'tablet_fe'
  | 'vit_a_nifas';

export type JenisPemeriksaanIbu = 'anc' | 'nifas';

export interface ImunisasiMasterRecord {
  id: string;
  kode: string;
  nama: string;
  umur_min_bulan: number;
  umur_maks_bulan: number;
  urutan: number;
  keterangan: string;
}

export interface ImunisasiRiwayatRecord {
  id: string;
  sasaran_id: string;
  imunisasi_id: string;
  tanggal_diberikan: string;
  kunjungan_id: string | null;
  diberikan_oleh: string | null;
  batch_no: string | null;
}

export interface VitaminRiwayatRecord {
  id: string;
  sasaran_id: string;
  jenis: JenisVitamin;
  tanggal: string;
  kunjungan_id: string | null;
}

export interface PemeriksaanIbuDataHasil {
  keluhan?: string;
  hb_gdl?: number | null;
  protein_urin?: string;
  kondisi_ibu?: string;
  tindakan?: string;
}

export interface PemeriksaanIbuRecord {
  id: string;
  kunjungan_id: string;
  jenis: JenisPemeriksaanIbu;
  data_hasil: PemeriksaanIbuDataHasil;
  tablet_fe_diberikan: number;
  rujukan: boolean;
  tujuan_rujukan: string;
  created_at: string;
}

export interface Meja5QueueItem {
  kunjungan_id: string;
  sesi_id: string;
  waktu_hadir: string;
  selesai_meja5: boolean;
  umur_bulan: number;
  sasaran: {
    id: string;
    kategori: KategoriSasaran;
    nik: string;
    nama: string;
    jenis_kelamin: JenisKelamin;
    tgl_lahir: string;
    rt: string;
    rw: string;
    nama_ibu?: string | null;
  };
  pengukuran: PengukuranRecord | null;
  hasilGizi: HasilGiziRecord | null;
  imunisasiRiwayat: ImunisasiRiwayatRecord[];
  vitaminRiwayat: VitaminRiwayatRecord[];
  pemeriksaanIbu: PemeriksaanIbuRecord | null;
}

export interface ImunisasiBalitaSummary {
  sasaran: SasaranRecord;
  umur_bulan: number;
  riwayat: ImunisasiRiwayatRecord[];
}

export interface ImunisasiOverviewResponse {
  master: ImunisasiMasterRecord[];
  balitaList: ImunisasiBalitaSummary[];
}

export type KategoriArtikel = 'gizi' | 'mpasi' | 'asi' | 'imunisasi' | 'lainnya';

export type JenisPengumuman = 'kegiatan' | 'pmt' | 'info';

export interface KonselingMeja4Record {
  id: string;
  kunjungan_id: string;
  topik: string;
  catatan: string;
  rujukan: boolean;
  tujuan_rujukan: string;
  created_at: string;
  updated_at: string;
}

export interface ArtikelRecord {
  id: string;
  judul: string;
  slug: string;
  kategori: KategoriArtikel;
  isi: string;
  gambar_url: string | null;
  terbit: boolean;
  created_at: string;
  updated_at: string;
}

export interface PengumumanRecord {
  id: string;
  judul: string;
  isi: string;
  jenis: JenisPengumuman;
  tanggal_kegiatan: string | null;
  tampil_sampai: string | null;
  created_at: string;
  updated_at: string;
}

export interface Meja4QueueItem {
  kunjungan_id: string;
  sesi_id: string;
  waktu_hadir: string;
  umur_bulan: number;
  sasaran: {
    id: string;
    kategori: KategoriSasaran;
    nik: string;
    nama: string;
    jenis_kelamin: JenisKelamin;
    tgl_lahir: string;
    rt: string;
    rw: string;
    nama_ibu?: string | null;
  };
  pengukuran: PengukuranRecord | null;
  hasilGizi: HasilGiziRecord | null;
  konseling: KonselingMeja4Record | null;
  alasanRekomendasi: string[];
  rekomendasiArtikel: ArtikelRecord[];
}

export type TipePeringatan =
  | 'dua_kali_tidak_naik'
  | 'tidak_hadir'
  | 'imunisasi_terlewat'
  | 'stunting'
  | 'gizi_kurang'
  | 'bgm';

export type StatusPeringatan = 'baru' | 'ditangani';

export interface PeringatanRecord {
  id: string;
  sasaran_id: string;
  sasaran_nama?: string;
  sasaran_kategori?: KategoriSasaran;
  sasaran_rt?: string;
  sasaran_rw?: string;
  tipe: TipePeringatan;
  pesan: string;
  status: StatusPeringatan;
  dibuat_oleh_sistem: boolean;
  ditangani_oleh: string | null;
  ditangani_oleh_nama?: string | null;
  catatan_penanganan: string;
  created_at: string;
  updated_at: string;
}

export interface ManagedUserRecord extends UserProfile {
  created_at?: string;
  linked_children?: Array<{ id: string; nama: string }>;
}

export interface StaffDashboardResponse {
  activeSession: SesiPosyandu | null;
  counts: {
    totalSasaranAktif: number;
    totalBalita: number;
    totalIbu: number;
    totalLansia: number;
    hadirSesiIni: number;
    sudahTimbangSesiIni: number;
    sudahKonselingSesiIni: number;
    selesaiMeja5SesiIni: number;
    peringatanBaru: number;
    imunisasiTerlewatBalita: number;
    penggunaAktif: number;
    whoLmsCount: number;
  };
  recentPeringatan: PeringatanRecord[];
  upcomingPengumuman: PengumumanRecord[];
}

export interface SkdnChildRow {
  sasaran_id: string;
  nama: string;
  jenis_kelamin: JenisKelamin;
  tgl_lahir: string;
  umur_bulan: number;
  rt: string;
  rw: string;
  nama_ibu: string | null;
  punya_kms: boolean;
  hadir: boolean;
  ditimbang: boolean;
  bb_kg: number | null;
  tb_cm: number | null;
  kenaikan_bb_gram: number | null;
  status_nt: StatusNTKode | null;
  z_bbu: number | null;
  z_tbu: number | null;
  z_bbtb: number | null;
  status_bbu: string | null;
  status_tbu: string | null;
  status_bbtb: string | null;
  flag_2t: boolean;
  flag_bgm: boolean;
}

export interface SkdnTrendPoint {
  bulan: string;
  label: string;
  S: number;
  K: number;
  D: number;
  N: number;
  persenDS: number;
  persenND: number;
}

export interface SkdnImunisasiStat {
  id: string;
  kode: string;
  nama: string;
  jumlahBulanIni: number;
  jumlahKumulatif: number;
}

export interface LaporanSkdnResponse {
  bulan: string;
  labelBulan: string;
  bidanNama: string;
  counts: {
    S: number;
    K: number;
    D: number;
    N: number;
    persenDS: number;
    persenND: number;
    persenKS: number;
    statusN: number;
    statusT: number;
    statusO: number;
    statusB: number;
    bgmCount: number;
    duaTCount: number;
    stuntingCount: number;
    giziKurangCount: number;
    ibuHamilHadir: number;
    ibuNifasHadir: number;
    lansiaHadir: number;
    vitaminCount: number;
    pemeriksaanIbuCount: number;
    rujukanCount: number;
  };
  drilldown: {
    S: SkdnChildRow[];
    K: SkdnChildRow[];
    D: SkdnChildRow[];
    N: SkdnChildRow[];
    tidakHadir: SkdnChildRow[];
    tidakNaik: SkdnChildRow[];
    risikoGizi: SkdnChildRow[];
  };
  imunisasiStats: SkdnImunisasiStat[];
  trend6Bulan: SkdnTrendPoint[];
}

export interface PortalChildSummary {
  id: string;
  nama: string;
  jenis_kelamin: JenisKelamin;
  tgl_lahir: string;
  umur_bulan: number;
  rt: string;
  rw: string;
  nama_ibu: string | null;
  nik_masked: string;
  punya_kms: boolean;
  latestMeasurement: {
    tanggal: string;
    bb_kg: number | null;
    tb_cm: number | null;
    kenaikan_bb_gram: number | null;
    status_nt: StatusNTKode | null;
    z_bbu: number | null;
    z_tbu: number | null;
    z_bbtb: number | null;
    status_bbu: string | null;
    status_tbu: string | null;
    status_bbtb: string | null;
    flag_2t: boolean;
    flag_bgm: boolean;
  } | null;
  latestKonseling: {
    tanggal: string;
    topik: string;
    catatan: string;
    rujukan: boolean;
    tujuan_rujukan: string;
  } | null;
  imunisasiSummary: {
    sudahCount: number;
    totalMaster: number;
    terlewatList: string[];
    berikutnyaList: string[];
    riwayatTerbaru: Array<{
      kode: string;
      nama: string;
      tanggal_diberikan: string;
    }>;
  };
  vitaminTerbaru: Array<{
    jenis: JenisVitamin;
    tanggal: string;
  }>;
  rekomendasiArtikel: ArtikelRecord[];
}

export interface PortalSummaryResponse {
  children: PortalChildSummary[];
  activeSession: SesiPosyandu | null;
  pengumuman: PengumumanRecord[];
  artikel: ArtikelRecord[];
}



