-- Arus :: iPhone quick add
--
-- An iOS Shortcut reads a bank-transfer screenshot on the phone and posts the
-- amount to quick_add(). A Shortcut cannot keep a Supabase session alive, so
-- it carries a long-lived personal token instead. The token is bound to one
-- person and one account; it can book income or expenses into that account
-- and nothing else -- no reads, no edits, no other account.

create table public.quick_add_tokens (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  workspace_id uuid not null,
  account_id   uuid not null,
  -- Only the SHA-256 is stored; the raw token is returned once on creation.
  token_hash   text not null unique,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  -- One token per person per account: reissuing replaces the old one.
  unique (user_id, account_id),
  constraint quick_add_tokens_account_fk
    foreign key (account_id, workspace_id)
    references public.accounts (id, workspace_id) on delete cascade
);

alter table public.quick_add_tokens enable row level security;

-- People see and revoke their own tokens. token_hash is withheld; creation
-- goes through the RPC below.
grant select (id, workspace_id, account_id, created_at, last_used_at)
  on public.quick_add_tokens to authenticated;
grant delete on public.quick_add_tokens to authenticated;

create policy quick_add_tokens_select_own on public.quick_add_tokens
  for select to authenticated using (user_id = auth.uid());
create policy quick_add_tokens_delete_own on public.quick_add_tokens
  for delete to authenticated using (user_id = auth.uid());

create or replace function public.create_quick_add_token(p_account uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_workspace uuid;
  v_token     text;
begin
  select a.workspace_id into v_workspace
  from public.accounts a
  where a.id = p_account and a.archived_at is null;

  -- `is not true`, not `not`: can_write() is null for a non-member.
  if v_workspace is null or app.can_write(v_workspace) is not true then
    raise exception 'Choose an active account you can edit' using errcode = '42501';
  end if;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');

  insert into public.quick_add_tokens (user_id, workspace_id, account_id, token_hash)
  values (auth.uid(), v_workspace, p_account,
          encode(extensions.digest(v_token, 'sha256'), 'hex'))
  on conflict (user_id, account_id) do update
    set token_hash = excluded.token_hash, created_at = now(), last_used_at = null;

  return v_token;
end;
$$;

-- Called by the Shortcut with only the anon key, so it runs as `anon`. The
-- token is the whole credential. Membership is re-checked on every call:
-- someone removed from a workspace loses quick add with it.
create or replace function public.quick_add(
  p_token       text,
  p_amount      bigint,
  p_payee       text default null,
  p_category    text default null,
  p_type        text default 'expense',
  p_occurred_on date default null,
  p_note        text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tok      public.quick_add_tokens%rowtype;
  v_claims   text := current_setting('request.jwt.claims', true);
  v_kind     app.category_kind;
  v_category uuid;
  v_id       uuid;
  v_account  text;
begin
  select * into v_tok
  from public.quick_add_tokens
  where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');

  if v_tok.id is null then
    raise exception 'This quick-add token is not valid' using errcode = '42501';
  end if;

  -- Act as the token's owner until we return, so can_write() and the audit
  -- trigger (both read auth.uid()) see the real person, not anon.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_tok.user_id, 'role', 'authenticated')::text, true);

  if app.can_write(v_tok.workspace_id) is not true then
    raise exception 'You can no longer add transactions to this workspace'
      using errcode = '42501';
  end if;
  if coalesce(p_type, '') not in ('income', 'expense') then
    raise exception 'Type must be income or expense' using errcode = '22023';
  end if;
  v_kind := p_type::app.category_kind;

  -- The named category if it exists, otherwise the default catch-all, so a
  -- slightly-off name from the phone still books instead of failing.
  select c.id into v_category
  from public.categories c
  where c.workspace_id = v_tok.workspace_id and c.kind = v_kind and c.archived_at is null
    and lower(btrim(c.name)) in (
      lower(btrim(coalesce(p_category, ''))),
      case v_kind when 'income' then 'other income' else 'other' end)
  order by lower(btrim(c.name)) = lower(btrim(coalesce(p_category, ''))) desc
  limit 1;

  if v_category is null then
    raise exception 'No % category named "%" and no "%" fallback', p_type, p_category,
      case v_kind when 'income' then 'Other Income' else 'Other' end
      using errcode = '23514';
  end if;

  insert into public.transactions
    (workspace_id, type, amount, occurred_on, account_id, category_id,
     payee, note, client_request_id, created_by)
  values
    (v_tok.workspace_id, p_type::app.transaction_type, p_amount,
     coalesce(p_occurred_on, (now() at time zone 'Asia/Jakarta')::date),
     v_tok.account_id, v_category,
     left(nullif(btrim(p_payee), ''), 120), left(nullif(btrim(p_note), ''), 500),
     gen_random_uuid(), v_tok.user_id)
  returning id into v_id;

  update public.quick_add_tokens set last_used_at = now() where id = v_tok.id;
  select a.name into v_account from public.accounts a where a.id = v_tok.account_id;

  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);

  return jsonb_build_object(
    'id', v_id,
    'message', format('%s Rp %s · %s',
      case v_kind when 'income' then 'Received' else 'Spent' end,
      replace(to_char(p_amount, 'FM999,999,999,999,999,999'), ',', '.'),
      v_account));
end;
$$;

revoke all on function public.create_quick_add_token(uuid),
  public.quick_add(text, bigint, text, text, text, date, text)
  from public, anon, authenticated;
grant execute on function public.create_quick_add_token(uuid) to authenticated;
grant execute on function public.quick_add(text, bigint, text, text, text, date, text)
  to anon, authenticated;
