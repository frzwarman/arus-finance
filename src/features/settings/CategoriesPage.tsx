import { ArchiveRestore, Archive, Pencil, Tags } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/card'
import { ConfirmDialog, Dialog, DialogContent } from '@/components/ui/dialog'
import { Badge, EmptyState, ErrorState, ListSkeleton } from '@/components/ui/feedback'
import {
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/field'
import { useSession, useWorkspace } from '@/features/auth/session'
import { useCategories, useCreateCategory, useUpdateCategory } from '@/features/categories/api'
import { messageFor } from '@/lib/errors'
import type { Category, CategoryKind } from '@/types/database'

const SWATCHES = ['#0d9488', '#0ea5e9', '#6366f1', '#8b5cf6', '#ec4899', '#ef4444', '#f59e0b', '#22c55e', '#64748b']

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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-ink text-xl font-semibold tracking-tight">Categories</h1>
          <p className="text-ink-soft text-sm">
            Categories are archived, never deleted, so past transactions keep their meaning.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setShowArchived((v) => !v)}>
            {showArchived ? 'Hide archived' : 'Show archived'}
          </Button>
          {canWrite ? (
            <Button variant="primary" onClick={() => setEditing('new')}>
              New category
            </Button>
          ) : null}
        </div>
      </div>

      {categories.isPending ? <ListSkeleton /> : null}
      {categories.error ? (
        <ErrorState message={messageFor(categories.error)} onRetry={() => void categories.refetch()} />
      ) : null}
      {categories.data?.length === 0 ? (
        <EmptyState
          icon={Tags}
          title="No categories"
          body="Create one to start classifying income and expenses."
          action={
            canWrite ? (
              <Button variant="primary" onClick={() => setEditing('new')}>
                New category
              </Button>
            ) : undefined
          }
        />
      ) : null}

      {([
        ['Expense categories', expense],
        ['Income categories', income],
      ] as const).map(([title, rows]) =>
        rows.length > 0 ? (
          <Card key={title}>
            <CardHeader>
              <CardTitle>{title}</CardTitle>
              <Badge>{rows.length}</Badge>
            </CardHeader>
            <CardBody>
              <ul className="divide-line divide-y">
                {rows.map((category) => (
                  <li key={category.id} className="flex items-center gap-3 py-2.5">
                    <span
                      className="size-3 shrink-0 rounded-full"
                      style={{ background: category.color ?? '#64748b' }}
                      aria-hidden
                    />
                    <span className="text-ink min-w-0 flex-1 truncate text-sm">{category.name}</span>
                    {category.archived_at ? <Badge>Archived</Badge> : null}
                    {canWrite ? (
                      <span className="flex shrink-0 gap-1">
                        <Button
                          variant="ghost"
                          size="iconSm"
                          aria-label={`Edit ${category.name}`}
                          onClick={() => setEditing(category)}
                        >
                          <Pencil className="size-4" aria-hidden />
                        </Button>
                        <Button
                          variant="ghost"
                          size="iconSm"
                          aria-label={
                            category.archived_at ? `Restore ${category.name}` : `Archive ${category.name}`
                          }
                          onClick={() => setArchiving(category)}
                        >
                          {category.archived_at ? (
                            <ArchiveRestore className="size-4" aria-hidden />
                          ) : (
                            <Archive className="size-4" aria-hidden />
                          )}
                        </Button>
                      </span>
                    ) : null}
                  </li>
                ))}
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
  const [color, setColor] = useState(category?.color ?? SWATCHES[0] ?? '#0d9488')
  const [error, setError] = useState<string | null>(null)
  const pending = create.isPending || update.isPending

  return (
    <form
      className="space-y-4"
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

      <Field
        label="Used for"
        hint={category ? 'This cannot change: transactions are tied to it.' : undefined}
      >
        {(props) => (
          <Select
            value={kind}
            onValueChange={(v) => setKind(v as CategoryKind)}
            disabled={Boolean(category)}
          >
            <SelectTrigger {...props}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="expense">Expenses</SelectItem>
              <SelectItem value="income">Income</SelectItem>
            </SelectContent>
          </Select>
        )}
      </Field>

      <fieldset>
        <legend className="text-ink text-sm font-medium">Colour</legend>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {SWATCHES.map((swatch) => (
            <button
              key={swatch}
              type="button"
              aria-label={`Colour ${swatch}`}
              aria-pressed={color === swatch}
              onClick={() => setColor(swatch)}
              className={`size-8 rounded-full border-2 ${
                color === swatch ? 'border-ink' : 'border-transparent'
              }`}
              style={{ background: swatch }}
            />
          ))}
        </div>
        <p className="text-ink-faint mt-1.5 text-xs">
          Colour is decoration; every figure is also labelled in words.
        </p>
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
