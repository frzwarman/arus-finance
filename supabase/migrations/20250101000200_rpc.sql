-- Arus :: triggers and privileged operations
--
-- Only operations that genuinely need atomicity or elevated rights live here.
-- Ordinary CRUD goes through PostgREST under RLS.
--
-- Note what is deliberately NOT an RPC: transfers. A transfer is one row with
-- both account ids, so it is atomic by construction -- no two-legged ledger
-- that could half-commit.

-- ---------------------------------------------------------------------------
-- updated_at maintenance. Doubles as the optimistic-concurrency token: the
-- client sends the updated_at it last saw, and a losing writer matches zero
-- rows instead of silently clobbering the winner.
-- ---------------------------------------------------------------------------
create or replace function app.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Ownership and provenance columns can never be rewritten, by anyone.
create or replace function app.guard_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.id is distinct from old.id then
    raise exception 'id is immutable' using errcode = '42501';
  end if;
  if new.workspace_id is distinct from old.workspace_id then
    raise exception 'workspace_id is immutable' using errcode = '42501';
  end if;
  if new.created_by is distinct from old.created_by then
    raise exception 'created_by is immutable' using errcode = '42501';
  end if;
  if new.created_at is distinct from old.created_at then
    raise exception 'created_at is immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function app.guard_workspace_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.id is distinct from old.id
     or new.kind is distinct from old.kind
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at then
    raise exception 'workspace identity is immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- A transaction may not predate the opening date of either account it touches,
-- and may not be booked against an archived account or category.
create or replace function app.guard_transaction_refs()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_opening date;
  v_name    text;
  v_archived timestamptz;
begin
  select a.opening_date, a.name, a.archived_at
    into v_opening, v_name, v_archived
  from public.accounts a where a.id = new.account_id;

  if new.occurred_on < v_opening then
    raise exception 'Transaction date % is before % opened on %',
      new.occurred_on, v_name, v_opening using errcode = '23514';
  end if;
  if v_archived is not null then
    raise exception 'Account % is archived', v_name using errcode = '23514';
  end if;

  if new.transfer_account_id is not null then
    select a.opening_date, a.name, a.archived_at
      into v_opening, v_name, v_archived
    from public.accounts a where a.id = new.transfer_account_id;

    if new.occurred_on < v_opening then
      raise exception 'Transaction date % is before % opened on %',
        new.occurred_on, v_name, v_opening using errcode = '23514';
    end if;
    if v_archived is not null then
      raise exception 'Account % is archived', v_name using errcode = '23514';
    end if;
  end if;

  if new.category_id is not null then
    select c.archived_at, c.name into v_archived, v_name
    from public.categories c where c.id = new.category_id;
    -- Archived categories stay valid on existing rows; only new bookings are
    -- blocked, so history never breaks.
    if v_archived is not null and tg_op = 'INSERT' then
      raise exception 'Category % is archived', v_name using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

-- A workspace must always retain at least one owner.
create or replace function app.guard_last_owner()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_owners int;
begin
  -- Only removals and demotions of an owner can threaten the invariant.
  if tg_op = 'UPDATE' and (old.role <> 'owner' or new.role = 'owner') then
    return new;
  end if;
  if tg_op = 'DELETE' and old.role <> 'owner' then
    return old;
  end if;

  select count(*) into v_owners
  from public.workspace_members m
  where m.workspace_id = old.workspace_id and m.role = 'owner';

  if v_owners <= 1 then
    raise exception 'A workspace must keep at least one owner'
      using errcode = '23514';
  end if;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

-- Append-only audit log. SECURITY DEFINER because no client role holds INSERT
-- on audit_events -- which is exactly why the log cannot be forged.
create or replace function app.write_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_row    record;
  v_before jsonb;
  v_after  jsonb;
begin
  if tg_op = 'DELETE' then
    v_row := old; v_before := to_jsonb(old); v_after := null;
  elsif tg_op = 'UPDATE' then
    v_row := new; v_before := to_jsonb(old); v_after := to_jsonb(new);
  else
    v_row := new; v_before := null; v_after := to_jsonb(new);
  end if;

  insert into public.audit_events
    (workspace_id, actor_id, entity_type, entity_id, action, before, after)
  values
    (v_row.workspace_id, auth.uid(), tg_table_name, v_row.id,
     lower(tg_op)::app.audit_action, v_before, v_after);

  return v_row;
end;
$$;

create trigger workspaces_touch before update on public.workspaces
  for each row execute function app.touch_updated_at();
create trigger workspaces_immutable before update on public.workspaces
  for each row execute function app.guard_workspace_immutable();
create trigger profiles_touch before update on public.profiles
  for each row execute function app.touch_updated_at();
create trigger members_touch before update on public.workspace_members
  for each row execute function app.touch_updated_at();
create trigger members_last_owner before update or delete on public.workspace_members
  for each row execute function app.guard_last_owner();

create trigger accounts_touch before update on public.accounts
  for each row execute function app.touch_updated_at();
create trigger accounts_immutable before update on public.accounts
  for each row execute function app.guard_immutable();
create trigger accounts_audit after insert or update or delete on public.accounts
  for each row execute function app.write_audit();

create trigger categories_touch before update on public.categories
  for each row execute function app.touch_updated_at();
create trigger categories_immutable before update on public.categories
  for each row execute function app.guard_immutable();

create trigger transactions_touch before update on public.transactions
  for each row execute function app.touch_updated_at();
create trigger transactions_immutable before update on public.transactions
  for each row execute function app.guard_immutable();
create trigger transactions_refs before insert or update on public.transactions
  for each row execute function app.guard_transaction_refs();
create trigger transactions_audit after insert or update or delete on public.transactions
  for each row execute function app.write_audit();

create trigger budgets_touch before update on public.budgets
  for each row execute function app.touch_updated_at();
create trigger budgets_immutable before update on public.budgets
  for each row execute function app.guard_immutable();
create trigger budgets_audit after insert or update or delete on public.budgets
  for each row execute function app.write_audit();

-- ===========================================================================
-- Privileged operations
-- ===========================================================================

create or replace function app.seed_default_categories(p_workspace uuid, p_user uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.categories (workspace_id, name, kind, icon, created_by)
  values
    (p_workspace, 'Salary',        'income',  'banknote',      p_user),
    (p_workspace, 'Freelance',     'income',  'laptop',        p_user),
    (p_workspace, 'Other Income',  'income',  'circle-plus',   p_user),
    (p_workspace, 'Food',          'expense', 'utensils',      p_user),
    (p_workspace, 'Transport',     'expense', 'bus',           p_user),
    (p_workspace, 'Shopping',      'expense', 'shopping-bag',  p_user),
    (p_workspace, 'Bills',         'expense', 'receipt',       p_user),
    (p_workspace, 'Health',        'expense', 'heart-pulse',   p_user),
    (p_workspace, 'Education',     'expense', 'graduation-cap',p_user),
    (p_workspace, 'Entertainment', 'expense', 'clapperboard',  p_user),
    (p_workspace, 'Other',         'expense', 'ellipsis',      p_user)
  on conflict do nothing;
$$;

create or replace function app.ensure_personal_workspace(p_user uuid, p_email text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_workspace uuid;
begin
  select w.id into v_workspace
  from public.workspaces w
  where w.created_by = p_user and w.kind = 'personal';

  if v_workspace is not null then
    return v_workspace;
  end if;

  insert into public.workspaces (name, kind, created_by)
  values ('Personal', 'personal', p_user)
  returning id into v_workspace;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_workspace, p_user, 'owner');

  perform app.seed_default_categories(v_workspace, p_user);
  return v_workspace;
end;
$$;

-- Called once after sign-in. Creates the profile row, and -- only if the
-- account is approved -- the personal workspace. An unapproved sign-in gets
-- {"approved": false} and no data access whatsoever.
create or replace function public.bootstrap_me()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user     uuid := auth.uid();
  v_email    text := app.current_email();
  v_approved boolean;
begin
  if v_user is null or v_email is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  insert into public.profiles (id, email, display_name, avatar_url)
  values (
    v_user,
    v_email,
    nullif(auth.jwt() -> 'user_metadata' ->> 'full_name', ''),
    nullif(auth.jwt() -> 'user_metadata' ->> 'avatar_url', '')
  )
  on conflict (id) do update set email = excluded.email;

  v_approved := app.is_approved();

  if v_approved then
    perform app.ensure_personal_workspace(v_user, v_email);
  end if;

  return jsonb_build_object('approved', v_approved, 'email', v_email);
end;
$$;

create or replace function public.create_shared_workspace(p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user      uuid := auth.uid();
  v_workspace uuid;
begin
  -- Only already-approved people may open new shared workspaces. This is the
  -- reason workspaces has no INSERT policy.
  if not app.is_approved() then
    raise exception 'Access not granted' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 60 then
    raise exception 'Workspace name must be 1-60 characters' using errcode = '22023';
  end if;

  insert into public.workspaces (name, kind, created_by)
  values (btrim(p_name), 'shared', v_user)
  returning id into v_workspace;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_workspace, v_user, 'owner');

  perform app.seed_default_categories(v_workspace, v_user);
  return v_workspace;
end;
$$;

-- Returns the raw token ONCE. Only its SHA-256 is stored, so a leaked database
-- dump does not yield usable invitation links.
create or replace function public.create_invitation(
  p_workspace  uuid,
  p_email      text,
  p_role       app.member_role,
  p_ttl_hours  int default 168
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_token text;
  v_id    uuid;
  v_hours int := least(greatest(coalesce(p_ttl_hours, 168), 1), 336);
begin
  if not app.is_owner(p_workspace) then
    raise exception 'Only a workspace owner can invite' using errcode = '42501';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Enter a valid email address' using errcode = '22023';
  end if;
  if (select w.kind from public.workspaces w where w.id = p_workspace) = 'personal' then
    raise exception 'Personal workspaces cannot have members' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.workspace_members m
    join public.profiles p on p.id = m.user_id
    where m.workspace_id = p_workspace and p.email = v_email
  ) then
    raise exception '% is already a member', v_email using errcode = '23505';
  end if;

  -- Supersede any outstanding invitation for this address.
  update public.invitations
     set revoked_at = now()
   where workspace_id = p_workspace and email = v_email
     and accepted_at is null and revoked_at is null;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');

  insert into public.invitations
    (workspace_id, email, role, token_hash, expires_at, created_by)
  values
    (p_workspace, v_email, p_role,
     encode(extensions.digest(v_token, 'sha256'), 'hex'),
     now() + make_interval(hours => v_hours),
     auth.uid())
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'token', v_token, 'email', v_email);
end;
$$;

-- Single-use, expiring, and bound to the caller's verified email. The browser
-- supplies only the token: never the workspace, the role, or the address.
create or replace function public.accept_invitation(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user  uuid := auth.uid();
  v_email text := app.current_email();
  v_inv   public.invitations%rowtype;
begin
  if v_user is null or v_email is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if not app.email_verified() then
    raise exception 'Verify your email address before accepting an invitation'
      using errcode = '42501';
  end if;

  -- FOR UPDATE serialises concurrent redemptions of the same token: the second
  -- transaction blocks, then finds accepted_at already set.
  select * into v_inv
  from public.invitations
  where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
  for update;

  if v_inv.id is null then
    raise exception 'This invitation link is not valid' using errcode = '42501';
  end if;
  if v_inv.revoked_at is not null then
    raise exception 'This invitation has been revoked' using errcode = '42501';
  end if;
  if v_inv.accepted_at is not null then
    raise exception 'This invitation has already been used' using errcode = '42501';
  end if;
  if v_inv.expires_at <= now() then
    raise exception 'This invitation has expired' using errcode = '42501';
  end if;
  if v_inv.email <> v_email then
    raise exception 'This invitation was issued to a different email address'
      using errcode = '42501';
  end if;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_inv.workspace_id, v_user, v_inv.role)
  on conflict (workspace_id, user_id)
    do update set role = excluded.role, updated_at = now();

  update public.invitations
     set accepted_at = now(), accepted_by = v_user
   where id = v_inv.id;

  insert into public.profiles (id, email)
  values (v_user, v_email)
  on conflict (id) do nothing;

  -- Being invited is itself approval, so the person also gets their own
  -- private workspace.
  perform app.ensure_personal_workspace(v_user, v_email);

  return jsonb_build_object('workspace_id', v_inv.workspace_id, 'role', v_inv.role);
end;
$$;

create or replace function public.revoke_invitation(p_invitation uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_workspace uuid;
begin
  select workspace_id into v_workspace
  from public.invitations where id = p_invitation;

  if v_workspace is null or not app.is_owner(v_workspace) then
    raise exception 'Only a workspace owner can revoke invitations'
      using errcode = '42501';
  end if;

  update public.invitations
     set revoked_at = now()
   where id = p_invitation and accepted_at is null and revoked_at is null;
end;
$$;

-- ===========================================================================
-- Aggregates. These run SECURITY INVOKER, so RLS on transactions applies
-- verbatim -- an aggregate can never reveal more than a SELECT would. Money
-- is returned as text; see the note on account_balances.
-- ===========================================================================

create or replace function public.report_totals(
  p_workspace uuid,
  p_from      date,
  p_to        date,
  p_type      app.transaction_type default null,
  p_account   uuid default null,
  p_category  uuid default null,
  p_search    text default null
) returns table (income text, expense text, net text, txn_count bigint)
language sql stable security invoker set search_path = '' as $$
  with matched as (
    select t.type, t.amount
    from public.transactions t
    where t.workspace_id = p_workspace
      and t.occurred_on between p_from and p_to
      and (p_type is null or t.type = p_type)
      and (p_account is null
           or t.account_id = p_account or t.transfer_account_id = p_account)
      and (p_category is null or t.category_id = p_category)
      and (p_search is null or btrim(p_search) = ''
           or t.payee ilike '%' || btrim(p_search) || '%'
           or t.note  ilike '%' || btrim(p_search) || '%')
  )
  select
    coalesce(sum(amount) filter (where type = 'income'), 0)::text,
    coalesce(sum(amount) filter (where type = 'expense'), 0)::text,
    (coalesce(sum(amount) filter (where type = 'income'), 0)
     - coalesce(sum(amount) filter (where type = 'expense'), 0))::text,
    count(*)
  from matched;
$$;

-- Transfers are excluded by construction: only 'expense' rows are summed.
create or replace function public.spending_by_category(
  p_workspace uuid,
  p_from      date,
  p_to        date
) returns table (category_id uuid, category_name text, color text, total text)
language sql stable security invoker set search_path = '' as $$
  select c.id, c.name, c.color, sum(t.amount)::text
  from public.transactions t
  join public.categories c on c.id = t.category_id
  where t.workspace_id = p_workspace
    and t.type = 'expense'
    and t.occurred_on between p_from and p_to
  group by c.id, c.name, c.color
  order by sum(t.amount) desc;
$$;

create or replace function public.monthly_series(
  p_workspace uuid,
  p_months    int default 6,
  p_anchor    date default current_date
) returns table (month date, income text, expense text)
language sql stable security invoker set search_path = '' as $$
  with span as (
    select generate_series(
      date_trunc('month', p_anchor) - make_interval(months => least(greatest(p_months, 1), 24) - 1),
      date_trunc('month', p_anchor),
      interval '1 month'
    )::date as month
  )
  select
    s.month,
    coalesce(sum(t.amount) filter (where t.type = 'income'), 0)::text,
    coalesce(sum(t.amount) filter (where t.type = 'expense'), 0)::text
  from span s
  left join public.transactions t
    on t.workspace_id = p_workspace
   and date_trunc('month', t.occurred_on)::date = s.month
  group by s.month
  order by s.month;
$$;

create or replace function public.budget_progress(
  p_workspace uuid,
  p_month     date
) returns table (
  budget_id     uuid,
  category_id   uuid,
  category_name text,
  color         text,
  amount        text,
  spent         text,
  updated_at    timestamptz
)
language sql stable security invoker set search_path = '' as $$
  select
    b.id, c.id, c.name, c.color, b.amount::text,
    coalesce((
      select sum(t.amount)
      from public.transactions t
      where t.workspace_id = p_workspace
        and t.category_id = b.category_id
        and t.type = 'expense'
        and date_trunc('month', t.occurred_on)::date = date_trunc('month', p_month)::date
    ), 0)::text,
    b.updated_at
  from public.budgets b
  join public.categories c on c.id = b.category_id
  where b.workspace_id = p_workspace
    and b.month = date_trunc('month', p_month)::date
  order by c.name;
$$;

-- Copies every budget from one month into another in a single statement.
-- Existing targets are left untouched rather than overwritten.
create or replace function public.copy_budgets(
  p_workspace uuid,
  p_from      date,
  p_to        date
) returns int language plpgsql security invoker set search_path = '' as $$
declare
  v_copied int;
begin
  if not app.can_write(p_workspace) then
    raise exception 'You do not have permission to edit budgets'
      using errcode = '42501';
  end if;

  insert into public.budgets (workspace_id, category_id, month, amount, created_by)
  select b.workspace_id, b.category_id,
         date_trunc('month', p_to)::date, b.amount, auth.uid()
  from public.budgets b
  where b.workspace_id = p_workspace
    and b.month = date_trunc('month', p_from)::date
  on conflict (workspace_id, category_id, month) do nothing;

  get diagnostics v_copied = row_count;
  return v_copied;
end;
$$;

-- ---------------------------------------------------------------------------
-- Execute privileges. Default-public EXECUTE is revoked on everything, then
-- granted back only to signed-in users, one function at a time.
-- ---------------------------------------------------------------------------
revoke all on function
  public.bootstrap_me(), public.create_shared_workspace(text),
  public.create_invitation(uuid, text, app.member_role, int),
  public.accept_invitation(text), public.revoke_invitation(uuid),
  public.report_totals(uuid, date, date, app.transaction_type, uuid, uuid, text),
  public.spending_by_category(uuid, date, date),
  public.monthly_series(uuid, int, date),
  public.budget_progress(uuid, date),
  public.copy_budgets(uuid, date, date)
  from public, anon, authenticated;

grant execute on function
  public.bootstrap_me(), public.create_shared_workspace(text),
  public.create_invitation(uuid, text, app.member_role, int),
  public.accept_invitation(text), public.revoke_invitation(uuid),
  public.report_totals(uuid, date, date, app.transaction_type, uuid, uuid, text),
  public.spending_by_category(uuid, date, date),
  public.monthly_series(uuid, int, date),
  public.budget_progress(uuid, date),
  public.copy_budgets(uuid, date, date)
  to authenticated;

revoke all on function app.seed_default_categories(uuid, uuid),
                       app.ensure_personal_workspace(uuid, text)
  from public, anon, authenticated;
