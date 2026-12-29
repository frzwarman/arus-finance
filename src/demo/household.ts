import { addDays, addMonths, startOfMonth, type IsoDate } from '@/lib/dates'
import type { Account, Budget, Category, Transaction, TransactionType } from '@/types/database'
import { HOME } from '@/lib/demo'
import { BUDI, RINA } from './people'

/**
 * The sample household: a Jakarta family of three on two salaries, twelve
 * months up to today. Pure and repeatable: the same day always gives the same
 * family. Nobody in it exists.
 */
export const PERSONAL = 'aaaaaaaa-0000-4000-8000-000000000001'

export const CATEGORIES: [name: string, kind: Category['kind'], icon: string][] = [
  ['Salary', 'income', 'banknote'], ['Freelance', 'income', 'laptop'], ['Other Income', 'income', 'circle-plus'],
  ['Food', 'expense', 'utensils'], ['Transport', 'expense', 'bus'], ['Shopping', 'expense', 'shopping-bag'],
  ['Bills', 'expense', 'receipt'], ['Health', 'expense', 'heart-pulse'], ['Education', 'expense', 'graduation-cap'],
  ['Entertainment', 'expense', 'clapperboard'], ['Other', 'expense', 'ellipsis'],
]

const ACCOUNTS: [name: string, type: Account['type'], opening: number, by: string][] = [
  ['BCA', 'bank', 8_200, RINA], ['Mandiri', 'bank', 4_100, BUDI], ['Emergency fund', 'bank', 9_000, RINA],
  ['GoPay', 'ewallet', 260, RINA], ['OVO', 'ewallet', 340, BUDI], ['Cash', 'cash', 1_700, RINA],
]

const BUDGETS: [category: string, thousands: number][] = [
  ['Bills', 6_800], ['Transport', 4_800], ['Groceries', 3_200], ['Food', 2_400],
  ['Education', 1_500], ['Shopping', 1_200], ['Entertainment', 600],
]

/** One line of the family's month. Amounts are thousands of rupiah; a pair is a range. */
type Line = [
  type: TransactionType, amount: number | [number, number], account: string, to: string | null,
  payee: string | null, note: string | null, by: string,
]

/** Day of the month -> what always happens on it. */
const MONTHLY: Record<number, Line[]> = {
  1: [
    ['income', 14_000, 'BCA', 'Salary', 'PT Contoh Nusantara', 'Monthly salary', RINA],
    ['income', 9_500, 'Mandiri', 'Salary', 'CV Karya Bahari', 'Monthly salary', BUDI],
    ['transfer', 2_500, 'BCA', 'Emergency fund', null, 'Savings first', RINA],
    ['expense', 4_650, 'BCA', 'Bills', 'Bank BTN', 'Mortgage', RINA],
    ['expense', 950, 'Mandiri', 'Education', 'SD Harapan', "Nadia's school fee", BUDI],
    ['transfer', 1_800, 'BCA', 'Cash', null, 'Cash for the market', RINA],
  ],
  2: [
    ['expense', 2_900, 'Mandiri', 'Transport', 'Astra Credit', 'Car loan', BUDI],
    ['expense', 1_200, 'Cash', 'Home', 'Mbak Yati', 'Housekeeping', RINA],
  ],
  3: [['transfer', 600, 'BCA', 'GoPay', null, 'Top up', RINA], ['expense', 385, 'BCA', 'Bills', 'IndiHome', 'Internet', RINA]],
  4: [['transfer', 800, 'Mandiri', 'OVO', null, 'Top up', BUDI], ['expense', 150, 'Cash', 'Bills', 'Pak RT', 'Neighbourhood dues', BUDI]],
  5: [['expense', 450, 'Mandiri', 'Health', 'BPJS Kesehatan', 'Health cover for three', BUDI]],
  8: [['expense', 500, 'BCA', 'Bills', 'PLN', 'Electricity token', RINA]],
  10: [['expense', 87, 'GoPay', 'Entertainment', 'Spotify', 'Family plan', RINA]],
  11: [['expense', 186, 'Mandiri', 'Entertainment', 'Netflix', null, BUDI]],
  12: [['expense', [130, 185], 'BCA', 'Bills', 'PAM Jaya', 'Water', RINA]],
  13: [['expense', [120, 480], 'BCA', 'Shopping', 'Tokopedia', null, RINA]],
  14: [['expense', 100, 'OVO', 'Bills', 'Telkomsel', 'Phone credit', BUDI]],
  15: [['expense', 350, 'Mandiri', 'Education', 'Kumon Tebet', 'Maths course', BUDI]],
  16: [['transfer', 1_600, 'BCA', 'Cash', null, 'Cash for the market', RINA]],
  17: [['transfer', 700, 'Mandiri', 'OVO', null, 'Top up', BUDI]],
  18: [['transfer', 500, 'BCA', 'GoPay', null, 'Top up', RINA]],
  19: [['expense', [85, 210], 'BCA', 'Education', 'Gramedia', 'Books', RINA]],
  21: [['expense', 200, 'BCA', 'Bills', 'PLN', 'Electricity token', RINA]],
  23: [['expense', [45, 180], 'Cash', 'Health', 'Kimia Farma', 'Pharmacy', RINA]],
  24: [['expense', [60, 260], 'Mandiri', 'Shopping', 'Shopee', null, BUDI]],
}

/** Weekday (0 = Sunday) -> one line for each; a second array means "every other week". */
const WEEKLY: Line[][][] = [
  [[['expense', [185, 420], 'Mandiri', 'Food', 'Sate Khas Senayan|Bakmi GM|Solaria|Warung Ijo', 'Sunday lunch', BUDI]]],
  [[['expense', [22, 38], 'GoPay', 'Food', 'Kopi Kenangan', 'Coffee', RINA]], [['expense', [18, 46], 'GoPay', 'Transport', 'Gojek', 'Ride to the station', RINA]]],
  [[['expense', [25, 45], 'Cash', 'Food', 'Warung Tegal', 'Lunch', BUDI]], [['expense', [18, 46], 'GoPay', 'Transport', 'Gojek', 'Late meeting', RINA]]],
  [[['expense', [160, 340], 'OVO', 'Groceries', 'Superindo|Alfamart|Superindo|Hypermart', null, BUDI]]],
  [[['expense', [20, 45], 'GoPay', 'Food', 'Kopi Tuku|Janji Jiwa', 'Coffee with Dita', RINA]], [['expense', [250, 350], 'Mandiri', 'Transport', 'Pertamina', 'Petrol', BUDI]]],
  [[['expense', [35, 75], 'Cash', 'Food', 'Nasi Padang Sederhana', 'Friday lunch', RINA]], [['expense', 50, 'OVO', 'Transport', 'KRL Commuter', 'Train card', BUDI]]],
  [[['expense', [260, 420], 'Cash', 'Groceries', 'Pasar Minggu', 'Vegetables, fish, fruit', RINA]], [['expense', [150, 220], 'GoPay', 'Entertainment', 'Cinema XXI', 'Three tickets', RINA]]],
]

/** MM-DD -> what makes that month different. Eid falls in March until 2028. */
const YEARLY: Record<string, Line[]> = {
  '01-17': [['expense', 545, 'BCA', 'Home', 'Ace Hardware', 'Fan for the living room', BUDI]],
  '02-12': [['income', 2_750, 'BCA', 'Freelance', 'Studio Senja', 'Menu design', RINA]],
  '03-02': [['income', 14_000, 'BCA', 'Other Income', 'PT Contoh Nusantara', 'THR, the Eid bonus', RINA], ['income', 9_500, 'Mandiri', 'Other Income', 'CV Karya Bahari', 'THR, the Eid bonus', BUDI]],
  '03-05': [['expense', 2_350, 'BCA', 'Transport', 'KAI', 'Train home for Eid', RINA], ['expense', 1_480, 'Mandiri', 'Shopping', 'Matahari', 'New clothes for Eid', BUDI]],
  '03-09': [['expense', 1_500, 'BCA', 'Other', 'Family', 'Eid envelopes for the kids', RINA], ['expense', 180, 'Cash', 'Other', 'Masjid Al-Ikhlas', 'Zakat', BUDI]],
  '04-14': [['income', 1_900, 'BCA', 'Freelance', 'Studio Senja', 'Logo touch-ups', RINA]],
  '05-20': [['income', 3_400, 'BCA', 'Freelance', 'Kedai Rimba', 'Packaging design', RINA]],
  '06-22': [['expense', 3_650, 'BCA', 'Entertainment', 'Traveloka', 'School holiday in Bandung', RINA]],
  '07-06': [['expense', 2_150, 'Mandiri', 'Education', 'SD Harapan', 'New school year', BUDI], ['expense', 640, 'BCA', 'Education', 'Gramedia', 'Uniform and books', RINA]],
  '08-16': [['expense', 150, 'Cash', 'Other', 'Pak RT', 'Independence Day party', BUDI]],
  '09-10': [['income', 2_250, 'BCA', 'Freelance', 'Studio Senja', 'Poster series', RINA]],
  '10-07': [['expense', 780, 'Mandiri', 'Health', 'RS Hermina', 'Nadia, fever', BUDI]],
  '11-11': [['expense', 459, 'BCA', 'Shopping', 'Shopee', '11.11 sale: school shoes', RINA]],
  '12-11': [['income', 3_100, 'BCA', 'Freelance', 'Kedai Rimba', 'Holiday menu', RINA]],
  '12-12': [['expense', 689, 'BCA', 'Shopping', 'Tokopedia', '12.12 sale: rice cooker', RINA]],
  '12-20': [['expense', 1_150, 'BCA', 'Transport', 'KAI', 'Train to Yogyakarta, year end', RINA]],
}

/** The same hash the confetti uses: repeatable, so a day never changes its mind. */
function chance(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

let next = 0
/** Valid v4 ids, because the form checks them with z.uuid(). */
export const newId = () => `00000000-0000-4000-8000-${(++next).toString(16).padStart(12, '0')}`

export function household(today: IsoDate) {
  const start = addMonths(startOfMonth(today), -11)
  const opened = `${start}T01:00:00.000Z`
  const stamp = { created_at: opened, updated_at: opened }

  const categories: Category[] = [PERSONAL, HOME].flatMap((workspace_id) =>
    [...CATEGORIES, ...(workspace_id === HOME ? HOME_CATEGORIES : [])].map(([name, kind, icon]) => ({
      id: newId(), workspace_id, name, kind, icon, color: null, archived_at: null, created_by: RINA, ...stamp,
    })),
  )
  const accounts: Account[] = ACCOUNTS.map(([name, type, opening, created_by]) => ({
    id: newId(), workspace_id: HOME, name, type, icon: 'wallet', color: null, opening_balance: opening * 1000,
    opening_date: start, archived_at: null, created_by, ...stamp,
  }))
  const account = (name: string) => accounts.find((a) => a.name === name)!.id
  const category = (name: string) => categories.find((c) => c.workspace_id === HOME && c.name === name)!

  // The streak: six days up to yesterday, a quiet day before them, nothing yet
  // today, so the visitor's first entry makes it a full week. On the 1st the
  // month would be empty without today, so there it stays.
  const quiet = addDays(today, -7)
  const last = today.endsWith('-01') ? today : addDays(today, -1)

  const transactions: Transaction[] = []
  for (let date = start, n = 0; date <= last; date = addDays(date, 1), n++) {
    const day = Number(date.slice(8))
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
    const week = Math.floor(n / 7)
    const [every = [], alternate = []] = WEEKLY[weekday]!
    const lines = [
      ...(MONTHLY[day] ?? []), ...(YEARLY[date.slice(5)] ?? []), ...every,
      // Coffee and rides are weekly; the cinema and the petrol every other week.
      ...alternate.filter(([, , , to]) => to === 'Transport' && weekday !== 4 ? true : week % 2 === 0),
    ]
    // What fell on the quiet day is written down the day after.
    const occurred_on = date === quiet && date !== start ? addDays(date, 1) : date
    lines.forEach(([type, amount, from, to, payee, note, created_by], i) => {
      const roll = chance(n * 31 + i * 7 + 1)
      const thousands = typeof amount === 'number' ? amount : amount[0] + roll * (amount[1] - amount[0])
      const names = payee?.split('|') ?? []
      const at = `${occurred_on}T${String(2 + i).padStart(2, '0')}:${String(Math.floor(roll * 60)).padStart(2, '0')}:00.000Z`
      transactions.push({
        id: newId(), workspace_id: HOME, type, amount: Math.round(thousands * 2) * 500, occurred_on,
        account_id: account(from), transfer_account_id: type === 'transfer' ? account(to!) : null,
        category_id: type === 'transfer' ? null : category(to!).id, category_kind: type === 'transfer' ? null : type,
        payee: names.length ? names[week % names.length]! : null, note, client_request_id: newId(), created_by, created_at: at, updated_at: at,
      })
    })
  }

  const budgets: Budget[] = Array.from({ length: 12 }, (_, i) => addMonths(start, i)).flatMap((month) =>
    BUDGETS.map(([name, thousands]) => ({
      id: newId(), workspace_id: HOME, category_id: category(name).id, month, category_kind_locked: 'expense' as const,
      amount: thousands * 1000, created_by: RINA, ...stamp,
    })),
  )
  return { opened, stamp, categories, accounts, transactions, budgets }
}

const HOME_CATEGORIES: typeof CATEGORIES = [['Groceries', 'expense', 'shopping-cart'], ['Home', 'expense', 'house']]
