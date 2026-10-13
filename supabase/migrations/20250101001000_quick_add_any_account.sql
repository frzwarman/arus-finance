-- Arus :: quick add for any account
--
-- A quick-add token used to be bound to one account, so someone paying from
-- BCA, Jago and GoPay needed a menu in the Shortcut to pick the right token.
-- An any-account token (account_id null) lets Arus work the account out.
--
-- How: every banking app's receipt screen has fixed wording ("QRIS Payment
-- Successful", "Payment to", "Acquirer", "Done"). The OCR text minus anything
-- that changes per payment (digits, names, the value after a label) is a
-- fingerprint of the app and screen. The first time a fingerprint is seen,
-- quick_add asks (p_ask) which account paid and remembers the answer; after
-- that, receipts with a matching fingerprint book there without asking. Bank
-- names in the text never pick the account (a BCA QRIS receipt names GOPAY as
-- its acquirer); they order the question, and stop a merely similar screen
-- that names another of the person's accounts passing for a learned one.
--
-- Trade-off, accepted by the owner: an any-account token can add to every
-- active account in its workspace. Beyond the account and category names
-- p_ask lists, it still cannot read or change anything.
-- Single-account tokens behave exactly as before.

-- ---------------------------------------------------------------------------
-- Tokens: the account is optional; one any-account token per person per
-- workspace. Without an account the composite key no longer pins the
-- workspace, so it gets a key of its own.
-- ---------------------------------------------------------------------------
alter table public.quick_add_tokens alter column account_id drop not null;
alter table public.quick_add_tokens
  add constraint quick_add_tokens_workspace_fk
    foreign key (workspace_id) references public.workspaces (id) on delete cascade;
create unique index quick_add_tokens_one_any_per_workspace
  on public.quick_add_tokens (user_id, workspace_id) where account_id is null;

-- ---------------------------------------------------------------------------
-- What Arus has learned: receipt layout -> account, per person per workspace
-- (two people in a household can pay from different accounts with the same
-- bank app). Written only by quick_add; people can see and clear their own.
-- ---------------------------------------------------------------------------
create table public.quick_add_layouts (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  account_id   uuid not null,
  fingerprint  text[] not null check (cardinality(fingerprint) between 4 and 60),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  constraint quick_add_layouts_account_fk
    foreign key (account_id, workspace_id)
    references public.accounts (id, workspace_id) on delete cascade
);
create index quick_add_layouts_owner on public.quick_add_layouts (user_id, workspace_id);

alter table public.quick_add_layouts enable row level security;
-- The fingerprint itself is withheld: it is receipt text.
grant select (id, workspace_id, account_id, created_at, last_used_at)
  on public.quick_add_layouts to authenticated;
grant delete on public.quick_add_layouts to authenticated;
create policy quick_add_layouts_select_own on public.quick_add_layouts
  for select to authenticated using (user_id = auth.uid());
create policy quick_add_layouts_delete_own on public.quick_add_layouts
  for delete to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- The parts of a receipt that do not change between payments, lowercased,
-- distinct and sorted. Pure function of the text.
-- ---------------------------------------------------------------------------
create or replace function app.receipt_fingerprint(p_text text, p_payee text default null)
returns text[] language plpgsql immutable set search_path = '' as $$
declare
  v_lines text[];
  v_line  text;
  v_out   text[] := '{}';
  v_value boolean := false;
begin
  v_lines := array(
    select lower(regexp_replace(btrim(l), '\s+', ' ', 'g'))
    from regexp_split_to_table(coalesce(p_text, ''), '\r?\n') l
    where btrim(l) <> '');

  for i in 1 .. coalesce(array_length(v_lines, 1), 0) loop
    v_line := v_lines[i];
    -- The line after a label is that label's value: a name, a bank, a note.
    if v_value then
      v_value := false;
      continue;
    end if;
    if v_line ~ '^[^:0-9]{2,30}:\s*\S' then
      -- "Label: value" on one line keeps only the label.
      v_line := btrim(split_part(v_line, ':', 1));
    elsif v_line ~ ('^(nama penerima|penerima|nama tujuan|tujuan|kepada|ke|to|from|dari|recipient|'
        || 'receiver|beneficiary( name)?|nama merchant|merchant|(payment|transfer|pembayaran) (to|ke)|'
        || 'acquirer|sumber dana|bank tujuan|rekening tujuan|catatan|berita|note|notes|keterangan|'
        || 'description)$') then
      v_value := true;
    end if;
    -- Digits change per payment: amounts, dates, times, references, the clock.
    continue when v_line ~ '[0-9]';
    -- Commas mark addresses and wrapped merchant names, never fixed wording.
    continue when v_line ~ ',';
    continue when char_length(v_line) < 2 or char_length(v_line) > 40;
    continue when v_line = lower(btrim(coalesce(p_payee, '')));
    v_out := v_out || v_line;
  end loop;

  -- A screen's fixed wording is a handful of lines; capping keeps a long
  -- details page inside the table's bounds instead of failing the booking.
  return array(select distinct x from unnest(v_out[1:60]) x order by x);
end;
$$;

-- Shared lines over all lines (Jaccard): 1 is the same layout, 0 unrelated.
create or replace function app.overlap(a text[], b text[])
returns numeric language sql immutable set search_path = '' as $$
  select coalesce(
    (select count(*) from (select unnest(a) intersect select unnest(b)) i)::numeric
      / nullif((select count(*) from (select unnest(a) union select unnest(b)) u), 0),
    0);
$$;

-- The learned layout this receipt matches, if any. Wrong-account bookings are
-- silent, so the bar is high: 90% of the fixed wording is the same screen; 75%
-- is enough only if the receipt names this account or none of the person's
-- others (two banks' success screens can read alike apart from the name).
-- Asking again costs a tap; guessing wrong costs a wrong balance.
create or replace function app.recognised_layout(p_workspace uuid, p_user uuid, p_print text[])
returns table (layout_id uuid, account_id uuid)
language sql stable set search_path = '' as $$
  select l.id, l.account_id
  from public.quick_add_layouts l
  join public.accounts a on a.id = l.account_id and a.archived_at is null
  cross join lateral (select app.overlap(l.fingerprint, p_print) as score) m
  where l.workspace_id = p_workspace and l.user_id = p_user
    and cardinality(p_print) >= 4
    and (m.score >= 0.9 or m.score >= 0.75 and (
      exists (select 1 from unnest(p_print) line where position(lower(btrim(a.name)) in line) > 0)
      or not exists (
        select 1 from public.accounts o, unnest(p_print) line
        where o.workspace_id = p_workspace and o.archived_at is null and o.id <> a.id
          and position(lower(btrim(o.name)) in line) > 0)))
  order by m.score desc, l.last_used_at desc nulls last
  limit 1;
$$;

revoke all on function app.receipt_fingerprint(text, text), app.overlap(text[], text[]),
  app.recognised_layout(uuid, uuid, text[])
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Tokens: one per account as before, or one for the whole workspace.
-- ---------------------------------------------------------------------------
drop function public.create_quick_add_token(uuid);

create or replace function public.create_quick_add_token(
  p_account   uuid default null,
  p_workspace uuid default null
) returns text language plpgsql security definer set search_path = '' as $$
declare
  v_workspace uuid;
  v_token     text;
begin
  if p_account is not null then
    select a.workspace_id into v_workspace
    from public.accounts a
    where a.id = p_account and a.archived_at is null;
    -- `is not true`, not `not`: can_write() is null for a non-member.
    if v_workspace is null or app.can_write(v_workspace) is not true then
      raise exception 'Choose an active account you can edit' using errcode = '42501';
    end if;
  else
    v_workspace := p_workspace;
    if v_workspace is null or app.can_write(v_workspace) is not true then
      raise exception 'Choose a workspace you can edit' using errcode = '42501';
    end if;
  end if;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');

  if p_account is not null then
    insert into public.quick_add_tokens (user_id, workspace_id, account_id, token_hash)
    values (auth.uid(), v_workspace, p_account, encode(extensions.digest(v_token, 'sha256'), 'hex'))
    on conflict (user_id, account_id) do update
      set token_hash = excluded.token_hash, created_at = now(), last_used_at = null;
  else
    -- Reissuing replaces the old one, so a lost phone is one tap from harmless.
    insert into public.quick_add_tokens (user_id, workspace_id, account_id, token_hash)
    values (auth.uid(), v_workspace, null, encode(extensions.digest(v_token, 'sha256'), 'hex'))
    on conflict (user_id, workspace_id) where account_id is null do update
      set token_hash = excluded.token_hash, created_at = now(), last_used_at = null;
  end if;

  return v_token;
end;
$$;

revoke all on function public.create_quick_add_token(uuid, uuid) from public, anon, authenticated;
grant execute on function public.create_quick_add_token(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- quick_add, replaced to take p_account. Changes from 000900:
--   * an any-account token finds its account from p_account, else from the
--     learned layouts, else asks (p_ask) with the account list, the receipt's
--     own bank first; choosing an account teaches the layout;
--   * a screenshot already saved is recognised before anything else, so it
--     never asks and never errors on a since-changed category;
--   * the payee's learned category is looked up across the workspace for
--     any-account tokens (the account is not known yet when asking);
--   * one reply can ask for both the account and the category;
--   * empty text fields count as left out: a Shortcut sends a variable that
--     was never set (say, no category was asked) as "".
-- ---------------------------------------------------------------------------
drop function public.quick_add(text, text, bigint, text, text, text, date, text, text, boolean);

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
  p_ask         boolean default false,
  p_account     text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tok      public.quick_add_tokens%rowtype;
  v_claims   text := current_setting('request.jwt.claims', true);
  v_parsed   record;
  v_amount   bigint := p_amount;
  v_payee    text := nullif(btrim(p_payee), '');
  v_date     date := p_occurred_on;
  v_type     text := nullif(btrim(p_type), '');
  v_account  uuid;
  v_print    text[];
  v_layout   uuid;
  v_to       uuid;
  v_category uuid;
  v_fallback text;
  v_request  uuid;
  v_last     record;
  v_id       uuid;
  v_dup      boolean := false;
  v_reply    jsonb := '{}'::jsonb;
  v_message  text;
begin
  p_category   := nullif(btrim(p_category), '');
  p_account    := nullif(btrim(p_account), '');
  p_to_account := nullif(btrim(p_to_account), '');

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

  -- The same screenshot text always maps to the same request id, so a double
  -- back-tap finds the first booking instead of booking twice. Single-account
  -- tokens keep their old key, so earlier screenshots still match.
  v_request := case when p_text is not null
    then md5(coalesce(v_tok.account_id::text, 'any:' || v_tok.workspace_id::text) || p_text)::uuid
    else gen_random_uuid() end;
  if p_text is not null then
    select t.id into v_id from public.transactions t
    where t.workspace_id = v_tok.workspace_id and t.client_request_id = v_request;
    v_dup := v_id is not null;
  end if;

  if not v_dup then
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

    -- Which account the money leaves (or lands in).
    if v_tok.account_id is not null then
      if p_account is not null then
        raise exception 'This token only adds to one account; send it without p_account'
          using errcode = '22023';
      end if;
      v_account := v_tok.account_id;
    elsif p_account is not null then
      select a.id into v_account
      from public.accounts a
      where a.workspace_id = v_tok.workspace_id and a.archived_at is null
        and lower(btrim(a.name)) = lower(p_account);
      if v_account is null then
        raise exception 'No active account named "%"', p_account using errcode = '23514';
      end if;
    end if;
    if v_tok.account_id is null and p_text is not null then
      v_print := app.receipt_fingerprint(p_text, v_payee);
      if v_account is null then
        select r.layout_id, r.account_id into v_layout, v_account
        from app.recognised_layout(v_tok.workspace_id, v_tok.user_id, v_print) r;
      end if;
    end if;

    if p_to_account is not null then
      select a.id into v_to
      from public.accounts a
      where a.workspace_id = v_tok.workspace_id and a.archived_at is null
        and a.id is distinct from v_account
        and lower(btrim(a.name)) = lower(p_to_account);
      if v_to is null then
        raise exception 'No other active account named "%"', p_to_account using errcode = '23514';
      end if;
      v_type := 'transfer';
    elsif v_type = 'transfer' then
      raise exception 'Name the destination account in p_to_account' using errcode = '22023';
    end if;

    -- A category named without a type carries its own kind. Expense wins if
    -- both kinds share the name.
    if v_type is null and p_category is not null then
      select c.kind::text into v_type
      from public.categories c
      where c.workspace_id = v_tok.workspace_id and c.archived_at is null
        and lower(btrim(c.name)) = lower(btrim(p_category))
      order by c.kind = 'expense' desc
      limit 1;
    end if;

    -- Nothing explicit: repeat what this payee got last time, as long as its
    -- category / destination is still active. A single-account token looks
    -- at its own account; an any-account token at the whole workspace.
    if p_category is null and v_to is null and v_payee is not null then
      select t.type::text as type, t.category_id, t.transfer_account_id into v_last
      from public.transactions t
      left join public.categories c on c.id = t.category_id
      left join public.accounts d on d.id = t.transfer_account_id
      where t.workspace_id = v_tok.workspace_id
        and (v_tok.account_id is null or t.account_id = v_tok.account_id)
        and lower(t.payee) = lower(v_payee)
        and (v_type is null or t.type::text = v_type)
        and c.archived_at is null and d.archived_at is null
        and (t.transfer_account_id is null or t.transfer_account_id is distinct from v_account)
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

    -- Asking: one reply can carry both lists. The account list starts with
    -- the accounts the receipt names, earliest first (its own bank is usually
    -- at the top); the category list is the catch-all rule from 000900.
    if p_ask then
      if v_account is null then
        v_reply := v_reply || jsonb_build_object('accounts', (
          select jsonb_agg(a.name order by
            nullif(position(lower(a.name) in lower(coalesce(p_text, ''))), 0) nulls last,
            lower(a.name))
          from public.accounts a
          where a.workspace_id = v_tok.workspace_id and a.archived_at is null
            and a.id is distinct from v_to));
        if v_reply -> 'accounts' = 'null'::jsonb then
          raise exception 'Add an account in Arus first; there is nowhere to book this yet'
            using errcode = '23514';
        end if;
      end if;
      if v_type <> 'transfer'
         and (select lower(btrim(c.name)) from public.categories c where c.id = v_category) = v_fallback
         and lower(btrim(coalesce(p_category, ''))) <> v_fallback then
        v_reply := v_reply || jsonb_build_object('categories', (
          select jsonb_agg(c.name order by lower(c.name))
          from public.categories c
          where c.workspace_id = v_tok.workspace_id and c.kind = v_type::app.category_kind
            and c.archived_at is null));
      end if;
      if v_reply <> '{}'::jsonb then
        perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
        return v_reply || jsonb_build_object('message', format(
          case
            when not v_reply ? 'accounts' then 'What was Rp %2$s%3$s for?'
            when not v_reply ? 'categories' then 'Which account %1$s Rp %2$s%3$s?'
            else 'Which account %1$s Rp %2$s%3$s, and what was it for?'
          end,
          case v_type when 'income' then 'got' else 'paid' end,
          replace(to_char(v_amount, 'FM999,999,999,999,999,999'), ',', '.'),
          case v_type when 'income' then ' from ' else ' to ' end || v_payee));
      end if;
    end if;

    if v_account is null then
      raise exception 'Arus does not know which account this receipt is from yet. Send p_account, or p_ask to be asked.'
        using errcode = '22023';
    end if;

    insert into public.transactions
      (workspace_id, type, amount, occurred_on, account_id, transfer_account_id,
       category_id, payee, note, client_request_id, created_by)
    values
      (v_tok.workspace_id, v_type::app.transaction_type, v_amount, v_date,
       v_account, v_to, v_category, v_payee, left(nullif(btrim(p_note), ''), 500),
       v_request, v_tok.user_id)
    on conflict (workspace_id, client_request_id) do nothing
    returning id into v_id;

    if v_id is null then
      v_dup := true;
      select t.id into v_id from public.transactions t
      where t.workspace_id = v_tok.workspace_id and t.client_request_id = v_request;
    end if;

    -- Learning: an account chosen for this receipt teaches its layout. Only a
    -- near-identical layout is overwritten (that is a correction); anything
    -- merely similar is another bank's screen and gets a layout of its own.
    -- A layout that matched just gets its last-used time.
    if v_tok.account_id is null and p_account is not null
       and cardinality(coalesce(v_print, '{}')) >= 4 then
      select l.id into v_layout
      from public.quick_add_layouts l
      where l.workspace_id = v_tok.workspace_id and l.user_id = v_tok.user_id
        and app.overlap(l.fingerprint, v_print) >= 0.9
      order by app.overlap(l.fingerprint, v_print) desc
      limit 1;
      if v_layout is null then
        insert into public.quick_add_layouts (workspace_id, user_id, account_id, fingerprint, last_used_at)
        values (v_tok.workspace_id, v_tok.user_id, v_account, v_print, now());
      else
        update public.quick_add_layouts
           set account_id = v_account, fingerprint = v_print, last_used_at = now()
         where id = v_layout;
      end if;
    elsif v_layout is not null then
      update public.quick_add_layouts set last_used_at = now() where id = v_layout;
    end if;
  end if;

  update public.quick_add_tokens set last_used_at = now() where id = v_tok.id;

  select concat_ws(' · ',
      case when v_dup then 'Already saved' end,
      case t.type when 'income' then 'Received' when 'expense' then 'Spent' else 'Moved' end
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
  public.quick_add(text, text, bigint, text, text, text, date, text, text, boolean, text)
  from public, anon, authenticated;
grant execute on function
  public.quick_add(text, text, bigint, text, text, text, date, text, text, boolean, text)
  to anon, authenticated;
