-- Arus :: open sign-up
--
-- Anyone who signs in with a verified email is now approved: bootstrap_me()
-- gives them a personal workspace and create_shared_workspace() lets them open
-- shared ones. Both already route through app.is_approved(), so redefining it
-- here is the whole change. Approval never meant data access on its own -- RLS
-- still limits everyone to the workspaces they are members of.
--
-- The old conditions stay as alternatives so nobody approved before loses
-- access: approved_emails now only matters for an address without a verified
-- claim, and existing membership still counts.
create or replace function app.is_approved()
returns boolean language sql stable security definer set search_path = '' as $$
  select app.email_verified()
      or exists (select 1 from public.approved_emails a where a.email = app.current_email())
      or exists (select 1 from public.workspace_members m where m.user_id = auth.uid());
$$;

comment on table public.approved_emails is
  'Operator-managed override. Approves an address that has no verified-email claim.';
