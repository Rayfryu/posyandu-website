import { describe, expect, it } from 'vitest';
import { PreviewMemoryStore } from './store';

describe('Isolasi Data Orang Tua (PreviewMemoryStore)', () => {
  it('Orang Tua A hanya melihat anak miliknya dan tidak dapat mengakses anak Orang Tua B atau artikel draft', () => {
    const store = new PreviewMemoryStore();
    const adminRes = store.bootstrapInitialAdmin({
      nama: 'Admin Posyandu',
      email: 'admin@posyandu.local',
      password: 'PasswordKuat123!',
      includeDemoRoles: false,
    });
    const adminId = adminRes.admin.id;

    // Buat 2 balita
    const childA = store.createSasaran(adminId, {
      kategori: 'balita',
      nik: '3201010101240001',
      nama: 'Alya Putri',
      jenis_kelamin: 'P',
      tgl_lahir: '2024-03-15',
      alamat: 'Jl. Mawar 1',
      rt: '01',
      rw: '01',
      no_hp: '081111111111',
      status_aktif: true,
      balita_detail: {
        nama_ibu: 'Ibu Alya',
        nama_ayah: 'Ayah Alya',
        no_kk: '3201010101000001',
        anak_ke: 1,
        bb_lahir_kg: 3.1,
        pb_lahir_cm: 49,
        punya_kms: true,
      },
      buat_akun_ortu: true,
    });

    const childB = store.createSasaran(adminId, {
      kategori: 'balita',
      nik: '3201010101240002',
      nama: 'Bima Putra',
      jenis_kelamin: 'L',
      tgl_lahir: '2024-05-20',
      alamat: 'Jl. Mawar 2',
      rt: '02',
      rw: '01',
      no_hp: '082222222222',
      status_aktif: true,
      balita_detail: {
        nama_ibu: 'Ibu Bima',
        nama_ayah: 'Ayah Bima',
        no_kk: '3201010101000002',
        anak_ke: 1,
        bb_lahir_kg: 3.3,
        pb_lahir_cm: 50,
        punya_kms: true,
      },
      buat_akun_ortu: true,
    });

    // Buat 1 artikel draft yang tidak boleh muncul di portal orang tua
    store.createArtikel(adminId, 'admin', {
      judul: 'Draft Internal Staf',
      slug: 'draft-internal-staf',
      kategori: 'lainnya',
      isi: 'Catatan internal belum terbit.',
      gambar_url: null,
      terbit: false,
    });

    const parentAId = childA.parentAccount!.user_id;
    const parentBId = childB.parentAccount!.user_id;

    expect(store.isParentLinkedToSasaran(parentAId, childA.item.id)).toBe(true);
    expect(store.isParentLinkedToSasaran(parentAId, childB.item.id)).toBe(false);
    expect(store.isParentLinkedToSasaran(parentBId, childA.item.id)).toBe(false);

    const summaryA = store.getParentPortalSummary(parentAId);
    expect(summaryA.children).toHaveLength(1);
    expect(summaryA.children[0].id).toBe(childA.item.id);
    expect(summaryA.children[0].nama).toBe('Alya Putri');
    expect(summaryA.children[0].nik_masked).not.toBe('3201010101240001');
    expect(summaryA.children[0].nik_masked).toContain('*');
    expect(summaryA.artikel.every((a) => a.terbit)).toBe(true);
    expect(summaryA.artikel.some((a) => a.slug === 'draft-internal-staf')).toBe(false);
  });

  it('Menghapus akun orang tua yatim saat semua anak dinonaktifkan/dihapus sehingga daftar ulang memakai nomor HP sama mendapat PIN baru', () => {
    const store = new PreviewMemoryStore();
    const adminRes = store.bootstrapInitialAdmin({
      nama: 'Admin Posyandu',
      email: 'admin@posyandu.local',
      password: 'PasswordKuat123!',
      includeDemoRoles: false,
    });
    const adminId = adminRes.admin.id;

    const first = store.createSasaran(adminId, {
      kategori: 'balita',
      nik: '3201010101240011',
      nama: 'Balita Pertama',
      jenis_kelamin: 'L',
      tgl_lahir: '2024-04-01',
      alamat: 'Jl. Melati',
      rt: '01',
      rw: '01',
      no_hp: '085890580418',
      status_aktif: true,
      balita_detail: {
        nama_ibu: 'Ibu Lama',
        nama_ayah: '',
        no_kk: '',
        anak_ke: 1,
        bb_lahir_kg: null,
        pb_lahir_cm: null,
        punya_kms: true,
      },
      buat_akun_ortu: true,
    });

    const firstParentId = first.parentAccount!.user_id;
    expect(first.parentAccount?.sudah_ada_sebelumnya).toBe(false);
    expect(first.parentAccount?.pin_awal).toMatch(/^\d{6}$/);

    // Nonaktifkan -> hapus anak beserta akun orang tua yatimnya
    store.setSasaranStatus(adminId, first.item.id, false);
    expect(store.getUserById(firstParentId)).toBeNull();

    // Daftarkan balita baru dengan nomor HP yang sama -> harus membuat akun baru + PIN baru
    const second = store.createSasaran(adminId, {
      kategori: 'balita',
      nik: '3201010101240012',
      nama: 'Balita Baru',
      jenis_kelamin: 'L',
      tgl_lahir: '2024-06-01',
      alamat: 'Jl. Melati',
      rt: '01',
      rw: '01',
      no_hp: '085890580418',
      status_aktif: true,
      balita_detail: {
        nama_ibu: 'Ibu Baru',
        nama_ayah: '',
        no_kk: '',
        anak_ke: 1,
        bb_lahir_kg: null,
        pb_lahir_cm: null,
        punya_kms: true,
      },
      buat_akun_ortu: true,
    });

    expect(second.parentAccount?.sudah_ada_sebelumnya).toBe(false);
    expect(second.parentAccount?.nama).toBe('Ibu Baru');
    expect(second.parentAccount?.pin_awal).toMatch(/^\d{6}$/);
  });

  it('Menghitung ulang status gizi & KMS otomatis ketika data WHO LMS diimpor setelah anak ditimbang', () => {
    const store = new PreviewMemoryStore();
    const adminRes = store.bootstrapInitialAdmin({
      nama: 'Admin Posyandu',
      email: 'admin@posyandu.local',
      password: 'PasswordKuat123!',
      includeDemoRoles: false,
    });
    const adminId = adminRes.admin.id;

    const child = store.createSasaran(adminId, {
      kategori: 'balita',
      nik: '3201010101240099',
      nama: 'Rayhan Uji',
      jenis_kelamin: 'L',
      tgl_lahir: '2025-01-01',
      alamat: 'Jl. Melati 9',
      rt: '01',
      rw: '01',
      no_hp: '081234567890',
      status_aktif: true,
      balita_detail: {
        nama_ibu: 'Ibu Rayhan',
        nama_ayah: '',
        no_kk: '',
        anak_ke: 1,
        bb_lahir_kg: 3.3,
        pb_lahir_cm: 50,
        punya_kms: true,
      },
      buat_akun_ortu: false,
    });

    const sesi = store.bukaSesi(adminId, '2025-03-01', 'Posyandu Uji');
    const checkin = store.daftarHadir(adminId, sesi.id, child.item.id);
    const beforeImport = store.upsertPengukuran(adminId, {
      kunjungan_id: checkin.id,
      bb_kg: 5.6,
      tb_cm: 58.4,
      cara_ukur: 'berbaring',
      lingkar_kepala_cm: null,
      lila_cm: null,
      tekanan_darah_sistol: null,
      tekanan_darah_diastol: null,
      gula_darah: null,
      tfu_cm: null,
      djj: null,
      catatan: '',
    });

    expect(beforeImport.whoLmsMissing).toBe(true);
    expect(beforeImport.hasilGizi?.status_bbu).toBeNull();

    // Impor data WHO LMS setelah penimbangan tercatat
    const importRes = store.importWhoLms(adminId, [
      { indikator: 'bbu', jenis_kelamin: 'L', acuan: 'umur_bulan', nilai_acuan: 1, L: 0.2297, M: 4.4709, S: 0.13395 },
      { indikator: 'bbu', jenis_kelamin: 'L', acuan: 'umur_bulan', nilai_acuan: 2, L: 0.197, M: 5.5675, S: 0.12385 },
      { indikator: 'bbu', jenis_kelamin: 'L', acuan: 'umur_bulan', nilai_acuan: 3, L: 0.1738, M: 6.3762, S: 0.11727 },
      { indikator: 'tbu', jenis_kelamin: 'L', acuan: 'umur_bulan', nilai_acuan: 2, L: 1, M: 58.4249, S: 0.03484 },
      { indikator: 'bbtb', jenis_kelamin: 'L', acuan: 'tinggi_cm', nilai_acuan: 58.0, L: -0.3521, M: 5.45, S: 0.085 },
      { indikator: 'bbtb', jenis_kelamin: 'L', acuan: 'tinggi_cm', nilai_acuan: 59.0, L: -0.3521, M: 5.75, S: 0.085 },
    ]);

    expect(importRes.importedCount).toBe(6);
    expect(importRes.recalculatedCount).toBe(1);

    const kms = store.getKmsDetail(child.item.id);
    expect(kms.whoLmsCount).toBe(6);
    expect(kms.lmsBands.bbu.length).toBe(3);
    expect(kms.history[0].z_bbu).not.toBeNull();
    expect(kms.history[0].status_bbu).toBe('Berat badan normal');
    expect(kms.history[0].status_tbu).toBe('Normal');
    expect(kms.history[0].status_bbtb).toBe('Gizi baik');

    const status = store.getReferensiStatus();
    expect(status.whoLmsBreakdown).toEqual({
      bbu_L: 3,
      bbu_P: 0,
      tbu_L: 1,
      tbu_P: 0,
      bbtb_L: 2,
      bbtb_P: 0,
    });
  });
});
