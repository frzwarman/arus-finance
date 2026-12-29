import { createContext, use, useMemo, useState, type ReactNode } from 'react'
import { addMonths, formatMonth, startOfMonth, todayInJakarta } from '@/lib/dates'

type MonthValue = {
  /** First day of the selected month, YYYY-MM-DD. */
  month: string
  setMonth: (month: string) => void
  step: (delta: number) => void
  isCurrent: boolean
  /** "this month", or "in Maret 2025" while another one is selected. */
  when: string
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
  const value = useMemo<MonthValue>(() => {
    const isCurrent = month === startOfMonth(todayInJakarta())
    return {
      month,
      setMonth,
      step: (delta: number) => setMonth((m) => addMonths(m, delta)),
      isCurrent,
      when: isCurrent ? 'this month' : `in ${formatMonth(month)}`,
    }
  }, [month])
  return <MonthContext value={value}>{children}</MonthContext>
}
