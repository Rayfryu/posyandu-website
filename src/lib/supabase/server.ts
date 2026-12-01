import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function normalizeSupabaseUrl(raw: string): string {
  const cleaned = raw.trim().replace(/^["']|["']$/g, '');
  if (!cleaned) return '';
  try {
    const parsed = new URL(cleaned);
    return parsed.origin;
  } catch {
    return cleaned.replace(/\/+$/, '');
  }
}

function cleanSecret(raw: string | undefined): string {
  return (raw || '').trim().replace(/^["']|["']$/g, '');
}

/**
 * Server-side ONLY Supabase clients.
 * JANGAN PERNAH mengimpor file ini dari komponen client (/src/pages, /src/components).
 */
export function getSupabaseEnv() {
  const rawUrl =
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    '';
  const url = normalizeSupabaseUrl(rawUrl);
  const anonKey = cleanSecret(
    process.env.SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  );
  const serviceRoleKey = cleanSecret(
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
  );

  return {
    url,
    anonKey,
    serviceRoleKey,
    isConfigured: Boolean(url && anonKey && serviceRoleKey),
  };
}

export function createSupabaseAdminClient(): SupabaseClient {
  const { url, serviceRoleKey, isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    throw new Error('Supabase server environment variables are not configured.');
  }
  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function createSupabaseAnonServerClient(): SupabaseClient {
  const { url, anonKey } = getSupabaseEnv();
  if (!url || !anonKey) {
    throw new Error('Supabase URL / Anon Key are not configured.');
  }
  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
