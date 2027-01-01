-- Corner shop POS: schema, row-level security, audit.
--
-- Conventions
--   *_cents   integer cents (bigint). Rs. 1,250.00 = 125000. Never floating point.
--   *_milli   integer thousandths of the unit. 1.250 kg = 1250; 2 pcs = 2000.
--   *_bp      basis points. 18% = 1800.
--   Ids are UUIDs made on the device, so a sale has its identity before it syncs.
--   Completed sales are append-only. Corrections are new rows (void or refund).
--   Cost lives in owner-only tables, because RLS hides rows, not columns.
--   Cashiers have no direct write access to anything; they go through the
--   functions listed at the end, which arrive with the feature that uses them.

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;          -- not exposed by the API

create type public.member_role    as enum ('owner', 'cashier');
create type public.unit_code      as enum ('pcs', 'kg', 'g', 'l', 'ml');
create type public.pay_method     as enum ('cash', 'card', 'qr', 'credit');
create type public.ledger_kind    as enum ('opening', 'credit_sale', 'payment', 'refund', 'void', 'correction');
create type public.stock_reason   as enum ('opening', 'received', 'sale', 'void', 'refund',
                                           'damaged', 'expired', 'own_use', 'lost', 'count');
create type public.cash_move_kind as enum ('expense', 'cash_in', 'cash_out');
create type public.app_lang       as enum ('en', 'si', 'ta');

-- ───────────────────────── Shop, people, devices ─────────────────────────

create table public.shops (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  address text not null default '',
  phone text not null default '',
  logo_path text,
  receipt_footer text not null default '',
  receipt_lang public.app_lang not null default 'en',
  tax_enabled boolean not null default false,
  tax_label text not null default 'VAT',
  tax_number text not null default '',
  prices_include_tax boolean not null default true,
  cash_rounding_cents int not null default 100 check (cash_rounding_cents in (1, 100, 500, 1000)),
  cashier_max_discount_bp int not null default 1000 check (cashier_max_discount_bp between 0 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.shop_members (
  shop_id uuid not null references public.shops,
  user_id uuid not null references auth.users,
  role public.member_role not null,
  display_name text not null,
  lang public.app_lang not null default 'en',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (shop_id, user_id)
);

-- Owner's approval PIN. Hashed, never readable through the API, never cached on a device.
create table private.owner_pins (
  shop_id uuid not null,
  user_id uuid not null,
  pin_hash text not null,
  failed_count int not null default 0,
  locked_until timestamptz,
  primary key (shop_id, user_id),
  foreign key (shop_id, user_id) references public.shop_members
);

-- One approval = one action on one record, single use, short-lived.
create table private.approvals (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops,
  action text not null check (action in ('void', 'refund', 'discount')),
  target_id uuid not null,
  requested_by uuid not null,
  approved_by uuid not null,
  expires_at timestamptz not null default now() + interval '2 minutes',
  used_at timestamptz
);

create table public.devices (
  id uuid primary key,
  shop_id uuid not null references public.shops,
  code text not null check (code ~ '^[A-Z]{1,3}$'),   -- bill prefix: A-000123
  name text not null,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, code),
  unique (shop_id, id)
);

-- ───────────────────────── Catalogue ─────────────────────────

create table public.tax_rates (
  id uuid primary key,
  shop_id uuid not null references public.shops,
  name text not null,
  rate_bp int not null check (rate_bp between 0 and 10000),
  archived_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (shop_id, id)
);

create table public.categories (
  id uuid primary key,
  shop_id uuid not null references public.shops,
  name text not null, name_si text, name_ta text,
  sort int not null default 0,
  archived_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (shop_id, id)
);

create table public.products (
  id uuid primary key,
  shop_id uuid not null references public.shops,
  category_id uuid,
  tax_rate_id uuid,
  name text not null, name_si text, name_ta text,
  unit public.unit_code not null default 'pcs',
  photo_path text,
  track_stock boolean not null default true,     -- false for services
  on_grid boolean not null default true,         -- show as a quick tile
  archived_at timestamptz,                       -- products are hidden, never deleted
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, id),
  foreign key (shop_id, category_id) references public.categories (shop_id, id),
  foreign key (shop_id, tax_rate_id) references public.tax_rates (shop_id, id)
);

-- Every product has at least one variant. Price, stock and barcode belong here.
create table public.product_variants (
  id uuid primary key,
  shop_id uuid not null references public.shops,
  product_id uuid not null,
  label text not null default '',                -- '400 g', 'Large / Blue'; '' if only one
  price_cents bigint not null check (price_cents >= 0),
  price_qty_milli bigint not null default 1000 check (price_qty_milli > 0), -- 100000 on unit g = "per 100 g"
  low_stock_milli bigint check (low_stock_milli >= 0),
  sort int not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, id),
  foreign key (shop_id, product_id) references public.products (shop_id, id)
);

create table public.variant_barcodes (
  shop_id uuid not null references public.shops,
  barcode text not null check (length(barcode) between 3 and 64),
  variant_id uuid not null,
  archived_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (shop_id, barcode),
  foreign key (shop_id, variant_id) references public.product_variants (shop_id, id)
);

-- OWNER ONLY. Same price_qty_milli basis as the selling price.
create table public.variant_costs (
  variant_id uuid primary key,
  shop_id uuid not null references public.shops,
  cost_cents bigint not null check (cost_cents >= 0),
  updated_at timestamptz not null default now(),
  foreign key (shop_id, variant_id) references public.product_variants (shop_id, id)
);

-- ───────────────────────── Customers ─────────────────────────

create table public.customers (
  id uuid primary key,
  shop_id uuid not null references public.shops,
  name text not null,
  phone text,
  note text not null default '',
  credit_limit_cents bigint check (credit_limit_cents >= 0),   -- null = no limit
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, id)
);

-- ───────────────────────── Cash drawer ─────────────────────────

create table public.cash_sessions (
  id uuid primary key,
  shop_id uuid not null references public.shops,
  device_id uuid not null,
  opened_by uuid not null, opened_at timestamptz not null,
  opening_cents bigint not null check (opening_cents >= 0),
  closed_by uuid, closed_at timestamptz,
  counted_cents bigint check (counted_cents >= 0),
  expected_cents bigint,
  difference_cents bigint generated always as (counted_cents - expected_cents) stored,
  note text not null default '',
  updated_at timestamptz not null default now(),
  unique (shop_id, id),
  foreign key (shop_id, device_id) references public.devices (shop_id, id),
  check ((closed_at is null) = (counted_cents is null)),
  check ((closed_at is null) = (expected_cents is null))
);
create unique index one_open_drawer_per_device on public.cash_sessions (device_id) where closed_at is null;

create table public.cash_movements (
  id uuid primary key,
  shop_id uuid not null references public.shops,
  session_id uuid not null,
  kind public.cash_move_kind not null,
  amount_cents bigint not null check (amount_cents > 0),
  reason text not null check (length(trim(reason)) > 0),
  created_by uuid not null,
  occurred_at timestamptz not null,
  synced_at timestamptz not null default now(),
  foreign key (shop_id, session_id) references public.cash_sessions (shop_id, id)
);

-- ───────────────────────── Sales (append-only) ─────────────────────────

create table public.sales (
  id uuid primary key,                            -- made on the device: a retry cannot duplicate
  shop_id uuid not null references public.shops,
  device_id uuid not null,
  session_id uuid not null,
  bill_seq int not null check (bill_seq > 0),
  bill_no text not null,                          -- 'A-000123'
  cashier_id uuid not null,
  customer_id uuid,
  gross_cents bigint not null check (gross_cents >= 0),
  discount_cents bigint not null default 0 check (discount_cents >= 0),
  tax_cents bigint not null default 0 check (tax_cents >= 0),
  tax_inclusive boolean not null default true,
  rounding_cents bigint not null default 0,
  total_cents bigint not null check (total_cents >= 0),
  sold_at timestamptz not null,                   -- device clock
  synced_at timestamptz not null default now(),   -- server clock
  synced_by uuid not null,
  unique (device_id, bill_seq),
  unique (shop_id, id),
  foreign key (shop_id, device_id) references public.devices (shop_id, id),
  foreign key (shop_id, session_id) references public.cash_sessions (shop_id, id),
  foreign key (shop_id, customer_id) references public.customers (shop_id, id),
  foreign key (shop_id, cashier_id) references public.shop_members (shop_id, user_id),
  check (discount_cents <= gross_cents),
  check (total_cents = gross_cents - discount_cents
         + case when tax_inclusive then 0 else tax_cents end + rounding_cents)
);

create table public.sale_items (
  id uuid primary key,
  shop_id uuid not null references public.shops,
  sale_id uuid not null,
  line_no int not null,
  variant_id uuid not null,
  name_snapshot text not null,                    -- the bill reprints as it was sold
  unit public.unit_code not null,
  qty_milli bigint not null check (qty_milli > 0),
  unit_price_cents bigint not null check (unit_price_cents >= 0),
  price_qty_milli bigint not null check (price_qty_milli > 0),
  gross_cents bigint not null check (gross_cents >= 0),
  line_discount_cents bigint not null default 0 check (line_discount_cents >= 0),
  bill_discount_cents bigint not null default 0 check (bill_discount_cents >= 0), -- this line's share
  net_cents bigint not null check (net_cents >= 0),
  tax_rate_bp int not null default 0,
  tax_cents bigint not null default 0 check (tax_cents >= 0),
  unique (sale_id, line_no),
  unique (shop_id, id),
  foreign key (shop_id, sale_id) references public.sales (shop_id, id),
  foreign key (shop_id, variant_id) references public.product_variants (shop_id, id),
  check (net_cents = gross_cents - line_discount_cents - bill_discount_cents),
  check (gross_cents = round(unit_price_cents::numeric * qty_milli / price_qty_milli))
);

-- OWNER ONLY. Stamped by the server when the sale syncs.
create table public.sale_item_costs (
  sale_item_id uuid primary key,
  shop_id uuid not null references public.shops,
  cost_cents bigint not null check (cost_cents >= 0),
  foreign key (shop_id, sale_item_id) references public.sale_items (shop_id, id)
);

-- Split payment = several rows.
create table public.sale_payments (
  id uuid primary key,
  shop_id uuid not null references public.shops,
  sale_id uuid not null,
  method public.pay_method not null,
  amount_cents bigint not null check (amount_cents > 0),
  tendered_cents bigint,                          -- cash handed over
  change_cents bigint generated always as (tendered_cents - amount_cents) stored,
  reference text not null default '',             -- card slip / LankaQR reference
  foreign key (shop_id, sale_id) references public.sales (shop_id, id),
  check (tendered_cents is null or (method = 'cash' and tendered_cents >= amount_cents))
);

create table public.sale_voids (
  sale_id uuid primary key,                       -- a sale can be voided once
  shop_id uuid not null references public.shops,
  session_id uuid not null,
  reason text not null check (length(trim(reason)) > 0),
  requested_by uuid not null,
  approved_by uuid not null,
  occurred_at timestamptz not null default now(),
  foreign key (shop_id, sale_id) references public.sales (shop_id, id),
  foreign key (shop_id, session_id) references public.cash_sessions (shop_id, id)
);

create table public.refunds (
  id uuid primary key,
  shop_id uuid not null references public.shops,
  sale_id uuid not null,                          -- always linked to the original bill
  session_id uuid not null,
  method public.pay_method not null,
  total_cents bigint not null check (total_cents > 0),
  reason text not null check (length(trim(reason)) > 0),
  requested_by uuid not null,
  approved_by uuid not null,
  occurred_at timestamptz not null default now(),
  unique (shop_id, id),
  foreign key (shop_id, sale_id) references public.sales (shop_id, id),
  foreign key (shop_id, session_id) references public.cash_sessions (shop_id, id)
);

create table public.refund_items (
  refund_id uuid not null,
  sale_item_id uuid not null,
  shop_id uuid not null references public.shops,
  qty_milli bigint not null check (qty_milli > 0),
  amount_cents bigint not null check (amount_cents >= 0),
  restock boolean not null,                       -- back on the shelf, or thrown away
  primary key (refund_id, sale_item_id),
  foreign key (shop_id, refund_id) references public.refunds (shop_id, id),
  foreign key (shop_id, sale_item_id) references public.sale_items (shop_id, id)
);

-- Naya potha. Balance = sum of entries; positive means the customer owes the shop.
create table public.customer_ledger (
  id uuid primary key,
  shop_id uuid not null references public.shops,
  customer_id uuid not null,
  kind public.ledger_kind not null,
  amount_cents bigint not null check (amount_cents <> 0),
  method public.pay_method check (method <> 'credit'),
  sale_id uuid, refund_id uuid,
  session_id uuid,                                -- set when cash entered the drawer
  note text not null default '',
  created_by uuid not null,
  occurred_at timestamptz not null,
  synced_at timestamptz not null default now(),
  foreign key (shop_id, customer_id) references public.customers (shop_id, id),
  foreign key (shop_id, sale_id) references public.sales (shop_id, id),
  foreign key (shop_id, refund_id) references public.refunds (shop_id, id),
  foreign key (shop_id, session_id) references public.cash_sessions (shop_id, id),
  check (kind <> 'credit_sale' or (amount_cents > 0 and sale_id is not null)),
  check (kind <> 'payment' or (amount_cents < 0 and method is not null))
);

-- ───────────────────────── Stock ─────────────────────────

create table public.stock_movements (
  id uuid primary key,
  shop_id uuid not null references public.shops,
  variant_id uuid not null,
  reason public.stock_reason not null,
  qty_milli bigint not null check (qty_milli <> 0),   -- + in, - out
  note text not null default '',
  sale_item_id uuid, refund_id uuid,
  created_by uuid not null,
  occurred_at timestamptz not null,
  synced_at timestamptz not null default now(),
  foreign key (shop_id, variant_id) references public.product_variants (shop_id, id),
  foreign key (shop_id, sale_item_id) references public.sale_items (shop_id, id),
  foreign key (shop_id, refund_id) references public.refunds (shop_id, id)
);

-- Running total, kept by trigger. May go below zero: an offline sale is never refused.
create table public.stock_levels (
  variant_id uuid primary key,
  shop_id uuid not null references public.shops,
  on_hand_milli bigint not null default 0,
  updated_at timestamptz not null default now(),
  foreign key (shop_id, variant_id) references public.product_variants (shop_id, id)
);

-- ───────────────────────── Oversight ─────────────────────────

-- A synced sale is always kept. If something looks wrong, the owner is told here.
create table public.review_flags (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops,
  sale_id uuid,
  kind text not null check (kind in ('price_mismatch', 'discount_over_limit', 'stock_below_zero',
                                     'credit_over_limit', 'clock_wrong')),
  detail jsonb not null default '{}',
  created_at timestamptz not null default now(),
  resolved_by uuid, resolved_at timestamptz,
  foreign key (shop_id, sale_id) references public.sales (shop_id, id)
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  shop_id uuid not null,
  actor_id uuid,                                  -- null = server maintenance
  action text not null,
  entity text not null,
  entity_id text not null,
  before jsonb, after jsonb,
  at timestamptz not null default now()
);

-- ───────────────────────── Indexes: sync pulls, reports, look-ups ─────────────────────────

create index on public.shop_members (user_id);
create index on public.products (shop_id, updated_at);
create index on public.product_variants (shop_id, updated_at);
create index on public.product_variants (product_id);
create index on public.variant_barcodes (variant_id);
create index on public.customers (shop_id, updated_at);
create index on public.stock_levels (shop_id, updated_at);
create index on public.sales (shop_id, sold_at desc);
create index on public.sales (shop_id, synced_at);
create index on public.sales (session_id);
create index on public.sales (customer_id) where customer_id is not null;
create index on public.sale_items (variant_id);
create index on public.sale_payments (sale_id);
create index on public.refunds (sale_id);
create index on public.refunds (session_id);
create index on public.refund_items (sale_item_id);
create index on public.customer_ledger (customer_id, occurred_at);
create index on public.customer_ledger (session_id) where session_id is not null;
create index on public.stock_movements (variant_id, occurred_at desc);
create index on public.cash_movements (session_id);
create index on public.audit_log (shop_id, at desc);
create index on public.review_flags (shop_id) where resolved_at is null;

-- ───────────────────────── Triggers ─────────────────────────

create function private.touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create function private.refuse_change() returns trigger language plpgsql set search_path = '' as $$
begin raise exception '% is append-only: record a void, refund or correction instead', tg_table_name
  using errcode = 'P0001'; end $$;

create function private.apply_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.stock_levels as s (variant_id, shop_id, on_hand_milli)
  values (new.variant_id, new.shop_id, new.qty_milli)
  on conflict (variant_id) do update
    set on_hand_milli = s.on_hand_milli + excluded.on_hand_milli, updated_at = now();
  return new;
end $$;
create trigger apply_stock after insert on public.stock_movements
  for each row execute function private.apply_stock();

-- Audit: tg_argv = action, name of the id column.
create function private.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
        n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
begin
  insert into public.audit_log (shop_id, actor_id, action, entity, entity_id, before, after)
  values ((coalesce(n, o) ->> case when tg_table_name = 'shops' then 'id' else 'shop_id' end)::uuid,
          auth.uid(), tg_argv[0], tg_table_name, coalesce(n, o) ->> tg_argv[1], o, n);
  return null;
end $$;

create trigger audit_price after update on public.product_variants for each row
  when (old.price_cents <> new.price_cents or old.price_qty_milli <> new.price_qty_milli)
  execute function private.audit('price_change', 'id');
create trigger audit_cost after update on public.variant_costs for each row
  when (old.cost_cents <> new.cost_cents) execute function private.audit('cost_change', 'variant_id');
create trigger audit_void after insert on public.sale_voids
  for each row execute function private.audit('void', 'sale_id');
create trigger audit_refund after insert on public.refunds
  for each row execute function private.audit('refund', 'id');
create trigger audit_stock after insert on public.stock_movements for each row
  when (new.reason not in ('sale', 'void', 'refund')) execute function private.audit('stock_edit', 'id');
create trigger audit_ledger after insert on public.customer_ledger for each row
  when (new.kind in ('opening', 'correction')) execute function private.audit('credit_correction', 'id');
create trigger audit_member after insert or update on public.shop_members
  for each row execute function private.audit('staff_change', 'user_id');
create trigger audit_shop after update on public.shops for each row
  when ((to_jsonb(old) - 'updated_at') is distinct from (to_jsonb(new) - 'updated_at'))
  execute function private.audit('settings_change', 'id');

do $$ declare t text; begin
  foreach t in array array['shops','shop_members','devices','tax_rates','categories','products',
    'product_variants','variant_barcodes','variant_costs','customers','cash_sessions'] loop
    execute format('create trigger touch before update on public.%I for each row execute function private.touch()', t);
  end loop;
  -- Applies to every role, including the service key.
  foreach t in array array['sales','sale_items','sale_item_costs','sale_payments','sale_voids','refunds',
    'refund_items','customer_ledger','stock_movements','cash_movements','audit_log'] loop
    execute format('create trigger append_only before update or delete on public.%I for each row execute function private.refuse_change()', t);
    execute format('create trigger append_only_truncate before truncate on public.%I for each statement execute function private.refuse_change()', t);
  end loop;
end $$;

-- ───────────────────────── Row-level security ─────────────────────────

create function private.my_shops() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select shop_id from public.shop_members where user_id = auth.uid() and active $$;

create function private.my_owned_shops() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select shop_id from public.shop_members where user_id = auth.uid() and active and role = 'owner' $$;

revoke all on all functions in schema private from public;
grant usage on schema private to authenticated;
grant execute on function private.my_shops(), private.my_owned_shops() to authenticated;

revoke all on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;

do $$ declare t text; begin
  -- Everyone who works in the shop can read these.
  foreach t in array array['shop_members','devices','tax_rates','categories','products','product_variants',
    'variant_barcodes','customers','cash_sessions','cash_movements','sales','sale_items','sale_payments',
    'sale_voids','refunds','refund_items','customer_ledger','stock_levels'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy member_read on public.%I for select to authenticated
                    using (shop_id in (select private.my_shops()))', t);
  end loop;
  -- Only the owner can read these: cost, profit, stock history, oversight.
  foreach t in array array['variant_costs','sale_item_costs','stock_movements','review_flags','audit_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy owner_read on public.%I for select to authenticated
                    using (shop_id in (select private.my_owned_shops()))', t);
  end loop;
  -- Only the owner can edit these directly. No delete: rows are archived.
  foreach t in array array['tax_rates','categories','products','product_variants','variant_barcodes',
    'variant_costs','customers'] loop
    execute format('grant insert, update on public.%I to authenticated', t);
    execute format('create policy owner_insert on public.%I for insert to authenticated
                    with check (shop_id in (select private.my_owned_shops()))', t);
    execute format('create policy owner_update on public.%I for update to authenticated
                    using (shop_id in (select private.my_owned_shops()))
                    with check (shop_id in (select private.my_owned_shops()))', t);
  end loop;
end $$;

alter table public.shops enable row level security;
grant select, update on public.shops to authenticated;
create policy member_read on public.shops for select to authenticated using (id in (select private.my_shops()));
create policy owner_update on public.shops for update to authenticated
  using (id in (select private.my_owned_shops())) with check (id in (select private.my_owned_shops()));

-- Every other write goes through a checked function, added with its feature:
--   record_sale            any member   idempotent on sale id; recomputes totals; stamps cost
--   approve_with_pin       any member   owner PIN -> single-use approval; locks after 5 wrong tries
--   void_sale, record_refund            owner, or cashier holding an approval
--   take_credit_payment, save_customer  any member
--   open_drawer, record_cash_movement, close_drawer   any member
--   receive_stock, adjust_stock         owner
--   create_shop, register_device, set_owner_pin, import_products, restore_backup
