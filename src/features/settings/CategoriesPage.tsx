import { Archive, ArchiveRestore, Pencil, Plus, Sparkles, Tags, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { TYPE_META } from '@/components/money'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/card'
import { ConfirmDialog, Dialog, DialogContent } from '@/components/ui/dialog'
import { Badge, EmptyState, ErrorState, ListSkeleton } from '@/components/ui/feedback'
import { Field, Input } from '@/components/ui/field'
import { ChipGroup, PageHeader } from '@/components/ui/page'
import { IconTile } from '@/components/ui/tile'
import { useSession, useWorkspace } from '@/features/auth/session'
import { useCategories, useCreateCategory, useUpdateCategory } from '@/features/categories/api'
import { categoryVisual } from '@/features/categories/visual'
import { messageFor } from '@/lib/errors'
import type { Category, CategoryKind } from '@/types/database'

// Stored as-is in categories.color, so they stay hex; IconTile tints them.
const SWATCHES = ['#0d9488', '#0ea5e9', '#6366f1', '#8b5cf6', '#ec4899', '#ef4444', '#f59e0b', '#22c55e', '#64748b']

const KINDS: { value: CategoryKind; label: string; icon: LucideIcon }[] = [
  { value: 'expense', label: 'Expenses', icon: TYPE_META.expense.icon },
  { value: 'income', label: 'Income', icon: TYPE_META.income.icon },
]

const SWATCH =
  'pressable rounded-tile ring-offset-2 ring-offset-surface-raised aria-pressed:ring-2 aria-pressed:ring-ink'

export function CategoriesPage() {
  const { active, canWrite } = useWorkspace()
  const { userId } = useSession()
  const workspaceId = active?.id ?? ''

  const [showArchived, setShowArchived] = useState(false)
  const [editing, setEditing] = useState<Category | 'new' | null>(null)
  const [archiving, setArchiving] = useState<Category | null>(null)

  const categories = useCategories(workspaceId, { includeArchived: showArchived })
  const update = useUpdateCategory(workspaceId)

  const income = (categories.data ?? []).filter((c) => c.kind === 'income')
  const expense = (categories.data ?? []).filter((c) => c.kind === 'expense')

  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader
        title="Categories"
        subtitle="Categories are archived, never deleted, so past transactions keep their meaning."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setShowArchived((v) => !v)}>
              {showArchived ? 'Hide archived' : 'Show archived'}
            </Button>
            {canWrite ? (
              <Button variant="primary" size="sm" onClick={() => setEditing('new')}>
                <Plus aria-hidden />
                New category
              </Button>
            ) : null}
          </>
        }
      />

      {categories.isPending ? (
        <Card>
          <CardBody className="pt-2">
            <ListSkeleton rows={5} />
          </CardBody>
        </Card>
      ) : null}
      {categories.error ? (
        <ErrorState message={messageFor(categories.error)} onRetry={() => void categories.refetch()} />
      ) : null}
      {categories.data?.length === 0 ? (
        <Card>
          <EmptyState
            icon={Tags}
            title="No categories"
            body="Create one to start classifying income and expenses."
            action={
              canWrite ? (
                <Button variant="primary" onClick={() => setEditing('new')}>
                  <Plus aria-hidden />
                  New category
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : null}

      {([
        ['Expense categories', expense],
        ['Income categories', income],
      ] as const).map(([title, rows]) =>
        rows.length > 0 ? (
          <Card key={title}>
            <CardHeader className="justify-start pb-1">
              <CardTitle>{title}</CardTitle>
              <Badge>{rows.length}</Badge>
            </CardHeader>
            <CardBody>
              <ul className="divide-line divide-y">
                {rows.map((category) => {
                  const visual = categoryVisual(category)
                  return (
                    <li key={category.id} className="flex items-center gap-3 py-2.5">
                      <IconTile icon={visual.icon} tone={visual.tone} color={visual.color} />
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <span className="text-ink truncate text-sm font-bold">{category.name}</span>
                        {category.archived_at ? <Badge className="shrink-0">Archived</Badge> : null}
                      </div>
                      {canWrite ? (
                        <span className="flex shrink-0 gap-1">
                          <Button
                            variant="ghost"
                            size="iconSm"
                            aria-label={`Edit ${category.name}`}
                            onClick={() => setEditing(category)}
                          >
                            <Pencil aria-hidden />
                          </Button>
                          <Button
                            variant="ghost"
                            size="iconSm"
                            aria-label={
                              category.archived_at ? `Restore ${category.name}` : `Archive ${category.name}`
                            }
                            onClick={() => setArchiving(category)}
                          >
                            {category.archived_at ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
                          </Button>
                        </span>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            </CardBody>
          </Card>
        ) : null,
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent
          title={editing === 'new' ? 'New category' : 'Edit category'}
          description="Income or expense is fixed when a category is created."
        >
          {editing ? (
            <CategoryForm
              workspaceId={workspaceId}
              userId={userId ?? ''}
              category={editing === 'new' ? null : editing}
              onDone={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={archiving !== null}
        onOpenChange={(open) => !open && setArchiving(null)}
        title={archiving?.archived_at ? 'Restore this category?' : 'Archive this category?'}
        body={
          archiving?.archived_at
            ? `${archiving.name} will be selectable again.`
            : `${archiving?.name ?? ''} will no longer appear when recording transactions. Existing transactions and budgets keep it.`
        }
        confirmLabel={archiving?.archived_at ? 'Restore' : 'Archive'}
        destructive={!archiving?.archived_at}
        loading={update.isPending}
        onConfirm={() => {
          if (!archiving) return
          update.mutate(
            {
              id: archiving.id,
              updatedAt: archiving.updated_at,
              archived_at: archiving.archived_at ? null : new Date().toISOString(),
            },
            {
              onSuccess: () => {
                toast.success(archiving.archived_at ? 'Category restored' : 'Category archived')
                setArchiving(null)
              },
              onError: (error) => toast.error(messageFor(error)),
            },
          )
        }}
      />
    </div>
  )
}

function CategoryForm({
  workspaceId,
  userId,
  category,
  onDone,
}: {
  workspaceId: string
  userId: string
  category: Category | null
  onDone: () => void
}) {
  const create = useCreateCategory(workspaceId, userId)
  const update = useUpdateCategory(workspaceId)

  const [name, setName] = useState(category?.name ?? '')
  const [kind, setKind] = useState<CategoryKind>(category?.kind ?? 'expense')
  // null = no colour of its own: the category takes its automatic tone.
  const [color, setColor] = useState<string | null>(category?.color ?? null)
  const [error, setError] = useState<string | null>(null)
  const pending = create.isPending || update.isPending

  // The swatches preview the real tile as it is typed. A colour saved earlier
  // that is not on the palette stays pickable, so editing never loses it.
  const auto = categoryVisual({ name: name.trim(), kind, icon: category?.icon ?? null, color: null })
  const swatches =
    category?.color && !SWATCHES.includes(category.color) ? [category.color, ...SWATCHES] : SWATCHES

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault()
        const trimmed = name.trim()
        if (!trimmed) return setError('Enter a name')
        if (trimmed.length > 60) return setError('Keep this under 60 characters')
        setError(null)

        const onError = (err: unknown) => setError(messageFor(err))
        if (category) {
          update.mutate(
            { id: category.id, updatedAt: category.updated_at, name: trimmed, color },
            {
              onSuccess: () => {
                toast.success('Category saved')
                onDone()
              },
              onError,
            },
          )
        } else {
          create.mutate(
            { name: trimmed, kind, color },
            {
              onSuccess: () => {
                toast.success('Category created')
                onDone()
              },
              onError,
            },
          )
        }
      }}
    >
      <Field label="Name" required error={error ?? undefined}>
        {(props) => (
          <Input {...props} value={name} maxLength={60} autoFocus onChange={(e) => setName(e.target.value)} />
        )}
      </Field>

      {/* A disabled fieldset disables every chip in it: the kind is fixed once created. */}
      <fieldset disabled={Boolean(category)} className="group">
        <legend className="text-ink text-sm font-semibold">Used for</legend>
        <ChipGroup
          label="Used for"
          value={kind}
          options={KINDS}
          onChange={setKind}
          className="mt-2 group-disabled:opacity-60"
        />
        {category ? (
          <p className="text-ink-faint mt-1.5 text-xs">This cannot change: transactions are tied to it.</p>
        ) : null}
      </fieldset>

      <fieldset>
        <legend className="text-ink text-sm font-semibold">Colour</legend>
        <div className="mt-2 grid w-fit grid-cols-5 gap-2.5">
          <button
            type="button"
            aria-label="No colour"
            aria-pressed={color === null}
            onClick={() => setColor(null)}
            className={SWATCH}
          >
            <IconTile icon={Sparkles} tone={auto.tone} />
          </button>
          {swatches.map((swatch) => (
            <button
              key={swatch}
              type="button"
              aria-label={`Colour ${swatch}`}
              aria-pressed={color === swatch}
              onClick={() => setColor(swatch)}
              className={SWATCH}
            >
              <IconTile icon={auto.icon} color={swatch} />
            </button>
          ))}
        </div>
        <p className="text-ink-faint mt-2 text-xs">The sparkle lets Arus pick a tone for you.</p>
      </fieldset>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={pending}>
          {category ? 'Save category' : 'Create category'}
        </Button>
      </div>
    </form>
  )
}
