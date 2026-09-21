/**
 * Turns a Supabase/Postgres error into something a person can act on.
 *
 * Postgres constraint and policy violations surface as codes; the raw message
 * is often either cryptic (`duplicate key value violates unique constraint
 * "accounts_unique_name"`) or leaks schema detail. Map the ones we deliberately
 * raise, fall back to the message for our own RAISE EXCEPTIONs, and never log
 * tokens or record contents.
 */

type MaybeError = {
  code?: string
  message?: string
  details?: string | null
  hint?: string | null
}

const BY_CODE: Record<string, string> = {
  '42501': 'You do not have permission to do that.',
  '23505': 'That already exists.',
  '23503': 'That references something which no longer exists.',
  '23514': 'Some of those values are not allowed.',
  '22023': 'Some of those values are not valid.',
  PGRST301: 'Your session expired. Sign in again.',
}

export function messageFor(error: unknown, fallback = 'Something went wrong.'): string {
  if (!error) return fallback
  const e = error as MaybeError

  // Setup mistake, not a user mistake: GoTrue returns this when the Google
  // provider has not been enabled for the project. Say what to do about it.
  if (e.message?.includes('provider is not enabled')) {
    return 'Google sign-in is not enabled for this Supabase project. An operator must enable it under Authentication -> Providers -> Google.'
  }

  // Errors we raise ourselves already read as sentences; prefer them.
  if (e.message && /^[A-Z]/.test(e.message) && !e.message.includes('violates')) {
    return e.message
  }
  const known = e.code ? BY_CODE[e.code] : undefined
  if (known) return known
  if (e.message?.includes('Failed to fetch')) {
    return 'Cannot reach the server. Check your connection and try again.'
  }
  return e.message || fallback
}

/** True when the failure is an authorization one, not a transient glitch. */
export function isDenied(error: unknown): boolean {
  return (error as MaybeError)?.code === '42501'
}

export class ConflictError extends Error {
  constructor(message = 'Someone else changed this while you were editing.') {
    super(message)
    this.name = 'ConflictError'
  }
}
