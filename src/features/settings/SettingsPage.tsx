import { Link } from '@tanstack/react-router'
import { ArrowRight, Camera, Download, Tags, Trash2, Users } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { useTheme, type Theme } from '@/app/theme'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ErrorState, Skeleton } from '@/components/ui/feedback'
import { Field, Input } from '@/components/ui/field'
import { useSession, useWorkspace } from '@/features/auth/session'
import { messageFor } from '@/lib/errors'
import { useProfile, useUpdateProfile } from './api'
import { fileToAvatarDataUrl } from './avatar'

const THEMES: { value: Theme; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'Match system' },
]

export function SettingsPage() {
  const { userId, email, signOut } = useSession()
  const { active, isOwner } = useWorkspace()
  const { theme, setTheme } = useTheme()

  const profile = useProfile(userId ?? '')
  const update = useUpdateProfile(userId ?? '')
  const [error, setError] = useState<string | null>(null)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const row = profile.data

  return (
    <div className="max-w-2xl space-y-4">
      <div>
        <h1 className="text-ink text-xl font-semibold tracking-tight">Settings</h1>
        <p className="text-ink-soft text-sm">Your account, this workspace, and your data.</p>
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Profile</CardTitle>
            <CardDescription>
              Signed in as {email}. Your email comes from Google and cannot be changed here.
            </CardDescription>
          </div>
        </CardHeader>
        <CardBody>
          {profile.isPending ? <Skeleton className="h-10 w-full" /> : null}
          {profile.error ? (
            <ErrorState
              message={messageFor(profile.error)}
              onRetry={() => void profile.refetch()}
            />
          ) : null}
          {row ? (
            <div className="flex flex-wrap items-start gap-5">
              <div className="flex flex-col items-center gap-2">
                <Avatar
                  src={row.avatar_url}
                  name={row.display_name}
                  email={email}
                  className="size-16 text-lg"
                />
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
                <div className="flex items-center gap-1">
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
                {photoError ? (
                  <p role="alert" className="text-expense max-w-40 text-center text-xs">
                    {photoError}
                  </p>
                ) : null}
              </div>
              <form
                className="flex min-w-56 flex-1 flex-wrap items-end gap-3"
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
                <Field label="Display name" error={error ?? undefined} className="min-w-56 flex-1">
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
            </div>
          ) : null}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Appearance</CardTitle>
            <CardDescription>Applies on this device only.</CardDescription>
          </div>
        </CardHeader>
        <CardBody>
          <div role="radiogroup" aria-label="Theme" className="flex flex-wrap gap-2">
            {THEMES.map((option) => (
              <Button
                key={option.value}
                role="radio"
                aria-checked={theme === option.value}
                variant={theme === option.value ? 'primary' : 'secondary'}
                onClick={() => setTheme(option.value)}
              >
                {option.label}
              </Button>
            ))}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>{active?.name ?? 'Workspace'}</CardTitle>
            <CardDescription>
              {active?.kind === 'personal'
                ? 'Your personal workspace. Nobody else can be invited to it.'
                : 'A shared workspace.'}
            </CardDescription>
          </div>
        </CardHeader>
        <CardBody className="space-y-2">
          <SettingsLink
            to="/settings/categories"
            icon={Tags}
            title="Categories"
            body="Rename, recolour, or archive the categories used for income and expenses."
          />
          <SettingsLink
            to="/settings/workspaces"
            icon={Users}
            title="Workspaces and members"
            body={
              isOwner
                ? 'Create shared workspaces, invite people, and manage roles.'
                : 'See who has access to this workspace.'
            }
          />
          <SettingsLink
            to="/transactions"
            icon={Download}
            title="Export your data"
            body="Download every transaction matching your filters as a CSV file."
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Sign out</CardTitle>
            <CardDescription>
              Signing out clears every cached figure from this browser.
            </CardDescription>
          </div>
        </CardHeader>
        <CardBody>
          <Button variant="secondary" onClick={() => void signOut()}>
            Sign out
          </Button>
        </CardBody>
      </Card>
    </div>
  )
}

function SettingsLink({
  to,
  icon: Icon,
  title,
  body,
}: {
  to: string
  icon: typeof Tags
  title: string
  body: string
}) {
  return (
    <Link
      to={to}
      className="border-line hover:bg-surface-sunken flex items-center gap-3 rounded-[--radius-control] border p-3 transition-colors"
    >
      <span className="bg-surface-sunken text-ink-soft grid size-9 shrink-0 place-items-center rounded-lg">
        <Icon className="size-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="text-ink block text-sm font-medium">{title}</span>
        <span className="text-ink-soft block text-xs">{body}</span>
      </span>
      <ArrowRight className="text-ink-faint size-4 shrink-0" aria-hidden />
    </Link>
  )
}
