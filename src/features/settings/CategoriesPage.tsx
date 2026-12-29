import { Archive, ArchiveRestore, Check, Pencil, Plus, Sparkles, Tags, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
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
import { CATEGORY_ICONS, DEFAULT_ICON, ICON_GROUPS } from '@/features/categories/icons'
import { categoryVisual } from '@/features/categories/visual'
import { messageFor } from '@/lib/errors'
import { cn } from '@/lib/utils'
import type { Category, CategoryKind } from '@/types/database'

// Stored as-is in categories.color, so they stay hex; IconTile tints them.
// The first nine are the old palette, so colours already saved still match.
const COLOURS: [hex: string, label: string][] = [
  ['#ef4444', 'Red'],
  ['#f97316', 'Orange'],
  ['#f59e0b', 'Amber'],
  ['#22c55e', 'Green'],
  ['#0d9488', 'Teal'],
  ['#0ea5e9', 'Sky'],
  ['#3b82f6', 'Blue'],
  ['#6366f1', 'Indigo'],
  ['#8b5cf6', 'Violet'],
  ['#ec4899', 'Pink'],
  ['#a16207', 'Brown'],
  ['#64748b', 'Slate'],
]

const KINDS: { value: CategoryKind; label: string; icon: LucideIcon }[] = [
  { value: 'expense', label: 'Expenses', icon: TYPE_META.expense.icon },
  { value: 'income', label: 'Income', icon: TYPE_META.income.icon },
]

/** Icons alone: no colour, so the choice reads as a shape; the pick is inverted. */
const ICON_BUTTON =
  'pressable text-ink-soft hover:bg-surface-sunken hover:text-ink aria-pressed:bg-ink aria-pressed:text-surface-raised ' +
  'grid aspect-square place-items-center rounded-tile [&_svg]:size-5'

/** Colours alone: plain dots, the pick ringed and ticked. */
const DOT =
  'pressable grid size-9 place-items-center rounded-full ring-offset-2 ring-offset-surface-raised ' +
  'aria-pressed:ring-2 aria-pressed:ring-ink [&_svg]:size-4'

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
    <div className="space-y-4">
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

      <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-6">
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
      </div>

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
  // An icon the picker does not offer already draws as the default, so start there.
  const [icon, setIcon] = useState(category && CATEGORY_ICONS.has(category.icon) ? category.icon : DEFAULT_ICON)
  // null = no colour of its own: the category takes its automatic tone.
  const [color, setColor] = useState<string | null>(category?.color ?? null)
  const [error, setError] = useState<string | null>(null)
  const pending = create.isPending || update.isPending

  const preview = categoryVisual({ name: name.trim(), kind, icon, color })
  // A colour saved earlier that is not on the palette stays pickable, so editing never loses it.
  const colours: [string, string][] =
    category?.color && !COLOURS.some(([hex]) => hex === category.color)
      ? [[category.color, 'Current colour'], ...COLOURS]
      : COLOURS

  // When editing, scroll the icon list to the current pick.
  const iconList = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const list = iconList.current
    const picked = list?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (list && picked) list.scrollTop = picked.offsetTop - (list.clientHeight - picked.offsetHeight) / 2
  }, [])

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
            { id: category.id, updatedAt: category.updated_at, name: trimmed, icon, color },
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
            { name: trimmed, kind, icon, color },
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
      {/* How it will look in lists, updating as the fields change. Pinned to the
          top of the sheet, so it stays in view while picking further down; the
          negative top cancels the sheet's padding so nothing shows above it. */}
      <div className="bg-surface-raised sticky -top-4 z-10 -mx-4 -mt-4 mb-2 px-4 pt-4 pb-3 sm:-top-5 sm:-mx-5 sm:-mt-5 sm:px-5 sm:pt-5">
        <figure aria-label="Preview" className="bg-surface-sunken flex items-center gap-3 rounded-card p-3">
          <IconTile icon={preview.icon} tone={preview.tone} color={preview.color} size="lg" />
          <div className="min-w-0">
            <p className={cn('truncate text-base font-extrabold', name.trim() ? 'text-ink' : 'text-ink-faint')}>
              {name.trim() || 'Category name'}
            </p>
            <p className="text-ink-soft text-xs font-semibold">{kind === 'income' ? 'Income' : 'Expense'}</p>
          </div>
        </figure>
      </div>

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
        <legend className="text-ink text-sm font-semibold">Icon</legend>
        <div
          ref={iconList}
          className="border-line relative mt-2 max-h-56 overflow-y-auto overscroll-contain rounded-tile border p-1.5"
        >
          {ICON_GROUPS.map((group) => (
            <div key={group.label} role="group" aria-label={group.label}>
              <p className="text-ink-faint px-1.5 pt-2 pb-1 text-xs font-semibold" aria-hidden>
                {group.label}
              </p>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1">
                {group.icons.map(([key, , label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-label={label}
                    title={label}
                    aria-pressed={icon === key}
                    onClick={() => setIcon(key)}
                    className={ICON_BUTTON}
                  >
                    <IconGlyph icon={categoryVisual({ name: '', kind, icon: key, color: null }).icon} />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-ink text-sm font-semibold">Colour</legend>
        <div className="mt-2 flex flex-wrap gap-2.5">
          <button
            type="button"
            aria-label="Automatic"
            title="Automatic"
            aria-pressed={color === null}
            onClick={() => setColor(null)}
            className={cn(DOT, 'bg-surface-sunken text-ink-soft')}
          >
            <Sparkles aria-hidden />
          </button>
          {colours.map(([hex, label]) => (
            <button
              key={hex}
              type="button"
              aria-label={label}
              title={label}
              aria-pressed={color === hex}
              onClick={() => setColor(hex)}
              className={cn(DOT, 'text-white')}
              style={{ background: hex }}
            >
              {color === hex ? <Check strokeWidth={3} aria-hidden /> : null}
            </button>
          ))}
        </div>
        <p className="text-ink-faint mt-2 text-xs">Automatic lets Arus pick a tone for you.</p>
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

/** Renders a looked-up icon; a component of its own so the lookup is not a component made mid-render. */
function IconGlyph({ icon: Icon }: { icon: LucideIcon }) {
  return <Icon aria-hidden />
}
