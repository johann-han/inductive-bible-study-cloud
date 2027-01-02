import { createClient } from '@supabase/supabase-js';

type SupabaseSession = {
  access_token: string;
  user: { id: string; email?: string };
};

type SupabaseBrowserClient = ReturnType<typeof createClient>;

let cachedClient: SupabaseBrowserClient | null = null;
let cachedProject = '';

export function getIbsSupabaseClient(url: string, anonKey: string): SupabaseBrowserClient {
  const projectKey = url.replace(/\/+$/, '') + '|' + anonKey;
  if (cachedClient && cachedProject === projectKey) return cachedClient;

  const projectRef = new URL(url).hostname.split('.')[0];
  cachedClient = createClient(url, anonKey, {
    auth: {
      storageKey: 'sb-' + projectRef + '-auth-token',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  });
  cachedProject = projectKey;
  return cachedClient;
}

export type { SupabaseSession, SupabaseBrowserClient };
