import { Check, Copy, Plus, Trash2, UserPlus, Users } from 'lucide-react'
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
import { useSession, useWorkspace } from '@/features/auth/session'
import { formatTimestamp } from '@/lib/dates'
import { messageFor } from '@/lib/errors'
import type { Invitation, MemberRole } from '@/types/database'
import {
  ROLES,
  useCreateInvitation,
  useCreateSharedWorkspace,
  useInvitations,
  useMembers,
  useRemoveMember,
  useRenameWorkspace,
  useRevokeInvitation,
  useUpdateMemberRole,
  type Member,
} from '@/features/workspaces/api'

export function WorkspacesPage() {
  const { userId, email } = useSession()
  const { workspaces, active, setActive, isOwner } = useWorkspace()
  const workspaceId = active?.id ?? ''
  const shared = active?.kind === 'shared'

  const members = useMembers(workspaceId)
  const invitations = useInvitations(workspaceId, isOwner && shared)
  const revoke = useRevokeInvitation(workspaceId)
  const removeMember = useRemoveMember(workspaceId)
  const rename = useRenameWorkspace(userId ?? '')

  const [creating, setCreating] = useState(false)
  const [inviting, setInviting] = useState(false)
  const [removing, setRemoving] = useState<Member | null>(null)
  const [newName, setNewName] = useState(active?.name ?? '')

  const owners = (members.data ?? []).filter((m) => m.role === 'owner').length
  const live = (invitations.data ?? []).filter(
    (i) => !i.accepted_at && !i.revoked_at && new Date(i.expires_at) > new Date(),
  )

  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-ink text-xl font-semibold tracking-tight">Workspaces</h1>
          <p className="text-ink-soft text-sm">
            A personal workspace is yours alone. Shared workspaces have members and roles.
          </p>
        </div>
        <Button variant="primary" onClick={() => setCreating(true)}>
          <Plus className="size-4" aria-hidden /> New shared workspace
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Your workspaces</CardTitle>
        </CardHeader>
        <CardBody>
          <ul className="divide-line divide-y">
            {workspaces.map((workspace) => (
              <li key={workspace.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-ink truncate text-sm font-medium">{workspace.name}</p>
                  <p className="text-ink-soft text-xs capitalize">
                    {workspace.kind} · {workspace.role}
                  </p>
                </div>
                {workspace.id === workspaceId ? (
                  <Badge tone="accent">
                    <Check className="size-3" aria-hidden /> Active
                  </Badge>
                ) : (
                  <Button variant="secondary" size="sm" onClick={() => setActive(workspace.id)}>
                    Switch
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>

      {active ? (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Rename “{active.name}”</CardTitle>
              <CardDescription>
                {isOwner ? 'Only owners can rename a workspace.' : 'You need the owner role to rename this.'}
              </CardDescription>
            </div>
          </CardHeader>
          <CardBody>
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(event) => {
                event.preventDefault()
                const trimmed = newName.trim()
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
              <Field label="Workspace name" className="min-w-56 flex-1">
                {(props) => (
                  <Input
                    {...props}
                    defaultValue={active.name}
                    maxLength={80}
                    disabled={!isOwner}
                    onChange={(e) => setNewName(e.target.value)}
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

      {shared ? (
        <>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Members</CardTitle>
                <CardDescription>
                  Removing someone revokes their database access immediately.
                </CardDescription>
              </div>
              {isOwner ? (
                <Button variant="secondary" size="sm" onClick={() => setInviting(true)}>
                  <UserPlus className="size-4" aria-hidden /> Invite
                </Button>
              ) : null}
            </CardHeader>
            <CardBody>
              {members.isPending ? <ListSkeleton rows={2} /> : null}
              {members.error ? (
                <ErrorState message={messageFor(members.error)} onRetry={() => void members.refetch()} />
              ) : null}
              <ul className="divide-line divide-y">
                {members.data?.map((member) => {
                  const isSelf = member.userId === userId
                  const lastOwner = member.role === 'owner' && owners === 1
                  return (
                    <li key={member.userId} className="flex flex-wrap items-center gap-3 py-2.5">
                      <Avatar
                        src={member.avatarUrl}
                        name={member.displayName}
                        email={member.email}
                      />
                      <div className="min-w-40 flex-1">
                        <p className="text-ink truncate text-sm font-medium">
                          {member.displayName ?? member.email}
                          {isSelf ? <span className="text-ink-soft font-normal"> (you)</span> : null}
                        </p>
                        <p className="text-ink-soft truncate text-xs">{member.email}</p>
                      </div>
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
                          <Trash2 className="size-4" aria-hidden />
                        </Button>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            </CardBody>
          </Card>

          {isOwner ? (
            <Card>
              <CardHeader>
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
                  {live.map((invitation: Invitation) => (
                    <li key={invitation.id} className="flex flex-wrap items-center gap-3 py-2.5">
                      <div className="min-w-40 flex-1">
                        <p className="text-ink truncate text-sm font-medium">{invitation.email}</p>
                        <p className="text-ink-soft text-xs">
                          {invitation.role} · expires {formatTimestamp(invitation.expires_at)}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={revoke.isPending}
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
        </>
      ) : (
        <Card>
          <CardBody className="pt-4">
            <p className="text-ink-soft text-sm">
              “{active?.name}” is your personal workspace, so it has no members. Create a shared
              workspace to budget with someone else.
            </p>
          </CardBody>
        </Card>
      )}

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
      <div className="space-y-3">
        <p className="text-ink-soft text-sm">
          Send this link to {email}. It is shown once and cannot be recovered — reissue the
          invitation if it is lost.
        </p>
        <div className="flex gap-2">
          <Input readOnly value={link} aria-label="Invitation link" onFocus={(e) => e.target.select()} />
          <Button
            variant="secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link)
                setCopied(true)
                toast.success('Link copied')
              } catch {
                toast.error('Copy failed — select the link and copy it manually')
              }
            }}
          >
            {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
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
