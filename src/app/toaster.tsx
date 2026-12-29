import { Toaster } from 'sonner'
import { useTheme } from './theme'

/** Toasts follow the app's theme, not the OS: they were light in a dark app. */
export function AppToaster() {
  const { theme } = useTheme()
  // sonner's own distances, below the sample household's bar when there is one.
  return (
    <Toaster
      theme={theme}
      position="top-center"
      richColors
      closeButton
      offset={{ top: 'calc(var(--bar) + 24px)' }}
      mobileOffset={{ top: 'calc(var(--bar) + 16px)' }}
    />
  )
}
