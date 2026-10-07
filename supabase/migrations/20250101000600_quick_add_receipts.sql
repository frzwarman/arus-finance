-- Arus :: quick add v2
--
-- Phones without Apple Intelligence (iPhone 14 Pro and older) can OCR a
-- screenshot but cannot turn the text into fields. So the Shortcut now sends
-- the raw OCR text and the receipt is read here, where it is tested:
--
--   * amount, payee and date are parsed from the text (explicit params win);
--   * the same receipt sent twice is booked once (dedupe on the text);
--   * transfers: p_to_account names the destination, or it is learned;
--   * with no category given, the last transaction with the same payee from
--     this account is repeated (type, category or transfer destination), so
--     re-filing a quick-added row once in the app teaches it for next time.

-- ---------------------------------------------------------------------------
-- Receipt parsing. Pure function of the text; no table access.
-- ---------------------------------------------------------------------------
create or replace function app.parse_receipt(
  p_text text,
  out amount bigint,
  out payee text,
  out occurred_on date
) language plpgsql immutable set search_path = '' as $$
declare
  v_m     text[];
  v_num   text;
  v_lines text[];
  v_val   text;
begin
  -- Amount: the largest Rp/IDR figure, so a "Total" that includes the admin
  -- fee wins over the bare nominal. Handles 1.500.000,00 and 1,500,000.00.
  for v_m in select regexp_matches(p_text, '\m(?:rp|idr)\.?\s*([0-9][0-9.,]*)', 'gi') loop
    v_num := regexp_replace(v_m[1], '[.,]+$', '');
    v_num := regexp_replace(v_num, '[.,][0-9]{2}$', '');
    v_num := regexp_replace(v_num, '[^0-9]', '', 'g');
    if length(v_num) between 1 and 15 and v_num::bigint > 0 then
      amount := greatest(amount, v_num::bigint);
    end if;
  end loop;

  -- Date: dd/mm/yyyy (Indonesian order), then "7 Okt 2026" / "07 Oct 2026".
  -- An impossible date (31/02) is skipped, not fatal.
  for v_m in select regexp_matches(p_text, '\m(\d{1,2})[/-](\d{1,2})[/-](\d{4})\M', 'g') loop
    begin
      occurred_on := make_date(v_m[3]::int, v_m[2]::int, v_m[1]::int);
      exit;
    exception when others then null;
    end;
  end loop;
  if occurred_on is null then
    for v_m in select regexp_matches(p_text, '\m(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s+(\d{4})\M', 'gi') loop
      begin
        occurred_on := make_date(v_m[3]::int, case lower(v_m[2])
          when 'jan' then 1 when 'feb' then 2 when 'mar' then 3 when 'apr' then 4
          when 'mei' then 5 when 'may' then 5 when 'jun' then 6 when 'jul' then 7
          when 'agu' then 8 when 'agt' then 8 when 'ags' then 8 when 'aug' then 8
          when 'sep' then 9 when 'okt' then 10 when 'oct' then 10 when 'nov' then 11
          when 'des' then 12 when 'dec' then 12 end, v_m[1]::int);
        exit;
      exception when others then null;
      end;
    end loop;
  end if;

  -- Payee: the value after a recipient label, either "Penerima: NAME" on one
  -- line or the label alone with the name on the next line.
  -- ponytail: label list tuned for BCA-style receipts; add labels as other banks show up.
  v_lines := array(
    select btrim(l) from regexp_split_to_table(p_text, '\r?\n') l where btrim(l) <> '');
  for i in 1 .. coalesce(array_length(v_lines, 1), 0) loop
    v_m := regexp_match(v_lines[i],
      '^(?:nama penerima|penerima|nama tujuan|tujuan|kepada|ke|to|recipient|receiver|'
      || 'beneficiary(?: name)?|nama merchant|merchant)\s*(?::\s*(.*))?$', 'i');
    continue when v_m is null;
    v_val := coalesce(nullif(btrim(v_m[1]), ''),
      case when v_lines[i + 1] ~ '[[:alpha:]]' then v_lines[i + 1] else v_lines[i + 2] end);
    if v_val ~ '[[:alpha:]]' then
      payee := left(v_val, 120);
      exit;
    end if;
  end loop;
end;
$$;

revoke all on function app.parse_receipt(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- quick_add, replaced. The old signature is dropped so PostgREST sees one.
-- ---------------------------------------------------------------------------
drop function public.quick_add(text, bigint, text, text, text, date, text);

create or replace function public.quick_add(
  p_token       text,
  p_text        text default null,
  p_amount      bigint default null,
  p_payee       text default null,
  p_category    text default null,
  p_type        text default null,
  p_occurred_on date default null,
  p_note        text default null,
  p_to_account  text default null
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

  -- The named category if it exists, otherwise the default catch-all, so a
  -- slightly-off name still books instead of failing.
  if v_type <> 'transfer' and v_category is null then
    select c.id into v_category
    from public.categories c
    where c.workspace_id = v_tok.workspace_id and c.kind = v_type::app.category_kind
      and c.archived_at is null
      and lower(btrim(c.name)) in (
        lower(btrim(coalesce(p_category, ''))),
        case v_type when 'income' then 'other income' else 'other' end)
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
  insert into public.transactions
    (workspace_id, type, amount, occurred_on, account_id, transfer_account_id,
     category_id, payee, note, client_request_id, created_by)
  values
    (v_tok.workspace_id, v_type::app.transaction_type, v_amount, v_date,
     v_tok.account_id, v_to, v_category, v_payee, left(nullif(btrim(p_note), ''), 500),
     case when p_text is not null
       then md5(v_tok.account_id::text || p_text)::uuid
       else gen_random_uuid() end,
     v_tok.user_id)
  on conflict (workspace_id, client_request_id) do nothing
  returning id into v_id;

  if v_id is null then
    v_dup := true;
    select t.id into v_id from public.transactions t
    where t.workspace_id = v_tok.workspace_id
      and t.client_request_id = md5(v_tok.account_id::text || p_text)::uuid;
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
  public.quick_add(text, text, bigint, text, text, text, date, text, text)
  from public, anon, authenticated;
grant execute on function
  public.quick_add(text, text, bigint, text, text, text, date, text, text)
  to anon, authenticated;
