import { Link } from '@tanstack/react-router'
import { ListOrdered, Plus, Target, Wallet } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { AccountDialog } from '@/features/accounts/AccountsPage'

const STEPS = [
  {
    icon: Wallet,
    title: 'Add your accounts',
    body: 'A bank account, cash in your wallet, an e-wallet. Balances are worked out from what you record.',
  },
  {
    icon: ListOrdered,
    title: 'Record what moves',
    body: 'Income, expenses and transfers between your own accounts, in whole rupiah.',
  },
  {
    icon: Target,
    title: 'Set a monthly budget',
    body: 'Give each spending category a limit and watch the progress on your dashboard.',
  },
]

/** First-run screen: shown on the dashboard until the workspace has one account. */
export function Onboarding({
  workspaceId,
  workspaceName,
  canWrite,
}: {
  workspaceId: string
  workspaceName: string
  canWrite: boolean
}) {
  const [creating, setCreating] = useState(false)
  const reduceMotion = useReducedMotion()

  return (
    <Card className="mx-auto max-w-2xl p-6 sm:p-8">
      <span className="bg-accent-strong grid size-11 place-items-center rounded-2xl">
        <svg viewBox="0 0 32 32" className="size-7" aria-hidden>
          <path
            d="M6 20c4-6 6 2 10-4s6 2 10-4"
            stroke="white"
            strokeWidth="3"
            strokeLinecap="round"
            fill="none"
          />
        </svg>
      </span>
      <h1 className="text-ink mt-4 text-2xl font-semibold tracking-tight">Welcome to Arus</h1>
      <p className="text-ink-soft mt-1 text-sm">
        See where your money flows. You are in <span className="text-ink">{workspaceName}</span>, and
        it is empty — three short steps and it will not be.
      </p>

      <ol className="mt-6 space-y-4">
        {STEPS.map((step, i) => (
          <motion.li
            key={step.title}
            className="flex gap-3"
            initial={reduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.06 * i, ease: 'easeOut' }}
          >
            <span className="bg-accent-soft text-accent-ink grid size-9 shrink-0 place-items-center rounded-xl">
              <step.icon className="size-4" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="text-ink block text-sm font-medium">
                {i + 1}. {step.title}
              </span>
              <span className="text-ink-soft block text-sm">{step.body}</span>
            </span>
          </motion.li>
        ))}
      </ol>

      {canWrite ? (
        <div className="mt-6 flex flex-wrap gap-2">
          <Button variant="primary" size="lg" onClick={() => setCreating(true)}>
            <Plus aria-hidden />
            Add your first account
          </Button>
          <Button variant="secondary" size="lg" asChild>
            <Link to="/settings/categories">Review categories</Link>
          </Button>
        </div>
      ) : (
        <p className="text-ink-soft mt-6 text-sm">
          You can view this workspace. An owner or editor has to add the first account.
        </p>
      )}

      <AccountDialog
        open={creating}
        onOpenChange={setCreating}
        workspaceId={workspaceId}
        existing={null}
      />
    </Card>
  )
}
