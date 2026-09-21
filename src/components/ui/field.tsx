import * as LabelPrimitive from '@radix-ui/react-label'
import * as SelectPrimitive from '@radix-ui/react-select'
import { Check, ChevronDown } from 'lucide-react'
import { useId, type ComponentProps, type ReactNode } from 'react'
import { formatAmountInput } from '@/lib/money'
import { cn } from '@/lib/utils'

const CONTROL =
  'w-full rounded-control border border-line bg-surface-raised px-3 text-ink ' +
  'placeholder:text-ink-faint transition-colors ' +
  'focus:border-accent focus:outline-none focus-visible:outline-2 focus-visible:outline-accent ' +
  'focus-visible:outline-offset-1 disabled:opacity-60 ' +
  // 16px on mobile prevents iOS Safari's zoom-on-focus.
  'text-base sm:text-sm'

export function Label({ className, ...props }: ComponentProps<typeof LabelPrimitive.Root>) {
  return (
    <LabelPrimitive.Root
      className={cn('text-ink text-sm leading-none font-medium', className)}
      {...props}
    />
  )
}

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(CONTROL, 'h-10', className)} {...props} />
}

/**
 * A rupiah field. Regroups digits as they are typed and keeps the caret on
 * the digit it was after, so editing the middle of 1.500.000 does not throw
 * the cursor to the end. Works uncontrolled (react-hook-form's register) and
 * controlled alike, because the DOM value is rewritten before onChange runs.
 */
export function AmountInput({ className, onChange, ...props }: ComponentProps<'input'>) {
  return (
    <div className="relative">
      <span
        className="text-ink-faint pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-medium"
        aria-hidden
      >
        Rp
      </span>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        {...props}
        className={cn(CONTROL, 'tnum h-10 pl-10', className)}
        onChange={(e) => {
          const el = e.target
          const typedLeft = countTyped(el.value.slice(0, el.selectionStart ?? el.value.length))
          el.value = formatAmountInput(el.value)
          const caret = indexAfterTyped(el.value, typedLeft)
          el.setSelectionRange(caret, caret)
          onChange?.(e)
        }}
      />
    </div>
  )
}

// Digits and the decimal comma are what a person typed; the dots are ours and
// move around, so the caret is anchored to the typed characters only.
const TYPED = /[\d,]/

function countTyped(text: string): number {
  return (text.match(/[\d,]/g) ?? []).length
}

/** Index just past the n-th typed character of `text`; the end when there are fewer. */
function indexAfterTyped(text: string, n: number): number {
  if (n === 0) return 0
  let seen = 0
  for (let i = 0; i < text.length; i++) {
    if (TYPED.test(text[i]!) && ++seen === n) return i + 1
  }
  return text.length
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(CONTROL, 'min-h-20 py-2', className)} {...props} />
}

/**
 * Label + control + inline error, wired together so the message is announced
 * by screen readers rather than only seen.
 */
export function Field({
  label,
  error,
  hint,
  required,
  children,
  className,
}: {
  label: string
  error?: string
  hint?: string
  required?: boolean
  children: (props: { id: string; 'aria-describedby': string | undefined; 'aria-invalid': boolean }) => ReactNode
  className?: string
}) {
  const id = useId()
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ')

  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={id}>
        {label}
        {required ? (
          <span className="text-expense ml-0.5" aria-hidden>
            *
          </span>
        ) : null}
      </Label>
      {children({
        id,
        'aria-describedby': describedBy || undefined,
        'aria-invalid': Boolean(error),
      })}
      {hint && !error ? (
        <p id={hintId} className="text-ink-faint text-xs">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-expense text-xs font-medium">
          {error}
        </p>
      ) : null}
    </div>
  )
}

export const Select = SelectPrimitive.Root
export const SelectValue = SelectPrimitive.Value

export function SelectTrigger({
  className,
  children,
  ...props
}: ComponentProps<typeof SelectPrimitive.Trigger>) {
  return (
    <SelectPrimitive.Trigger
      className={cn(CONTROL, 'flex h-10 items-center justify-between gap-2 text-left', className)}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDown className="text-ink-faint size-4 shrink-0" aria-hidden />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  )
}

export function SelectContent({
  className,
  children,
  ...props
}: ComponentProps<typeof SelectPrimitive.Content>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        position="popper"
        sideOffset={4}
        className={cn(
          'bg-surface-raised border-line z-50 max-h-72 min-w-[var(--radix-select-trigger-width)] ' +
            'overflow-hidden rounded-control border shadow-lg',
          className,
        )}
        {...props}
      >
        <SelectPrimitive.Viewport className="p-1">{children}</SelectPrimitive.Viewport>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  )
}

export function SelectItem({
  className,
  children,
  ...props
}: ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      className={cn(
        'text-ink relative flex cursor-default items-center gap-2 rounded-md py-2 pr-2 pl-8 text-sm ' +
          'outline-none select-none data-[disabled]:opacity-50 data-[highlighted]:bg-surface-sunken',
        className,
      )}
      {...props}
    >
      <span className="absolute left-2 flex size-4 items-center justify-center">
        <SelectPrimitive.ItemIndicator>
          <Check className="text-accent size-4" aria-hidden />
        </SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  )
}
