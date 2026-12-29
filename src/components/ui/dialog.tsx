import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useState, type ComponentProps, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Button } from './button'

export const Dialog = DialogPrimitive.Root
export const DialogTrigger = DialogPrimitive.Trigger
export const DialogClose = DialogPrimitive.Close

const OVERLAY = 'dialog-overlay fixed inset-0 z-40 bg-ink/40 backdrop-blur-sm dark:bg-black/60'

/**
 * Our dialogs open from state, without a Radix trigger, so Radix does not know
 * who had the focus and drops it on the page when they close. This looks while
 * the dialog is being drawn, the last moment at which it can still be seen,
 * and gives the focus back.
 */
function useReturnFocus() {
  const [opener] = useState(() => {
    const from = document.activeElement
    // A menu is gone by the time the dialog closes. Its button is still there.
    const button = from?.closest('[role=menu]')?.getAttribute('aria-labelledby')
    return button ? document.getElementById(button) : from
  })
  return (event: Event) => {
    if (!(opener instanceof HTMLElement) || !opener.isConnected) return
    event.preventDefault()
    opener.focus()
  }
}

type SheetProps = ComponentProps<typeof DialogPrimitive.Content> & { title: string; description?: string }

/**
 * On phones this slides up from the bottom as a sheet; on desktop it is a
 * centred dialog. Radix handles focus trapping, Escape and aria-modal.
 */
export function DialogContent(props: SheetProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={OVERLAY} />
      <Sheet {...props} />
    </DialogPrimitive.Portal>
  )
}

function Sheet({ className, title, description, children, ...props }: SheetProps) {
  return (
    <DialogPrimitive.Content
      onCloseAutoFocus={useReturnFocus()}
      className={cn(
        'dialog-sheet panel-float fixed z-50 flex flex-col border',
        'inset-x-0 bottom-0 max-h-[92dvh] rounded-t-card',
        'sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:max-h-[88dvh] sm:w-full',
        'sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-card',
        className,
      )}
      {...props}
    >
      <span className="bg-line-strong mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full sm:hidden" aria-hidden />
      <div className="flex items-start justify-between gap-3 px-4 pt-3 pb-2 sm:px-5 sm:pt-5">
        <div>
          <DialogPrimitive.Title className="text-ink text-lg font-extrabold tracking-tight">
            {title}
          </DialogPrimitive.Title>
          {description ? (
            <DialogPrimitive.Description className="text-ink-soft mt-0.5 text-sm">
              {description}
            </DialogPrimitive.Description>
          ) : (
            <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
          )}
        </div>
        <DialogPrimitive.Close asChild>
          <Button variant="ghost" size="iconSm" aria-label="Close">
            <X aria-hidden />
          </Button>
        </DialogPrimitive.Close>
      </div>
      {/* Rounded like the sheet around it: what is pinned to its bottom edge would show square corners. */}
      <div className="overflow-y-auto overscroll-contain rounded-b-[inherit] p-4 pb-safe sm:p-5">{children}</div>
    </DialogPrimitive.Content>
  )
}

type ConfirmProps = {
  title: string
  body: ReactNode
  confirmLabel?: string
  onConfirm: () => void
  loading?: boolean
  /** False for reversible confirmations (restore), which get a primary button. */
  destructive?: boolean
}

/** Destructive confirmation. Used for every delete in the app. */
export function ConfirmDialog({
  open,
  onOpenChange,
  ...props
}: ConfirmProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <AlertDialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay className={OVERLAY} />
        <Confirmation {...props} />
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  )
}

function Confirmation({
  title,
  body,
  confirmLabel = 'Delete',
  onConfirm,
  loading,
  destructive = true,
  ...props
}: ConfirmProps) {
  return (
    <AlertDialogPrimitive.Content
      // Not empty: the portal hands its child a ref, and waits for the closing animation with it.
      {...props}
      onCloseAutoFocus={useReturnFocus()}
      className={
        'dialog-pop panel-float fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] ' +
        'max-w-md -translate-x-1/2 -translate-y-1/2 rounded-card border p-5'
      }
    >
      <AlertDialogPrimitive.Title className="text-ink text-lg font-extrabold tracking-tight">
        {title}
      </AlertDialogPrimitive.Title>
      <AlertDialogPrimitive.Description asChild>
        <div className="text-ink-soft mt-2 text-sm">{body}</div>
      </AlertDialogPrimitive.Description>
      <div className="mt-5 flex justify-end gap-2">
        <AlertDialogPrimitive.Cancel asChild>
          <Button variant="secondary">Cancel</Button>
        </AlertDialogPrimitive.Cancel>
        <Button variant={destructive ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
          {confirmLabel}
        </Button>
      </div>
    </AlertDialogPrimitive.Content>
  )
}
