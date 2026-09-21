-- A member is always a profile, so say so to Postgres: point the foreign key
-- at profiles instead of auth.users. That is what lets PostgREST embed
-- profiles from workspace_members (`profiles!inner(...)`) -- the API only
-- follows real foreign keys, and without one the members list failed with
-- "could not find a relationship between 'workspace_members' and 'profiles'".
--
-- Delete semantics are unchanged: profiles already cascades from auth.users.
-- If the ADD fails on an existing database, a membership exists without a
-- profile; find it with
--   select m.* from public.workspace_members m
--   left join public.profiles p on p.id = m.user_id where p.id is null;
alter table public.workspace_members
  drop constraint workspace_members_user_id_fkey,
  add constraint workspace_members_user_id_fkey
    foreign key (user_id) references public.profiles (id) on delete cascade;

-- accept_invitation() wrote the membership before the profile. The stricter
-- key refuses that order, so the profile now goes first. Otherwise identical
-- to the version in 20250101000200_rpc.sql.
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

  -- The profile must exist before any membership can reference it.
  insert into public.profiles (id, email)
  values (v_user, v_email)
  on conflict (id) do nothing;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_inv.workspace_id, v_user, v_inv.role)
  on conflict (workspace_id, user_id)
    do update set role = excluded.role, updated_at = now();

  update public.invitations
     set accepted_at = now(), accepted_by = v_user
   where id = v_inv.id;

  -- Being invited is itself approval, so the person also gets their own
  -- private workspace.
  perform app.ensure_personal_workspace(v_user, v_email);

  return jsonb_build_object('workspace_id', v_inv.workspace_id, 'role', v_inv.role);
end;
$$;

-- PostgREST caches relationships; make the new one visible without waiting.
notify pgrst, 'reload schema';
