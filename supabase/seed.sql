-- ===========================================================================
-- Fictional demo data. LOCAL DEVELOPMENT ONLY.
--
-- `supabase db reset` runs this file against the local stack. It is never
-- applied to a hosted project: it is not a migration, and nothing in the
-- deploy steps (README, "Deploy") references it. Every person, account and
-- payee below is invented; do not add real financial records here.
--
-- Demo sign-in addresses (password rina-demo-password / budi-demo-password on
-- the local stack only):
--   rina@demo.invalid  -- owner of the shared workspace
--   budi@demo.invalid  -- editor in the shared workspace
-- ===========================================================================

do $$
declare
  v_rina    uuid := '11111111-1111-4111-8111-111111111111';
  v_budi    uuid := '22222222-2222-4222-8222-222222222222';
  v_ws      uuid;
  v_bank    uuid;
  v_cash    uuid;
  v_wallet  uuid;
  v_food    uuid;
  v_salary  uuid;
  v_month   date := date_trunc('month', (now() at time zone 'Asia/Jakarta'))::date;
begin
  if exists (select 1 from auth.users where email = 'rina@demo.invalid') then
    raise notice 'Demo data already present; skipping.';
    return;
  end if;

  insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
  values
    (v_rina, 'rina@demo.invalid', now(), '{"full_name":"Rina Demo","email_verified":true}'::jsonb),
    (v_budi, 'budi@demo.invalid', now(), '{"full_name":"Budi Demo","email_verified":true}'::jsonb);

  -- The operator step, performed here so the demo users can sign in and land
  -- somewhere. On a real project you do this by hand -- see README.
  insert into public.approved_emails (email, note)
  values ('rina@demo.invalid', 'demo'), ('budi@demo.invalid', 'demo');

  insert into public.profiles (id, email, display_name)
  values (v_rina, 'rina@demo.invalid', 'Rina Demo'), (v_budi, 'budi@demo.invalid', 'Budi Demo');

  -- Personal workspaces (identical to what bootstrap_me() creates on sign-in).
  perform app.ensure_personal_workspace(v_budi, 'budi@demo.invalid');
  v_ws := app.ensure_personal_workspace(v_rina, 'rina@demo.invalid');

  -- A shared household workspace with both roles represented.
  insert into public.workspaces (name, kind, created_by) values ('Household', 'shared', v_rina)
  returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_ws, v_rina, 'owner'), (v_ws, v_budi, 'editor');
  perform app.seed_default_categories(v_ws, v_rina);

  insert into public.accounts (workspace_id, name, type, opening_balance, opening_date, created_by)
  values
    (v_ws, 'BCA',      'bank',    12500000, v_month - 60, v_rina),
    (v_ws, 'Cash',     'cash',      450000, v_month - 60, v_rina),
    (v_ws, 'GoPay',    'ewallet',   200000, v_month - 60, v_budi);

  select id into v_bank   from public.accounts where workspace_id = v_ws and name = 'BCA';
  select id into v_cash   from public.accounts where workspace_id = v_ws and name = 'Cash';
  select id into v_wallet from public.accounts where workspace_id = v_ws and name = 'GoPay';
  select id into v_food   from public.categories where workspace_id = v_ws and name = 'Food';
  select id into v_salary from public.categories where workspace_id = v_ws and name = 'Salary';

  insert into public.transactions
    (workspace_id, type, amount, occurred_on, account_id, transfer_account_id, category_id,
     payee, note, client_request_id, created_by)
  values
    (v_ws, 'income',  14000000, v_month,      v_bank,   null,     v_salary, 'PT Contoh Nusantara', 'Monthly salary', gen_random_uuid(), v_rina),
    (v_ws, 'expense',   185000, v_month + 1,  v_bank,   null,     v_food,   'Warung Tegal',        null,             gen_random_uuid(), v_rina),
    (v_ws, 'expense',    62000, v_month + 2,  v_wallet, null,     v_food,   'Kopi Kenangan',       'Coffee run',     gen_random_uuid(), v_budi),
    (v_ws, 'transfer', 1000000, v_month + 2,  v_bank,   v_cash,   null,     null,                  'Weekly cash',    gen_random_uuid(), v_rina),
    (v_ws, 'expense',   320000, v_month + 5,  v_cash,   null,     v_food,   'Pasar Minggu',        'Groceries',      gen_random_uuid(), v_budi);

  insert into public.budgets (workspace_id, category_id, month, amount, created_by)
  values (v_ws, v_food, v_month, 2500000, v_rina);

  raise notice 'Seeded demo workspace %', v_ws;
end $$;
