-- RLS already prevents an aggregate from revealing another workspace's data:
-- a non-member simply sums zero rows. But "0" is indistinguishable from a real
-- empty workspace, so a member who has just been removed would see an empty
-- dashboard instead of being told they lost access. Fail loudly instead.

create or replace function app.assert_member(p_workspace uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_member(p_workspace) then
    raise exception 'You do not have access to this workspace'
      using errcode = '42501';
  end if;
end;
$$;

revoke all on function app.assert_member(uuid) from public, anon, authenticated;
grant execute on function app.assert_member(uuid) to authenticated;

create or replace function public.report_totals(
  p_workspace uuid,
  p_from      date,
  p_to        date,
  p_type      app.transaction_type default null,
  p_account   uuid default null,
  p_category  uuid default null,
  p_search    text default null
) returns table (income text, expense text, net text, txn_count bigint)
language plpgsql stable security invoker set search_path = '' as $$
begin
  perform app.assert_member(p_workspace);
  return query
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
    coalesce(sum(m.amount) filter (where m.type = 'income'), 0)::text,
    coalesce(sum(m.amount) filter (where m.type = 'expense'), 0)::text,
    (coalesce(sum(m.amount) filter (where m.type = 'income'), 0)
     - coalesce(sum(m.amount) filter (where m.type = 'expense'), 0))::text,
    count(*)
  from matched m;
end;
$$;

create or replace function public.spending_by_category(
  p_workspace uuid,
  p_from      date,
  p_to        date
) returns table (category_id uuid, category_name text, color text, total text)
language plpgsql stable security invoker set search_path = '' as $$
begin
  perform app.assert_member(p_workspace);
  return query
  select c.id, c.name, c.color, sum(t.amount)::text
  from public.transactions t
  join public.categories c on c.id = t.category_id
  where t.workspace_id = p_workspace
    and t.type = 'expense'
    and t.occurred_on between p_from and p_to
  group by c.id, c.name, c.color
  order by sum(t.amount) desc;
end;
$$;

create or replace function public.monthly_series(
  p_workspace uuid,
  p_months    int default 6,
  p_anchor    date default current_date
) returns table (month date, income text, expense text)
language plpgsql stable security invoker set search_path = '' as $$
begin
  perform app.assert_member(p_workspace);
  return query
  with span as (
    select generate_series(
      date_trunc('month', p_anchor) - make_interval(months => least(greatest(p_months, 1), 24) - 1),
      date_trunc('month', p_anchor),
      interval '1 month'
    )::date as m
  )
  select
    s.m,
    coalesce(sum(t.amount) filter (where t.type = 'income'), 0)::text,
    coalesce(sum(t.amount) filter (where t.type = 'expense'), 0)::text
  from span s
  left join public.transactions t
    on t.workspace_id = p_workspace
   and date_trunc('month', t.occurred_on)::date = s.m
  group by s.m
  order by s.m;
end;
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
language plpgsql stable security invoker set search_path = '' as $$
begin
  perform app.assert_member(p_workspace);
  return query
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
end;
$$;
