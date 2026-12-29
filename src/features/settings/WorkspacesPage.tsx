import { Check, Copy, House, Mail, Plus, Trash2, UserPlus, Users } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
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
import { PageHeader } from '@/components/ui/page'
import { IconTile } from '@/components/ui/tile'
import { useSession, useWorkspace } from '@/features/auth/session'
import { Face } from '@/features/transactions/TxIcon'
import { formatTimestamp } from '@/lib/dates'
import { messageFor } from '@/lib/errors'
import type { MemberRole } from '@/types/database'
import {
  ROLES,
  useCreateInvitation,
  useCreateSharedWorkspace,
  useInvitations,
  useMembers,
  usePeople,
  useRemoveMember,
  useRenameWorkspace,
  useRevokeInvitation,
  useUpdateMemberRole,
  type Member,
} from '@/features/workspaces/api'

const roleLabel = (role: MemberRole) => ROLES.find((r) => r.value === role)?.label ?? role

export function WorkspacesPage() {
  const { userId, email } = useSession()
  const { workspaces, active, setActive, isOwner } = useWorkspace()
  const workspaceId = active?.id ?? ''
  const shared = active?.kind === 'shared'

  const members = useMembers(workspaceId)
  const people = usePeople(workspaceId)
  const invitations = useInvitations(workspaceId, isOwner && shared)
  const revoke = useRevokeInvitation(workspaceId)
  const removeMember = useRemoveMember(workspaceId)
  const rename = useRenameWorkspace(userId ?? '')

  const [creating, setCreating] = useState(false)
  const [inviting, setInviting] = useState(false)
  const [removing, setRemoving] = useState<Member | null>(null)

  const owners = (members.data ?? []).filter((m) => m.role === 'owner').length
  const live = (invitations.data ?? []).filter(
    (i) => !i.accepted_at && !i.revoked_at && new Date(i.expires_at) > new Date(),
  )

  return (
    <div className="space-y-4">
      <PageHeader
        title="Workspaces"
        subtitle="A personal workspace is yours alone. Shared workspaces have members and roles."
        actions={
          <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
            <Plus aria-hidden />
            New shared workspace
          </Button>
        }
      />

      <div className="grid items-start gap-4 xl:grid-cols-2 xl:gap-6">
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-1">
              <CardTitle>Your workspaces</CardTitle>
            </CardHeader>
            <CardBody>
              <ul className="divide-line divide-y">
                {workspaces.map((workspace) => {
                  const personal = workspace.kind === 'personal'
                  return (
                    <li key={workspace.id} className="flex items-center gap-3 py-3">
                      <IconTile icon={personal ? House : Users} tone={personal ? 'mint' : 'sky'} />
                      <div className="min-w-0 flex-1">
                        <p className="text-ink truncate text-sm font-bold">{workspace.name}</p>
                        <p className="text-ink-soft text-xs">
                          {personal ? 'Personal' : 'Shared'}, {workspace.role}
                        </p>
                      </div>
                      {workspace.id === workspaceId ? (
                        <Badge tone="accent" className="shrink-0">
                          <Check className="size-3" aria-hidden /> Active
                        </Badge>
                      ) : (
                        <Button
                          variant="secondary"
                          size="sm"
                          className="shrink-0"
                          onClick={() => setActive(workspace.id)}
                        >
                          Switch
                        </Button>
                      )}
                    </li>
                  )
                })}
              </ul>
            </CardBody>
          </Card>

          {active ? (
            <Card>
              <CardHeader className="pb-3">
                <div className="min-w-0">
                  <CardTitle className="break-words">Rename “{active.name}”</CardTitle>
                  <CardDescription>
                    {isOwner ? 'Only owners can rename a workspace.' : 'You need the owner role to rename this.'}
                  </CardDescription>
                </div>
              </CardHeader>
              <CardBody>
                {/* Keyed by workspace: switching remounts it, so the field never
                    keeps (or submits) the previous workspace's name. */}
                <form
                  key={active.id}
                  className="flex items-end gap-2"
                  onSubmit={(event) => {
                    event.preventDefault()
                    const trimmed = String(new FormData(event.currentTarget).get('name') ?? '').trim()
                    if (!trimmed) return toast.error('Enter a name')
                    rename.mutate(
                      { id: active.id, name: trimmed, updatedAt: active.updated_at },
                      {
                        onSuccess: () => toast.success('Workspace renamed'),
                        onError: (error) => toast.error(messageFor(error)),
                      },
                    )
                  }}
                >
                  <Field label="Workspace name" className="min-w-0 flex-1">
                    {(props) => (
                      <Input
                        {...props}
                        name="name"
                        defaultValue={active.name}
                        maxLength={80}
                        disabled={!isOwner}
                      />
                    )}
                  </Field>
                  <Button type="submit" variant="primary" disabled={!isOwner} loading={rename.isPending}>
                    Rename
                  </Button>
                </form>
              </CardBody>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-1">
              <div className="min-w-0">
                <CardTitle>Members</CardTitle>
                <CardDescription>
                  {shared
                    ? 'Removing someone ends their access right away.'
                    : 'Just you in here. Create a shared workspace to budget with someone else.'}
                </CardDescription>
              </div>
              {shared && isOwner ? (
                <Button variant="secondary" size="sm" className="shrink-0" onClick={() => setInviting(true)}>
                  <UserPlus aria-hidden />
                  Invite
                </Button>
              ) : null}
            </CardHeader>
            <CardBody>
              {members.isPending ? <ListSkeleton rows={shared ? 2 : 1} /> : null}
              {members.error ? (
                <ErrorState message={messageFor(members.error)} onRetry={() => void members.refetch()} />
              ) : null}
              <ul className="divide-line divide-y">
                {members.data?.map((member) => {
                  const isSelf = member.userId === userId
                  const person = people?.get(member.userId)
                  const lastOwner = member.role === 'owner' && owners === 1
                  return (
                    <li key={member.userId} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                      {/* The same face as on the entries this person wrote down. */}
                      {person ? (
                        <Face person={person} className="size-11 text-base" />
                      ) : (
                        <Avatar
                          src={member.avatarUrl}
                          name={member.displayName}
                          email={member.email}
                          className="size-11 text-sm font-bold"
                        />
                      )}
                      {/* On phones the controls drop under the name, lined up with it. */}
                      <div className="min-w-0 flex-1 max-sm:basis-[calc(100%-3.5rem)]">
                        <p className="text-ink truncate text-sm font-bold">
                          <span>{member.displayName ?? member.email}</span>
                          {isSelf ? <span className="text-ink-soft font-medium"> (you)</span> : null}
                        </p>
                        {member.displayName ? (
                          <p className="text-ink-soft truncate text-xs">{member.email}</p>
                        ) : null}
                      </div>
                      {shared ? (
                        <div className="flex items-center gap-1 max-sm:ml-14">
                          <RoleControl
                            workspaceId={workspaceId}
                            member={member}
                            disabled={!isOwner || lastOwner}
                            hint={lastOwner ? 'A workspace must keep at least one owner.' : undefined}
                          />
                          {isOwner && !lastOwner ? (
                            <Button
                              variant="ghost"
                              size="iconSm"
                              aria-label={`Remove ${member.email}`}
                              onClick={() => setRemoving(member)}
                            >
                              <Trash2 aria-hidden />
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            </CardBody>
          </Card>

          {shared && isOwner ? (
            <Card>
              <CardHeader className="pb-1">
                <div>
                  <CardTitle>Pending invitations</CardTitle>
                  <CardDescription>
                    Each link works once, for the invited address only, and expires.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardBody>
                {invitations.isPending ? <ListSkeleton rows={2} /> : null}
                {invitations.error ? (
                  <ErrorState
                    message={messageFor(invitations.error)}
                    onRetry={() => void invitations.refetch()}
                  />
                ) : null}
                {invitations.data && live.length === 0 ? (
                  <EmptyState
                    icon={Users}
                    title="No pending invitations"
                    body="Invite someone by email address to give them access."
                    action={
                      <Button variant="primary" size="sm" onClick={() => setInviting(true)}>
                        Invite someone
                      </Button>
                    }
                  />
                ) : null}
                <ul className="divide-line divide-y">
                  {live.map((invitation) => (
                    <li key={invitation.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                      <IconTile icon={Mail} tone="sun" />
                      <div className="min-w-0 flex-1 max-sm:basis-[calc(100%-3.5rem)]">
                        <p className="text-ink truncate text-sm font-bold">{invitation.email}</p>
                        <p className="text-ink-soft text-xs">
                          {roleLabel(invitation.role)} · expires {formatTimestamp(invitation.expires_at)}
                        </p>
                      </div>
                      {/* One revoke at a time, and only the row being revoked spins. */}
                      <Button
                        variant="secondary"
                        size="sm"
                        className="shrink-0 max-sm:ml-14"
                        disabled={revoke.isPending}
                        loading={revoke.isPending && revoke.variables === invitation.id}
                        onClick={() =>
                          revoke.mutate(invitation.id, {
                            onSuccess: () => toast.success('Invitation revoked'),
                            onError: (error) => toast.error(messageFor(error)),
                          })
                        }
                      >
                        Revoke
                      </Button>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          ) : null}
        </div>
      </div>

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent
          title="New shared workspace"
          description="You become its owner. Nobody else has access until you invite them."
        >
          <CreateWorkspaceForm userId={userId ?? ''} onDone={() => setCreating(false)} />
        </DialogContent>
      </Dialog>

      <Dialog open={inviting} onOpenChange={setInviting}>
        <DialogContent
          title="Invite someone"
          description={`They must sign in with this exact Google address to join ${active?.name ?? ''}.`}
        >
          <InviteForm workspaceId={workspaceId} ownEmail={email ?? ''} onDone={() => setInviting(false)} />
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Remove this member?"
        body={
          removing
            ? `${removing.email} loses access to this workspace immediately. Transactions they recorded stay.`
            : ''
        }
        confirmLabel="Remove member"
        loading={removeMember.isPending}
        onConfirm={() => {
          if (!removing) return
          removeMember.mutate(removing.userId, {
            onSuccess: () => {
              toast.success('Member removed')
              setRemoving(null)
            },
            onError: (error) => toast.error(messageFor(error)),
          })
        }}
      />
    </div>
  )
}

function RoleControl({
  workspaceId,
  member,
  disabled,
  hint,
}: {
  workspaceId: string
  member: Member
  disabled: boolean
  hint?: string
}) {
  const update = useUpdateMemberRole(workspaceId)
  return (
    <div className="w-36">
      <Select
        value={member.role}
        disabled={disabled || update.isPending}
        onValueChange={(role) =>
          update.mutate(
            { userId: member.userId, role: role as MemberRole, updatedAt: member.updatedAt },
            {
              onSuccess: () => toast.success('Role updated'),
              onError: (error) => toast.error(messageFor(error)),
            },
          )
        }
      >
        <SelectTrigger aria-label={`Role for ${member.email}`} title={hint}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {ROLES.map((role) => (
            <SelectItem key={role.value} value={role.value}>
              {role.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function CreateWorkspaceForm({ userId, onDone }: { userId: string; onDone: () => void }) {
  const create = useCreateSharedWorkspace(userId)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        const trimmed = name.trim()
        if (!trimmed) return setError('Enter a name')
        setError(null)
        create.mutate(trimmed, {
          onSuccess: () => {
            toast.success('Workspace created')
            onDone()
          },
          onError: (err) => setError(messageFor(err)),
        })
      }}
    >
      <Field label="Name" required error={error ?? undefined}>
        {(props) => (
          <Input
            {...props}
            autoFocus
            maxLength={80}
            placeholder="Household"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        )}
      </Field>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={create.isPending}>
          Create workspace
        </Button>
      </div>
    </form>
  )
}

function InviteForm({
  workspaceId,
  ownEmail,
  onDone,
}: {
  workspaceId: string
  ownEmail: string
  onDone: () => void
}) {
  const create = useCreateInvitation(workspaceId)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<MemberRole>('editor')
  const [days, setDays] = useState('7')
  const [error, setError] = useState<string | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  if (link) {
    return (
      <div className="space-y-4">
        <div className="bg-accent-soft flex items-center gap-3 rounded-tile p-3">
          <IconTile icon={Mail} tone="mint" className="bg-surface-raised" />
          <p className="text-ink min-w-0 text-sm">
            Send this link to <span className="font-bold break-all">{email}</span>. It is shown once
            and cannot be recovered, so reissue the invitation if it is lost.
          </p>
        </div>
        <div className="flex gap-2">
          <Input
            readOnly
            value={link}
            aria-label="Invitation link"
            className="font-mono"
            onFocus={(e) => e.target.select()}
          />
          <Button
            variant="secondary"
            className="shrink-0"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link)
                setCopied(true)
                toast.success('Link copied')
              } catch {
                toast.error('Copy failed. Select the link and copy it manually.')
              }
            }}
          >
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
        <div className="flex justify-end">
          <Button variant="primary" onClick={onDone}>
            Done
          </Button>
        </div>
      </div>
    )
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        const trimmed = email.trim().toLowerCase()
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmed)) return setError('Enter a valid email address')
        if (trimmed === ownEmail.toLowerCase()) return setError('That is your own address')
        setError(null)
        create.mutate(
          { email: trimmed, role, ttlHours: Number(days) * 24 },
          {
            onSuccess: (result) => {
              setEmail(result.email)
              setLink(`${window.location.origin}/invite/${result.token}`)
            },
            onError: (err) => setError(messageFor(err)),
          },
        )
      }}
    >
      <Field label="Email address" required error={error ?? undefined}>
        {(props) => (
          <Input
            {...props}
            type="email"
            autoFocus
            autoComplete="off"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        )}
      </Field>

      <Field label="Role" hint={ROLES.find((r) => r.value === role)?.blurb}>
        {(props) => (
          <Select value={role} onValueChange={(v) => setRole(v as MemberRole)}>
            <SelectTrigger {...props}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ROLES.map((r) => (
                <SelectItem key={r.value} value={r.value}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>

      <Field label="Link valid for" hint="Between 1 and 14 days.">
        {(props) => (
          <Select value={days} onValueChange={setDays}>
            <SelectTrigger {...props}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {['1', '3', '7', '14'].map((d) => (
                <SelectItem key={d} value={d}>
                  {d} day{d === '1' ? '' : 's'}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={create.isPending}>
          Create invitation
        </Button>
      </div>
    </form>
  )
}
