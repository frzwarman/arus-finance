import { ConflictError } from './errors'

/**
 * Optimistic concurrency.
 *
 * Every update is issued with `.eq('updated_at', <the value the form was
 * loaded with>)`. If someone else saved first, a trigger has already moved
 * updated_at, the WHERE matches nothing, and we surface a conflict instead of
 * silently overwriting their edit.
 */
export function assertUpdated<T>(rows: T[] | null, kind: string): T {
  const row = rows?.[0]
  if (!row) {
    throw new ConflictError(
      `This ${kind} was changed or removed by someone else. Reload and try again.`,
    )
  }
  return row
}

/** Supabase returns `{ data, error }`; unwrap or throw. */
export function unwrap<T>(result: { data: T; error: unknown }): T {
  if (result.error) throw result.error
  return result.data
}
