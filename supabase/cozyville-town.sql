-- bbarcade /《小城》(Cozyville)：城里只有真人玩家。这份脚本建“别人看得到的那一面”。
-- 放在 FaceOff 的 Supabase 项目里（bbarcade 账号 = FaceOff 账号），先跑过 cozyville.sql（云存档）再跑这份。
-- 只新建 cz_ 开头的表、策略和函数；不改 FaceOff、《长明》和云存档 cz_saves 的任何东西。可以重复运行。
--
-- 规矩：登录了的人都能读；写只能写自己的那一行 / 以自己的名义写。没登录的什么都读不到。
-- 游戏规则在各人的浏览器里跑（和云存档一样信任玩家自己的设备）：这里只管“谁能写哪一行、写多大”，
-- 不验算谁的地里该长出什么。交易行的买卖例外：扣库存和记货款在数据库里一步做完（cz_buy）。
--
-- 撤销：drop function public.cz_buy(bigint, int), public.cz_towns(int);
--       drop table public.cz_wild, public.cz_gifts, public.cz_stalls, public.cz_sales, public.cz_listings,
--                  public.cz_notes, public.cz_signs, public.cz_helps, public.cz_players;
--       drop function public.cz_stamp(), public.cz_seen(), public.cz_day(), public.cz_now_ms();

-- ------------------------------------------------------------------ 小工具
-- 数据库的钟（毫秒）和“今天是第几天”（和游戏里一样：2024-01-01 04:00 UTC+8 起算，04:00 换日）
create or replace function public.cz_now_ms() returns bigint
  language sql stable security invoker set search_path = '' as $$
  select floor(extract(epoch from now()) * 1000)::bigint;
$$;
create or replace function public.cz_day() returns int
  language sql stable security invoker set search_path = '' as $$
  select floor((extract(epoch from now()) * 1000 - 1704052800000) / 86400000)::int;
$$;
revoke all on function public.cz_now_ms() from public, anon;
revoke all on function public.cz_day() from public, anon;
grant execute on function public.cz_now_ms() to authenticated;
grant execute on function public.cz_day() to authenticated;

-- ------------------------------------------------------------------ 玩家：每个账号一行公开资料
create table if not exists public.cz_players (
  uid        uuid primary key references auth.users (id) on delete cascade,
  name       text not null default '新来的',
  look       jsonb not null default '{}'::jsonb,
  town       text not null,                       -- 哪座城：T1、T2…
  slot       smallint not null,                   -- 城里第几户（0..19）
  plot       jsonb not null default '{"cells":{}}'::jsonb,   -- 地（别人来串门、帮浇水时看的）
  home       jsonb not null default '[]'::jsonb,  -- 家里摆的家具
  week       int not null default 0,              -- 比赛：这一季是第几周、多少分
  score      int not null default 0,
  last_week  int not null default 0,              -- 上一季
  last_score int not null default 0,
  invited_by uuid,                                -- 被谁请来的（进城时记一次，之后改不了）
  scene      text not null default '',            -- 现在在哪儿（'' = 不在线）
  x          int not null default 0,
  y          int not null default 0,
  dir        text not null default 'down',
  seen_at    timestamptz not null default now(),  -- 最后一次有动静（数据库盖的）
  created_at timestamptz not null default now(),
  constraint cz_players_spot unique (town, slot),
  constraint cz_players_name_len check (char_length(name) between 1 and 16),
  constraint cz_players_look check (jsonb_typeof(look) = 'object' and octet_length(look::text) <= 300),
  constraint cz_players_town check (town ~ '^T[1-9][0-9]{0,3}$'),
  constraint cz_players_slot check (slot between 0 and 19),
  constraint cz_players_plot check (jsonb_typeof(plot) = 'object' and octet_length(plot::text) <= 20000),
  constraint cz_players_home check (jsonb_typeof(home) = 'array' and octet_length(home::text) <= 8000),
  constraint cz_players_scores check (week between 0 and 10000000 and last_week between 0 and 10000000 and score between 0 and 1000000000 and last_score between 0 and 1000000000),
  constraint cz_players_inviter check (invited_by is null or invited_by <> uid),
  constraint cz_players_where check (char_length(scene) <= 60 and char_length(dir) <= 8 and x between -100000 and 100000 and y between -100000 and 100000)
);
create index if not exists cz_players_invited_by on public.cz_players (invited_by) where invited_by is not null;
create index if not exists cz_players_scene on public.cz_players (scene, seen_at) where scene <> '';
create index if not exists cz_players_name on public.cz_players (name);

create or replace function public.cz_seen() returns trigger
  language plpgsql security invoker set search_path = '' as $$
begin
  new.seen_at := now();
  return new;
end;
$$;
revoke all on function public.cz_seen() from public, anon, authenticated;
drop trigger if exists cz_players_seen on public.cz_players;
create trigger cz_players_seen before insert or update on public.cz_players
  for each row execute function public.cz_seen();

alter table public.cz_players enable row level security;
revoke all on public.cz_players from anon, authenticated;
grant select on public.cz_players to authenticated;
grant insert (uid, name, look, town, slot, plot, home, week, score, last_week, last_score, invited_by, scene, x, y, dir) on public.cz_players to authenticated;
grant update (name, look, town, slot, plot, home, week, score, last_week, last_score, scene, x, y, dir) on public.cz_players to authenticated;

drop policy if exists "cz_players read" on public.cz_players;
create policy "cz_players read" on public.cz_players for select to authenticated using (true);
drop policy if exists "cz_players insert own" on public.cz_players;
create policy "cz_players insert own" on public.cz_players for insert to authenticated
  with check ((select auth.uid()) = uid);
drop policy if exists "cz_players update own" on public.cz_players;
create policy "cz_players update own" on public.cz_players for update to authenticated
  using ((select auth.uid()) = uid) with check ((select auth.uid()) = uid);

-- 时间由数据库来盖（帮忙、留言、挂单），不信客户端的钟
create or replace function public.cz_stamp() returns trigger
  language plpgsql security invoker set search_path = '' as $$
begin
  new.at := floor(extract(epoch from now()) * 1000)::bigint;
  return new;
end;
$$;
revoke all on function public.cz_stamp() from public, anon, authenticated;

-- ------------------------------------------------------------------ 帮浇水：谁帮谁浇了哪一格（主人上线时收下、删掉）
create table if not exists public.cz_helps (
  id       bigint generated always as identity primary key,
  to_uid   uuid not null references public.cz_players (uid) on delete cascade,
  from_uid uuid not null references public.cz_players (uid) on delete cascade,
  by_name  text not null default '邻居',
  x        smallint not null,
  y        smallint not null,
  at       bigint not null default 0,
  constraint cz_helps_once unique (to_uid, from_uid, x, y),   -- 主人收下之前，同一格同一个人只记一次
  constraint cz_helps_cell check (x between 0 and 7 and y between 0 and 5),
  constraint cz_helps_name check (char_length(by_name) between 1 and 16)
);
create index if not exists cz_helps_from on public.cz_helps (from_uid);
drop trigger if exists cz_helps_stamp on public.cz_helps;
create trigger cz_helps_stamp before insert on public.cz_helps for each row execute function public.cz_stamp();
alter table public.cz_helps enable row level security;
revoke all on public.cz_helps from anon, authenticated;
grant select, delete on public.cz_helps to authenticated;
grant insert (to_uid, from_uid, by_name, x, y) on public.cz_helps to authenticated;
drop policy if exists "cz_helps read" on public.cz_helps;
create policy "cz_helps read" on public.cz_helps for select to authenticated using (true);
drop policy if exists "cz_helps help others" on public.cz_helps;
create policy "cz_helps help others" on public.cz_helps for insert to authenticated
  with check ((select auth.uid()) = from_uid and to_uid <> from_uid);
drop policy if exists "cz_helps owner takes" on public.cz_helps;
create policy "cz_helps owner takes" on public.cz_helps for delete to authenticated
  using ((select auth.uid()) = to_uid);

-- ------------------------------------------------------------------ 留言本：到别人家留一句（一天一家一次）
create table if not exists public.cz_signs (
  id       bigint generated always as identity primary key,
  to_uid   uuid not null references public.cz_players (uid) on delete cascade,
  from_uid uuid not null references public.cz_players (uid) on delete cascade,
  name     text not null,
  text     text not null,
  at       bigint not null default 0,
  day      int not null,
  constraint cz_signs_once unique (to_uid, from_uid, day),
  constraint cz_signs_len check (char_length(name) between 1 and 16 and char_length(text) between 1 and 40)
);
create index if not exists cz_signs_from on public.cz_signs (from_uid);
create index if not exists cz_signs_book on public.cz_signs (to_uid, at desc);
drop trigger if exists cz_signs_stamp on public.cz_signs;
create trigger cz_signs_stamp before insert on public.cz_signs for each row execute function public.cz_stamp();
alter table public.cz_signs enable row level security;
revoke all on public.cz_signs from anon, authenticated;
grant select, delete on public.cz_signs to authenticated;
grant insert (to_uid, from_uid, name, text, day) on public.cz_signs to authenticated;
drop policy if exists "cz_signs read" on public.cz_signs;
create policy "cz_signs read" on public.cz_signs for select to authenticated using (true);
drop policy if exists "cz_signs sign" on public.cz_signs;
create policy "cz_signs sign" on public.cz_signs for insert to authenticated
  with check ((select auth.uid()) = from_uid and to_uid <> from_uid and day between (select public.cz_day()) - 1 and (select public.cz_day()) + 1);
drop policy if exists "cz_signs remove" on public.cz_signs;
create policy "cz_signs remove" on public.cz_signs for delete to authenticated
  using ((select auth.uid()) = to_uid or (select auth.uid()) = from_uid);

-- ------------------------------------------------------------------ 留言板：每座城一块
create table if not exists public.cz_notes (
  id    bigint generated always as identity primary key,
  uid   uuid not null references public.cz_players (uid) on delete cascade,
  town  text not null,
  name  text not null,
  look  jsonb not null default '{}'::jsonb,
  text  text not null,
  at    bigint not null default 0,
  constraint cz_notes_len check (char_length(name) between 1 and 16 and char_length(text) between 1 and 60),
  constraint cz_notes_look check (jsonb_typeof(look) = 'object' and octet_length(look::text) <= 300),
  constraint cz_notes_town check (town ~ '^T[1-9][0-9]{0,3}$')
);
create index if not exists cz_notes_board on public.cz_notes (town, at desc);
create index if not exists cz_notes_uid on public.cz_notes (uid, at desc);
drop trigger if exists cz_notes_stamp on public.cz_notes;
create trigger cz_notes_stamp before insert on public.cz_notes for each row execute function public.cz_stamp();
alter table public.cz_notes enable row level security;
revoke all on public.cz_notes from anon, authenticated;
grant select, delete on public.cz_notes to authenticated;
grant insert (uid, town, name, look, text) on public.cz_notes to authenticated;
drop policy if exists "cz_notes read" on public.cz_notes;
create policy "cz_notes read" on public.cz_notes for select to authenticated using (true);
-- 只能贴在自己那座城的板上；半分钟内只能贴一张
drop policy if exists "cz_notes post" on public.cz_notes;
create policy "cz_notes post" on public.cz_notes for insert to authenticated
  with check (
    (select auth.uid()) = uid
    and town = (select p.town from public.cz_players p where p.uid = (select auth.uid()))
    and not exists (select 1 from public.cz_notes n where n.uid = (select auth.uid()) and n.at > (select public.cz_now_ms()) - 30000)
  );
drop policy if exists "cz_notes remove own" on public.cz_notes;
create policy "cz_notes remove own" on public.cz_notes for delete to authenticated
  using ((select auth.uid()) = uid);

-- ------------------------------------------------------------------ 交易行：全服真人共用。买家只能来自真人
create table if not exists public.cz_listings (
  id          bigint generated always as identity primary key,
  seller      uuid not null references public.cz_players (uid) on delete cascade,
  seller_name text not null,
  item        text not null,
  qty         int not null,
  price       int not null,
  at          bigint not null default 0,
  constraint cz_listings_item check (item ~ '^[a-z0-9_]{1,40}$'),
  constraint cz_listings_qty check (qty between 1 and 9999),
  constraint cz_listings_price check (price between 1 and 999999),
  constraint cz_listings_name check (char_length(seller_name) between 1 and 16)
);
create index if not exists cz_listings_seller on public.cz_listings (seller);
create index if not exists cz_listings_price on public.cz_listings (price, id);
drop trigger if exists cz_listings_stamp on public.cz_listings;
create trigger cz_listings_stamp before insert on public.cz_listings for each row execute function public.cz_stamp();
alter table public.cz_listings enable row level security;
revoke all on public.cz_listings from anon, authenticated;
grant select, delete on public.cz_listings to authenticated;
grant insert (seller, seller_name, item, qty, price) on public.cz_listings to authenticated;
drop policy if exists "cz_listings read" on public.cz_listings;
create policy "cz_listings read" on public.cz_listings for select to authenticated using (true);
-- 每人最多同时挂 10 张单
drop policy if exists "cz_listings list own" on public.cz_listings;
create policy "cz_listings list own" on public.cz_listings for insert to authenticated
  with check ((select auth.uid()) = seller and (select count(*) from public.cz_listings l where l.seller = (select auth.uid())) < 10);
drop policy if exists "cz_listings cancel own" on public.cz_listings;
create policy "cz_listings cancel own" on public.cz_listings for delete to authenticated
  using ((select auth.uid()) = seller);

-- 卖出去、等卖家上线来领的货款。只有 cz_buy 写得进来；卖家读走、删掉
create table if not exists public.cz_sales (
  id         bigint generated always as identity primary key,
  seller     uuid not null references auth.users (id) on delete cascade,
  item       text not null,
  n          int not null,
  gross      bigint not null,
  buyer_name text not null default '邻居',
  at         bigint not null default 0
);
create index if not exists cz_sales_seller on public.cz_sales (seller);
alter table public.cz_sales enable row level security;
revoke all on public.cz_sales from anon, authenticated;
grant select, delete on public.cz_sales to authenticated;
drop policy if exists "cz_sales read own" on public.cz_sales;
create policy "cz_sales read own" on public.cz_sales for select to authenticated using ((select auth.uid()) = seller);
drop policy if exists "cz_sales take own" on public.cz_sales;
create policy "cz_sales take own" on public.cz_sales for delete to authenticated using ((select auth.uid()) = seller);

-- 买：锁住那张单 → 够不够 → 扣数量（买完就删）→ 给卖家记一笔货款。一步做完，两个人同时买也不会卖重
create or replace function public.cz_buy(p_id bigint, p_qty int) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  l  public.cz_listings%rowtype;
  buyer text;
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  if p_id is null or p_qty is null or p_qty < 1 or p_qty > 9999 then return jsonb_build_object('ok', false, 'code', 'bad_qty'); end if;
  select name into buyer from public.cz_players where uid = me;
  if buyer is null then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  select * into l from public.cz_listings where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'no_listing'); end if;
  if l.seller = me then return jsonb_build_object('ok', false, 'code', 'own_listing'); end if;
  if l.qty < p_qty then return jsonb_build_object('ok', false, 'code', 'sold_out'); end if;
  if l.qty = p_qty then delete from public.cz_listings where id = l.id;
  else update public.cz_listings set qty = qty - p_qty where id = l.id; end if;
  insert into public.cz_sales (seller, item, n, gross, buyer_name, at)
    values (l.seller, l.item, p_qty, l.price::bigint * p_qty, buyer, floor(extract(epoch from now()) * 1000)::bigint);
  return jsonb_build_object('ok', true, 'item', l.item, 'price', l.price, 'qty', p_qty);
end;
$$;
revoke all on function public.cz_buy(bigint, int) from public, anon;
grant execute on function public.cz_buy(bigint, int) to authenticated;

-- ------------------------------------------------------------------ 广场摊位：12 个，全服共用，租到当天结束
create table if not exists public.cz_stalls (
  slot    smallint primary key,
  uid     uuid not null unique references public.cz_players (uid) on delete cascade,
  name    text not null,
  look    jsonb not null default '{}'::jsonb,
  "until" bigint not null,
  constraint cz_stalls_slot check (slot between 0 and 11),
  constraint cz_stalls_name check (char_length(name) between 1 and 16),
  constraint cz_stalls_look check (jsonb_typeof(look) = 'object' and octet_length(look::text) <= 300)
);
alter table public.cz_stalls enable row level security;
revoke all on public.cz_stalls from anon, authenticated;
grant select, insert, delete on public.cz_stalls to authenticated;
drop policy if exists "cz_stalls read" on public.cz_stalls;
create policy "cz_stalls read" on public.cz_stalls for select to authenticated using (true);
drop policy if exists "cz_stalls rent" on public.cz_stalls;
create policy "cz_stalls rent" on public.cz_stalls for insert to authenticated
  with check ((select auth.uid()) = uid and "until" > (select public.cz_now_ms()) and "until" <= (select public.cz_now_ms()) + 172800000);
-- 自己的随时能收；到期的谁都能收走（腾地方）
drop policy if exists "cz_stalls clear" on public.cz_stalls;
create policy "cz_stalls clear" on public.cz_stalls for delete to authenticated
  using ((select auth.uid()) = uid or "until" < (select public.cz_now_ms()));

-- ------------------------------------------------------------------ 小城工程：每座城一本捐献账（谁给哪个工程捐了多少）
create table if not exists public.cz_gifts (
  town text not null,
  key  text not null,
  item text not null,
  uid  uuid not null references public.cz_players (uid) on delete cascade,
  name text not null,
  n    int not null,
  primary key (town, key, item, uid),
  constraint cz_gifts_town check (town ~ '^T[1-9][0-9]{0,3}$'),
  constraint cz_gifts_key check (key ~ '^[a-z0-9_]{1,30}$' and item ~ '^[a-z0-9_]{1,40}$'),
  constraint cz_gifts_name check (char_length(name) between 1 and 16),
  constraint cz_gifts_n check (n between 0 and 100000)
);
create index if not exists cz_gifts_uid on public.cz_gifts (uid);
alter table public.cz_gifts enable row level security;
revoke all on public.cz_gifts from anon, authenticated;
grant select, insert, update on public.cz_gifts to authenticated;
drop policy if exists "cz_gifts read" on public.cz_gifts;
create policy "cz_gifts read" on public.cz_gifts for select to authenticated using (true);
drop policy if exists "cz_gifts give" on public.cz_gifts;
create policy "cz_gifts give" on public.cz_gifts for insert to authenticated
  with check ((select auth.uid()) = uid and town = (select p.town from public.cz_players p where p.uid = (select auth.uid())));
drop policy if exists "cz_gifts give more" on public.cz_gifts;
create policy "cz_gifts give more" on public.cz_gifts for update to authenticated
  using ((select auth.uid()) = uid)
  with check ((select auth.uid()) = uid and town = (select p.town from public.cz_players p where p.uid = (select auth.uid())));

-- ------------------------------------------------------------------ 野外：二三级地图的节点全城共用，今天谁先采到算谁的
create table if not exists public.cz_wild (
  town text not null,
  day  int not null,
  node text not null,
  uid  uuid not null references public.cz_players (uid) on delete cascade,
  primary key (town, day, node),
  constraint cz_wild_town check (town ~ '^T[1-9][0-9]{0,3}$'),
  constraint cz_wild_node check (char_length(node) between 1 and 40)
);
create index if not exists cz_wild_uid on public.cz_wild (uid, day);
alter table public.cz_wild enable row level security;
revoke all on public.cz_wild from anon, authenticated;
grant select, insert, delete on public.cz_wild to authenticated;
drop policy if exists "cz_wild read" on public.cz_wild;
create policy "cz_wild read" on public.cz_wild for select to authenticated using (true);
drop policy if exists "cz_wild take" on public.cz_wild;
create policy "cz_wild take" on public.cz_wild for insert to authenticated
  with check (
    (select auth.uid()) = uid
    and town = (select p.town from public.cz_players p where p.uid = (select auth.uid()))
    and day between (select public.cz_day()) - 1 and (select public.cz_day()) + 1
  );
drop policy if exists "cz_wild sweep own" on public.cz_wild;
create policy "cz_wild sweep own" on public.cz_wild for delete to authenticated
  using ((select auth.uid()) = uid);

-- ------------------------------------------------------------------ 各座城有多少人、这一季多少分（电车站、比赛榜用）
create or replace function public.cz_towns(p_week int) returns table (town text, pop int, score bigint)
  language sql stable security invoker set search_path = '' as $$
  select p.town, count(*)::int, coalesce(sum(case when p.week = p_week then p.score else 0 end), 0)::bigint
  from public.cz_players p group by p.town;
$$;
revoke all on function public.cz_towns(int) from public, anon;
grant execute on function public.cz_towns(int) to authenticated;
