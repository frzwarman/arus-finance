-- Arus :: core schema
-- Money is stored as whole rupiah in bigint. Bounds are enforced so that any
-- aggregate stays inside JavaScript's safe-integer range (2^53-1) after the
-- client parses it. See src/lib/money.ts for the matching client-side guard.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists app;
comment on schema app is 'Internal helpers. Not exposed through PostgREST.';

-- Rp 1 quadrillion. Far beyond any realistic personal ledger, far below 2^53.
create domain app.money_amount as bigint
  check (value >= -1000000000000000 and value <= 1000000000000000);

create type app.member_role as enum ('owner', 'editor', 'viewer');
create type app.workspace_kind as enum ('personal', 'shared');
create type app.account_type as enum ('cash', 'bank', 'ewallet');
create type app.category_kind as enum ('income', 'expense');
create type app.transaction_type as enum ('income', 'expense', 'transfer');
create type app.audit_action as enum ('insert', 'update', 'delete');

-- ---------------------------------------------------------------------------
-- Access gate. Rows here are seeded out-of-band by an operator (see README
-- "First owner bootstrap"). Nothing in the app can write to this table, so
-- signing in with Google never by itself grants access to financial data.
-- ---------------------------------------------------------------------------
create table public.approved_emails (
  email      text primary key check (email = lower(email) and email like '%@%'),
  note       text,
  created_at timestamptz not null default now()
);
comment on table public.approved_emails is
  'Operator-managed allowlist. Grants a personal workspace on first sign-in.';

create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        text not null check (email = lower(email)),
  display_name text check (char_length(display_name) between 1 and 80),
  avatar_url   text,
  theme        text not null default 'system' check (theme in ('light', 'dark', 'system')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.workspaces (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 60),
  kind       app.workspace_kind not null,
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Exactly one personal workspace per human.
create unique index workspaces_one_personal_per_user
  on public.workspaces (created_by) where (kind = 'personal');

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  role         app.member_role not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_members_user_idx on public.workspace_members (user_id);

create table public.invitations (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  email        text not null check (email = lower(email) and email like '%@%'),
  role         app.member_role not null,
  -- Only the SHA-256 of the token is persisted; the raw token is returned once
  -- by create_invitation() and is unrecoverable afterwards.
  token_hash   text not null unique,
  expires_at   timestamptz not null,
  accepted_at  timestamptz,
  accepted_by  uuid references auth.users (id) on delete set null,
  revoked_at   timestamptz,
  created_by   uuid not null references auth.users (id) on delete restrict,
  created_at   timestamptz not null default now(),
  constraint invitations_accept_pair check ((accepted_at is null) = (accepted_by is null))
);
create index invitations_workspace_idx on public.invitations (workspace_id, created_at desc);
-- One live invitation per email per workspace.
create unique index invitations_one_live_per_email
  on public.invitations (workspace_id, email)
  where (accepted_at is null and revoked_at is null);

-- ---------------------------------------------------------------------------
-- Financial records. Every one carries workspace_id, and every cross-reference
-- is a composite foreign key that includes workspace_id -- so a transaction
-- can never point at an account or category from a different workspace, no
-- matter what the client sends.
-- ---------------------------------------------------------------------------
create table public.accounts (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces (id) on delete cascade,
  name            text not null check (char_length(btrim(name)) between 1 and 60),
  type            app.account_type not null,
  icon            text not null default 'wallet',
  color           text check (color ~ '^#[0-9a-fA-F]{6}$'),
  opening_balance app.money_amount not null default 0,
  opening_date    date not null,
  archived_at     timestamptz,
  created_by      uuid not null references auth.users (id) on delete restrict,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (id, workspace_id)
);
create index accounts_workspace_idx on public.accounts (workspace_id) where (archived_at is null);
create unique index accounts_unique_name
  on public.accounts (workspace_id, lower(btrim(name))) where (archived_at is null);

create table public.categories (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name         text not null check (char_length(btrim(name)) between 1 and 60),
  kind         app.category_kind not null,
  icon         text not null default 'tag',
  color        text check (color ~ '^#[0-9a-fA-F]{6}$'),
  archived_at  timestamptz,
  created_by   uuid not null references auth.users (id) on delete restrict,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, workspace_id),
  -- Lets transactions pin category kind to transaction type declaratively.
  unique (id, workspace_id, kind)
);
create index categories_workspace_idx on public.categories (workspace_id, kind) where (archived_at is null);
create unique index categories_unique_name
  on public.categories (workspace_id, kind, lower(btrim(name))) where (archived_at is null);

create table public.transactions (
  id                  uuid primary key default gen_random_uuid(),
  workspace_id        uuid not null references public.workspaces (id) on delete cascade,
  type                app.transaction_type not null,
  amount              app.money_amount not null check (amount > 0),
  occurred_on         date not null,
  account_id          uuid not null,
  transfer_account_id uuid,
  category_id         uuid,
  payee               text check (char_length(payee) <= 120),
  note                text check (char_length(note) <= 500),
  -- Idempotency key: a retried or double-clicked submit collapses onto the
  -- same row instead of creating a duplicate.
  client_request_id   uuid not null,
  created_by          uuid not null references auth.users (id) on delete restrict,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  -- Mirrors `type` for income/expense, null for transfers. Only exists so the
  -- composite FK below can force category.kind = transaction.type.
  category_kind app.category_kind
    generated always as (
      case type when 'income' then 'income'::app.category_kind
                when 'expense' then 'expense'::app.category_kind end
    ) stored,

  constraint transactions_shape check (
    case type
      when 'transfer' then transfer_account_id is not null
                       and transfer_account_id <> account_id
                       and category_id is null
      else transfer_account_id is null and category_id is not null
    end
  ),
  constraint transactions_account_fk
    foreign key (account_id, workspace_id)
    references public.accounts (id, workspace_id) on delete restrict,
  constraint transactions_transfer_account_fk
    foreign key (transfer_account_id, workspace_id)
    references public.accounts (id, workspace_id) on delete restrict,
  constraint transactions_category_fk
    foreign key (category_id, workspace_id, category_kind)
    references public.categories (id, workspace_id, kind) on delete restrict,
  unique (workspace_id, client_request_id)
);
create index transactions_ledger_idx
  on public.transactions (workspace_id, occurred_on desc, created_at desc);
create index transactions_account_idx on public.transactions (account_id);
create index transactions_transfer_account_idx
  on public.transactions (transfer_account_id) where (transfer_account_id is not null);
create index transactions_category_idx
  on public.transactions (category_id) where (category_id is not null);
create index transactions_month_idx
  on public.transactions (workspace_id, type, occurred_on);

create table public.budgets (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  category_id  uuid not null,
  -- Always the first day of the budgeted month.
  month        date not null check (month = date_trunc('month', month)::date),
  -- Budgets apply to expense categories only. Held as a real column (rather
  -- than a check on the referenced row) so the composite FK can enforce it.
  category_kind_locked app.category_kind not null default 'expense'
    check (category_kind_locked = 'expense'),
  amount       app.money_amount not null check (amount > 0),
  created_by   uuid not null references auth.users (id) on delete restrict,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- Budgets are expense-only; pinned by the kind column in the composite FK.
  constraint budgets_category_fk
    foreign key (category_id, workspace_id, category_kind_locked)
    references public.categories (id, workspace_id, kind) on delete restrict,
  unique (workspace_id, category_id, month)
);
create index budgets_month_idx on public.budgets (workspace_id, month);

-- Append-only. No update or delete policy is ever granted on this table.
create table public.audit_events (
  id           bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  actor_id     uuid references auth.users (id) on delete set null,
  entity_type  text not null,
  entity_id    uuid not null,
  action       app.audit_action not null,
  before       jsonb,
  after        jsonb,
  created_at   timestamptz not null default now()
);
create index audit_events_workspace_idx on public.audit_events (workspace_id, created_at desc);
create index audit_events_entity_idx on public.audit_events (entity_type, entity_id);

-- ---------------------------------------------------------------------------
-- Derived balances. This view is the single source of truth: there is no
-- stored balance column anywhere that could drift from the ledger.
--
--   balance = opening_balance
--           + income into the account
--           - expenses out of the account
--           - transfers sent from the account
--           + transfers received by the account
--
-- security_invoker makes the view run under the caller's RLS, so it cannot be
-- used to read another workspace's numbers.
-- ---------------------------------------------------------------------------
create view public.account_balances with (security_invoker = true) as
select
  a.id           as account_id,
  a.workspace_id,
  (a.opening_balance
    + coalesce((
        select sum(case t.type
                     when 'income'   then t.amount
                     when 'expense'  then -t.amount
                     when 'transfer' then -t.amount
                   end)
        from public.transactions t
        where t.account_id = a.id
      ), 0)
    + coalesce((
        select sum(t.amount)
        from public.transactions t
        where t.transfer_account_id = a.id
      ), 0))::text as balance
from public.accounts a;

comment on view public.account_balances is
  'Derived account balances. Rendered as text so no aggregate can be mangled by
   JSON float parsing; the client parses it through toMoney().';
