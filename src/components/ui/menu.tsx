import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export const Menu = DropdownMenuPrimitive.Root
export const MenuTrigger = DropdownMenuPrimitive.Trigger

export function MenuContent({ className, ...props }: ComponentProps<typeof DropdownMenuPrimitive.Content>) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        sideOffset={6}
        className={cn(
          'bg-surface-raised border-line z-50 min-w-52 overflow-hidden rounded-[--radius-control] ' +
            'border p-1 shadow-lg',
          className,
        )}
        {...props}
      />
    </DropdownMenuPrimitive.Portal>
  )
}

export function MenuItem({ className, ...props }: ComponentProps<typeof DropdownMenuPrimitive.Item>) {
  return (
    <DropdownMenuPrimitive.Item
      className={cn(
        'text-ink flex cursor-default items-center gap-2 rounded-md px-2 py-2 text-sm outline-none ' +
          'select-none data-[disabled]:opacity-50 data-[highlighted]:bg-surface-sunken ' +
          "[&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-ink-faint",
        className,
      )}
      {...props}
    />
  )
}

export function MenuLabel({ className, ...props }: ComponentProps<typeof DropdownMenuPrimitive.Label>) {
  return (
    <DropdownMenuPrimitive.Label
      className={cn('text-ink-faint px-2 py-1.5 text-xs font-semibold tracking-wide uppercase', className)}
      {...props}
    />
  )
}

export function MenuSeparator({ className }: { className?: string }) {
  return <DropdownMenuPrimitive.Separator className={cn('bg-line my-1 h-px', className)} />
}

export const MenuRadioGroup = DropdownMenuPrimitive.RadioGroup

export function MenuRadioItem({
  className,
  children,
  ...props
}: ComponentProps<typeof DropdownMenuPrimitive.RadioItem>) {
  return (
    <DropdownMenuPrimitive.RadioItem
      className={cn(
        'text-ink relative flex cursor-default items-center gap-2 rounded-md py-2 pr-2 pl-8 text-sm ' +
          'outline-none select-none data-[highlighted]:bg-surface-sunken',
        className,
      )}
      {...props}
    >
      <span className="absolute left-3 flex size-2 items-center justify-center">
        <DropdownMenuPrimitive.ItemIndicator>
          <span className="bg-accent size-2 rounded-full" />
        </DropdownMenuPrimitive.ItemIndicator>
      </span>
      {children}
    </DropdownMenuPrimitive.RadioItem>
  )
}
