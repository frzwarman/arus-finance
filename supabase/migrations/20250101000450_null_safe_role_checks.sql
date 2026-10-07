-- role_in() is null for a non-member, so `role_in(..) in (...)` was null too,
-- and `if not app.is_owner(..)` in create_invitation / revoke_invitation /
-- copy_budgets never fired for an outsider: anyone signed in could invite
-- themselves as owner of a workspace whose id they knew. RLS treats null as
-- false, so policies were unaffected; only the plpgsql guards were open.
-- Fixed here, once, so every caller is covered.

create or replace function app.can_write(p_workspace uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(app.role_in(p_workspace) in ('owner', 'editor'), false);
$$;

create or replace function app.is_owner(p_workspace uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(app.role_in(p_workspace) = 'owner', false);
$$;
