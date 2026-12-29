import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { isDemo, sampleClient } from './demo'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

/**
 * False in a build without a database address: nobody can sign in there, and
 * the site offers the sample household and nothing else.
 */
export const isConfigured = Boolean(url && anonKey)

/**
 * The browser only ever holds the publishable (anon) key. Every read and write
 * is authorised by Row Level Security in Postgres, so this key grants nothing
 * on its own. A service-role key must never reach this file.
 */
export const supabase: SupabaseClient<Database> = isDemo
  ? createClient<Database>('https://sample.invalid', 'sample', sampleClient)
  : createClient<Database>(url || 'https://none.invalid', anonKey || 'none', {
      auth: {
        // Without an address there is nobody to ask, and a session kept from before must not try.
        persistSession: isConfigured,
        autoRefreshToken: isConfigured,
        detectSessionInUrl: isConfigured,
        flowType: 'pkce',
        storageKey: 'arus.auth',
      },
    })

/** Where Google returns the user. Same origin unless explicitly overridden. */
export function redirectTarget(path = '/'): string {
  const base = import.meta.env.VITE_SITE_URL || window.location.origin
  return new URL(path, base).toString()
}
