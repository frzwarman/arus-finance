import { addMonths, endOfMonth, startOfMonth, todayInJakarta } from '@/lib/dates'
import type { MemberRole, Transaction } from '@/types/database'
import { CATEGORIES, PERSONAL, household, newId } from './household'
import { HOME } from '@/lib/demo'
import { BUDI, PEOPLE, RINA } from './people'

/**
 * Stands in for Supabase inside the visitor's own tab: supabase-js is handed
 * `answer` as its fetch, so every screen runs its real queries against these
 * arrays and nothing leaves the browser.
 *
 * ponytail: knows only the request shapes this app sends (tests/unit/demo.test.tsx
 * walks every one). Not a PostgREST; a new query shape needs a line here.
 */
type Row = Record<string, unknown> & { id?: string; workspace_id?: string }
type Json = Record<string, unknown>

const home = household(todayInJakarta())
const at = home.opened
const db: Record<string, Row[]> = {
  profiles: PEOPLE.map((p) => ({ id: p.id, email: p.email, display_name: p.name, avatar_url: null, theme: 'system', ...home.stamp })),
  workspaces: [
    { id: PERSONAL, name: 'Personal', kind: 'personal', created_by: RINA, ...home.stamp },
    { id: HOME, name: 'Rumah Tebet', kind: 'shared', created_by: RINA, ...home.stamp },
  ],
  workspace_members: [
    { workspace_id: PERSONAL, user_id: RINA, role: 'owner', ...home.stamp },
    ...PEOPLE.map((p) => ({ workspace_id: HOME, user_id: p.id, role: p.role, ...home.stamp })),
  ],
  categories: home.categories, accounts: home.accounts, transactions: home.transactions, budgets: home.budgets,
  // Rides and the newest entry were written down rounded, and the other one put them right: a history worth opening.
  audit_events: home.transactions.flatMap((t, i, all) => {
    const first = t.payee === 'Gojek' || i === all.length - 1 ? { ...t, amount: t.amount - (t.amount % 10_000) } : t
    const event = { workspace_id: HOME, entity_type: 'transactions', entity_id: t.id }
    const added = { ...event, id: `${i}`, actor_id: t.created_by, action: 'insert', before: null, after: first, created_at: t.created_at }
    if (first.amount === t.amount) return [added]
    return [added, { ...event, id: `${i}+`, actor_id: t.created_by === BUDI ? RINA : BUDI, action: 'update', before: first, after: t, created_at: `${t.occurred_on}T13:00:00.000Z` }]
  }),
  invitations: [], quick_add_tokens: [], quick_add_layouts: [],
}

class Refused extends Error {
  code: string
  constructor(message: string, code = '42501') {
    super(message)
    this.code = code
  }
}
const SAMPLE = 'This does not work in the sample household.'

const role = (me: string, workspace: unknown) =>
  db.workspace_members!.find((m) => m.user_id === me && m.workspace_id === workspace)?.role as MemberRole | undefined
const mayWrite = (me: string, workspace: unknown) => {
  const mine = role(me, workspace)
  if (mine !== 'owner' && mine !== 'editor') throw new Refused('You do not have permission to do that.')
}

// ---- the reporting functions of supabase/migrations/*_rpc.sql ----------------
const txs = (p: Json) =>
  (db.transactions as unknown as Transaction[]).filter(
    (t) => t.workspace_id === p.p_workspace && t.occurred_on >= String(p.p_from) && t.occurred_on <= String(p.p_to),
  )
const sum = (rows: Transaction[], type: string) => rows.reduce((s, t) => (t.type === type ? s + t.amount : s), 0)
const monthOf = (p_workspace: unknown, month: string) => txs({ p_workspace, p_from: month, p_to: endOfMonth(month) })
const has = (text: unknown, part: unknown) => String(text ?? '').toLowerCase().includes(String(part).toLowerCase())

const rpc: Record<string, (p: Json, me: string) => unknown> = {
  bootstrap_me: (_p, me) => ({ approved: true, email: PEOPLE.find((x) => x.id === me)?.email }),
  report_totals: (p) => {
    const rows = txs(p).filter((t) => (!p.p_type || t.type === p.p_type) && (!p.p_category || t.category_id === p.p_category) &&
      (!p.p_account || t.account_id === p.p_account || t.transfer_account_id === p.p_account) &&
      (!p.p_search || has(t.payee, p.p_search) || has(t.note, p.p_search)))
    const income = sum(rows, 'income'), expense = sum(rows, 'expense')
    return [{ income: `${income}`, expense: `${expense}`, net: `${income - expense}`, txn_count: rows.length }]
  },
  spending_by_category: (p) => {
    const totals = new Map<string, number>()
    for (const t of txs(p)) if (t.type === 'expense') totals.set(t.category_id!, (totals.get(t.category_id!) ?? 0) + t.amount)
    return [...totals].sort((a, b) => b[1] - a[1]).map(([id, total]) => {
      const c = db.categories!.find((x) => x.id === id)!
      return { category_id: id, category_name: c.name, color: c.color, total: `${total}` }
    })
  },
  monthly_series: (p) => {
    const months = Number(p.p_months)
    return Array.from({ length: months }, (_, i) => addMonths(startOfMonth(String(p.p_anchor)), i - months + 1)).map((month) => {
      const rows = monthOf(p.p_workspace, month)
      return { month, income: `${sum(rows, 'income')}`, expense: `${sum(rows, 'expense')}` }
    })
  },
  budget_progress: (p) =>
    db.budgets!.filter((b) => b.workspace_id === p.p_workspace && b.month === p.p_month).map((b) => {
      const c = db.categories!.find((x) => x.id === b.category_id)!
      const spent = sum(monthOf(p.p_workspace, String(b.month)).filter((t) => t.category_id === b.category_id), 'expense')
      return { budget_id: b.id, category_id: b.category_id, category_name: c.name, color: c.color, amount: `${b.amount}`, spent: `${spent}`, updated_at: b.updated_at }
    }).sort((a, b) => String(a.category_name).localeCompare(String(b.category_name))),
  copy_budgets: (p, me) => {
    mayWrite(me, p.p_workspace)
    const inMonth = (month: unknown) => db.budgets!.filter((b) => b.workspace_id === p.p_workspace && b.month === month)
    const taken = new Set(inMonth(p.p_to).map((b) => b.category_id))
    const copies = inMonth(p.p_from).filter((b) => !taken.has(b.category_id)).map((b) => ({ ...b, ...fresh(), month: p.p_to }))
    db.budgets!.push(...copies)
    return copies.length
  },
  create_shared_workspace: (p, me) => {
    const id = newId()
    db.workspaces!.push({ ...fresh(), id, name: p.p_name, kind: 'shared', created_by: me })
    db.workspace_members!.push({ ...fresh(), workspace_id: id, user_id: me, role: 'owner' })
    db.categories!.push(...CATEGORIES.map(([name, kind, icon]) => ({ ...fresh(), workspace_id: id, name, kind, icon, color: null, archived_at: null, created_by: me })))
    return id
  },
}
const fresh = () => ({ id: newId(), created_at: new Date().toISOString(), updated_at: new Date().toISOString() })

const balances = (): Row[] =>
  db.accounts!.map((a) => ({
    account_id: a.id, workspace_id: a.workspace_id,
    balance: String((db.transactions as unknown as Transaction[]).reduce(
      (s, t) => s + (t.account_id === a.id ? (t.type === 'income' ? t.amount : -t.amount) : 0) + (t.transfer_account_id === a.id ? t.amount : 0),
      Number(a.opening_balance),
    )),
  }))

// ---- the query string -------------------------------------------------------
const holds = (row: Row, column: string, op: string, value: string): boolean => {
  const x = row[column]
  if (op === 'eq') return String(x) === value
  if (op === 'gte') return String(x) >= value
  if (op === 'lte') return String(x) <= value
  if (op === 'ilike') return has(x, value.replaceAll('*', ''))
  throw new Refused(`The sample does not know "${op}"`, 'DEMO')
}
const split = (s: string) => { const [column = '', op = '', ...rest] = s.split('.'); return [column, op, rest.join('.')] as const }

function matching(rows: Row[], query: URLSearchParams): Row[] {
  for (const [key, raw] of query) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(key)) continue
    const tests = key === 'or' ? raw.slice(1, -1).split(',').map(split) : [split(`${key}.${raw}`)]
    rows = rows.filter((r) => tests.some(([column, op, value]) => holds(r, column, op, value)))
  }
  const keys = (query.get('order') ?? '').split(',').filter(Boolean).map((s) => s.split('.'))
  return [...rows].sort((a, b) => {
    for (const [column = '', dir, nulls] of keys) {
      const x = a[column], y = b[column]
      if (x === y) continue
      if (x == null || y == null) return (x == null) === (nulls === 'nullsfirst') ? -1 : 1
      const order = typeof x === 'number' ? x - Number(y) : String(x) < String(y) ? -1 : 1
      return dir === 'desc' ? -order : order
    }
    return 0
  })
}

// ---- writes, with the guards the triggers have --------------------------------
function check(table: string, row: Row, before?: Row) {
  if (table === 'transactions') {
    for (const id of [row.account_id, row.transfer_account_id]) {
      const a = db.accounts!.find((x) => x.id === id)
      if (a && String(row.occurred_on) < String(a.opening_date)) throw new Refused(`Transaction date ${row.occurred_on} is before ${a.name} opened on ${a.opening_date}`, '23514')
    }
  }
  if ((table === 'accounts' || table === 'categories') && db[table]!.some((x) => x !== before && x.workspace_id === row.workspace_id && x.kind === row.kind && String(x.name).toLowerCase() === String(row.name).toLowerCase()))
    throw new Refused('violates unique constraint', '23505')
}
function lastOwner(row: Row, now?: unknown) {
  if (row.role === 'owner' && now !== 'owner' && db.workspace_members!.filter((m) => m.workspace_id === row.workspace_id && m.role === 'owner').length <= 1)
    throw new Refused('A workspace must keep at least one owner', '23514')
}
const log = (me: string, action: string, row: Row, before: unknown, after: unknown) =>
  db.audit_events!.push({ id: String(db.audit_events!.length), workspace_id: row.workspace_id, actor_id: me, entity_type: 'transactions', entity_id: row.id, action, before, after, created_at: new Date().toISOString() })

function write(table: string, method: string, query: URLSearchParams, prefer: string, body: Json, me: string): Row[] {
  const rows = (db[table] ??= [])
  if (method === 'POST') {
    mayWrite(me, body.workspace_id)
    const unique = query.get('on_conflict')?.split(',')
    const twin = unique && rows.find((r) => unique.every((c) => r[c] === body[c]))
    if (twin) return [prefer.includes('merge') ? Object.assign(twin, body, { updated_at: new Date().toISOString() }) : twin]
    const row: Row = { ...fresh(), archived_at: null, color: null, ...body }
    check(table, row)
    rows.push(row)
    if (table === 'transactions') log(me, 'insert', row, null, { ...row })
    return [row]
  }
  const hits = matching(rows, query)
  for (const row of hits) {
    if (table !== 'profiles' && row.user_id !== me) mayWrite(me, table === 'workspaces' ? row.id : row.workspace_id)
    const before = { ...row }
    if (method === 'PATCH') {
      if (table === 'workspace_members') lastOwner(row, body.role)
      check(table, { ...row, ...body }, row)
      Object.assign(row, body, { updated_at: new Date().toISOString() })
    } else {
      if (table === 'workspace_members') lastOwner(row)
      rows.splice(rows.indexOf(row), 1)
    }
    if (table === 'transactions') log(me, method === 'PATCH' ? 'update' : 'delete', row, before, method === 'PATCH' ? { ...row } : null)
  }
  return hits
}

// ---- the door ------------------------------------------------------------------
export const user = (id: string) => {
  const p = PEOPLE.find((x) => x.id === id) ?? PEOPLE[0]!
  return { id: p.id, aud: 'authenticated', role: 'authenticated', email: p.email, app_metadata: {}, user_metadata: { full_name: p.name, email_verified: true }, created_at: at }
}

const reply = (status: number, body?: unknown, headers: Record<string, string> = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })

export async function answer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = new Request(input, init)
  const { pathname, searchParams: query } = new URL(request.url)
  const token = request.headers.get('Authorization')?.split('.')[1]
  const me: string = token ? JSON.parse(atob(token.replaceAll('-', '+').replaceAll('_', '/'))).sub : ''
  const text = await request.text()
  const body = (text ? JSON.parse(text) : {}) as Json
  const [, api, , name = '', fn = ''] = pathname.split('/')

  if (api === 'auth') return name === 'user' ? reply(200, user(me)) : reply(204)
  try {
    if (name === 'rpc') {
      const run = rpc[fn]
      if (!run) throw new Refused(SAMPLE)
      if (body.p_workspace && !role(me, body.p_workspace)) throw new Refused('You do not have access to this workspace')
      return reply(200, run(body, me))
    }
    const prefer = request.headers.get('Prefer') ?? ''
    const single = request.headers.get('Accept')?.includes('pgrst.object')
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      const rows = write(name, request.method, query, prefer, [body].flat()[0] as Json, me)
      return prefer.includes('return=representation') ? reply(200, single ? rows[0] : rows) : reply(204)
    }
    const visible = (name === 'account_balances' ? balances() : (db[name] ?? [])).filter((r) => {
      const workspace = name === 'workspaces' ? r.id : r.workspace_id
      return workspace === undefined || role(me, workspace)
    })
    const all = matching(visible, query)
    const offset = Number(query.get('offset') ?? 0)
    const page = all.slice(offset, query.has('limit') ? offset + Number(query.get('limit')) : undefined).map((r) =>
      name === 'workspace_members'
        ? { ...r, workspaces: db.workspaces!.find((w) => w.id === r.workspace_id), profiles: db.profiles!.find((p) => p.id === r.user_id) }
        : r)
    const range = { 'Content-Range': `${offset}-${offset + page.length - 1}/${all.length}` }
    if (request.method === 'HEAD') return reply(200, undefined, range)
    if (single && page.length !== 1) return reply(406, { code: 'PGRST116', message: `The result contains ${page.length} rows` })
    return reply(200, single ? page[0] : page, range)
  } catch (error) {
    if (error instanceof Refused) return reply(400, { code: error.code, message: error.message })
    throw error
  }
}

const b64 = (o: unknown) => btoa(JSON.stringify(o)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
const NEVER = 4_102_444_800 // 2100: supabase-js then never asks to refresh
export const tokens = (id: string) => ({ access_token: `${b64({ alg: 'none' })}.${b64({ sub: id, exp: NEVER })}.c2FtcGxl`, refresh_token: 'sample' })
export const session = (id = RINA) => ({ ...tokens(id), token_type: 'bearer', expires_in: 3600, expires_at: NEVER, user: user(id) })
