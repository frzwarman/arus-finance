import { createClient } from '@supabase/supabase-js'
import { expect, test, type Page } from '@playwright/test'

/**
 * The one end-to-end path that matters:
 *   sign in -> create accounts -> income -> expense -> transfer -> budget ->
 *   dashboard totals -> CSV export.
 *
 * Google's consent screen cannot be driven from a test, so the sign-in step is
 * performed against a LOCAL Supabase with an email/password user and the
 * resulting session is handed to the app exactly as the OAuth callback would.
 * Everything after that -- RLS, RPCs, balances -- is the real thing.
 *
 * Requires a local stack (`npm run db:start`) and:
 *   E2E_SUPABASE_URL, E2E_SUPABASE_ANON_KEY, E2E_SUPABASE_SERVICE_ROLE_KEY
 * Never point these at production.
 */
const URL_ = process.env.E2E_SUPABASE_URL
const ANON = process.env.E2E_SUPABASE_ANON_KEY
const SERVICE = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY

test.skip(
  !URL_ || !ANON || !SERVICE,
  'Set E2E_SUPABASE_URL / _ANON_KEY / _SERVICE_ROLE_KEY against a local Supabase to run E2E.',
)

const EMAIL = `e2e-${Date.now()}@example.test`
const PASSWORD = 'e2e-password-not-a-secret'
const STORAGE_KEY = 'arus.auth'

/** Allowlists the address (the operator step) and returns a real session. */
async function bootstrapSession() {
  const admin = createClient(URL_!, SERVICE!, { auth: { persistSession: false } })
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: EMAIL,
    password: PASSWORD,
    email_confirm: true,
  })
  if (createError) throw createError

  // This is the documented bootstrap: an operator writes the allowlist row.
  const { error: allowError } = await admin
    .from('approved_emails')
    .insert({ email: EMAIL, note: 'playwright' })
  if (allowError) throw allowError

  const anon = createClient(URL_!, ANON!, { auth: { persistSession: false } })
  const { data, error } = await anon.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })
  if (error || !data.session) throw error ?? new Error('No session')
  return { session: data.session, userId: created.user.id, admin }
}

async function openApp(page: Page, session: unknown) {
  await page.addInitScript(
    ([key, value]) => window.localStorage.setItem(key as string, value as string),
    [STORAGE_KEY, JSON.stringify(session)] as const,
  )
  await page.goto('/')
}

test('a new member can set up their money and read it back', async ({ page }) => {
  const { session, admin } = await bootstrapSession()
  await openApp(page, session)

  // --- signed in, and the personal workspace exists -------------------------
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()

  // --- first run shows onboarding, not an empty dashboard -------------------
  await expect(page.getByRole('heading', { name: 'Welcome to Arus' })).toBeVisible()
  await expect(page.getByText('See where your money flows')).toBeVisible()

  // --- two accounts --------------------------------------------------------
  await page.getByRole('link', { name: 'Accounts' }).click()
  for (const [name, opening] of [
    ['Bank', '1000000'],
    ['Cash', '0'],
  ] as const) {
    await page.getByRole('button', { name: 'New account' }).first().click()
    await page.getByLabel('Name').fill(name)
    await page.getByLabel('Opening balance').fill(opening)
    await page.getByRole('button', { name: 'Create account' }).click()
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible()
  }

  // --- income, expense, transfer -------------------------------------------
  const addTransaction = async (type: 'Income' | 'Expense' | 'Transfer', amount: string) => {
    await page.getByRole('button', { name: 'Add transaction' }).first().click()
    await page.getByRole('button', { name: type }).click()
    await page.getByLabel('Amount').fill(amount)
    return page.getByRole('dialog')
  }

  const income = await addTransaction('Income', '2000000')
  await income.getByLabel('Account').click()
  await page.getByRole('option', { name: 'Bank' }).click()
  await income.getByLabel('Category').click()
  await page.getByRole('option').first().click()
  await page.getByRole('button', { name: 'Add transaction', exact: true }).last().click()
  await expect(page.getByRole('dialog')).toBeHidden()

  const expense = await addTransaction('Expense', '250000')
  await expense.getByLabel('Account').click()
  await page.getByRole('option', { name: 'Bank' }).click()
  await expense.getByLabel('Category').click()
  await page.getByRole('option').first().click()
  await page.getByRole('button', { name: 'Add transaction', exact: true }).last().click()
  await expect(page.getByRole('dialog')).toBeHidden()

  const transfer = await addTransaction('Transfer', '100000')
  await transfer.getByLabel('From account').click()
  await page.getByRole('option', { name: 'Bank' }).click()
  await transfer.getByLabel('To account').click()
  await page.getByRole('option', { name: 'Cash' }).click()
  await page.getByRole('button', { name: 'Add transaction', exact: true }).last().click()
  await expect(page.getByRole('dialog')).toBeHidden()

  // --- a budget ------------------------------------------------------------
  await page.getByRole('link', { name: 'Budgets' }).click()
  await page.getByRole('button', { name: /Set a budget|Set your first budget/ }).first().click()
  await page.getByLabel('Monthly limit').fill('500000')
  await page.getByRole('button', { name: 'Set budget' }).click()
  await expect(page.getByText('Rp 500.000').first()).toBeVisible()

  // --- the numbers the spec pins down --------------------------------------
  await page.getByRole('link', { name: 'Dashboard' }).click()
  await expect(page.getByText('Rp 2.750.000')).toBeVisible() // total balance
  await expect(page.getByText('Rp 2.000.000')).toBeVisible() // income
  await expect(page.getByText('Rp 250.000').first()).toBeVisible() // expenses
  await expect(page.getByText('Rp 1.750.000')).toBeVisible() // net

  await page.getByRole('link', { name: 'Accounts' }).click()
  await expect(page.getByText('Rp 2.650.000')).toBeVisible() // Bank
  await expect(page.getByText('Rp 100.000').first()).toBeVisible() // Cash

  // --- export --------------------------------------------------------------
  await page.getByRole('link', { name: 'Reports' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export CSV' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^arus-.*\.csv$/)

  // --- theme switch --------------------------------------------------------
  await page.getByRole('button', { name: 'Account menu' }).first().click()
  await page.getByRole('menuitemradio', { name: 'Dark' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)

  await admin.from('approved_emails').delete().eq('email', EMAIL)
})
