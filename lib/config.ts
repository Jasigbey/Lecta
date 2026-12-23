export const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
export const supabaseAnonKey =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.EXPO_PUBLIC_SUPABASE_KEY ||
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  '';

/** False when the build shipped without Supabase variables (e.g. missing EAS environment variables). */
export const isSupabaseConfigured = /^https?:\/\//.test(supabaseUrl) && supabaseAnonKey.length > 20;

export const sentryDsn = process.env.EXPO_PUBLIC_SENTRY_DSN || '';
