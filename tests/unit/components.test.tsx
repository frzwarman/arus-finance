import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Wallet } from 'lucide-react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { MonthPicker } from '@/app/AppShell'
import { ThemeProvider, useTheme } from '@/app/theme'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/dialog'
import { Badge, EmptyState, ErrorState, ListSkeleton, ProgressBar } from '@/components/ui/feedback'
import { AmountInput, Field } from '@/components/ui/field'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { TransactionRow } from '@/features/transactions/TransactionsPage'
import type { Category, Transaction } from '@/types/database'

describe('ConfirmDialog', () => {
  function Harness({ onConfirm }: { onConfirm: () => void }) {
    const [open, setOpen] = useState(true)
    return (
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Delete transaction?"
        body="This cannot be undone."
        onConfirm={onConfirm}
      />
    )
  }

  it('asks before destroying anything and only fires on confirm', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    render(<Harness onConfirm={onConfirm} />)

    expect(screen.getByRole('alertdialog', { name: 'Delete transaction?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onConfirm).not.toHaveBeenCalled()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('gives the focus back when it closes, also to the button of a menu that is gone by then', async () => {
    const user = userEvent.setup()
    function Page() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button onClick={() => setOpen(true)}>Remove</button>
          <Menu>
            <MenuTrigger>More</MenuTrigger>
            <MenuContent>
              <MenuItem onSelect={() => setOpen(true)}>Delete</MenuItem>
            </MenuContent>
          </Menu>
          <ConfirmDialog open={open} onOpenChange={setOpen} title="Sure?" body="" onConfirm={() => {}} />
        </>
      )
    }
    render(<Page />)
    for (const [button, item] of [['Remove'], ['More', 'Delete']] as const) {
      const opener = screen.getByRole('button', { name: button })
      await user.click(opener)
      if (item) await user.click(await screen.findByRole('menuitem', { name: item }))
      await screen.findByRole('alertdialog')
      await user.keyboard('{Escape}')
      await waitFor(() => expect(opener).toHaveFocus())
    }
  })

  it('runs the destructive action when confirmed', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    render(<Harness onConfirm={onConfirm} />)
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })
})

describe('ErrorState', () => {
  it('is announced and retryable', async () => {
    const user = userEvent.setup()
    const onRetry = vi.fn()
    render(<ErrorState message="Network request failed." onRetry={onRetry} />)

    expect(screen.getByRole('alert')).toHaveTextContent('Network request failed.')
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})

describe('ProgressBar', () => {
  it('exposes the value to assistive tech and clamps overspend', () => {
    render(<ProgressBar value={140} tone="expense" label="Groceries budget" />)
    const bar = screen.getByRole('progressbar', { name: 'Groceries budget' })
    expect(bar).toHaveAttribute('aria-valuenow', '100')
  })
})

describe('Field', () => {
  it('ties label, error and input together', () => {
    render(
      <Field label="Amount" error="Enter a whole rupiah amount." required>
        {(props) => <input {...props} />}
      </Field>,
    )
    const input = screen.getByRole('textbox', { name: /Amount/ })
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('Enter a whole rupiah amount.')
  })
})

describe('meaning is never carried by colour alone', () => {
  it('states the budget status in words next to the bar', () => {
    render(
      <>
        <ProgressBar value={120} tone="expense" label="Dining budget" />
        <Badge tone="expense">Over budget</Badge>
      </>,
    )
    expect(screen.getByText('Over budget')).toBeInTheDocument()
  })

  it('gives an empty list a title, an explanation and a way forward', () => {
    render(
      <EmptyState
        icon={Wallet}
        title="No accounts yet"
        body="Add the cash, bank and e-wallet accounts you actually use."
        action={<button type="button">Add account</button>}
      />,
    )
    expect(screen.getByRole('heading', { name: 'No accounts yet' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add account' })).toBeInTheDocument()
  })
})

describe('Button asChild', () => {
  it('slots onto a link instead of throwing', () => {
    render(
      <Button variant="link" asChild>
        <a href="/transactions">See all</a>
      </Button>,
    )
    const link = screen.getByRole('link', { name: 'See all' })
    expect(link).toHaveAttribute('href', '/transactions')
    expect(link.className).toContain('inline-flex')
  })

  it('still shows the spinner on a real button', () => {
    render(<Button loading>Save</Button>)
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('aria-busy', 'true')
  })
})

describe('loading states', () => {
  it('a busy button keeps its label and refuses clicks', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    const { rerender } = render(<Button onClick={onClick}>Save changes</Button>)

    const idle = screen.getByRole('button', { name: 'Save changes' })
    await user.click(idle)
    expect(onClick).toHaveBeenCalledTimes(1)

    rerender(
      <Button loading onClick={onClick}>
        Save changes
      </Button>,
    )
    // The label must survive: it is the accessible name, and hiding it would
    // leave the button announced as nothing while it works.
    const busy = screen.getByRole('button', { name: 'Save changes' })
    expect(busy).toBeDisabled()
    await user.click(busy)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('a list skeleton is announced and has one placeholder per row', () => {
    render(<ListSkeleton rows={3} />)
    const status = screen.getByRole('status', { name: 'Loading' })
    expect(status.querySelectorAll('.skeleton').length).toBe(3 * 4)
  })

  it('drops the leading tile for lists that have no icon', () => {
    render(<ListSkeleton rows={3} lead={false} />)
    expect(screen.getByRole('status').querySelectorAll('.skeleton').length).toBe(3 * 3)
  })
})

describe('MonthPicker', () => {
  it('jumps straight to a month in another year', async () => {
    const user = userEvent.setup()
    const onPick = vi.fn()
    render(<MonthPicker month="2026-09-01" onPick={onPick} />)

    await user.click(screen.getByRole('button', { name: 'Choose month' }))
    expect(screen.getByRole('option', { name: 'Sep', selected: true })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Previous year' }))
    await user.click(screen.getByRole('option', { name: 'Mar' }))
    expect(onPick).toHaveBeenCalledWith('2025-03-01')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })
})


describe('AmountInput', () => {
  it('formats rupiah as you type and keeps the caret in place', async () => {
    const user = userEvent.setup()
    render(<AmountInput aria-label="Amount" />)
    const input = screen.getByRole('textbox', { name: 'Amount' }) as HTMLInputElement

    await user.type(input, '1500000')
    expect(input.value).toBe('1.500.000')

    // Insert a digit after the first one: "1|.500.000" -> "12.500.000|" would
    // be wrong; the caret must stay after the 2.
    input.setSelectionRange(1, 1)
    await user.keyboard('2')
    expect(input.value).toBe('12.500.000')
    expect(input.selectionStart).toBe(2)
  })

  it('does not throw a comma away', async () => {
    const user = userEvent.setup()
    render(<AmountInput aria-label="Amount" />)
    const input = screen.getByRole('textbox', { name: 'Amount' }) as HTMLInputElement
    await user.type(input, '1500,5')
    expect(input.value).toBe('1.500,5')
  })
})

describe('ThemeProvider', () => {
  it('keeps the browser chrome colour in step with the app theme', async () => {
    const user = userEvent.setup()
    const meta = document.createElement('meta')
    meta.name = 'theme-color'
    document.head.append(meta)
    localStorage.removeItem('arus.theme')

    function Toggle() {
      const { setTheme } = useTheme()
      return <button onClick={() => setTheme('dark')}>Dark</button>
    }
    render(
      <ThemeProvider>
        <Toggle />
      </ThemeProvider>,
    )
    // With no choice made it follows the OS, which the test setup reports as light.
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(meta.content).toBe('#f2f7f4')

    await user.click(screen.getByRole('button', { name: 'Dark' }))
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(meta.content).toBe('#08100d')
    meta.remove()
  })
})

describe('TransactionRow', () => {
  const tx = {
    id: 't1',
    type: 'expense',
    amount: 12,
    occurred_on: '2026-09-01',
    account_id: 'a1',
    category_id: 'c1',
    transfer_account_id: null,
    payee: 'Kopi Kenangan',
    note: 'Team coffee',
  } as Transaction

  function renderRow(canWrite: boolean) {
    const handlers = { onView: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(), onHistory: vi.fn() }
    render(
      <TransactionRow
        tx={tx}
        accountName={new Map([['a1', 'Cash']])}
        categories={new Map([['c1', { id: 'c1', name: 'Food', kind: 'expense', icon: 'utensils', color: null } as Category]])}
        canWrite={canWrite}
        {...handlers}
      />,
    )
    return handlers
  }

  it('shows payee and note, and routes the overflow menu to the right action', async () => {
    const user = userEvent.setup()
    const { onView, onEdit, onDelete } = renderRow(true)
    expect(screen.getByText('Kopi Kenangan')).toBeInTheDocument()
    expect(screen.getByText('Team coffee')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Kopi Kenangan/ }))
    expect(onView).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Actions for Kopi Kenangan' }))
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }))
    expect(onDelete).toHaveBeenCalledTimes(1)
    expect(onEdit).not.toHaveBeenCalled()
  })

  it('offers only history to read-only members', async () => {
    const user = userEvent.setup()
    renderRow(false)
    screen.getByRole('button', { name: 'Actions for Kopi Kenangan' }).focus()
    await user.keyboard('{Enter}')
    expect((await screen.findAllByRole('menuitem')).map((i) => i.textContent)).toEqual(['History'])
  })
})
