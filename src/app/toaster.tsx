import { Toaster } from 'sonner'
import { useTheme } from './theme'

/** Toasts follow the app's theme, not the OS: they were light in a dark app. */
export function AppToaster() {
  const { theme } = useTheme()
  return <Toaster theme={theme} position="top-center" richColors closeButton />
}
