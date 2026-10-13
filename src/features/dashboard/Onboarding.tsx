import { Link } from '@tanstack/react-router'
import { Plus, ReceiptText, Target, Wallet } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useState } from 'react'
import { WaveMark } from '@/components/wave-mark'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { IconTile } from '@/components/ui/tile'
import { AccountDialog } from '@/features/accounts/AccountsPage'

const STEPS = [
  {
    icon: Wallet,
    tone: 'ocean',
    title: 'Add your accounts',
    body: 'A bank account, cash in your wallet, an e-wallet. Balances are worked out from what you record.',
  },
  {
    icon: ReceiptText,
    tone: 'mint',
    title: 'Record what moves',
    body: 'Income, expenses and transfers between your own accounts, in whole rupiah.',
  },
  {
    icon: Target,
    tone: 'tangerine',
    title: 'Set a monthly budget',
    body: 'Give each spending category a limit and watch the progress on Home.',
  },
] as const

/** First-run screen: shown on Home until the workspace has one account. */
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
    <div className="mx-auto max-w-2xl space-y-5">
      <section className="band relative -mx-4 -mt-4 overflow-hidden rounded-b-[2rem] px-5 pt-7 pb-8 sm:-mx-6 sm:px-7 lg:mx-0 lg:mt-0 lg:rounded-card">
        <div className="relative max-w-[62%]">
          <h1 className="text-[1.75rem] leading-tight text-white">Welcome to Arus</h1>
          <p className="mt-2 text-sm text-white/90">
            See where your money flows. You are in <span className="font-bold text-white">{workspaceName}</span>,
            and it is empty for now. Three short steps fix that.
          </p>
        </div>
        <WaveMark onBand className="absolute top-8 right-4 w-28 sm:right-7 sm:w-36" />
      </section>

      <Card className="p-2">
        <ol>
          {STEPS.map((step, i) => (
            <motion.li
              key={step.title}
              className="flex gap-3 rounded-tile p-3"
              initial={reduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: 0.06 * i, ease: 'easeOut' }}
            >
              <IconTile icon={step.icon} tone={step.tone} />
              <span className="min-w-0">
                <span className="text-ink block text-[15px] font-bold">
                  {i + 1}. {step.title}
                </span>
                <span className="text-ink-soft block text-sm">{step.body}</span>
              </span>
            </motion.li>
          ))}
        </ol>
      </Card>

      {canWrite ? (
        <div className="grid gap-2 sm:flex sm:flex-wrap">
          <Button variant="primary" size="lg" onClick={() => setCreating(true)}>
            <Plus aria-hidden />
            Add your first account
          </Button>
          <Button variant="secondary" size="lg" asChild>
            <Link to="/settings/categories">Review categories</Link>
          </Button>
        </div>
      ) : (
        <p className="text-ink-soft text-sm">
          You can view this workspace. An owner or editor has to add the first account.
        </p>
      )}

      <AccountDialog open={creating} onOpenChange={setCreating} workspaceId={workspaceId} existing={null} />
    </div>
  )
}
