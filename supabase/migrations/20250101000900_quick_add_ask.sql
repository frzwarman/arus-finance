-- Arus :: quick add asks instead of guessing
--
-- A receipt from a payee Arus has not learned used to land in Other, and only
-- re-filing it in the app taught the payee. With p_ask the Shortcut gets to
-- ask first: when the booking would land in the catch-all (Other / Other
-- Income) and the caller did not choose it, nothing is booked and the reply
-- carries the category names for an iOS "Choose from List". The Shortcut then
-- re-sends the same text with p_category, which books it and teaches the payee.
--
-- A learned catch-all does not count as known, so every payee already sitting
-- in Other gets asked about once; picking Other means "ask me again".
-- A category named without a type now carries its own kind ("Salary" books
-- income), because the round trip sends back only the name.
--
-- The token gains one read: the workspace's category names, and only on a
-- call that passed every check a booking needs. Without p_ask nothing else
-- changes; the rest is as in 000600.

drop function public.quick_add(text, text, bigint, text, text, text, date, text, text);

create or replace function public.quick_add(
  p_token       text,
  p_text        text default null,
  p_amount      bigint default null,
  p_payee       text default null,
  p_category    text default null,
  p_type        text default null,
  p_occurred_on date default null,
  p_note        text default null,
  p_to_account  text default null,
  p_ask         boolean default false
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tok      public.quick_add_tokens%rowtype;
  v_claims   text := current_setting('request.jwt.claims', true);
  v_parsed   record;
  v_amount   bigint := p_amount;
  v_payee    text := nullif(btrim(p_payee), '');
  v_date     date := p_occurred_on;
  v_type     text := nullif(btrim(p_type), '');
  v_to       uuid;
  v_category uuid;
  v_fallback text;
  v_request  uuid;
  v_last     record;
  v_id       uuid;
  v_dup      boolean := false;
  v_message  text;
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

  if not app.can_write(v_tok.workspace_id) then
    raise exception 'You can no longer add transactions to this workspace'
      using errcode = '42501';
  end if;

  if p_text is not null then
    v_parsed := app.parse_receipt(p_text);
    v_amount := coalesce(v_amount, v_parsed.amount);
    v_payee  := coalesce(v_payee, v_parsed.payee);
    v_date   := coalesce(v_date, v_parsed.occurred_on);
  end if;
  if v_amount is null then
    raise exception 'Could not find an amount on this screenshot' using errcode = '22023';
  end if;
  v_payee := left(v_payee, 120);
  v_date  := coalesce(v_date, (now() at time zone 'Asia/Jakarta')::date);

  if v_type is not null and v_type not in ('income', 'expense', 'transfer') then
    raise exception 'Type must be income, expense or transfer' using errcode = '22023';
  end if;

  if nullif(btrim(p_to_account), '') is not null then
    select a.id into v_to
    from public.accounts a
    where a.workspace_id = v_tok.workspace_id and a.archived_at is null
      and a.id <> v_tok.account_id
      and lower(btrim(a.name)) = lower(btrim(p_to_account));
    if v_to is null then
      raise exception 'No other active account named "%"', p_to_account using errcode = '23514';
    end if;
    v_type := 'transfer';
  elsif v_type = 'transfer' then
    raise exception 'Name the destination account in p_to_account' using errcode = '22023';
  end if;

  -- A category named without a type carries its own kind. Expense wins if
  -- both kinds share the name.
  if v_type is null and nullif(btrim(p_category), '') is not null then
    select c.kind::text into v_type
    from public.categories c
    where c.workspace_id = v_tok.workspace_id and c.archived_at is null
      and lower(btrim(c.name)) = lower(btrim(p_category))
    order by c.kind = 'expense' desc
    limit 1;
  end if;

  -- Nothing explicit: repeat what this payee got last time from this account,
  -- as long as its category / destination is still active.
  if p_category is null and v_to is null and v_payee is not null then
    select t.type::text as type, t.category_id, t.transfer_account_id into v_last
    from public.transactions t
    left join public.categories c on c.id = t.category_id
    left join public.accounts d on d.id = t.transfer_account_id
    where t.workspace_id = v_tok.workspace_id and t.account_id = v_tok.account_id
      and lower(t.payee) = lower(v_payee)
      and (v_type is null or t.type::text = v_type)
      and c.archived_at is null and d.archived_at is null
    order by t.occurred_on desc, t.created_at desc
    limit 1;
    if v_last.type is not null then
      v_type     := v_last.type;
      v_category := v_last.category_id;
      v_to       := v_last.transfer_account_id;
    end if;
  end if;
  v_type := coalesce(v_type, 'expense');
  v_fallback := case v_type when 'income' then 'other income' else 'other' end;

  -- The named category if it exists, otherwise the default catch-all, so a
  -- slightly-off name still books instead of failing.
  if v_type <> 'transfer' and v_category is null then
    select c.id into v_category
    from public.categories c
    where c.workspace_id = v_tok.workspace_id and c.kind = v_type::app.category_kind
      and c.archived_at is null
      and lower(btrim(c.name)) in (lower(btrim(coalesce(p_category, ''))), v_fallback)
    order by lower(btrim(c.name)) = lower(btrim(coalesce(p_category, ''))) desc
    limit 1;
    if v_category is null then
      raise exception 'No % category named "%" and no "%" fallback', v_type, p_category,
        case v_type when 'income' then 'Other Income' else 'Other' end
        using errcode = '23514';
    end if;
  end if;

  -- The same screenshot text always maps to the same request id, so a double
  -- back-tap collides on the existing unique key instead of booking twice.
  v_request := case when p_text is not null
    then md5(v_tok.account_id::text || p_text)::uuid
    else gen_random_uuid() end;

  -- Bound for the catch-all without having chosen it: ask instead. A receipt
  -- that is already saved falls through and reports "Already saved".
  if p_ask
     and (select lower(btrim(c.name)) from public.categories c where c.id = v_category) = v_fallback
     and lower(btrim(coalesce(p_category, ''))) <> v_fallback
     and not exists (
       select 1 from public.transactions t
       where t.workspace_id = v_tok.workspace_id and t.client_request_id = v_request) then
    perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
    return jsonb_build_object(
      'message', format('What was Rp %s%s for?',
        replace(to_char(v_amount, 'FM999,999,999,999,999,999'), ',', '.'),
        case v_type when 'income' then ' from ' else ' to ' end || v_payee),
      'categories', (
        select jsonb_agg(c.name order by lower(c.name))
        from public.categories c
        where c.workspace_id = v_tok.workspace_id and c.kind = v_type::app.category_kind
          and c.archived_at is null));
  end if;

  insert into public.transactions
    (workspace_id, type, amount, occurred_on, account_id, transfer_account_id,
     category_id, payee, note, client_request_id, created_by)
  values
    (v_tok.workspace_id, v_type::app.transaction_type, v_amount, v_date,
     v_tok.account_id, v_to, v_category, v_payee, left(nullif(btrim(p_note), ''), 500),
     v_request, v_tok.user_id)
  on conflict (workspace_id, client_request_id) do nothing
  returning id into v_id;

  if v_id is null then
    v_dup := true;
    select t.id into v_id from public.transactions t
    where t.workspace_id = v_tok.workspace_id and t.client_request_id = v_request;
  end if;

  update public.quick_add_tokens set last_used_at = now() where id = v_tok.id;

  select concat_ws(' · ',
      case when v_dup then 'Already saved' end,
      case v_type when 'income' then 'Received' when 'expense' then 'Spent' else 'Moved' end
        || ' Rp ' || replace(to_char(t.amount, 'FM999,999,999,999,999,999'), ',', '.'),
      t.payee,
      c.name,
      a.name || coalesce(' → ' || d.name, ''))
    into v_message
  from public.transactions t
  join public.accounts a on a.id = t.account_id
  left join public.accounts d on d.id = t.transfer_account_id
  left join public.categories c on c.id = t.category_id
  where t.id = v_id;

  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);

  return jsonb_build_object('id', v_id, 'duplicate', v_dup, 'message', v_message);
end;
$$;

revoke all on function
  public.quick_add(text, text, bigint, text, text, text, date, text, text, boolean)
  from public, anon, authenticated;
grant execute on function
  public.quick_add(text, text, bigint, text, text, text, date, text, text, boolean)
  to anon, authenticated;
