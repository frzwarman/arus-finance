import { Link } from '@tanstack/react-router'
import {
  Camera,
  ChartPie,
  Check,
  ChevronRight,
  Copy,
  Download,
  LogOut,
  Monitor,
  Moon,
  Smartphone,
  Sun,
  Tags,
  Trash2,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useTheme, type Theme } from '@/app/theme'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ErrorState, ListSkeleton, Skeleton } from '@/components/ui/feedback'
import {
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/field'
import { ChipGroup, PageHeader } from '@/components/ui/page'
import { IconTile, type PopTone } from '@/components/ui/tile'
import { useAccounts } from '@/features/accounts/api'
import { useSession, useWorkspace } from '@/features/auth/session'
import { formatTimestamp } from '@/lib/dates'
import { isDemo } from '@/lib/demo'
import { messageFor } from '@/lib/errors'
import {
  useCreateQuickAddToken,
  useForgetQuickAddLayouts,
  useProfile,
  useQuickAddLayouts,
  useQuickAddTokens,
  useRevokeQuickAddToken,
  useUpdateProfile,
} from './api'
import { fileToAvatarDataUrl } from './avatar'

const THEMES: { value: Theme; label: string; icon: LucideIcon }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

type MenuItem = { to: string; label: string; hint: string; icon: LucideIcon; tone: PopTone }

/** On phones this is the "Me" tab: who you are, where everything else lives, and the way out. */
export function SettingsPage() {
  const { userId, email, signOut } = useSession()
  const { active, isOwner, canWrite } = useWorkspace()
  const { theme, setTheme } = useTheme()

  const profile = useProfile(userId ?? '')
  const update = useUpdateProfile(userId ?? '')
  const [error, setError] = useState<string | null>(null)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const row = profile.data
  const name = row?.display_name?.trim() || null

  const menu: MenuItem[] = [
    { to: '/accounts', label: 'Accounts', hint: 'Banks, e-wallets and cash', icon: Wallet, tone: 'ocean' },
    { to: '/settings/categories', label: 'Categories', hint: 'Rename, recolour or archive', icon: Tags, tone: 'bubblegum' },
    {
      to: '/settings/workspaces',
      label: 'Workspaces and members',
      hint: isOwner ? 'Share a workspace and manage roles' : 'See who has access',
      icon: Users,
      tone: 'sky',
    },
    { to: '/reports', label: 'Reports and export', hint: 'Charts and a CSV of your transactions', icon: ChartPie, tone: 'grape' },
  ]

  return (
    <div className="space-y-4">
      <PageHeader title="Settings" />

      {/* Phones: one column. Desktop: two, each stacking on its own, so a tall card
          never leaves a hole beside a short one. */}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Card>
            <CardBody className="pt-4 sm:pt-5">
              {profile.isPending ? (
                <div className="flex items-center gap-4">
                  <Skeleton className="size-[5.375rem] shrink-0 rounded-full" />
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <Skeleton className="h-5 w-36" />
                    <Skeleton className="h-3.5 w-48 max-w-full" />
                  </div>
                </div>
              ) : null}
              {profile.error ? (
                <ErrorState
                  message={messageFor(profile.error)}
                  onRetry={() => void profile.refetch()}
                />
              ) : null}
              {row ? (
                <>
                  <div className="flex items-center gap-4">
                    {/* Jade ring around the photo: the profile-page look. */}
                    <span className="brand-tile shrink-0 rounded-full p-[3px]">
                      <Avatar
                        src={row.avatar_url}
                        name={row.display_name}
                        email={email}
                        className="border-surface-raised size-20 border-[3px] text-2xl font-extrabold"
                      />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 className="text-ink text-xl leading-tight font-extrabold break-words">
                        {name ?? email}
                      </h2>
                      {name ? <p className="text-ink-soft mt-0.5 text-sm break-words">{email}</p> : null}
                      <div className="mt-3 flex items-center gap-1">
                        <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
                          <Camera aria-hidden />
                          Photo
                        </Button>
                        {row.avatar_url ? (
                          <Button
                            variant="ghost"
                            size="iconSm"
                            aria-label="Remove photo"
                            onClick={() => {
                              setPhotoError(null)
                              update.mutate(
                                { avatarUrl: null, updatedAt: row.updated_at },
                                {
                                  onSuccess: () => toast.success('Photo removed'),
                                  onError: (err) => setPhotoError(messageFor(err)),
                                },
                              )
                            }}
                          >
                            <Trash2 aria-hidden />
                          </Button>
                        ) : null}
                      </div>
                    </div>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/*"
                      aria-label="Profile photo"
                      className="sr-only"
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        event.target.value = ''
                        if (!file) return
                        setPhotoError(null)
                        void fileToAvatarDataUrl(file)
                          .then((avatarUrl) =>
                            update.mutateAsync({
                              avatarUrl,
                              updatedAt: row.updated_at,
                            }),
                          )
                          .then(() => toast.success('Photo updated'))
                          .catch((err) => setPhotoError(messageFor(err)))
                      }}
                    />
                  </div>
                  {photoError ? (
                    <p role="alert" className="text-expense mt-3 text-xs font-medium">
                      {photoError}
                    </p>
                  ) : null}

                  <form
                    className="border-line mt-4 flex items-end gap-2 border-t pt-4"
                    onSubmit={(event) => {
                      event.preventDefault()
                      const field = new FormData(event.currentTarget).get('display_name')
                      const trimmed = String(field ?? '').trim()
                      if (trimmed.length > 80) return setError('Keep this under 80 characters')
                      setError(null)
                      update.mutate(
                        { displayName: trimmed || null, updatedAt: row.updated_at },
                        {
                          onSuccess: () => toast.success('Profile saved'),
                          onError: (err) => setError(messageFor(err)),
                        },
                      )
                    }}
                  >
                    <Field label="Display name" error={error ?? undefined} className="min-w-0 flex-1">
                      {(props) => (
                        <Input
                          {...props}
                          name="display_name"
                          key={row.id}
                          defaultValue={row.display_name ?? ''}
                          maxLength={80}
                          autoComplete="name"
                        />
                      )}
                    </Field>
                    <Button type="submit" variant="primary" loading={update.isPending}>
                      Save
                    </Button>
                  </form>
                </>
              ) : null}
            </CardBody>
          </Card>

          <Card>
            <ul className="divide-line divide-y p-2">
              {menu.map((item) => (
                <MenuRow key={item.to} {...item} />
              ))}
            </ul>
          </Card>
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div>
                <CardTitle>Appearance</CardTitle>
                <CardDescription>Applies on this device only.</CardDescription>
              </div>
            </CardHeader>
            <CardBody>
              <ChipGroup
                label="Theme"
                value={theme}
                options={THEMES}
                onChange={setTheme}
              />
            </CardBody>
          </Card>

          {active && canWrite && !isDemo ? <QuickAddCard workspaceId={active.id} /> : null}
        </div>
      </div>

      <div className="pt-2">
        <button
          type="button"
          onClick={() => void signOut()}
          className="pressable bg-expense-soft text-expense flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-bold hover:brightness-[0.97] dark:hover:brightness-110"
        >
          <LogOut className="size-4" aria-hidden />
          {isDemo ? 'Leave the sample' : 'Sign out'}
        </button>
        <p className="text-ink-faint mt-2 text-center text-xs">
          {isDemo ? 'Nothing you changed here is kept.' : 'Signing out clears every cached figure from this browser.'}
        </p>
      </div>
    </div>
  )
}

/**
 * One row of the profile menu. The link's name is just the label; the hint
 * is read as its description, so "Categories" stays "Categories".
 */
function MenuRow({ to, label, hint, icon, tone }: MenuItem) {
  const hintId = useId()
  return (
    <li>
      <Link
        to={to}
        aria-describedby={hintId}
        className="pressable hover:bg-surface-sunken flex min-h-14 items-center gap-3 rounded-tile px-2 py-2.5"
      >
        <IconTile icon={icon} tone={tone} />
        <span className="min-w-0 flex-1">
          <span className="text-ink block text-sm font-bold">{label}</span>
          <span id={hintId} aria-hidden className="text-ink-soft block truncate text-xs">
            {hint}
          </span>
        </span>
        <ChevronRight className="text-ink-faint size-5 shrink-0" aria-hidden />
      </Link>
    </li>
  )
}

const QUICK_ADD_URL = `${import.meta.env.VITE_SUPABASE_URL}/rest/v1/rpc/quick_add`

/**
 * Tokens for the iOS Shortcut that books a transaction from a bank screenshot.
 * The raw token is shown once; only its hash is stored.
 */
function QuickAddCard({ workspaceId }: { workspaceId: string }) {
  const accounts = useAccounts(workspaceId)
  const tokens = useQuickAddTokens(workspaceId)
  const create = useCreateQuickAddToken(workspaceId)
  const revoke = useRevokeQuickAddToken(workspaceId)
  const layouts = useQuickAddLayouts(workspaceId)
  const forget = useForgetQuickAddLayouts(workspaceId)
  const [accountId, setAccountId] = useState('')
  const [token, setToken] = useState<string | null>(null)
  const nameOf = (id: string | null) =>
    id === null ? 'Any account' : (accounts.data?.find((a) => a.id === id)?.name ?? 'Archived account')
  const hasAnyToken = tokens.data?.some((t) => t.account_id === null) ?? false

  return (
    // Home's "Quick add" shortcut lands here; the margin clears the sticky header.
    <Card id="quick-add" className="scroll-mt-20">
      <CardHeader className="pb-3">
        <div>
          <CardTitle>iPhone quick add</CardTitle>
          <CardDescription>
            Log a payment from a bank screenshot with an iOS Shortcut. An any-account token
            learns which account each bank&apos;s receipt belongs to; a single-account token
            always adds to its one account. Tokens stop working if you lose edit access.
          </CardDescription>
        </div>
      </CardHeader>
      <CardBody className="space-y-4">
        {token ? (
          <div className="space-y-3">
            <p className="text-ink-soft text-sm">
              Paste these into your Shortcut. The token is shown once, so create a new one if
              it is lost.
            </p>
            <CopyField label="URL" value={QUICK_ADD_URL} />
            <CopyField label="apikey header" value={import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''} />
            <CopyField label="p_token" value={token} />
            <div className="flex justify-end">
              <Button variant="primary" onClick={() => setToken(null)}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Account" className="min-w-56 flex-1">
              {(props) => (
                <Select value={accountId} onValueChange={setAccountId}>
                  <SelectTrigger {...props}>
                    <SelectValue placeholder="Choose an account" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ANY_ACCOUNT}>Any account (Arus works it out)</SelectItem>
                    {(accounts.data ?? []).map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Button
              variant="primary"
              disabled={!accountId}
              loading={create.isPending}
              onClick={() =>
                create.mutate(accountId === ANY_ACCOUNT ? null : accountId, {
                  onSuccess: setToken,
                  onError: (err) => toast.error(messageFor(err)),
                })
              }
            >
              <Smartphone aria-hidden />
              Create token
            </Button>
            <Button asChild>
              <a href={SHORTCUT_URL} target="_blank" rel="noreferrer">
                <Download aria-hidden />
                Get the Shortcut
              </a>
            </Button>
          </div>
        )}

        {tokens.isPending ? <ListSkeleton rows={1} /> : null}
        {tokens.error ? (
          <ErrorState message={messageFor(tokens.error)} onRetry={() => void tokens.refetch()} />
        ) : null}
        {tokens.data?.length ? (
          <ul className="divide-line border-line divide-y border-t">
            {tokens.data.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-3">
                <IconTile icon={Smartphone} tone="mint" />
                <span className="min-w-0 flex-1">
                  <span className="text-ink block truncate text-sm font-bold">{nameOf(t.account_id)}</span>
                  <span className="text-ink-soft block text-xs">
                    {t.last_used_at ? `Last used ${formatTimestamp(t.last_used_at)}` : 'Never used'}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  size="iconSm"
                  aria-label={`Revoke token for ${nameOf(t.account_id)}`}
                  disabled={revoke.isPending}
                  loading={revoke.isPending && revoke.variables === t.id}
                  onClick={() =>
                    revoke.mutate(t.id, {
                      onSuccess: () => toast.success('Token revoked'),
                      onError: (err) => toast.error(messageFor(err)),
                    })
                  }
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}

        {/* Still shown after the token is revoked, so what was learned can be cleared. */}
        {layouts.data !== undefined && (hasAnyToken || layouts.data > 0) ? (
          <div className="bg-surface-sunken flex items-center justify-between gap-3 rounded-tile px-3 py-2.5">
            <p className="text-ink-soft text-sm">
              {layouts.data === 0
                ? 'No receipt layouts learned yet. The Shortcut asks the first time it sees one.'
                : `Recognises ${layouts.data} receipt layout${layouts.data === 1 ? '' : 's'}.`}
            </p>
            {layouts.data > 0 ? (
              <Button
                variant="ghost"
                size="sm"
                loading={forget.isPending}
                onClick={() =>
                  forget.mutate(undefined, {
                    onSuccess: () => toast.success('Forgotten. The Shortcut will ask again.'),
                    onError: (err) => toast.error(messageFor(err)),
                  })
                }
              >
                Forget
              </Button>
            ) : null}
          </div>
        ) : null}
      </CardBody>
    </Card>
  )
}

/** The account picker's value for an any-account token. */
const ANY_ACCOUNT = '__any__'
const SHORTCUT_URL = 'https://icloud.com/shortcuts/cf4142cfaf914a748c3be83a24ff1037'

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Field label={label}>
      {(props) => (
        <div className="flex gap-2">
          <Input
            {...props}
            readOnly
            value={value}
            className="font-mono"
            onFocus={(e) => e.target.select()}
          />
          <Button
            variant="secondary"
            size="icon"
            aria-label={`Copy ${label}`}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(value)
                setCopied(true)
              } catch {
                toast.error('Copy failed. Select the text and copy it manually.')
              }
            }}
          >
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          </Button>
        </div>
      )}
    </Field>
  )
}
