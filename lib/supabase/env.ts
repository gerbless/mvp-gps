export type SupabaseEnv = { url: string; anonKey: string };

function required(name: string, value: string | undefined): string {
  if (!value?.trim()) {
    throw new Error(`Missing environment variable: ${name}`);
  }
  return value;
}

export function readSupabaseEnv(values: Partial<SupabaseEnv>): SupabaseEnv {
  return {
    url: required("NEXT_PUBLIC_SUPABASE_URL", values.url),
    anonKey: required("NEXT_PUBLIC_SUPABASE_ANON_KEY", values.anonKey),
  };
}

// Next.js only inlines NEXT_PUBLIC_ variables in the browser bundle when they are
// referenced literally, so they cannot be read through a dynamic key.
export function getSupabaseEnv(): SupabaseEnv {
  return readSupabaseEnv({
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
}
