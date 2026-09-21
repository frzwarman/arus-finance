import { createContext, use, useMemo, useState, type ReactNode } from 'react'
import { addMonths, startOfMonth, todayInJakarta } from '@/lib/dates'

type MonthValue = {
  /** First day of the selected month, YYYY-MM-DD. */
  month: string
  setMonth: (month: string) => void
  step: (delta: number) => void
  isCurrent: boolean
}

const MonthContext = createContext<MonthValue | null>(null)

export function useMonth(): MonthValue {
  const value = use(MonthContext)
  if (!value) throw new Error('useMonth must be used inside <MonthProvider>')
  return value
}

/** The month selector in the header drives every month-scoped screen. */
export function MonthProvider({ children }: { children: ReactNode }) {
  const [month, setMonth] = useState(() => startOfMonth(todayInJakarta()))
  const value = useMemo<MonthValue>(
    () => ({
      month,
      setMonth,
      step: (delta: number) => setMonth((m) => addMonths(m, delta)),
      isCurrent: month === startOfMonth(todayInJakarta()),
    }),
    [month],
  )
  return <MonthContext value={value}>{children}</MonthContext>
}
