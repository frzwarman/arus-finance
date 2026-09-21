import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

/** False when .env.local has not been filled in; the UI shows setup steps. */
export const isConfigured = Boolean(url && anonKey)

/**
 * The browser only ever holds the publishable (anon) key. Every read and write
 * is authorised by Row Level Security in Postgres, so this key grants nothing
 * on its own. A service-role key must never reach this file.
 */
export const supabase: SupabaseClient<Database> = createClient<Database>(
  url ?? 'http://localhost:54321',
  anonKey ?? 'missing-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'pkce',
      storageKey: 'arus.auth',
    },
  },
)

/** Where Google returns the user. Same origin unless explicitly overridden. */
export function redirectTarget(path = '/'): string {
  const base = import.meta.env.VITE_SITE_URL || window.location.origin
  return new URL(path, base).toString()
}
