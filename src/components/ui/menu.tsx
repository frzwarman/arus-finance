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
        collisionPadding={8}
        className={cn(
          'panel-float dialog-pop z-50 min-w-52 overflow-hidden rounded-tile border p-1.5 ' +
            'origin-(--radix-dropdown-menu-content-transform-origin)',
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
        'text-ink flex cursor-default items-center gap-2.5 rounded-[0.625rem] px-2.5 py-2.5 text-sm font-medium outline-none ' +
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
      className={cn('text-ink-faint px-2 py-1.5 text-xs font-semibold', className)}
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
        'text-ink relative flex cursor-default items-center gap-2.5 rounded-[0.625rem] py-2.5 pr-2.5 pl-8 text-sm font-medium ' +
          'outline-none select-none data-[highlighted]:bg-surface-sunken',
        className,
      )}
      {...props}
    >
      <span className="absolute left-3 flex size-2 items-center justify-center">
        <DropdownMenuPrimitive.ItemIndicator>
          <span className="bg-accent block size-2 rounded-full" />
        </DropdownMenuPrimitive.ItemIndicator>
      </span>
      {children}
    </DropdownMenuPrimitive.RadioItem>
  )
}
