import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createQueryClient } from '@/app/query'
import { router } from '@/app/router'
import { ThemeProvider } from '@/app/theme'
import { AppToaster } from '@/app/toaster'
import { SessionProvider } from '@/features/auth/session'
import '@/index.css'

const queryClient = createQueryClient()

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')

// index.html is showing something: the router has to be ready too, or the first
// frame of the app would be an empty one. Only Reports can take longer than
// this, and it has a placeholder of its own.
await Promise.race([router.load(), new Promise((done) => setTimeout(done, 150))])

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <SessionProvider>
          <RouterProvider router={router} />
          <AppToaster />
        </SessionProvider>
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>,
)
