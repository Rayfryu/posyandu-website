import 'dotenv/config';
import { createSupabaseAdminClient, getSupabaseEnv } from '../src/lib/supabase/server';
import type { UserRole } from '../src/lib/types';

interface StaffSeedSpec {
  email: string;
  nama: string;
  role: Extract<UserRole, 'admin' | 'kader' | 'bidan'>;
  no_hp: string;
}

function getStaffSeedSpecs(): StaffSeedSpec[] {
  return [
    {
      email: (process.env.SEED_ADMIN_EMAIL || 'admin@posyandu.local').trim().toLowerCase(),
      nama: (process.env.SEED_ADMIN_NAME || 'Admin Posyandu').trim(),
      role: 'admin',
      no_hp: '081200000001',
    },
    {
      email: (process.env.SEED_KADER_EMAIL || 'kader@posyandu.local').trim().toLowerCase(),
      nama: (process.env.SEED_KADER_NAME || 'Ibu Siti Aminah').trim(),
      role: 'kader',
      no_hp: '081200000002',
    },
    {
      email: (process.env.SEED_BIDAN_EMAIL || 'bidan@posyandu.local').trim().toLowerCase(),
      nama: (process.env.SEED_BIDAN_NAME || 'Bidan Ratna Dewi, A.Md.Keb').trim(),
      role: 'bidan',
      no_hp: '081200000003',
    },
  ];
}

async function findAllAuthUsersByEmail(): Promise<Map<string, string>> {
  const admin = createSupabaseAdminClient();
  const map = new Map<string, string>();
  let page = 1;
  const perPage = 200;

  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) {
      throw new Error(`Gagal membaca daftar user Supabase Auth: ${error.message}`);
    }
    const batch = data?.users ?? [];
    for (const user of batch) {
      if (user.email) {
        map.set(user.email.toLowerCase(), user.id);
      }
    }
    if (batch.length < perPage) break;
    page += 1;
  }

  return map;
}

async function main() {
  const env = getSupabaseEnv();
  if (!env.isConfigured) {
    console.error(
      'Variabel Supabase belum lengkap. Isi VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, dan SUPABASE_SERVICE_ROLE_KEY di .env atau environment shell.'
    );
    process.exit(1);
  }

  const password = process.env.SEED_STAFF_PASSWORD?.trim();
  if (!password || password.length < 8 || password.length > 72) {
    console.error(
      'SEED_STAFF_PASSWORD wajib diisi (8-72 karakter). Contoh:\n  SEED_STAFF_PASSWORD="PasswordKuat123!" npm run seed:users'
    );
    process.exit(1);
  }

  const admin = createSupabaseAdminClient();

  // Pastikan skema public.profiles sudah ada
  const { error: tableCheckErr } = await admin
    .from('profiles')
    .select('id', { count: 'exact', head: true });
  if (tableCheckErr) {
    console.error(
      `Tabel public.profiles belum siap (${tableCheckErr.message}). Jalankan /supabase/migrations/001_init.sql di SQL Editor Supabase terlebih dahulu.`
    );
    process.exit(1);
  }

  const existingByEmail = await findAllAuthUsersByEmail();
  const specs = getStaffSeedSpecs();

  for (const spec of specs) {
    let userId = existingByEmail.get(spec.email);
    let action: 'created' | 'updated' = 'created';

    if (userId) {
      const { error: updErr } = await admin.auth.admin.updateUserById(userId, {
        password,
        email_confirm: true,
        user_metadata: { nama: spec.nama, role: spec.role },
      });
      if (updErr) {
        throw new Error(`Gagal memperbarui akun ${spec.email}: ${updErr.message}`);
      }
      action = 'updated';
    } else {
      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email: spec.email,
        password,
        email_confirm: true,
        user_metadata: { nama: spec.nama, role: spec.role },
      });
      if (createErr || !created.user) {
        throw new Error(`Gagal membuat akun ${spec.email}: ${createErr?.message || 'Unknown error'}`);
      }
      userId = created.user.id;
    }

    const { error: profErr } = await admin.from('profiles').upsert(
      {
        id: userId,
        nama: spec.nama,
        role: spec.role,
        no_hp: spec.no_hp,
        must_change_password: false,
        aktif: true,
      },
      { onConflict: 'id' }
    );
    if (profErr) {
      throw new Error(`Gagal menyimpan profil ${spec.email} ke public.profiles: ${profErr.message}`);
    }

    console.log(`[${action.toUpperCase()}] ${spec.role} -> ${spec.email} (${spec.nama})`);
  }

  console.log('Seed akun staf Supabase selesai.');
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : 'Gagal menjalankan seeder.');
  process.exit(1);
});
