/**
 * Route-level smoke tests: every screen is mounted against a stubbed Supabase
 * client, so a crash in any page, shell or dialog fails the suite. This is the
 * closest thing to the Playwright run that can execute without a live project.
 */
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createMemoryHistory, createRouter } from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createQueryClient } from '@/app/query'
import { routeTree } from '@/app/router'
import { ThemeProvider } from '@/app/theme'
import { SessionProvider } from '@/features/auth/session'

const USER = '11111111-1111-4111-8111-111111111111'
const EMAIL = 'demo@example.com'

const backend = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  rpc: {} as Record<string, unknown>,
  /** Every insert/update the screens send, so a test can check the payload. */
  writes: [] as { table: string; op: string; payload: unknown }[],
}))

vi.mock('@/lib/supabase', () => {
  /** Any PostgREST chain resolves to the fixture rows for its table. */
  function chain(rows: Record<string, unknown>[], table: string) {
    const result = { data: rows, error: null, count: rows.length, status: 200 }
    const proxy: unknown = new Proxy(() => {}, {
      get(_target, prop) {
        if (prop === 'insert' || prop === 'update') {
          return (payload: unknown) => (backend.writes.push({ table, op: prop, payload }), proxy)
        }
        if (prop === 'then') {
          return (ok: (v: unknown) => unknown, fail?: (e: unknown) => unknown) =>
            Promise.resolve(result).then(ok, fail)
        }
        if (prop === 'single' || prop === 'maybeSingle') {
          return () => Promise.resolve({ data: rows[0] ?? null, error: null })
        }
        return () => proxy
      },
    })
    return proxy
  }

  const session = {
    access_token: 'stub',
    user: { id: '11111111-1111-4111-8111-111111111111', email: 'demo@example.com' },
  }

  return {
    isConfigured: true,
    redirectTarget: (path = '/') => `http://localhost${path}`,
    supabase: {
      from: (table: string) => chain(backend.tables[table] ?? [], table),
      rpc: (name: string) => Promise.resolve({ data: backend.rpc[name] ?? null, error: null }),
      auth: {
        getSession: () => Promise.resolve({ data: { session }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        signOut: () => Promise.resolve({ error: null }),
        signInWithOAuth: () => Promise.resolve({ error: null }),
      },
    },
  }
})


const STAMPS = { created_at: '2026-09-01T00:00:00Z', updated_at: '2026-09-01T00:00:00Z' }

function fixtures() {
  backend.tables = {
    workspace_members: [
      {
        // One row satisfies both readers: the session provider embeds the
        // workspace, the members list embeds the profile.
        user_id: USER,
        role: 'owner',
        ...STAMPS,
        workspaces: { id: 'ws-1', name: 'Personal', kind: 'personal', created_by: USER, ...STAMPS },
        profiles: { email: EMAIL, display_name: 'Demo User', avatar_url: null },
      },
    ],
    profiles: [
      { id: USER, email: EMAIL, display_name: 'Demo User', avatar_url: null, theme: 'system', ...STAMPS },
    ],
    accounts: [
      {
        id: 'acc-bca',
        workspace_id: 'ws-1',
        name: 'BCA',
        type: 'bank',
        icon: 'bank',
        color: null,
        opening_balance: '1000000',
        opening_date: '2026-01-01',
        archived_at: null,
        created_by: USER,
        ...STAMPS,
      },
    ],
    account_balances: [{ account_id: 'acc-bca', workspace_id: 'ws-1', balance: '2500000' }],
    categories: [
      {
        id: 'cat-food',
        workspace_id: 'ws-1',
        name: 'Groceries',
        kind: 'expense',
        icon: 'tag',
        color: '#f59e0b',
        archived_at: null,
        created_by: USER,
        ...STAMPS,
      },
    ],
    transactions: [
      {
        id: 'tx-1',
        workspace_id: 'ws-1',
        type: 'expense',
        amount: '35000',
        occurred_on: '2026-09-02',
        account_id: 'acc-bca',
        transfer_account_id: null,
        category_id: 'cat-food',
        category_kind: 'expense',
        payee: 'Pasar Minggu',
        note: null,
        client_request_id: 'req-1',
        created_by: USER,
        ...STAMPS,
      },
    ],
    invitations: [],
    audit_events: [],
  }
  backend.rpc = {
    bootstrap_me: { approved: true, email: EMAIL },
    report_totals: [{ income: '5000000', expense: '35000', net: '4965000', txn_count: 1 }],
    budget_progress: [
      {
        budget_id: 'bud-1',
        category_id: 'cat-food',
        category_name: 'Groceries',
        color: '#f59e0b',
        amount: '1500000',
        spent: '35000',
        updated_at: STAMPS.updated_at,
      },
    ],
    monthly_series: [{ month: '2026-09-01', income: '5000000', expense: '35000' }],
    spending_by_category: [
      { category_id: 'cat-food', category_name: 'Groceries', color: '#f59e0b', total: '35000' },
    ],
    accept_invitation: { workspace_id: 'ws-1', role: 'editor' },
  }
}

function renderAt(path: string) {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <ThemeProvider>
        <SessionProvider>
          <RouterProvider router={router} />
        </SessionProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  fixtures()
  backend.writes = []
  localStorage.clear()
})

describe('every route renders for an approved member', () => {
  it('dashboard shows the month totals', async () => {
    renderAt('/')
    expect(await screen.findByRole('heading', { name: 'Personal' })).toBeInTheDocument()
    expect(await screen.findByText('Total balance')).toBeInTheDocument()
    expect(await screen.findByText('Pasar Minggu')).toBeInTheDocument()
  })

  it('transactions lists the row', async () => {
    renderAt('/transactions')
    expect(await screen.findByRole('heading', { name: 'Transactions' })).toBeInTheDocument()
    expect(await screen.findByText('Pasar Minggu')).toBeInTheDocument()
  })

  it('accounts shows the derived balance', async () => {
    renderAt('/accounts')
    expect(await screen.findByRole('heading', { name: 'Accounts' })).toBeInTheDocument()
    expect(await screen.findByText('BCA')).toBeInTheDocument()
  })

  it('budgets shows progress', async () => {
    renderAt('/budgets')
    expect(await screen.findByRole('heading', { name: 'Budgets' })).toBeInTheDocument()
    expect(await screen.findAllByText('Groceries')).not.toHaveLength(0)
  })

  it('reports renders', async () => {
    renderAt('/reports')
    expect(await screen.findByRole('heading', { name: 'Reports' })).toBeInTheDocument()
  })

  it('settings shows the profile with an avatar fallback', async () => {
    renderAt('/settings')
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument()
    expect(await screen.findAllByText('DU')).not.toHaveLength(0)
  })

  it('categories renders', async () => {
    renderAt('/settings/categories')
    expect(await screen.findByRole('heading', { name: 'Categories' })).toBeInTheDocument()
    expect(await screen.findAllByText('Groceries')).not.toHaveLength(0)
  })

  it('workspaces lists the member', async () => {
    renderAt('/settings/workspaces')
    expect(await screen.findAllByText(EMAIL)).not.toHaveLength(0)
  })
})

describe('categories', () => {
  it('builds a new category from separate icon and colour pickers, with a live preview', async () => {
    const user = userEvent.setup()
    renderAt('/settings/categories')
    await user.click(await screen.findByRole('button', { name: 'New category' }))
    const dialog = await screen.findByRole('dialog', { name: 'New category' })

    await user.type(within(dialog).getByLabelText(/^Name/), 'Ngopi')
    await user.click(within(dialog).getByRole('button', { name: 'Coffee' }))
    await user.click(within(dialog).getByRole('button', { name: 'Brown' }))

    const preview = within(dialog).getByRole('figure', { name: 'Preview' })
    expect(within(preview).getByText('Ngopi')).toBeInTheDocument()
    expect(preview.querySelector('.lucide-coffee')).not.toBeNull()
    expect(preview.querySelector('[style*="#a16207"]')).not.toBeNull()

    await user.click(within(dialog).getByRole('button', { name: 'Create category' }))
    await waitFor(() =>
      expect(backend.writes).toContainEqual({
        table: 'categories',
        op: 'insert',
        payload: expect.objectContaining({ name: 'Ngopi', kind: 'expense', icon: 'coffee', color: '#a16207' }),
      }),
    )
  })
})

describe('first run', () => {
  it('replaces the dashboard with onboarding until an account exists', async () => {
    backend.tables.accounts = []
    backend.tables.account_balances = []
    renderAt('/')
    expect(await screen.findByRole('heading', { name: 'Welcome to Arus' })).toBeInTheDocument()
    expect(screen.getByText(/See where your money flows/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Add your first account/ }))
    expect(await screen.findByRole('dialog')).toHaveTextContent('New account')
  })
})

describe('shell', () => {
  it('opens the add-transaction dialog', async () => {
    renderAt('/')
    const add = await screen.findByRole('button', { name: 'Add transaction' })
    await userEvent.click(add)
    expect(await screen.findByRole('dialog')).toHaveTextContent('Add transaction')
  })
})

describe('invitation', () => {
  it('accepts a token and confirms access', async () => {
    renderAt('/invite/tok-123')
    const accept = await screen.findByRole('button', { name: /Accept/i })
    await userEvent.click(accept)
    await waitFor(() => expect(screen.getByText('You are in')).toBeInTheDocument())
  })
})

describe('access gate', () => {
  it('asks an unverified sign-in to verify instead of opening the app', async () => {
    backend.rpc.bootstrap_me = { approved: false, email: EMAIL }
    renderAt('/')
    expect(
      await screen.findByRole('heading', { name: 'Verify your email address' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument()
  })

  it('reports an error if an approved account has no workspace', async () => {
    backend.tables.workspace_members = []
    renderAt('/')
    expect(
      await screen.findByRole('heading', { name: 'Could not check your access' }),
    ).toBeInTheDocument()
    expect(screen.getByText('No workspace was found for your account.')).toBeInTheDocument()
  })
})
