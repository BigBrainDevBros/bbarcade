-- 扎啤小镇：镇规划。村长给全镇定的那几样：街名、街上的风景、房子怎么排、公共地上摆什么、要不要提前开下一条街。
-- 只新建两张表 cz_town_plan、cz_town_log 和三个函数；不改任何已有的东西，玩家那张表只读不写。可以重复运行。
-- 要排在这几份后面跑：cozyville-town.sql（cz_players）、zhapiville-names.sql（cz_text_ok）、zhapiville-mayor.sql（cz_mayor_acting）。
--   村长那份还没跑也能先跑这份：看得了，改的时候回 not_ready。
-- 没跑这份之前网页照常：全镇用本来的规划，村长按「定下来」会看到「还没开放」。
--
-- 规矩都在数据库里，不信浏览器：
--   · 只有现在管事的村长（代班的也算）、而且他就住在这个镇，才改得了。
--   · 只送改了的那几样（patch）。带着手里那一版的号来（p_rev）：中间有人改过就不收，先看新的。
--   · 能写的只有名单上的：街 1..20、风景 1..9、三种排法、八个位置、十二样摆件。街名 1..8 个字，过屏蔽词。
--   · 有人住的街不能换排法：门牌是照排法来的，换了他家就没了。
--   · 只能提前开一条：前面那条街还空着，就不能再往后开。
--   · 谁家的房子、地、院子、家具，这里一样都没有，规划碰不到。
--   · 改得太快会被挡：两次之间 2 秒，一个镇一小时 40 次。每次改了什么都记在 cz_town_log（一个镇留最近 200 条）。
-- 两张表登录了都能看，谁也不能直接写，只能从函数走。
--
-- 手动放回本来的样子：delete from public.cz_town_plan where town = 'T1';
-- 撤销：zhapiville-townplan-undo.sql

-- ------------------------------------------------------------------ 表
create table if not exists public.cz_town_plan (
  town    text primary key check (town ~ '^T[1-9][0-9]{0,3}$'),
  plan    jsonb not null default '{}'::jsonb,
  rev     int not null default 0,
  by_uid  uuid references auth.users (id) on delete set null,
  by_name text not null default '',
  at      timestamptz not null default now(),
  constraint cz_town_plan_size check (jsonb_typeof(plan) = 'object' and octet_length(plan::text) <= 8000)
);
create table if not exists public.cz_town_log (
  id      bigint generated always as identity primary key,
  town    text not null,
  rev     int not null,
  by_uid  uuid references auth.users (id) on delete set null,
  by_name text not null default '',
  patch   jsonb not null,
  at      timestamptz not null default now(),
  constraint cz_town_log_size check (octet_length(patch::text) <= 4000)
);
create index if not exists cz_town_log_town on public.cz_town_log (town, id desc);
create index if not exists cz_town_log_uid on public.cz_town_log (by_uid);
create index if not exists cz_town_plan_uid on public.cz_town_plan (by_uid);

alter table public.cz_town_plan enable row level security;
alter table public.cz_town_log enable row level security;
revoke all on public.cz_town_plan, public.cz_town_log from public, anon, authenticated;
grant select on public.cz_town_plan, public.cz_town_log to authenticated;
drop policy if exists cz_town_plan_read on public.cz_town_plan;
create policy cz_town_plan_read on public.cz_town_plan for select to authenticated using (true);
drop policy if exists cz_town_log_read on public.cz_town_log;
create policy cz_town_log_read on public.cz_town_log for select to authenticated using (true);

-- ------------------------------------------------------------------ 算
-- 现在修了几条街：和网页 src/data/homes.js 的 streetsFor 一个算法（中心镇 10 户，一条街占 20 个号；至少空着两户）
create or replace function public.cz_town_streets(p_town text, p_plan jsonb, out far int, out cur int)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_free int;      -- 修到这条街为止，一共空着几户
  v_n    int;
begin
  select coalesce(max(case when p.slot < 10 then 0 else 1 + (p.slot - 10) / 20 end), 0), 10 - count(distinct p.slot) filter (where p.slot < 10) into far, v_free from public.cz_players p where p.town = p_town;
  cur := least(20, greatest(far, coalesce((p_plan ->> 'open')::int, 0)));
  for s in 1..20 loop
    exit when s > cur and v_free >= 2;
    v_n := case p_plan #>> array['streets', s::text, 'layout'] when 'one' then 15 when 'duo' then 18 else 12 end;
    v_free := v_free + v_n - (select count(distinct p.slot) from public.cz_players p where p.town = p_town and p.slot >= 10 + 20 * (s - 1) and p.slot < 10 + 20 * (s - 1) + v_n);
    cur := greatest(cur, s);
  end loop;
end; $$;

-- ------------------------------------------------------------------ 看
create or replace function public.cz_town_view(p_town text) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  r public.cz_town_plan;
  l public.cz_town_log;
begin
  if (select auth.uid()) is null then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  select * into r from public.cz_town_plan t where t.town = p_town;
  if not found then return jsonb_build_object('ok', true, 'plan', '{}'::jsonb, 'rev', 0, 'last', null); end if;
  select * into l from public.cz_town_log g where g.town = p_town order by g.id desc limit 1;
  return jsonb_build_object('ok', true, 'plan', r.plan, 'rev', r.rev, 'last', case when l.id is null then null else jsonb_build_object(
    'name', coalesce((select p.name from public.cz_players p where p.uid = l.by_uid), l.by_name), 'patch', l.patch, 'at', floor(extract(epoch from l.at) * 1000)::bigint) end);
end; $$;

-- ------------------------------------------------------------------ 改
create or replace function public.cz_town_set(p_town text, p_patch jsonb, p_rev int) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  me     uuid := (select auth.uid());
  r      public.cz_town_plan;
  w      record;      -- 我在 cz_players 里的那一行
  c      record;      -- 现在修了几条街
  v_plan jsonb;
  v_done jsonb := '{}'::jsonb;      -- 真的写进去的那几样，记账用
  v_st   jsonb;
  k      text;
  f      text;
  v      jsonb;
  x      jsonb;
  t      text;
  n      int;
  v_top  int;
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  if to_regprocedure('public.cz_mayor_acting()') is null or to_regprocedure('public.cz_text_ok(text)') is null then return jsonb_build_object('ok', false, 'code', 'not_ready'); end if;
  if p_town is null or p_town !~ '^T[1-9][0-9]{0,3}$' or p_rev is null then return jsonb_build_object('ok', false, 'code', 'bad'); end if;
  select p.town, p.name, coalesce((to_jsonb(p) ->> 'must_rename')::boolean, false) as rename into w from public.cz_players p where p.uid = me;
  if not found or w.town is distinct from p_town or public.cz_mayor_acting() is distinct from me then return jsonb_build_object('ok', false, 'code', 'not_mayor'); end if;
  if w.rename then return jsonb_build_object('ok', false, 'code', 'rename'); end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or octet_length(p_patch::text) > 4000 or p_patch - array['open', 'streets', 'public'] <> '{}'::jsonb then return jsonb_build_object('ok', false, 'code', 'bad'); end if;

  perform pg_advisory_xact_lock(hashtextextended('cz_town_plan:' || p_town, 0));      -- 一个镇一次只改一份
  select * into r from public.cz_town_plan q where q.town = p_town;
  if p_rev <> coalesce(r.rev, 0) then return jsonb_build_object('ok', false, 'code', 'stale'); end if;
  if exists (select 1 from public.cz_town_log g where g.town = p_town and g.at > clock_timestamp() - interval '2 seconds')
    or (select count(*) from public.cz_town_log g where g.town = p_town and g.at > clock_timestamp() - interval '1 hour') >= 40 then return jsonb_build_object('ok', false, 'code', 'slow'); end if;
  v_plan := jsonb_build_object('v', 1, 'open', coalesce(r.plan -> 'open', '0'::jsonb), 'streets', coalesce(r.plan -> 'streets', '{}'::jsonb), 'public', coalesce(r.plan -> 'public', '{}'::jsonb));
  select * into c from public.cz_town_streets(p_town, v_plan);
  v_top := c.cur;

  -- 提前开街：最多比现在多一条，而且现在最后那条得有人住
  if p_patch ? 'open' then
    if jsonb_typeof(p_patch -> 'open') <> 'number' or (p_patch ->> 'open') !~ '^([0-9]|1[0-9]|20)$' then return jsonb_build_object('ok', false, 'code', 'bad'); end if;
    n := (p_patch ->> 'open')::int;
    if n > c.cur + 1 or (n > c.cur and c.far < c.cur) then return jsonb_build_object('ok', false, 'code', 'bad_open'); end if;
    v_plan := jsonb_set(v_plan, '{open}', to_jsonb(n)); v_done := v_done || jsonb_build_object('open', n); v_top := greatest(v_top, n);
  end if;

  -- 街：修好的和下一条能改
  if p_patch ? 'streets' then
    if jsonb_typeof(p_patch -> 'streets') <> 'object' then return jsonb_build_object('ok', false, 'code', 'bad'); end if;
    for k, v in select * from jsonb_each(p_patch -> 'streets') loop
      if k !~ '^([1-9]|1[0-9]|20)$' or jsonb_typeof(v) <> 'object' or v - array['name', 'look', 'layout'] <> '{}'::jsonb then return jsonb_build_object('ok', false, 'code', 'bad'); end if;
      n := k::int;
      if n > v_top + 1 then return jsonb_build_object('ok', false, 'code', 'bad_street'); end if;
      v_st := coalesce(v_plan #> array['streets', k], '{}'::jsonb);
      for f, x in select * from jsonb_each(v) loop
        if jsonb_typeof(x) <> 'null' then
          if f = 'name' then
            if jsonb_typeof(x) <> 'string' then return jsonb_build_object('ok', false, 'code', 'bad'); end if;
            -- 和聊天、公告洗字的办法一样
            t := left(x #>> '{}', 100);
            t := regexp_replace(t, '[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\u00ad]', '', 'g');
            t := regexp_replace(t, '[\u0300-\u036f\u0483-\u0489\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]', '', 'g');
            t := regexp_replace(t, '[\u0001-\u001f\u007f-\u00a0\u2028\u2029\u2800\u3000\u3164\uffa0]', ' ', 'g');
            t := btrim(regexp_replace(t, ' {2,}', ' ', 'g'));
            if char_length(t) not between 1 and 8 then return jsonb_build_object('ok', false, 'code', 'bad_name'); end if;
            if not public.cz_text_ok(t) then return jsonb_build_object('ok', false, 'code', 'bad_words'); end if;
            x := to_jsonb(t);
          elsif f = 'look' then
            if jsonb_typeof(x) <> 'number' or x::text !~ '^[1-9]$' then return jsonb_build_object('ok', false, 'code', 'bad'); end if;
          elsif jsonb_typeof(x) <> 'string' or (x #>> '{}') not in ('mix', 'one', 'duo') then return jsonb_build_object('ok', false, 'code', 'bad');
          end if;
        end if;
        if f = 'layout' and coalesce(x #>> '{}', 'mix') <> coalesce(v_st ->> 'layout', 'mix')
          and exists (select 1 from public.cz_players p where p.town = p_town and p.slot >= 10 + 20 * (n - 1) and p.slot < 10 + 20 * n) then return jsonb_build_object('ok', false, 'code', 'lived'); end if;
        v_st := case when jsonb_typeof(x) = 'null' then v_st - f else v_st || jsonb_build_object(f, x) end;
        v_done := v_done || jsonb_build_object('streets', coalesce(v_done -> 'streets', '{}'::jsonb) || jsonb_build_object(k, coalesce(v_done #> array['streets', k], '{}'::jsonb) || jsonb_build_object(f, x)));
      end loop;
      v_plan := case when v_st = '{}'::jsonb then v_plan #- array['streets', k] else jsonb_set(v_plan, array['streets', k], v_st) end;
    end loop;
  end if;

  -- 公共地上摆什么
  if p_patch ? 'public' then
    if jsonb_typeof(p_patch -> 'public') <> 'object' then return jsonb_build_object('ok', false, 'code', 'bad'); end if;
    for k, x in select * from jsonb_each(p_patch -> 'public') loop
      if k not in ('sq_nw', 'sq_ne', 'sq_sw', 'sq_se', 'park_w', 'park_s', 'park_e', 'park_n') then return jsonb_build_object('ok', false, 'code', 'bad'); end if;
      if jsonb_typeof(x) = 'null' then v_plan := v_plan #- array['public', k];
      elsif jsonb_typeof(x) = 'string' and (x #>> '{}') in ('flowers', 'topiary', 'fountain', 'statue', 'arbor', 'picnic', 'swing', 'lantern', 'windmill', 'chess', 'birdbath', 'empty') then v_plan := jsonb_set(v_plan, array['public', k], x);
      else return jsonb_build_object('ok', false, 'code', 'bad'); end if;
      v_done := v_done || jsonb_build_object('public', coalesce(v_done -> 'public', '{}'::jsonb) || jsonb_build_object(k, x));
    end loop;
  end if;

  if v_done = '{}'::jsonb or (r.town is not null and v_plan = r.plan) then return public.cz_town_view(p_town); end if;      -- 什么都没变：不记账
  insert into public.cz_town_plan as q (town, plan, rev, by_uid, by_name, at) values (p_town, v_plan, 1, me, w.name, clock_timestamp())
    on conflict (town) do update set plan = excluded.plan, rev = q.rev + 1, by_uid = excluded.by_uid, by_name = excluded.by_name, at = excluded.at returning * into r;
  insert into public.cz_town_log (town, rev, by_uid, by_name, patch, at) values (p_town, r.rev, me, w.name, v_done, r.at);
  delete from public.cz_town_log g where g.town = p_town and g.id <= (select o.id from public.cz_town_log o where o.town = p_town order by o.id desc offset 200 limit 1);
  return public.cz_town_view(p_town);
end; $$;

revoke all on function public.cz_town_streets(text, jsonb) from public, anon, authenticated;
revoke all on function public.cz_town_view(text), public.cz_town_set(text, jsonb, int) from public, anon;
grant execute on function public.cz_town_view(text), public.cz_town_set(text, jsonb, int) to authenticated;
