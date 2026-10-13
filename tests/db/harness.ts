import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'

const MIGRATIONS_DIR = join(process.cwd(), 'supabase', 'migrations')
const SHIM = join(process.cwd(), 'tests', 'db', 'supabase-shim.sql')

export type Db = PGlite

/**
 * Boots an in-process Postgres, applies the Supabase shim and then every real
 * migration, in filename order. Tests therefore exercise the exact SQL that
 * ships to production -- no test-only schema.
 */
export async function createDb(): Promise<Db> {
  const db = new PGlite({ extensions: { pgcrypto } })
  await db.waitReady
  await db.exec(readFileSync(SHIM, 'utf8'))

  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort()
  for (const file of files) {
    try {
      await db.exec(readFileSync(join(MIGRATIONS_DIR, file), 'utf8'))
    } catch (error) {
      throw new Error(`Migration ${file} failed: ${(error as Error).message}`)
    }
  }
  return db
}

/** Creates an auth user the way Supabase would after a Google sign-in. */
export async function createUser(db: Db, email: string): Promise<string> {
  const res = await db.query<{ id: string }>(
    'insert into auth.users (email) values ($1) returning id',
    [email.toLowerCase()],
  )
  const row = res.rows[0]
  if (!row) throw new Error(`Could not create auth user ${email}`)
  return row.id
}

export type Actor = { id: string; email: string }

/**
 * Runs `fn` as a signed-in end user: role `authenticated`, with the same
 * request.jwt.claims GUC that PostgREST sets. This is the only way the tests
 * touch data, so every assertion is a statement about production behaviour.
 */
export async function asUser<T>(
  db: Db,
  actor: Actor | null,
  fn: (db: Db) => Promise<T>,
  userMetadata: Record<string, unknown> = { email_verified: true },
): Promise<T> {
  const claims = actor
    ? JSON.stringify({
        sub: actor.id,
        email: actor.email.toLowerCase(),
        role: 'authenticated',
        user_metadata: userMetadata,
      })
    : '{}'

  await db.exec(`set role authenticated; select set_config('request.jwt.claims', ${literal(claims)}, false);`)
  try {
    return await fn(db)
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`)
  }
}

/** Runs `fn` as the operator (superuser), e.g. to seed the allowlist. */
export async function asOperator<T>(db: Db, fn: (db: Db) => Promise<T>): Promise<T> {
  await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`)
  return fn(db)
}

function literal(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

/** Asserts that a statement is rejected, and returns the error for inspection. */
export async function expectDenied(fn: () => Promise<unknown>): Promise<Error> {
  try {
    await fn()
  } catch (error) {
    return error as Error
  }
  throw new Error('Expected the operation to be denied, but it succeeded')
}
