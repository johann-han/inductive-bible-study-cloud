type SupabaseSession = {
  access_token: string;
  user: { id: string; email?: string };
};

type SupabaseBrowserClient = {
  auth: {
    getSession(): Promise<{ data: { session: SupabaseSession | null }; error: { message: string } | null }>;
    signInWithPassword(credentials: { email: string; password: string }): Promise<{ data: { session: SupabaseSession | null }; error: { message: string } | null }>;
    signOut(): Promise<{ error: { message: string } | null }>;
    resetPasswordForEmail(email: string, options?: { redirectTo?: string }): Promise<{ error: { message: string } | null }>;
    updateUser(attributes: { password?: string }): Promise<{ error: { message: string } | null }>;
    onAuthStateChange(callback: (event: string, session: SupabaseSession | null) => void): { data: { subscription: { unsubscribe(): void } } };
  };
};

declare global {
  interface Window {
    supabase?: { createClient(url: string, key: string, options?: unknown): SupabaseBrowserClient };
  }
}

let cachedClient: SupabaseBrowserClient | null = null;
let cachedProject = '';

export function getIbsSupabaseClient(url: string, anonKey: string): SupabaseBrowserClient {
  const projectKey = url.replace(/\/+$/, '') + '|' + anonKey;
  if (cachedClient && cachedProject === projectKey) return cachedClient;
  if (typeof window === 'undefined' || !window.supabase || typeof window.supabase.createClient !== 'function') {
    throw new Error('The account service did not load. Refresh the page and try again.');
  }
  cachedClient = window.supabase.createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  cachedProject = projectKey;
  return cachedClient;
}

export type { SupabaseSession, SupabaseBrowserClient };
