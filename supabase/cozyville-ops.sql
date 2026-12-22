-- bbarcade /《扎啤小镇》(Zhapiville)：买卖、捐献、租摊“一件事只算一次”，和名字不许冒充。
-- 先跑过 cozyville.sql（云存档）和 cozyville-town.sql（真人小镇）再跑这份。只新增，不改旧表的列，
-- 不收回旧网页在用的权限，所以没刷新的旧页面照常能玩。可以重复运行。
--
-- 思路：凡是“库里动了、背包也要跟着动”的事，都带一个操作号 op（浏览器生成）。库里把结果记在 cz_ops；
-- 同一个 op 再来一次，只把上次的结果原样还回去，不再做第二遍。浏览器把结果算进背包、云存档存成功以后，
-- 才调 cz_ack 销账。回信丢了、页面关了、存档被别的设备顶掉了，没销账的还在，下次进来照着补算。
--
-- 撤销：drop function public.cz_list2(uuid, text, int, int), public.cz_cancel2(uuid, bigint), public.cz_buy2(uuid, bigint, int),
--         public.cz_give2(uuid, text, text, int, int), public.cz_rent2(uuid, int, jsonb, bigint), public.cz_ack(uuid[]),
--         public.cz_op_begin(uuid), public.cz_op_end(uuid, text, jsonb);
--       drop table public.cz_ops;  drop function public.cz_real_name() cascade;   -- cascade 只带走六个 *_name 触发器

-- ------------------------------------------------------------------ 操作账
create table if not exists public.cz_ops (
  uid  uuid not null references auth.users (id) on delete cascade,
  op   uuid not null,
  kind text not null,
  res  jsonb not null,
  at   timestamptz not null default now(),
  acked boolean not null default false,          -- 存档存好了、背包里算过了
  primary key (uid, op)
);
alter table public.cz_ops enable row level security;
revoke all on public.cz_ops from anon, authenticated;
grant select on public.cz_ops to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'cz_ops' and policyname = 'cz_ops read own') then
    create policy "cz_ops read own" on public.cz_ops for select to authenticated using ((select auth.uid()) = uid);
  end if;
end $$;

-- 同一个人的操作排队做；op 做过就返回上次的结果，没做过返回 null
create or replace function public.cz_op_begin(p_op uuid) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); r jsonb;
begin
  if me is null or p_op is null then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  perform pg_advisory_xact_lock(hashtextextended('cz_op:' || me::text, 0));
  select o.res into r from public.cz_ops o where o.uid = me and o.op = p_op;
  return r;
end; $$;
create or replace function public.cz_op_end(p_op uuid, p_kind text, p_res jsonb) returns jsonb
  language plpgsql security definer set search_path = '' as $$
begin
  insert into public.cz_ops (uid, op, kind, res) values ((select auth.uid()), p_op, p_kind, p_res);
  return p_res;
end; $$;

create or replace function public.cz_list2(p_op uuid, p_item text, p_qty int, p_price int) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); r jsonb; who text; v_id bigint;
begin
  r := public.cz_op_begin(p_op); if r is not null then return r; end if;
  if p_item is null or p_item !~ '^[a-z0-9_]{1,40}$' or p_qty is null or p_qty not between 1 and 9999 or p_price is null or p_price not between 1 and 999999 then return jsonb_build_object('ok', false, 'code', 'bad_qty'); end if;
  select name into who from public.cz_players where uid = me;
  if who is null then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  if (select count(*) from public.cz_listings where seller = me) >= 10 then return jsonb_build_object('ok', false, 'code', 'too_many_listings'); end if;
  insert into public.cz_listings (seller, seller_name, item, qty, price) values (me, who, p_item, p_qty, p_price) returning id into v_id;
  return public.cz_op_end(p_op, 'list', jsonb_build_object('ok', true, 'id', v_id, 'item', p_item, 'qty', p_qty, 'price', p_price));
end; $$;

create or replace function public.cz_cancel2(p_op uuid, p_id bigint) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); r jsonb; l public.cz_listings%rowtype;
begin
  r := public.cz_op_begin(p_op); if r is not null then return r; end if;
  delete from public.cz_listings where id = p_id and seller = me returning * into l;
  if not found then return jsonb_build_object('ok', false, 'code', 'no_listing'); end if;
  return public.cz_op_end(p_op, 'cancel', jsonb_build_object('ok', true, 'item', l.item, 'qty', l.qty));
end; $$;

create or replace function public.cz_buy2(p_op uuid, p_id bigint, p_qty int) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  r := public.cz_op_begin(p_op); if r is not null then return r; end if;
  r := public.cz_buy(p_id, p_qty);
  if not (r->>'ok')::boolean then return r; end if;
  return public.cz_op_end(p_op, 'buy', r);
end; $$;

-- 捐：传“这次加多少”，不传总数；全镇这一样一把锁，超出的不收。返回真正收下的数
create or replace function public.cz_give2(p_op uuid, p_key text, p_item text, p_add int, p_need int) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); r jsonb; p record; have bigint; k int;
begin
  r := public.cz_op_begin(p_op); if r is not null then return r; end if;
  select name, town into p from public.cz_players where uid = me;
  if not found then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  if p_add is null or p_add < 1 or p_need is null or p_need < 1 or p_need > 100000 then return jsonb_build_object('ok', false, 'code', 'bad_qty'); end if;
  perform pg_advisory_xact_lock(hashtextextended('cz_give:' || p.town || ':' || p_key || ':' || p_item, 0));
  select coalesce(sum(n), 0) into have from public.cz_gifts where town = p.town and key = p_key and item = p_item;
  k := least(p_add, greatest(0, p_need - have));
  if k = 0 then return jsonb_build_object('ok', false, 'code', 'enough'); end if;
  insert into public.cz_gifts (town, key, item, uid, name, n) values (p.town, p_key, p_item, me, p.name, k)
    on conflict (town, key, item, uid) do update set n = public.cz_gifts.n + excluded.n, name = excluded.name;
  return public.cz_op_end(p_op, 'give', jsonb_build_object('ok', true, 'key', p_key, 'item', p_item, 'n', k));
end; $$;

create or replace function public.cz_rent2(p_op uuid, p_slot int, p_look jsonb, p_until bigint) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); r jsonb; who text; now_ms bigint := public.cz_now_ms();
begin
  r := public.cz_op_begin(p_op); if r is not null then return r; end if;
  select name into who from public.cz_players where uid = me;
  if who is null then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  if p_until is null or p_until <= now_ms or p_until > now_ms + 172800000 then return jsonb_build_object('ok', false, 'code', 'bad_slot'); end if;
  delete from public.cz_stalls where "until" < now_ms;
  if exists (select 1 from public.cz_stalls where uid = me) then return jsonb_build_object('ok', false, 'code', 'has_stall'); end if;
  insert into public.cz_stalls (slot, uid, name, look, "until") values (p_slot, me, who, coalesce(p_look, '{}'::jsonb), p_until) on conflict (slot) do nothing;
  if not found then return jsonb_build_object('ok', false, 'code', 'stall_taken'); end if;
  return public.cz_op_end(p_op, 'rent', jsonb_build_object('ok', true, 'slot', p_slot, 'until', p_until));
end; $$;

-- 存档存成功以后才调：销账。销了的再留两天（迟到的重发还认得出来），之后顺手清掉
create or replace function public.cz_ack(p_ops uuid[]) returns void
  language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if me is null or p_ops is null then return; end if;
  update public.cz_ops set acked = true where uid = me and op = any (p_ops) and not acked;
  delete from public.cz_ops where uid = me and acked and at < now() - interval '2 days';
end; $$;

revoke all on function public.cz_op_begin(uuid), public.cz_op_end(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.cz_list2(uuid, text, int, int), public.cz_cancel2(uuid, bigint), public.cz_buy2(uuid, bigint, int),
  public.cz_give2(uuid, text, text, int, int), public.cz_rent2(uuid, int, jsonb, bigint), public.cz_ack(uuid[]) from public, anon;
grant execute on function public.cz_list2(uuid, text, int, int), public.cz_cancel2(uuid, bigint), public.cz_buy2(uuid, bigint, int),
  public.cz_give2(uuid, text, text, int, int), public.cz_rent2(uuid, int, jsonb, bigint), public.cz_ack(uuid[]) to authenticated;

-- ------------------------------------------------------------------ 名字以玩家档案为准：不管网页报什么名字，都换成本人的
create or replace function public.cz_real_name() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare who text; id uuid;
begin
  id := (to_jsonb(new) ->> tg_argv[0])::uuid;
  select p.name into who from public.cz_players p where p.uid = id;
  if who is null then return new; end if;        -- 没有这个人：交给外键去拦
  if tg_argv[1] = 'seller_name' then new.seller_name := who;
  elsif tg_argv[1] = 'by_name' then new.by_name := who;
  else new.name := who; end if;
  return new;
end; $$;
revoke all on function public.cz_real_name() from public, anon, authenticated;
create or replace trigger cz_listings_name before insert on public.cz_listings for each row execute function public.cz_real_name('seller', 'seller_name');
create or replace trigger cz_notes_name before insert on public.cz_notes for each row execute function public.cz_real_name('uid', 'name');
create or replace trigger cz_signs_name before insert on public.cz_signs for each row execute function public.cz_real_name('from_uid', 'name');
create or replace trigger cz_helps_name before insert on public.cz_helps for each row execute function public.cz_real_name('from_uid', 'by_name');
create or replace trigger cz_stalls_name before insert on public.cz_stalls for each row execute function public.cz_real_name('uid', 'name');
create or replace trigger cz_gifts_name before insert or update on public.cz_gifts for each row execute function public.cz_real_name('uid', 'name');

-- ------------------------------------------------------------------ 以后再做（等没刷新的旧页面都没了，再单独跑；现在别跑）
-- revoke insert, delete on public.cz_listings from authenticated;
-- revoke insert, update on public.cz_gifts from authenticated;
-- revoke insert, delete on public.cz_stalls from authenticated;
-- revoke execute on function public.cz_buy(bigint, int) from authenticated;
