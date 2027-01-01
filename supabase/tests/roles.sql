-- Proves what each role can and cannot do in the database itself.
\set ON_ERROR_STOP on
create function pg_temp.ok(label text, pass boolean) returns void language plpgsql as $$
begin if pass is distinct from true then raise exception 'FAIL  %', label; end if; raise notice 'ok    %', label; end $$;
-- Passes only if the statement is refused with the expected error code.
create function pg_temp.refused(label text, stmt text, code text) returns void language plpgsql as $$
begin
  begin execute stmt;
  exception when others then
    if sqlstate = code then raise notice 'ok    refused: %', label; return; end if;
    raise exception 'FAIL  % (got % %)', label, sqlstate, sqlerrm; end;
  raise exception 'FAIL  % (was allowed)', label; end $$;
create function pg_temp.changed(stmt text) returns bigint language plpgsql as $$
declare n bigint; begin execute stmt; get diagnostics n = row_count; return n; end $$;

-- Shop A (owner 01, cashier 02) and an unrelated shop B (owner 03).
insert into auth.users select ('00000000-0000-0000-0000-00000000000'||i)::uuid from generate_series(1,3) i;
insert into shops (id,name) values ('a0000000-0000-0000-0000-000000000000','Shop A'),('b0000000-0000-0000-0000-000000000000','Shop B');
insert into shop_members (shop_id,user_id,role,display_name) values
 ('a0000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-000000000001','owner','Owner'),
 ('a0000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-000000000002','cashier','Cashier'),
 ('b0000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-000000000003','owner','Other');
\set A '''a0000000-0000-0000-0000-000000000000'''
\set OWNER '''00000000-0000-0000-0000-000000000001'''
\set CASHIER '''00000000-0000-0000-0000-000000000002'''
insert into devices (id,shop_id,code,name) values ('d0000000-0000-0000-0000-000000000000',:A,'A','Counter');
insert into products (id,shop_id,name,unit) values ('c0000000-0000-0000-0000-000000000000',:A,'Red dhal','kg');
insert into product_variants (id,shop_id,product_id,price_cents) values ('e0000000-0000-0000-0000-000000000000',:A,'c0000000-0000-0000-0000-000000000000',29500);
insert into variant_costs (variant_id,shop_id,cost_cents) values ('e0000000-0000-0000-0000-000000000000',:A,26000);
insert into stock_movements (id,shop_id,variant_id,reason,qty_milli,created_by,occurred_at) values (gen_random_uuid(),:A,'e0000000-0000-0000-0000-000000000000','received',10000,:OWNER,now());
insert into cash_sessions (id,shop_id,device_id,opened_by,opened_at,opening_cents) values ('f0000000-0000-0000-0000-000000000000',:A,'d0000000-0000-0000-0000-000000000000',:CASHIER,now(),500000);
-- 0.375 kg x Rs. 295.00 = Rs. 110.625 -> 110.63, cash-rounded to Rs. 111.00
insert into sales (id,shop_id,device_id,session_id,bill_seq,bill_no,cashier_id,gross_cents,rounding_cents,total_cents,sold_at,synced_by)
 values ('50000000-0000-0000-0000-000000000000',:A,'d0000000-0000-0000-0000-000000000000','f0000000-0000-0000-0000-000000000000',1,'A-000001',:CASHIER,11063,37,11100,now(),:CASHIER);
insert into sale_items (id,shop_id,sale_id,line_no,variant_id,name_snapshot,unit,qty_milli,unit_price_cents,price_qty_milli,gross_cents,net_cents)
 values ('51000000-0000-0000-0000-000000000000',:A,'50000000-0000-0000-0000-000000000000',1,'e0000000-0000-0000-0000-000000000000','Red dhal','kg',375,29500,1000,11063,11063);
insert into sale_item_costs values ('51000000-0000-0000-0000-000000000000',:A,9750);
insert into sale_payments (id,shop_id,sale_id,method,amount_cents,tendered_cents) values (gen_random_uuid(),:A,'50000000-0000-0000-0000-000000000000','cash',11100,50000);
insert into stock_movements (id,shop_id,variant_id,reason,qty_milli,sale_item_id,created_by,occurred_at) values (gen_random_uuid(),:A,'e0000000-0000-0000-0000-000000000000','sale',-375,'51000000-0000-0000-0000-000000000000',:CASHIER,now());

\echo --- data rules
select pg_temp.ok('stock level follows movements: 10.000 - 0.375 kg', (select on_hand_milli = 9625 from stock_levels));
select pg_temp.ok('goods received mark the size as counted, a sale does not undo it', (select counted_at is not null from stock_levels));
select pg_temp.ok('change from Rs. 500 is Rs. 389', (select change_cents = 38900 from sale_payments));
select pg_temp.refused('same bill number twice on one device', $q$insert into sales select gen_random_uuid(),shop_id,device_id,session_id,bill_seq,bill_no,cashier_id,customer_id,gross_cents,discount_cents,tax_cents,tax_inclusive,rounding_cents,total_cents,sold_at,synced_at,synced_by from sales$q$, '23505');
select pg_temp.refused('sale whose total does not add up', $q$insert into sales select gen_random_uuid(),shop_id,device_id,session_id,2,'A-000002',cashier_id,customer_id,gross_cents,discount_cents,tax_cents,tax_inclusive,rounding_cents,total_cents+1,sold_at,synced_at,synced_by from sales$q$, '23514');
select pg_temp.refused('second open drawer on one device', $q$insert into cash_sessions (id,shop_id,device_id,opened_by,opened_at,opening_cents) select gen_random_uuid(),shop_id,device_id,opened_by,now(),0 from cash_sessions$q$, '23505');
select pg_temp.refused('even the database admin editing a completed sale', 'update sales set total_cents = 0', 'P0001');
select pg_temp.refused('even the database admin deleting a completed sale', 'delete from sale_items', 'P0001');
select pg_temp.refused('truncating the audit log', 'truncate audit_log', 'P0001');
select pg_temp.ok('every public table has row-level security', (select bool_and(relrowsecurity) from pg_class where relnamespace='public'::regnamespace and relkind='r'));

\echo --- cashier
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002'; set role authenticated;
select pg_temp.ok('can read products and prices', (select price_cents = 29500 from product_variants));
select pg_temp.ok('can read bills', (select count(*) = 1 from sales));
select pg_temp.ok('sees no product cost', (select count(*) = 0 from variant_costs));
select pg_temp.ok('sees no sale cost, so no profit', (select count(*) = 0 from sale_item_costs));
select pg_temp.ok('sees no audit log', (select count(*) = 0 from audit_log));
select pg_temp.ok('price edit changes nothing', pg_temp.changed('update product_variants set price_cents = 1') = 0);
select pg_temp.ok('settings edit changes nothing', pg_temp.changed('update shops set cashier_max_discount_bp = 10000') = 0);
select pg_temp.refused('adding a product', $q$insert into products (id,shop_id,name) values (gen_random_uuid(),'a0000000-0000-0000-0000-000000000000','x')$q$, '42501');
select pg_temp.refused('making themselves owner', $q$update shop_members set role = 'owner'$q$, '42501');
select pg_temp.refused('writing a refund directly', $q$insert into refunds (id,shop_id,sale_id,session_id,method,total_cents,reason,requested_by,approved_by) values (gen_random_uuid(),'a0000000-0000-0000-0000-000000000000','50000000-0000-0000-0000-000000000000','f0000000-0000-0000-0000-000000000000','cash',100,'x','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001')$q$, '42501');
select pg_temp.refused('writing a void directly', $q$insert into sale_voids (sale_id) values ('50000000-0000-0000-0000-000000000000')$q$, '42501');
select pg_temp.refused('adjusting stock directly', 'update stock_levels set on_hand_milli = 0', '42501');
select pg_temp.refused('reading the owner PIN', 'select * from private.owner_pins', '42501');
reset role;

\echo --- owner
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001'; set role authenticated;
select pg_temp.ok('sees cost and can compute profit', (select i.net_cents - c.cost_cents = 1313 from sale_items i join sale_item_costs c on c.sale_item_id = i.id));
select pg_temp.ok('can change a price', pg_temp.changed('update product_variants set price_cents = 31000') = 1);
select pg_temp.ok('price change is in the audit log, with who and both prices', (select actor_id = '00000000-0000-0000-0000-000000000001' and before->>'price_cents' = '29500' and after->>'price_cents' = '31000' from audit_log where action = 'price_change'));
select pg_temp.refused('owner deleting a product', 'delete from products', '42501');
select pg_temp.refused('owner editing the audit log', 'update audit_log set action = ''x''', '42501');
reset role;

\echo --- another shop, and signed-out visitors
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003'; set role authenticated;
select pg_temp.ok('another owner sees none of this shop', (select (select count(*) from sales)+(select count(*) from products)+(select count(*) from variant_costs)+(select count(*) from customers) = 0));
reset role; set request.jwt.claim.sub = ''; set role anon;
select pg_temp.refused('signed-out visitor reading products', 'select * from products', '42501');
reset role;
\echo ALL PASSED
