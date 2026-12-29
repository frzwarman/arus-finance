# Arus

<a href="https://arus.farizwarman.id/demo">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/river-dark.webp" />
    <img src="docs/river-light.webp" alt="See where your money flows. The income of March, Rp 47.000.000, as one green river that parts into Bills, Transport, Groceries, Education, everything else, and what was kept." />
  </picture>
</a>

**[Look around a sample household](https://arus.farizwarman.id/demo)**: the
whole app with a year of made-up transactions. It runs in your browser alone. There is no
account and no server behind it, and a reload starts over.

Arus shows a month of money as one river that parts into the places it went.
A household keeps it together: every entry carries the face of whoever wrote it
down, its history says who changed what, and each person can do only what
their role allows. There is no application server, so those rules live in the
database itself, where [real Postgres tests](#running-the-tests) hold them.

That address is the sample and nothing else: nobody can sign in there. With
[a database of your own](#setup) the same code is the whole app, with Google
sign-in, shared workspaces and invitations.

Accounts can be cash, banks and e-wallets; there are monthly budgets, reports and
exports. Amounts are whole Indonesian rupiah, and dates are resolved in
Asia/Jakarta.

Arus is **not** a bank, a payment processor, an investment adviser or an
accounting system. It records what you tell it and adds it up correctly.

The interface is phone-first and built like a super-app: a jade Home with a
wallet card, colourful shortcut tiles and swipeable insights, a bottom tab bar
around a big Add button, and one-tap pickers for categories and accounts. The
Arus wave mark flows across the header every few seconds, and logging streaks
get a small celebration. Light, dark and system themes (it follows the phone
until you choose), Plus Jakarta Sans, short Motion transitions that stop when
the operating system asks for reduced motion, and a layout that works from a
360px phone upwards. Every picture in the interface is SVG drawn in the repo;
nothing is loaded from a third party except the font.

---

## Table of contents

- [How it is built](#how-it-is-built)
- [Setup](#setup)
- [Google sign-in](#google-sign-in)
- [Sign-up](#sign-up)
- [Inviting other people](#inviting-other-people)
- [Running the tests](#running-the-tests)
- [Deploy](#deploy)
- [Free-tier limits](#free-tier-limits)
- [Backup and restore](#backup-and-restore)
- [Exports](#exports)
- [iPhone quick add](#iphone-quick-add)
- [What is deliberately not here](#what-is-deliberately-not-here)

---

## How it is built

There is no application server. The browser talks to Postgres through
Supabase's REST layer, and **Row Level Security is the backend**.

```
Browser (React SPA on Cloudflare Workers Static Assets)
   |  supabase-js, anon key only, user's JWT attached
   v
Supabase (PostgREST + GoTrue)
   |  every statement runs as role `authenticated` with the caller's claims
   v
Postgres
   - RLS policies on every table                (who may see/change a row)
   - column GRANTs                              (which columns they may change)
   - CHECK constraints + composite FKs          (what a valid row even is)
   - SECURITY DEFINER RPCs                      (invitations, aggregates)
```

Consequences worth knowing before changing anything:

- **The client is not trusted.** Workspace id, role and email from the browser
  are inputs to a policy, never a decision. Deleting a membership row is what
  removes access; hiding a nav link is not.
- **Money never touches floating point.** Amounts are `bigint` in the bounded
  `app.money_amount` domain, returned as text, and parsed by `toMoney()` in
  `src/lib/money.ts`, which throws rather than rounding.
- **Balances are derived, never stored.** `public.account_balances` sums
  opening balance + income − expense ± transfers. There is no balance column
  to drift.
- **A transfer is one row** (`account_id` + `transfer_account_id`), so it is
  atomic by construction and can never be half-recorded or counted as income.
- **Summaries are computed in the database** (`report_totals`,
  `spending_by_category`, `monthly_series`, `budget_progress`), so a figure
  always covers every matching record, not just the page on screen.

### Layout

```
src/
  app/          router, shell, query client, theme, month context
  components/ui vendored shadcn-style primitives (button, dialog, field, ...)
  features/     auth, accounts, transactions, categories, budgets,
                reports, dashboard, settings, workspaces
  demo/         the sample household: made-up data and an in-memory stand-in
                for Supabase, loaded only when somebody opens /demo
  lib/          money, dates, csv, errors, supabase client
  types/        database.ts -- generated from the schema
supabase/migrations/  schema -> security (RLS + grants) -> RPCs -> guards
tests/unit/     logic, component and route smoke tests (jsdom)
tests/db/       RLS/authorization tests against real Postgres (PGlite)
e2e/            Playwright happy path
```

---

## Setup

Requires Node 20+ and npm. (`npm install` respects `NODE_ENV`; if your shell
exports `NODE_ENV=production`, dev dependencies are skipped — run
`NODE_ENV=development npm install`.)

```bash
npm install
npm run dev                    # the sample household, no database needed
```

For the whole app, give it a [Supabase](https://supabase.com) project of your own:

```bash
cp .env.example .env.local     # then fill in the two values
npm run dev
```

`.env.local` holds only public values:

| Variable | What it is |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | the publishable / anon key |
| `VITE_SITE_URL` | optional; where Google returns the user |

**Never put a `service_role` or any other secret key in a `VITE_*` variable.**
Everything prefixed `VITE_` is compiled into the JavaScript bundle and is
readable by anyone who opens the site.

### Applying the schema

Hosted project:

```bash
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

Locally (Docker required):

```bash
npm run db:start     # supabase start
npm run db:reset     # applies migrations, then supabase/seed.sql demo data
```

`supabase/seed.sql` is fictional demo data for local work only. It is not a
migration and is never pushed to a hosted project — keep the production app
free of demo records.

After a schema change, regenerate the types the app compiles against:

```bash
npm run db:types     # supabase gen types typescript --local > src/types/database.ts
```

---

## Google sign-in

1. Google Cloud Console → **APIs & Services → Credentials → Create OAuth client
   ID → Web application**.
2. **Authorised JavaScript origins**: `http://localhost:5173` and your
   production origin (e.g. `https://arus-finance.<subdomain>.workers.dev`).
3. **Authorised redirect URI** — this one belongs to Supabase, not to your app:
   `https://<project-ref>.supabase.co/auth/v1/callback`
4. Supabase dashboard → **Authentication → Providers → Google**: enable it and
   paste the client ID and secret. The secret stays in Supabase; it never
   enters this repository.
5. Supabase dashboard → **Authentication → URL Configuration**:
   - Site URL: your production origin.
   - Additional redirect URLs: `http://localhost:5173/**` and
     `https://<your-domain>/**`. Without the wildcard, returning to
     `/invite/<token>` after sign-in fails.

Sign-in proves who someone is and gives them their own empty personal
workspace. It grants no access to anyone else's data.

---

## Sign-up

Sign-up is open. Anyone who signs in with a Google account whose email is
verified gets their own workspace — there is no operator step:

1. Sign in with Google.
2. `bootstrap_me()` runs, sees the verified-email claim, and creates a personal
   workspace with the default categories and the caller as its only owner.
3. From there they can open shared workspaces of their own and invite people
   into them.

A stranger sees only what they own or were invited to: RLS scopes every row to
workspace membership, so a new account starts with exactly one empty workspace.
A sign-in without a verified email gets no workspace and a "Verify your email
address" screen.

`public.approved_emails` is still there as an operator override for an address
that has no verified-email claim. It has RLS enabled and **zero policies**, so
it is unreachable from the browser; write to it from the SQL editor:

```sql
insert into public.approved_emails (email, note)
values ('someone@example.com', 'manual approval');
```

Every account counts against the Supabase free tier: monthly active users,
database size and egress. See [Free-tier limits](#free-tier-limits).

---

## Inviting other people

Owners only, from **Settings → Workspaces**:

1. Enter the invitee's email and a role (owner / editor / viewer).
2. Arus returns a one-time link. **Copy it now** — only a SHA-256 hash of the
   token is stored, so a lost link must be reissued, not recovered. Send it
   however you like; Arus sends no email and needs no paid mail service.
3. The invitee signs in with Google and opens the link. `accept_invitation()`
   checks, in one transaction: the token hash, that the invitation is not
   expired, revoked or already used, and that the caller's **verified** email
   matches the invited address. A mismatch is rejected — you cannot accept
   somebody else's invitation.

Roles:

| | Viewer | Editor | Owner |
| --- | --- | --- | --- |
| Read everything in the workspace | ✓ | ✓ | ✓ |
| Add/edit/delete transactions, accounts, categories, budgets | | ✓ | ✓ |
| Rename the workspace, invite, change roles, remove members | | | ✓ |

A workspace always keeps at least one owner: a database trigger refuses the
demotion or removal that would empty the role, whatever the browser sends.
Removing a member deletes their membership row, which is the row every policy
is keyed on — their access is gone at the database, not merely hidden.

---

## Running the tests

```bash
npm run typecheck     # tsc -b
npm run lint          # eslint .
npm run test:unit     # logic + React component tests (jsdom)
npm run test:rls      # authorization tests: real Postgres, real migrations
npm test              # both projects
npm run build         # production build
npm run e2e           # Playwright happy path (see below)
```

`npm run test:rls` needs no Docker: it boots PGlite (Postgres compiled to
WASM), applies a small shim for the Supabase-managed `auth` schema, then runs
**the real migration files**, and exercises them as two signed-up users with
separate personal workspaces, a shared workspace covering owner/editor/viewer,
an uninvited signed-in user, an unverified sign-in, and a removed ex-member. The assertions are made
through the same `authenticated` role and JWT claims PostgREST uses, so they
describe production behaviour — including direct API requests that no UI
control exposes.

The Playwright suite runs against a **local** stack and skips itself unless you
provide it one:

```bash
npm run db:start
E2E_SUPABASE_URL=http://127.0.0.1:54321 \
E2E_SUPABASE_ANON_KEY=<local anon key> \
E2E_SUPABASE_SERVICE_ROLE_KEY=<local service role key> \
npm run e2e
```

Google's consent screen cannot be driven by a test, so E2E signs in with a
local email/password user and hands the resulting session to the app exactly as
the OAuth callback would. Everything after that — RLS, RPCs, derived balances,
the CSV download — is real. These variables are deliberately not `VITE_*` and
must never point at production.

---

## Deploy

Cloudflare **Workers Static Assets**, free plan, manual steps. Wrangler is a
local devDependency, so there is nothing to install globally.

1. `npx wrangler login` — authorises this machine against your own account.
2. Set the two build-time variables. Vite inlines them into the bundle at
   **build** time, so they are not Worker secrets and are not uploaded by
   `wrangler deploy`. Put them in a local `.env` (git-ignored), or in the build
   environment of whatever runs the build:

   ```bash
   VITE_SUPABASE_URL=https://<project-ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<publishable anon key>
   # optional; only if the deployed origin is not where the browser loads it
   VITE_SITE_URL=https://arus-finance.<subdomain>.workers.dev
   ```

   Only the **publishable/anon** key belongs here. It ships in the bundle on
   purpose and RLS is what protects the data. A service-role key in a `VITE_*`
   variable would hand every visitor the database; never put one there.

   Without the first two, or with both empty, the build is the sample
   household and nothing else: one button on the first page, no sign-in, and
   no request to any database. A variable in the shell wins over the file,
   also an empty one, so that build needs no change to a filled-in `.env`:

   ```bash
   VITE_SUPABASE_URL= VITE_SUPABASE_ANON_KEY= npm run build
   ```
3. Build once, then upload:

   ```bash
   npm run build        # tsc -b && vite build -> ./dist
   npx wrangler deploy  # uploads ./dist as-is; it does not build
   ```

   `wrangler deploy` does no bundling of its own here, so do not prefix it with
   another `npm run build` — that just builds twice. Connecting the repo to
   Cloudflare's own Git builds uses the same two commands (build command
   `npm run build`, deploy command `npx wrangler deploy`) plus the same two
   `VITE_SUPABASE_*` variables in the project's settings.
4. Note the `*.workers.dev` URL.
5. Add that URL to Google's authorised JavaScript origins and to Supabase's
   Site URL / additional redirect URLs (see [Google sign-in](#google-sign-in)).
6. Sign in with Google and confirm the dashboard loads.

Deep links (`/transactions`, `/invite/<token>`) are served by
`assets.not_found_handling: "single-page-application"` in `wrangler.jsonc`.
Do **not** add a `public/_redirects` containing `/*  /index.html  200`:
Workers Static Assets rejects that rule as an infinite loop (error 100324) and
the whole deploy fails.

Nothing here requires a paid plan, a credit card, or a custom domain.

---

## Free-tier limits

Checked September 2026 against Supabase's pricing page. **These are the providers' numbers, not a guarantee** — they
change, and neither free plan promises permanence. Re-read both pages before
depending on them.

**Supabase Free**

| Limit | Value |
| --- | --- |
| Database | 500 MB per project |
| Egress | 5 GB/month (plus 5 GB cached) |
| Monthly active users | 50,000 |
| File storage | 1 GB |
| Automatic backups | **Not included** |
| Log retention | 1 day |
| Inactivity | project is paused after **1 week** with no activity |
| Active projects | 2 |

**Cloudflare Workers Free**

Deployment moved from Pages to Workers Static Assets, so the Pages build-minute
and per-deployment figures that used to be quoted here no longer apply, and the
Workers ones were not re-checked. Read Cloudflare's Workers pricing page before
depending on any of them. The build is under twenty files, which is nowhere near any
per-deployment cap on either product.

What this means in practice for a 2–10 person household:

- Sign-up is open, so the limits are shared with **everyone** who signs in,
  not just your household. Each new account adds a monthly active user and a
  personal workspace with eleven categories; a burst of strangers eats into
  the database and egress allowance the same way your own use does. Watch the
  usage page if the URL is public.

- A paused project is the failure you will actually hit. Sign in at least once
  a week, or the API starts refusing connections and the app shows a retryable
  error state. Unpause from the Supabase dashboard; data is not lost.
- Arus deliberately avoids polling and realtime subscriptions and caches reads
  for 30 seconds. It re-reads only the screen in front of you when you switch
  back to it, so a quick add shows up when you open Arus. Ordinary use is a few
  hundred requests a day — nowhere near the egress ceiling.
- **Recognising a quota problem:** the app surfaces the database's own message.
  Repeated failures on every screen with a network or 5xx error usually mean a
  paused project or an exhausted quota; a failure on one action with a
  permission message is authorization working as intended. The Supabase
  dashboard's usage page is the place to confirm.

---

## Backup and restore

The free plan includes **no automatic backups**. Backing up is your job, and it
takes one command.

**Full backup** (schema + all data, restorable):

```bash
npx supabase db dump --db-url "$SUPABASE_DB_URL" -f backup-$(date +%F).sql --data-only
npx supabase db dump --db-url "$SUPABASE_DB_URL" -f schema-$(date +%F).sql
```

`SUPABASE_DB_URL` is the connection string from **Project settings → Database**.
It contains the database password: keep it out of the repository and out of
shell history (`read -rs SUPABASE_DB_URL` works).

**Restore** into a fresh project:

```bash
npx supabase db push                                  # schema from migrations
psql "$NEW_DB_URL" -f backup-YYYY-MM-DD.sql           # then the data
```

Restore into a **staging** project first and sign in before you trust it.

**A CSV export is not a backup.** The export in Reports contains transactions
only — one workspace, one filtered range, with names resolved to text. It is
for spreadsheets and record-keeping. It does not contain accounts, categories,
budgets, memberships, invitations or the audit trail, and it cannot be loaded
back into Arus.

Suggested routine for a household: a full dump on the first of the month, kept
off-site (not on the machine that holds the database password — a personal
cloud drive or an external disk is fine), and three months of dumps retained.

---

## Exports

**Reports → Export** (also on Transactions) writes every transaction matching
the current filters — the whole result set, not the rows on screen — as CSV or
Excel (`.xlsx`). Both formats have the same columns.

Columns: `Date`, `Type`, `Amount`, `Direction`, `Account`, `To account`,
`Category`, `Payee`, `Note`, `Created at (UTC)`.

- `Date` is the transaction's calendar date in Asia/Jakarta; `Created at` is
  the UTC audit timestamp.
- `Amount` is always a positive whole number with no separators, so any
  spreadsheet locale reads it as a number. `Direction` (`in`/`out`/`move`)
  carries the sign.
- The file is UTF-8 with a BOM and CRLF line endings (Excel-friendly), RFC 4180
  quoted, and any cell starting with `=`, `+`, `-`, `@`, tab or CR is prefixed
  with an apostrophe so a spreadsheet cannot execute a note somebody typed.
- The `.xlsx` is written in the browser by `src/lib/xlsx.ts` (no dependency).
  It opens with a bold, frozen header row, filter buttons and columns sized
  to their content. `Date` and `Created at` are real date cells, `Amount` is a
  number shown as `#,##0`; every other cell is an inline string, which
  spreadsheets never evaluate, so no apostrophe is needed.

---

## iPhone quick add

Log a bank transfer, paid or received, by double-tapping the back of an
iPhone on the receipt screen. The Shortcut reads the screenshot's text **on the phone** and posts
only that text. The image never leaves the device, and Arus never talks to a
bank.

**Settings → iPhone quick add → Create token.** Choose **Any account (Arus
works it out)** to use one Shortcut for every account, or a single account
(e.g. BCA) to always book there. This gives you three values: the URL, the
`apikey` header and the `p_token`. A token can only add income, expenses or
outgoing transfers: an any-account token to any active account in its
workspace, a single-account token to that one account. The only things it can
read are your category and account names, which `p_ask` needs for its lists.
It stops working if you lose edit access, and you can revoke it from the same
card. Reissuing a token replaces the old one.

The quickest route is the ready-made Shortcut: tap **Get the Shortcut** on the
same card, or open <https://icloud.com/shortcuts/cf4142cfaf914a748c3be83a24ff1037>
on the iPhone, and paste the three values when it asks.

Or build it yourself in the Shortcuts app. It works on any iPhone with Live Text
(XS and newer), with no Apple Intelligence needed:

1. **Take Screenshot**
2. **Extract Text from Image** (on-device OCR) with *Screenshot* as the input.
3. **Get Contents of URL**: the URL from Settings, method `POST`, headers
   `apikey: <key>` and `Content-Type: application/json`, and a JSON body with
   `p_token` (the token), `p_text` (*Text* from step 2) and `p_ask` (Boolean,
   on).
4. **Set Variable** `Reply` to *Contents of URL*.
5. **Get Dictionary Value** `id` from *Reply*.
6. **If** *Dictionary Value* **does not have any value** (Arus is asking, or
   the request failed), with these inside it (above *Otherwise*):
   - **Get Dictionary Value** `accounts` from *Reply*. **If** it **has any
     value**: **Choose from List** with it, then **Set Variable** `Account` to
     *Chosen Item*. **End If.**
   - **Get Dictionary Value** `categories` from *Reply*. **If** it **has any
     value**: **Choose from List** with it, then **Set Variable** `Category`
     to *Chosen Item*. **End If.**
   - **Get Contents of URL**: hold step 3, tap **Duplicate**, drag the copy
     here, and add two body fields: `p_account` (Text, *Account*) and
     `p_category` (Text, *Category*). A variable that was never set is sent
     empty, which Arus treats as left out.
   - **Set Variable** `Reply` to *Contents of URL* (the copy's).

   Leave *Otherwise* empty.
7. **Get Dictionary Value** `message` from *Reply*.
8. **Show Notification** with *Dictionary Value*.

Then set **Settings → Accessibility → Touch → Back Tap → Double Tap** to the
Shortcut, open a transfer receipt and double-tap. The notification reads e.g.
`Spent Rp 152.500 · KOPI KENANGAN · Food · BCA`. For a receipt layout or a
payee Arus doesn't know yet, a list of your accounts or categories pops up
first. On a failure the notification shows the reason, because errors also
come back with a `message`.

What Arus does with the text (`app.parse_receipt` + `public.quick_add`):

- **Amount:** the largest `Rp`/`IDR` figure, so a total that includes the admin
  fee wins. It reads `1.500.000,00` and `1,500,000.00` alike.
- **Date:** `dd/mm/yyyy`, or `7 Okt 2026` / `07 Oct 2026`. If neither is found,
  it uses today in Asia/Jakarta.
- **Payee:** the line after a label such as *Ke*, *Penerima*, *Tujuan*,
  *Recipient* or *Merchant*. A receipt with none of those (money you
  received) uses the sender after *Pengirim*, *Dari*, *From* or *Sender*.
- **Account:** a single-account token always books to its account. An
  any-account token recognises the receipt's *layout*: the fixed wording of
  the bank app's screen, ignoring amounts, names, dates and the clock. The
  first time it sees a layout, the Shortcut lists your accounts (any the
  receipt names come first) and remembers your pick; after that, that screen's
  receipts book there without asking. A success screen and a history screen
  are different layouts, so each is asked once. A bank name in the text never
  picks the account (a BCA QRIS receipt names GoPay as its acquirer); it only
  makes Arus ask when a screen is merely similar to a learned one and names a
  different one of your accounts. Two accounts at the same bank look the same,
  so give one of them a single-account token. **Forget** on the Settings card clears what was learned.
- **Category:** whatever this payee got last time (from the same account, for
  a single-account token). When
  that would be *Other* (a new payee, a name it couldn't read, or a payee last
  filed under Other), nothing is booked yet: the Shortcut lists your categories
  and books the one you pick, and the next receipt to that payee follows it
  without asking. Picking *Other* means "ask again next time". Cancelling the
  list books nothing. Transfers are learned the same way and never ask.
- **Income:** for a payee Arus doesn't know yet, that category list shows
  your expense categories and then your income ones, marked *(income)*, e.g.
  *Salary (income)*. Picking one books the receipt as income, and later
  receipts from that sender book as income without asking. A payee already
  known as income lists only income categories. Nothing changes in the
  Shortcut.
  Without `p_ask`, it books *Other* instead, and re-filing the row in the app
  is what teaches the payee.
- **Duplicates:** sending the same screenshot twice books it once. The second
  notification says *Already saved*.
- **Overrides:** optional body fields win over the parsed ones: `p_amount`,
  `p_payee`, `p_occurred_on`, `p_type` (`income`/`expense`/`transfer`),
  `p_category` (without `p_type`, its kind sets the type, so *Salary* books
  income), `p_note`, `p_to_account` (an account name, which makes it a
  transfer), and `p_account` (the paying account, any-account tokens only; it
  also re-teaches the layout). For example, a copy of the Shortcut with
  `p_to_account: GoPay` on **Triple Tap** books top-ups as transfers.

- With a legacy JWT anon key, a `401` means you also need to send
  `Authorization: Bearer <same key>`.
- The token is the only credential, so keep it in the Shortcut and nowhere else.

---

## Troubleshooting

**`Unsupported provider: provider is not enabled` on the sign-in button.**
The Google provider is off for your Supabase project. Dashboard →
**Authentication → Providers → Google** → enable it, paste the OAuth client ID
and secret from Google Cloud, save. Also confirm the redirect URI in Google is
`https://<project-ref>.supabase.co/auth/v1/callback` and that your origin is in
Supabase's **URL Configuration**. Full walkthrough:
[Google sign-in](#google-sign-in).

**`Cannot connect to the Docker daemon` from `npm run db:start`.**
The Supabase CLI runs the local stack in containers, so it needs a running
Docker daemon. Either install Docker Desktop and open it once:

```bash
brew install --cask docker && open -a Docker
```

or use a lighter daemon:

```bash
brew install colima docker && colima start
```

Then `npm run db:start`. This is only needed for `db:reset`, the demo seed and
the Playwright suite — the app itself and `npm run test:rls` (which uses PGlite)
need no Docker at all. A hosted project is driven with `npx supabase db push`,
which also needs no Docker.

---

## What is deliberately not here

Savings goals, recurring transactions, receipt uploads, debt settlement, bank
integrations, multi-currency, and offline support. Adding one means adding a
migration, its policies, and its authorization tests — not just a screen.

Third-party analytics is not installed, by design.
