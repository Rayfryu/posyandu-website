import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function normalizeUrl(raw: string | undefined): string {
  const cleaned = (raw || '').trim().replace(/^["']|["']$/g, '');
  if (!cleaned) return '';
  try {
    return new URL(cleaned).origin;
  } catch {
    return cleaned.replace(/\/+$/, '');
  }
}

const supabaseUrl = normalizeUrl(
  import.meta.env.VITE_SUPABASE_URL || import.meta.env.NEXT_PUBLIC_SUPABASE_URL
);
const supabaseAnonKey = (
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  ''
)
  .trim()
  .replace(/^["']|["']$/g, '');

export const isSupabaseClientConfigured = Boolean(supabaseUrl && supabaseAnonKey);

let cachedClient: SupabaseClient | null = null;

export function getSupabaseBrowserClient(): SupabaseClient | null {
  if (!isSupabaseClientConfigured) {
    return null;
  }
  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false, // Sesi dikelola aman lewat server HttpOnly cookie
        autoRefreshToken: false,
      },
    });
  }
  return cachedClient;
}
