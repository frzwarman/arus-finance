/**
 * The worlds behind one site. A normal visit loads nothing of the sample, a
 * look around the sample leaves a real session as it found it, and a build
 * without a database address offers the sample and nothing else.
 */
import { readFileSync } from 'node:fs'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Files of the build: which ones a visit asked for, and which ones cannot be had. */
const FILES = { backend: '@/demo/backend', household: '@/demo/household', people: '@/demo/people', SampleBar: '@/app/SampleBar', ReportsPage: '@/features/reports/ReportsPage' }
const loaded = new Set<string>()
const gone = new Set<string>()

const ME = '99999999-9999-4999-8999-999999999999'
const REAL = 'http://127.0.0.1:9'
const SESSION = JSON.stringify({
  access_token: 'real.token.value', refresh_token: 'real-refresh', token_type: 'bearer', expires_in: 3600, expires_at: 4_102_444_800,
  user: { id: ME, email: 'me@example.com', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
})
const MINE = { 'arus.auth': SESSION, 'arus.workspace': 'ws-real', 'arus.theme': 'dark' }
const WORKSPACE = { id: 'ws-real', name: 'My own money', kind: 'personal', created_by: ME, created_at: '2026-01-01', updated_at: '2026-01-01' }

const answers: Record<string, unknown> = {
  bootstrap_me: { approved: true, email: 'me@example.com' },
  workspace_members: [{ role: 'owner', workspaces: WORKSPACE }],
}
const network = vi.fn(async (input: RequestInfo | URL) => {
  const name = new URL(input instanceof Request ? input.url : input).pathname.split('/').at(-1)!
  return new Response(JSON.stringify(answers[name] ?? []), { status: 200, headers: { 'Content-Type': 'application/json' } })
})

/** What main.tsx does, on a fresh page at this address. `first` runs when the files are there and nothing is drawn yet. */
async function open(path: string, first?: () => Promise<unknown>) {
  window.history.replaceState(null, '', path)
  delete document.documentElement.dataset.sample
  vi.resetModules()
  for (const [name, path] of Object.entries(FILES)) {
    vi.doMock(path, (real) => {
      if (gone.has(name)) throw new TypeError(`Failed to fetch dynamically imported module: /assets/${name}.js`)
      loaded.add(name)
      return real()
    })
  }
  const [{ QueryClientProvider }, { RouterProvider }, { createQueryClient }, { router }, { ThemeProvider }, { AppToaster }, { SessionProvider }] = await Promise.all([
    import('@tanstack/react-query'), import('@tanstack/react-router'), import('@/app/query'), import('@/app/router'), import('@/app/theme'), import('@/app/toaster'), import('@/features/auth/session'),
  ])
  await first?.()
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <ThemeProvider>
        <SessionProvider>
          <RouterProvider router={router} />
          <AppToaster />
        </SessionProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
}
const SLOW = { timeout: 20_000 }
const headline = () => screen.findByRole('heading', { name: 'See where your money flows' }, SLOW)
const home = () => screen.findByRole('heading', { name: /Rumah Tebet/ }, SLOW)
const buttons = () => screen.getAllByRole('button').map((b) => b.textContent || b.getAttribute('aria-label'))
/** Reports is fetched in the background by everybody who is in. */
const nothingOfTheSample = () => expect([...loaded].filter((name) => name !== 'ReportsPage')).toEqual([])

beforeEach(() => {
  vi.restoreAllMocks()
  loaded.clear()
  gone.clear()
  toast.dismiss()
  network.mockClear()
  localStorage.clear()
  sessionStorage.clear()
  vi.stubGlobal('fetch', network)
  vi.stubGlobal('scrollTo', () => {})
  vi.stubEnv('VITE_SUPABASE_URL', REAL)
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon')
})

/** A file still on its way would count as loaded by the next test. */
afterEach(() => vi.dynamicImportSettled())

describe('a normal visit', () => {
  it('shows a stranger the river and the door, and loads nothing of the sample', async () => {
    await open('/')
    await headline()
    expect(buttons()).toEqual(['Continue with Google', 'Look around a sample household', 'Pause the year'])
    nothingOfTheSample()
  }, 30_000)

  it('opens a real session against the real address, and loads nothing of the sample', async () => {
    localStorage.setItem('arus.auth', SESSION)
    await open('/')
    expect(await screen.findByRole('heading', { name: /My own money/ }, SLOW)).toBeInTheDocument()
    expect(network.mock.calls.length).toBeGreaterThan(0)
    for (const [input] of network.mock.calls) expect(String(input instanceof Request ? input.url : input)).toMatch(REAL)
    expect(screen.queryByRole('complementary', { name: 'Sample household' })).not.toBeInTheDocument()
    nothingOfTheSample()
  }, 30_000)

  it('opens an invitation as a letter to one person, without the sample', async () => {
    await open('/invite/some-token')
    expect(await screen.findByRole('button', { name: 'Continue with Google' }, SLOW)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /sample household/ })).not.toBeInTheDocument()
    nothingOfTheSample()
  }, 30_000)
})

describe('a look around the sample', () => {
  it('leaves a real session byte for byte, keeps nothing, and asks no server for anything', async () => {
    for (const [key, value] of Object.entries(MINE)) localStorage.setItem(key, value)

    await open('/demo')
    const bar = await screen.findByRole('complementary', { name: 'Sample household' }, SLOW)
    await home()
    // The address says where you are: a reload stays here, Back leads out, and it can be sent to somebody.
    expect(window.location.pathname).toBe('/demo')
    expect(bar).toHaveTextContent('A reload starts over.')
    expect(within(bar).getByRole('button', { name: 'Use it for real' })).toBeInTheDocument()
    const add = () => screen.queryAllByRole('button', { name: /^Add/ })
    expect(add()).not.toHaveLength(0)

    // Becoming somebody else is a sign-in, the moment a session could be overwritten.
    // Ratna may only look: members see each other's rows, and the owner's comes first.
    await userEvent.click(screen.getByRole('button', { name: 'Ratna, viewer' }))
    expect(await screen.findByText('Hi, Ratna', undefined, SLOW)).toBeInTheDocument()
    await waitFor(() => expect(add()).toHaveLength(0))

    expect({ ...localStorage }).toEqual(MINE)
    expect({ ...sessionStorage }).toEqual({})
    expect(network).not.toHaveBeenCalled()
  }, 60_000)

  it('follows a current of the river to its entries, and back to all of them', async () => {
    await open('/demo')
    const row = await screen.findByRole('link', { name: /^Bills ?Rp/ }, SLOW)
    const total = within(row).getByText(/^Rp/).textContent!.slice(3)
    await userEvent.click(row)
    const only = await screen.findByRole('button', { name: /not only ?Bills/ }, SLOW)
    await waitFor(() => expect(screen.getAllByText(new RegExp(`Rp\\s${total}`))).not.toHaveLength(0), SLOW)
    expect(window.location.pathname).toBe('/demo/transactions')
    await userEvent.click(only)
    await waitFor(() => expect(only).not.toBeInTheDocument())
    expect(window.location.search).toBe('')
  }, 60_000)

  it.each([
    ['an ordinary one makes it a full week', '45000', /^7 days in a row/],
    ['one that puts the month in the red gets the plain line', '90000000', null],
  ])('answers an entry: %s', async (_name, amount, flame) => {
    await open('/demo')
    await home()
    const opener = (await screen.findAllByRole('button', { name: 'Add transaction' }, SLOW))[0]!
    // Only once the figures are there can an entry be too much for them.
    await screen.findByText(/budgets? (is|are) over/, undefined, SLOW)
    await userEvent.click(opener)
    const dialog = within(await screen.findByRole('dialog', undefined, SLOW))
    await userEvent.type(dialog.getByLabelText(/^Amount/), amount)
    await userEvent.click(dialog.getByRole('button', { name: 'Health' }))
    await userEvent.click(dialog.getByRole('button', { name: 'Add transaction' }))
    expect((await screen.findAllByText(/Transaction added/, undefined, SLOW)).length).toBeGreaterThan(0)
    if (flame) expect(screen.getAllByText(flame)).not.toHaveLength(0)
    else expect(screen.queryByText(/days in a row/)).not.toBeInTheDocument()
    // And whoever pressed the button is still there.
    await waitFor(() => expect(opener).toHaveFocus())
  }, 60_000)

  it('starts as well in a browser that refuses to store anything', async () => {
    const refuse = () => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    }
    for (const method of ['getItem', 'setItem', 'removeItem'] as const) vi.spyOn(Storage.prototype, method).mockImplementation(refuse)
    await open('/demo/')
    expect(await home()).toBeInTheDocument()
  }, 30_000)

  it('is every address under /demo, and no other', async () => {
    for (const [path, sample] of Object.entries({
      '/demo': true, '/demo/': true, '/Demo': true, '/demo/reports': true, '/demo?ref=portfolio': true,
      '/': false, '/reports': false, '/demonstration': false, '/invite/demo': false, '/invite/x?next=/demo': false,
    })) {
      window.history.replaceState(null, '', path)
      vi.resetModules()
      expect((await import('@/lib/demo')).isDemo, path).toBe(sample)
    }
  })

  it('says so when its files do not arrive, instead of opening for ever', async () => {
    await open('/demo', async () => {
      const { supabase } = await import('@/lib/supabase')
      vi.spyOn(supabase.auth, 'getSession').mockRejectedValue(new TypeError('Failed to fetch dynamically imported module'))
      // The client reads the same files once more for this, and lets that second failure fall.
      vi.spyOn(supabase.auth, 'onAuthStateChange').mockReturnValue({ data: { subscription: { id: '', callback() {}, unsubscribe() {} } } })
    })
    expect(await screen.findByText('This page did not load', undefined, SLOW)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  }, 30_000)

  it('keeps the app around Reports when its file does not arrive', async () => {
    gone.add('ReportsPage')
    await open('/demo/reports')
    expect(await screen.findByText('This page did not load', undefined, SLOW)).toBeInTheDocument()
    expect(screen.getAllByRole('navigation', { name: 'Main' })).not.toHaveLength(0)
    expect(screen.getAllByRole('link', { name: 'Home' })).not.toHaveLength(0)
  }, 30_000)
})

describe('a build without a database address', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_SUPABASE_URL', '')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '')
  })

  it.each(['/', '/reports'])('offers the sample and nothing else at %s, and asks nobody', async (path) => {
    // Somebody who used the app while it had an address: what is kept in the browser stays as it is.
    for (const [key, value] of Object.entries(MINE)) localStorage.setItem(key, value)
    const { container } = await open(path)
    await headline()
    expect(buttons()).toEqual(['Pause the year', 'Look around a sample household'])
    expect(container.textContent).not.toMatch(/sign in|google|invit|workspace|for real/i)
    await new Promise((done) => setTimeout(done, 300))
    expect(network).not.toHaveBeenCalled()
    expect({ ...localStorage }).toEqual(MINE)
    nothingOfTheSample()
  }, 30_000)

  it('tells somebody with an invitation that sign-in is off, and offers the sample', async () => {
    await open('/invite/some-token')
    expect(await screen.findByRole('heading', { name: 'Sign-in is switched off here' }, SLOW)).toBeInTheDocument()
    expect(buttons()).toEqual(['Look around a sample household'])
    expect(network).not.toHaveBeenCalled()
  }, 30_000)

  it('opens the sample, which does not promise anything real', async () => {
    await open('/demo')
    const bar = await screen.findByRole('complementary', { name: 'Sample household' }, SLOW)
    expect(await home()).toBeInTheDocument()
    expect(within(bar).queryByRole('button', { name: 'Use it for real' })).not.toBeInTheDocument()
    expect(network).not.toHaveBeenCalled()
  }, 30_000)
})

it('draws the same first page before the script as after it', async () => {
  const early = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html').querySelector('#root main')!
  const { container } = await open('/')
  await headline()
  const words = (el: Element) => el.textContent!.replace(/\s/g, '')
  for (const el of early.querySelectorAll('h1, h1 ~ *, p, p *, .band, .band *, svg, path, span')) {
    const same = [...container.querySelectorAll(el.tagName)].filter((e) => e.getAttribute('class') === el.getAttribute('class') && e.getAttribute('d') === el.getAttribute('d'))
    expect(same.map(words), el.outerHTML).toContain(words(el))
  }
}, 30_000)
