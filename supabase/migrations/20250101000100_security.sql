-- Arus :: authorization
--
-- Every rule that matters is enforced here, in the database. The React app is
-- a convenience layer: a hand-written fetch() carrying a stolen anon key gets
-- exactly the same answers as the UI does.

-- ---------------------------------------------------------------------------
-- Helpers. SECURITY DEFINER so that policies on workspace_members can ask
-- "what is my role here?" without recursing into their own policy. They only
-- ever reveal facts about the *calling* user, so this is not a privilege leak.
-- search_path is pinned empty to defeat search-path hijacking.
-- ---------------------------------------------------------------------------
create or replace function app.current_email()
returns text language sql stable security definer set search_path = '' as $$
  select lower(nullif(auth.jwt() ->> 'email', ''));
$$;

create or replace function app.email_verified()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    (auth.jwt() -> 'user_metadata' ->> 'email_verified')::boolean,
    (auth.jwt() ->> 'email_verified')::boolean,
    false
  );
$$;

create or replace function app.role_in(p_workspace uuid)
returns app.member_role language sql stable security definer set search_path = '' as $$
  select m.role
  from public.workspace_members m
  where m.workspace_id = p_workspace and m.user_id = auth.uid();
$$;

create or replace function app.is_member(p_workspace uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.role_in(p_workspace) is not null;
$$;

create or replace function app.can_write(p_workspace uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.role_in(p_workspace) in ('owner', 'editor');
$$;

create or replace function app.is_owner(p_workspace uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.role_in(p_workspace) = 'owner';
$$;

create or replace function app.shares_workspace_with(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.workspace_members them
    join public.workspace_members me on me.workspace_id = them.workspace_id
    where them.user_id = p_user and me.user_id = auth.uid()
  );
$$;

-- "Approved" means: allowlisted by an operator, or already a member of some
-- workspace (which can only have happened via an invitation).
create or replace function app.is_approved()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.approved_emails a where a.email = app.current_email())
      or exists (select 1 from public.workspace_members m where m.user_id = auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- Baseline grants: nothing is reachable until it is granted back explicitly.
-- ---------------------------------------------------------------------------
revoke all on schema app from public, anon, authenticated;
grant usage on schema app to authenticated;
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema app from public, anon, authenticated;

grant execute on function app.current_email(), app.email_verified(),
  app.role_in(uuid), app.is_member(uuid), app.can_write(uuid),
  app.is_owner(uuid), app.shares_workspace_with(uuid), app.is_approved()
  to authenticated;

alter table public.approved_emails   enable row level security;
alter table public.profiles          enable row level security;
alter table public.workspaces        enable row level security;
alter table public.workspace_members enable row level security;
alter table public.invitations       enable row level security;
alter table public.accounts          enable row level security;
alter table public.categories        enable row level security;
alter table public.transactions      enable row level security;
alter table public.budgets           enable row level security;
alter table public.audit_events      enable row level security;

-- approved_emails deliberately has RLS on and ZERO policies: unreachable
-- through the API by any role. Operators edit it via psql / the SQL editor.

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
grant select on public.profiles to authenticated;
grant update (display_name, avatar_url, theme) on public.profiles to authenticated;

create policy profiles_select_self_or_comember on public.profiles
  for select to authenticated
  using (id = auth.uid() or app.shares_workspace_with(id));

create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- ---------------------------------------------------------------------------
-- workspaces. No INSERT policy: workspaces are only born inside the
-- SECURITY DEFINER RPCs, which check approval first.
-- ---------------------------------------------------------------------------
grant select on public.workspaces to authenticated;
grant update (name) on public.workspaces to authenticated;

create policy workspaces_select_member on public.workspaces
  for select to authenticated using (app.is_member(id));

create policy workspaces_update_owner on public.workspaces
  for update to authenticated
  using (app.is_owner(id)) with check (app.is_owner(id));

-- ---------------------------------------------------------------------------
-- workspace_members
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on public.workspace_members to authenticated;

create policy members_select_comember on public.workspace_members
  for select to authenticated using (app.is_member(workspace_id));

create policy members_insert_owner on public.workspace_members
  for insert to authenticated with check (app.is_owner(workspace_id));

create policy members_update_owner on public.workspace_members
  for update to authenticated
  using (app.is_owner(workspace_id)) with check (app.is_owner(workspace_id));

-- An owner may remove anyone; anyone may leave on their own. The last-owner
-- guard is a trigger, since RLS cannot see the rest of the table.
create policy members_delete_owner_or_self on public.workspace_members
  for delete to authenticated
  using (app.is_owner(workspace_id) or user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- invitations. Writes go through RPCs only. token_hash is withheld at the
-- column level so it never reaches any client.
-- ---------------------------------------------------------------------------
grant select (id, workspace_id, email, role, expires_at, accepted_at,
              accepted_by, revoked_at, created_by, created_at)
  on public.invitations to authenticated;

create policy invitations_select_owner on public.invitations
  for select to authenticated using (app.is_owner(workspace_id));

-- ---------------------------------------------------------------------------
-- Financial records. Same shape for all four: members read, owners/editors
-- write, viewers are read-only. Immutability of ownership columns is enforced
-- by trigger (see the RPC migration).
-- ---------------------------------------------------------------------------
grant select, insert, update, delete
  on public.accounts, public.categories, public.transactions, public.budgets
  to authenticated;

create policy accounts_select on public.accounts
  for select to authenticated using (app.is_member(workspace_id));
create policy accounts_insert on public.accounts
  for insert to authenticated
  with check (app.can_write(workspace_id) and created_by = auth.uid());
create policy accounts_update on public.accounts
  for update to authenticated
  using (app.can_write(workspace_id)) with check (app.can_write(workspace_id));
create policy accounts_delete on public.accounts
  for delete to authenticated using (app.can_write(workspace_id));

create policy categories_select on public.categories
  for select to authenticated using (app.is_member(workspace_id));
create policy categories_insert on public.categories
  for insert to authenticated
  with check (app.can_write(workspace_id) and created_by = auth.uid());
create policy categories_update on public.categories
  for update to authenticated
  using (app.can_write(workspace_id)) with check (app.can_write(workspace_id));
create policy categories_delete on public.categories
  for delete to authenticated using (app.can_write(workspace_id));

create policy transactions_select on public.transactions
  for select to authenticated using (app.is_member(workspace_id));
create policy transactions_insert on public.transactions
  for insert to authenticated
  with check (app.can_write(workspace_id) and created_by = auth.uid());
create policy transactions_update on public.transactions
  for update to authenticated
  using (app.can_write(workspace_id)) with check (app.can_write(workspace_id));
create policy transactions_delete on public.transactions
  for delete to authenticated using (app.can_write(workspace_id));

create policy budgets_select on public.budgets
  for select to authenticated using (app.is_member(workspace_id));
create policy budgets_insert on public.budgets
  for insert to authenticated
  with check (app.can_write(workspace_id) and created_by = auth.uid());
create policy budgets_update on public.budgets
  for update to authenticated
  using (app.can_write(workspace_id)) with check (app.can_write(workspace_id));
create policy budgets_delete on public.budgets
  for delete to authenticated using (app.can_write(workspace_id));

-- ---------------------------------------------------------------------------
-- audit_events: readable by members, written only by the SECURITY DEFINER
-- trigger. No insert/update/delete policy exists, so the log cannot be forged
-- or rewritten from a client.
-- ---------------------------------------------------------------------------
grant select on public.audit_events to authenticated;
create policy audit_select_member on public.audit_events
  for select to authenticated using (app.is_member(workspace_id));

-- The balances view inherits RLS from accounts/transactions (security_invoker).
grant select on public.account_balances to authenticated;
