-- bbarcade /《扎啤小镇》(Zhapiville)：所有人住一个大镇。
-- 先跑过 cozyville-town.sql、cozyville-ops.sql、zhapiville-eve-shop.sql 再跑这份。整份在一个事务里，可以重复运行。
-- 跑这份只是“放开门牌”，不搬任何人；搬家是另外一步，要站长自己叫 cz_merge_towns（见下面）。
--
-- 没跑之前网页照旧：一个镇十户，住满了开新镇（网页问 cz_max_slot，没有这个函数就当没放开）。
-- 没刷新的旧网页：只认 0..9 号，街上的人家它画不出来，但不会出错；自己被搬走的人刷新一下就在新家了。
--
-- 门牌：0..9 是镇中心；每条街占 20 个号（10..29 是第 1 条街，30..49 第 2 条……），最多 20 条街，到 409。
-- 一条街混排时用前 12 个号，独门独院用前 15 个，两户连排用前 18 个：前 12 个号哪种排法都有房子，所以搬家只用前 12 个。
--
-- 搬家（跑完这份、网页也上线以后，用站长的连接叫，浏览器叫不了）：
--   select public.cz_merge_towns('T2', 'T1');      -- T2 的人按原来的门牌顺序搬到第 1 条街
--   select public.cz_unmerge_towns('T2', 'T1');    -- 反悔：搬回原来的门牌。中间没人动过的话，和没搬过一模一样
--
-- 带“镇”的表，一张一张看过，搬家时这样处理：
--   cz_players   改 town、slot 两列，别的一个字不动（地、家具、分数、最后来的时间都不变）。铜板和背包在 cz_saves，不碰；
--                存档里也记着镇和门牌，网页每次进来都以这张表为准，会自己改过来。
--   cz_gifts     捐献的账：T2 的数加到 T1 的账上，同一个人两边都捐过就加起来。一样东西只多不少，修好的不会变回没修好，等级不会降。
--                T2 自己那本账留着不动：那边成了野地，野外出什么怪还看它原来的等级。再并一次只加上次以后新捐的，不会加两遍。
--   cz_notes     留言板：T2 板上的条子挪到 T1 的板上（本来谁都能看）。
--   cz_chat      村庄频道：不挪。那些话是只说给原来那一镇听的，24 小时以后自己清掉。
--   cz_wild      今天谁采走了哪个节点：不动，说的是那块野地，不是人。
--   cz_tickets   今天的票：不动，手里的票今天照样有用。搬走的人再进 T2 的野外就和别人一样要票，因为那里不再是自己镇。
--   cz_ops       做成了的操作的回信：不动，回信里没有镇（票的回信里有，但说的是票是哪个镇的）。
--   不分镇、不用管的：cz_saves、cz_helps、cz_signs、cz_post、cz_listings、cz_sales、cz_stalls（slot 是广场摊位号）、cz_xmas、
--                cz_mayor_*（村长本来就是所有镇合起来一位）、cz_words、改名的记录。聚会不进库。
--
-- 撤销：zhapiville-bigtown-undo.sql（有人还住在街上时它会停下来，不会弄丢人）。
begin;
set local lock_timeout = '3s';

-- ------------------------------------------------------------------ 门牌放开到 409
alter table public.cz_players drop constraint if exists cz_players_slot, add constraint cz_players_slot check (slot between 0 and 409);

-- 网页问一声“门牌放到多大了”：有这个函数，新来的人才往街上住
create or replace function public.cz_max_slot() returns int
  language sql immutable security invoker set search_path = '' as $$ select 409 $$;
revoke all on function public.cz_max_slot() from public, anon;
grant execute on function public.cz_max_slot() to authenticated;

-- ------------------------------------------------------------------ 门票：T2 没人住了也卖
-- 和 zhapiville-eve-shop.sql 里的一样，只多了“or”那一句：大镇有了街以后，T2 那块地留着当野地（网页也是这样画的），进它的野外要票
create or replace function public.cz_ticket(p_op uuid, p_town text) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); r jsonb; home text; d int := public.cz_day();
begin
  r := public.cz_op_begin(p_op); if r is not null then return r; end if;
  select town into home from public.cz_players where uid = me;
  if home is null then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  if p_town is null or p_town !~ '^T[1-9][0-9]{0,3}$' or p_town = home
     or not (exists (select 1 from public.cz_players where town = p_town)
             or (p_town = 'T2' and exists (select 1 from public.cz_players where town = 'T1' and slot > 9)))
    then return jsonb_build_object('ok', false, 'code', 'bad_ticket'); end if;
  delete from public.cz_tickets where uid = me and day < d - 7;      -- 只清自己过了期的，表不会越攒越大
  insert into public.cz_tickets (uid, town, day) values (me, p_town, d) on conflict (uid, town, day) do nothing;
  if not found then return public.cz_op_end(p_op, 'ticket', jsonb_build_object('ok', true, 'town', p_town, 'day', d, 'have', true)); end if;
  return public.cz_op_end(p_op, 'ticket', jsonb_build_object('ok', true, 'town', p_town, 'day', d));
end; $$;
revoke all on function public.cz_ticket(uuid, text) from public, anon;
grant execute on function public.cz_ticket(uuid, text) to authenticated;

-- ------------------------------------------------------------------ 搬家前的底子：动到的每一行先整行抄一份
create table if not exists public.cz_merges (
  id     bigint generated always as identity primary key,
  source text not null,                           -- 从哪个镇
  target text not null,                           -- 搬到哪个镇
  at     timestamptz not null default now(),
  undone timestamptz                              -- 搬回去的时间；空着 = 还算数
);
create table if not exists public.cz_merge_players (
  merge    bigint not null references public.cz_merges (id) on delete cascade,
  uid      uuid not null references auth.users (id) on delete cascade,
  old_slot smallint not null,
  new_slot smallint not null,
  was      jsonb not null,                        -- 搬之前的整行
  primary key (merge, uid)
);
create table if not exists public.cz_merge_gifts (
  merge bigint not null references public.cz_merges (id) on delete cascade,
  key   text not null,
  item  text not null,
  uid   uuid not null references auth.users (id) on delete cascade,
  counted int not null,                           -- 这回从老账上认了多少
  added int not null,                             -- 真正加进新账的（一行最多 100000，顶到头就少加）
  was   jsonb,                                    -- 新账上原来那一行；空着 = 原来没有
  primary key (merge, key, item, uid)
);
create table if not exists public.cz_merge_notes (
  merge bigint not null references public.cz_merges (id) on delete cascade,
  note  bigint not null,
  uid   uuid not null references auth.users (id) on delete cascade,
  was   jsonb not null,
  primary key (merge, note)
);
alter table public.cz_merges enable row level security;
alter table public.cz_merge_players enable row level security;
alter table public.cz_merge_gifts enable row level security;
alter table public.cz_merge_notes enable row level security;
revoke all on public.cz_merges, public.cz_merge_players, public.cz_merge_gifts, public.cz_merge_notes from public, anon, authenticated;

-- ------------------------------------------------------------------ 搬家
-- 改行的时候把两个触发器关一下：cz_players_seen 会把“最后来的时间”盖成现在，搬家不算来过；cz_gifts_name 会顺手改名字。
-- 关触发器会锁住这两张表直到提交，所以搬到一半时没有人能插进来占门牌、捐东西。
create or replace function public.cz_merge_hush(p_off boolean) returns void
  language plpgsql security definer set search_path = '' as $$
declare t record;
begin
  for t in select tgname, tgrelid from pg_catalog.pg_trigger
           where (tgrelid, tgname) in (('public.cz_players'::regclass, 'cz_players_seen'), ('public.cz_gifts'::regclass, 'cz_gifts_name'))
           order by tgname loop
    execute format('alter table %s %s trigger %I', t.tgrelid::regclass, case when p_off then 'disable' else 'enable' end, t.tgname);
  end loop;
end; $$;

create or replace function public.cz_merge_towns(p_from text, p_into text) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare m bigint; p record; g record; s int := 0; v_was jsonb; v_add int; n_people int := 0; n_gifts int := 0; n_notes int := 0;
begin
  if p_from is null or p_into is null or p_from !~ '^T[1-9][0-9]{0,3}$' or p_from = p_into then raise exception '镇号不对：% → %', p_from, p_into; end if;
  if p_into <> 'T1' then raise exception '只有 T1 会长街，别的镇只有十户：%', p_into; end if;
  perform public.cz_merge_hush(true);
  insert into public.cz_merges (source, target) values (p_from, p_into) returning id into m;

  -- 人：按原来的门牌顺序，一个一个放进空着的号。先第 1 条街的前 12 个号，再第 2 条……
  for p in select * from public.cz_players where town = p_from order by slot loop
    select 10 + 20 * a + b into s from generate_series(0, 19) a, generate_series(0, 11) b
      where not exists (select 1 from public.cz_players q where q.town = p_into and q.slot = 10 + 20 * a + b) order by a, b limit 1;
    if s is null then raise exception '% 没有空房了', p_into; end if;
    insert into public.cz_merge_players (merge, uid, old_slot, new_slot, was) values (m, p.uid, p.slot, s, to_jsonb(p));
    update public.cz_players set town = p_into, slot = s where uid = p.uid;
    n_people := n_people + 1;
  end loop;

  -- 捐献的账：加过来，老账留着。以前并过的那一部分不再加
  for g in select f.key, f.item, f.uid, f.name, f.n - coalesce((select sum(x.counted) from public.cz_merge_gifts x join public.cz_merges y on y.id = x.merge
             where y.undone is null and y.source = p_from and y.target = p_into and x.key = f.key and x.item = f.item and x.uid = f.uid), 0)::int as n
           from public.cz_gifts f where f.town = p_from loop
    continue when g.n <= 0;
    select to_jsonb(t) into v_was from public.cz_gifts t where t.town = p_into and t.key = g.key and t.item = g.item and t.uid = g.uid;
    v_add := least(g.n, 100000 - coalesce((v_was ->> 'n')::int, 0));
    insert into public.cz_merge_gifts (merge, key, item, uid, counted, added, was) values (m, g.key, g.item, g.uid, g.n, v_add, v_was);
    insert into public.cz_gifts (town, key, item, uid, name, n) values (p_into, g.key, g.item, g.uid, g.name, v_add)
      on conflict (town, key, item, uid) do update set n = public.cz_gifts.n + excluded.n;
    n_gifts := n_gifts + 1;
  end loop;

  insert into public.cz_merge_notes (merge, note, uid, was) select m, n.id, n.uid, to_jsonb(n) from public.cz_notes n where n.town = p_from;
  update public.cz_notes set town = p_into where town = p_from;
  get diagnostics n_notes = row_count;

  if n_people + n_gifts + n_notes = 0 then delete from public.cz_merges where id = m; m := null; end if;     -- 没什么可搬的：不留空记录
  perform public.cz_merge_hush(false);
  return jsonb_build_object('ok', true, 'merge', m, 'people', n_people, 'gifts', n_gifts, 'notes', n_notes);
end; $$;

-- 搬回去：撤最近的那一次。搬家以后新捐的、新贴的、新来的人都留在大镇，只把当时搬过来的那一份拿回去
create or replace function public.cz_unmerge_towns(p_from text, p_into text) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare m bigint; b record; s int; n_people int := 0; n_gifts int := 0; n_notes int := 0;
begin
  select id into m from public.cz_merges where source = p_from and target = p_into and undone is null order by id desc limit 1;
  if m is null then return jsonb_build_object('ok', false, 'code', 'no_merge'); end if;
  perform public.cz_merge_hush(true);

  -- 人已经不在大镇的（删了号的）跳过。原来的门牌被后来的人住了，就给那个镇最小的空号；能回原位的先回，免得被挤
  for b in select x.uid, x.old_slot from public.cz_merge_players x join public.cz_players p on p.uid = x.uid and p.town = p_into where x.merge = m
           order by exists (select 1 from public.cz_players q where q.town = p_from and q.slot = x.old_slot), x.old_slot loop
    select i into s from generate_series(0, 9) i where not exists (select 1 from public.cz_players q where q.town = p_from and q.slot = i)
      order by (i = b.old_slot) desc, i limit 1;
    if s is null then raise exception '% 已经住满，搬不回去', p_from; end if;
    update public.cz_players set town = p_from, slot = s where uid = b.uid;
    n_people := n_people + 1;
  end loop;

  for b in select * from public.cz_merge_gifts where merge = m loop
    if b.was is null then
      delete from public.cz_gifts where town = p_into and key = b.key and item = b.item and uid = b.uid and n <= b.added;
    end if;
    update public.cz_gifts set n = greatest(0, n - b.added) where town = p_into and key = b.key and item = b.item and uid = b.uid and (b.was is not null or n > b.added);
    n_gifts := n_gifts + 1;
  end loop;

  update public.cz_notes n set town = p_from from public.cz_merge_notes x where x.merge = m and x.note = n.id and n.town = p_into;
  get diagnostics n_notes = row_count;

  update public.cz_merges set undone = now() where id = m;
  perform public.cz_merge_hush(false);
  return jsonb_build_object('ok', true, 'merge', m, 'people', n_people, 'gifts', n_gifts, 'notes', n_notes);
end; $$;

-- ------------------------------------------------------------------ 合并账号挑空房（bb-merge.sql）也要认得街上的门牌
-- 有了大镇（zhapiville-bigtown.sql）以后：T1 的门牌往街上长，已经并进 T1 的镇不再派人回去。bb-merge.sql 和 zhapiville-bigtown.sql 里各有一份，一个字不差，先跑哪份都行。
create or replace function public.bb_free_spot(p_town text, p_slot int) returns table (town text, slot int) language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare big boolean := to_regprocedure('public.cz_max_slot()') is not null; t0 text := p_town; s0 int := p_slot; k int := 12;
begin
  if p_town is null then return; end if;
  if big then      -- 分开写：没有大镇的时候这几张表都不在，不能写进同一句里
    if exists (select 1 from public.cz_merges m where m.source = p_town and m.undone is null) then t0 := 'T1'; s0 := null; end if;
  end if;
  if big and t0 = 'T1' and s0 > 9 and to_regclass('public.cz_town_plan') is not null then       -- 他原来住的那条街是什么排法，那个号还有没有房子
    select case w.plan #>> array['streets', (1 + (s0 - 10) / 20)::text, 'layout'] when 'one' then 15 when 'duo' then 18 else 12 end into k from public.cz_town_plan w where w.town = 'T1';
  end if;
  return query select g.t, s.n from (select t0 as t, 0 as o union all select 'T' || i, i from generate_series(1, 9999) i) g
    cross join lateral (select i as n from generate_series(0, 9) i
      union select 10 + 20 * a + b from generate_series(0, 19) a, generate_series(0, 11) b where big and g.t = 'T1'          -- 前 12 个号哪种排法都有房子
      union select s0 where big and g.t = 'T1' and s0 between 10 and 409 and (s0 - 10) % 20 < coalesce(k, 12)) s
    where not exists (select 1 from public.cz_players p where p.town = g.t and p.slot = s.n)
    order by g.o, (s.n = s0) desc nulls last, s.n limit 1;
end; $$;
revoke all on function public.bb_free_spot(text, int) from public, anon, authenticated;

-- 只有站长（service_role）叫得动
revoke all on function public.cz_merge_hush(boolean), public.cz_merge_towns(text, text), public.cz_unmerge_towns(text, text) from public, anon, authenticated;
grant execute on function public.cz_merge_towns(text, text), public.cz_unmerge_towns(text, text) to service_role;

notify pgrst, 'reload schema';
commit;
