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

/**
 * The columns a client may read from public.invitations. token_hash is
 * withheld by a column-level grant, and Postgres refuses the whole statement
 * when a query names a column the role cannot see -- so `select('*')` on this
 * table is not "everything visible", it is a permission error.
 */
export const INVITATION_COLUMNS =
  'id, workspace_id, email, role, expires_at, accepted_at, accepted_by, revoked_at, created_by, created_at'
