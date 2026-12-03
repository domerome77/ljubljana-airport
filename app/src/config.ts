// Build-time configuration read from Vite env variables (public values only — never secrets).
export const config = {
  supabaseUrl: (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '',
  supabaseAnonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '',
};
export const isDemo = !config.supabaseUrl;
