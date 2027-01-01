-- A stock level means nothing until someone has said what was on the shelf. Before that, sales still
-- move it, but the app shows "not counted" in place of a number below zero.
-- Counting exactly what the total already says makes no movement, and turning stock off for a product makes the
-- count worthless, so the stock functions (added with sync) must also set or clear counted_at themselves.
alter table public.stock_levels add column counted_at timestamptz;

create or replace function private.apply_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
declare counted timestamptz := case when new.reason in ('opening', 'received', 'count') then new.occurred_at end;
begin
  insert into public.stock_levels as s (variant_id, shop_id, on_hand_milli, counted_at)
  values (new.variant_id, new.shop_id, new.qty_milli, counted)
  on conflict (variant_id) do update
    set on_hand_milli = s.on_hand_milli + excluded.on_hand_milli,
        counted_at = coalesce(excluded.counted_at, s.counted_at), updated_at = now();
  return new;
end $$;
