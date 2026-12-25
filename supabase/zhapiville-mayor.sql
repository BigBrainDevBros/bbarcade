-- 扎啤小镇：村长。全镇（所有镇合起来）同时只有一位，一周一任，周一凌晨 4 点换人。
-- 只新建五张表 cz_mayor_*（其中一张是设置）和几个函数；不改任何已有的东西。可以重复运行。
-- 要排在这几份后面跑：cozyville.sql（cz_saves）、cozyville-town.sql（cz_players、cz_day）、zhapiville-names.sql（cz_text_ok、must_rename）。
-- 没跑这份之前网页照常：没有村长，也看不到入口。
--
-- 规矩都在数据库里，不信浏览器：
--   · 第一任由站长指定。认账号（uid），不认名字，改名、搬家都还是他。
--   · 要不要投票换人由 cz_mayor_set.vote_from 说了算：空着 = 不投票，一直是他；填第几周 = 从那一周的周末开始投。
--   · 投票：周六 04:00 到周一 04:00（和游戏里换日的点一样）。一个账号一票（主键兜底），关门前能改，不能投自己。
--   · 投票的人、被选的人：有门牌、注册满 3 天、满 3 级（60 经验）、名字没有等着改；被选的人还要 7 天内来过。现任不受前几条限制。
--     等级在玩家自己的云存档里，存档是浏览器写的，所以等级只能挡住随手开的小号；真正拦得住的是“注册满 3 天”和“一号一票”。
--   · 换人：票最多的当。不到 3 票就不换。同票时现任优先，再看谁先到那个票数。
--   · 谁投了谁没有任何人读得到，只给每人的总票数。
--   · 村长 3 天没来，由上次的第二名代班；村长一回来就还给他。
--   · 能做的只有两件：一天贴一条全镇公告（40 字，屏蔽词和聊天用同一份），一周挑一天开小活动（只能挑明天以后的，挑了不改）。
-- 换届不用定时任务：周一以后第一个来看的人，顺手把账结了（同一时间只有一个在结）。
-- 没有任何人能直接读写这几张表，都从函数走。
--
-- 第一任（只有还没有村长的时候才动）：
--   insert into public.cz_mayor_terms (week, uid, how) select public.cz_day() / 7, p.uid, 'named' from public.cz_players p where p.uid = '…' and not exists (select 1 from public.cz_mayor_terms);
-- 打开投票（下一个周末开始）：update public.cz_mayor_set set vote_from = public.cz_day() / 7 + 1;
-- 关掉投票：                  update public.cz_mayor_set set vote_from = null;
-- 手动换村长：                update public.cz_mayor_terms set uid = '…', how = 'named', votes = 0, deputy = null where week = public.cz_day() / 7;
-- 撤掉一条公告：              update public.cz_mayor_notes set down = true where day = …;
--
-- 撤销：drop function public.cz_mayor_view(), public.cz_mayor_ballot(), public.cz_mayor_vote(uuid), public.cz_mayor_note(text), public.cz_mayor_fest(int, text),
--                     public.cz_mayor_acting(), public.cz_mayor_term(), public.cz_mayor_bar(uuid), public.cz_mayor_xp(uuid);
--       drop table public.cz_mayor_fests, public.cz_mayor_notes, public.cz_mayor_votes, public.cz_mayor_terms, public.cz_mayor_set;

-- ------------------------------------------------------------------ 表
create table if not exists public.cz_mayor_set (
  id        boolean primary key default true check (id),   -- 只有一行
  vote_from int,                                           -- 从第几周开始投票；空 = 不投
  min_votes int not null default 3,
  min_days  int not null default 3,
  min_xp    int not null default 60,
  away_days int not null default 3
);
insert into public.cz_mayor_set (id) values (true) on conflict do nothing;

-- 每周一行：这一周谁是村长。认的是账号（auth.users），不是 cz_players 那一行
create table if not exists public.cz_mayor_terms (
  week   int primary key,                                  -- cz_day() / 7
  uid    uuid references auth.users (id) on delete set null,
  deputy uuid references auth.users (id) on delete set null,   -- 第二名
  votes  int not null default 0,
  how    text not null check (how in ('named', 'vote', 'stay'))   -- 指定的 / 选上的 / 票不够，留任
);
create table if not exists public.cz_mayor_votes (
  week  int not null,                                      -- 在哪一周投的（选的是下一周的）
  voter uuid not null references public.cz_players (uid) on delete cascade,
  pick  uuid not null references public.cz_players (uid) on delete cascade,
  at    bigint not null,
  primary key (week, voter),
  constraint cz_mayor_votes_self check (voter <> pick)
);
create index if not exists cz_mayor_votes_pick on public.cz_mayor_votes (week, pick);
create index if not exists cz_mayor_votes_voter on public.cz_mayor_votes (voter);
create index if not exists cz_mayor_votes_picked on public.cz_mayor_votes (pick);
create table if not exists public.cz_mayor_notes (
  day  int primary key,                                    -- 一天一条
  uid  uuid not null references auth.users (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 40),
  at   bigint not null,
  down boolean not null default false                      -- 撕下来了
);
create table if not exists public.cz_mayor_fests (
  week int primary key,                                    -- 一周一次
  day  int not null,
  kind text not null check (kind in ('rain', 'harvest', 'tide', 'firefly', 'ore', 'meteor', 'gold')),
  uid  uuid not null references auth.users (id) on delete cascade,
  at   bigint not null,
  constraint cz_mayor_fests_day check (day between week * 7 and week * 7 + 6)
);
alter table public.cz_mayor_set enable row level security;
alter table public.cz_mayor_terms enable row level security;
alter table public.cz_mayor_votes enable row level security;
alter table public.cz_mayor_notes enable row level security;
alter table public.cz_mayor_fests enable row level security;
revoke all on public.cz_mayor_set, public.cz_mayor_terms, public.cz_mayor_votes, public.cz_mayor_notes, public.cz_mayor_fests from public, anon, authenticated;

-- 第一任由站长指定：跑完这份再跑开头「第一任」那一句。没指定之前没有村长，入口也不出现

-- ------------------------------------------------------------------ 里头用的（网页叫不到）
-- 存档里的经验。读不出来当 0
create or replace function public.cz_mayor_xp(p_uid uuid) returns numeric
  language plpgsql stable security definer set search_path = '' as $$
declare raw text; v numeric;
begin
  select s.save ->> 'town.save.v1' into raw from public.cz_saves s where s.user_id = p_uid;
  if raw is null then return 0; end if;
  begin v := (raw::jsonb ->> 'xp')::numeric; exception when others then v := 0; end;
  return coalesce(v, 0);
end; $$;

-- 这个人能不能投、能不能被选：能 = null；不能 = no_player / rename / new / level
create or replace function public.cz_mayor_bar(p_uid uuid) returns text
  language plpgsql stable security definer set search_path = '' as $$
declare p record; s public.cz_mayor_set;
begin
  select * into s from public.cz_mayor_set;
  select c.created_at, c.must_rename into p from public.cz_players c where c.uid = p_uid;
  if not found then return 'no_player'; end if;
  if p.must_rename then return 'rename'; end if;
  if p.created_at > now() - make_interval(days => s.min_days) then return 'new'; end if;
  if public.cz_mayor_xp(p_uid) < s.min_xp then return 'level'; end if;
  return null;
end; $$;

-- 这一周的那一行。还没结到这一周就先结：一周一周往后推，上一周的票决定下一周
create or replace function public.cz_mayor_term() returns public.cz_mayor_terms
  language plpgsql security definer set search_path = '' as $$
declare
  v_week int := public.cz_day() / 7;
  t      public.cz_mayor_terms;
  s      public.cz_mayor_set;
  top    record;
  v_dep  uuid;
  w      int;
begin
  select * into t from public.cz_mayor_terms m where m.week = v_week;
  if found then return t; end if;
  perform pg_advisory_xact_lock(hashtextextended('cz_mayor', 0));
  select * into t from public.cz_mayor_terms m where m.week <= v_week order by m.week desc limit 1;
  if not found or t.week = v_week then return t; end if;
  select * into s from public.cz_mayor_set;
  for w in t.week + 1 .. v_week loop
    select x.* into top from (
      select v.pick, count(*)::int as n, max(v.at) as done from public.cz_mayor_votes v where v.week = w - 1 group by v.pick
    ) x order by x.n desc, (x.pick is not distinct from t.uid) desc, x.done, x.pick limit 1;
    if found and (top.n >= s.min_votes or t.uid is null) then
      v_dep := null;
      select x.pick into v_dep from (
        select v.pick, count(*) as n, max(v.at) as done from public.cz_mayor_votes v where v.week = w - 1 and v.pick <> top.pick group by v.pick
      ) x order by x.n desc, (x.pick is not distinct from t.uid) desc, x.done, x.pick limit 1;
      t := row(w, top.pick, v_dep, top.n, 'vote');
    else
      t := row(w, coalesce(t.uid, t.deputy), case when t.uid is null then null else t.deputy end, 0, 'stay');   -- 票不够：留任
    end if;
    insert into public.cz_mayor_terms (week, uid, deputy, votes, how) values (t.week, t.uid, t.deputy, t.votes, t.how);
  end loop;
  return t;
end; $$;

-- 现在管事的是谁：村长；他几天没来，第二名又在，就是第二名
create or replace function public.cz_mayor_acting() returns uuid
  language plpgsql security definer set search_path = '' as $$
declare t public.cz_mayor_terms := public.cz_mayor_term(); v_gone timestamptz;
begin
  select now() - make_interval(days => s.away_days) into v_gone from public.cz_mayor_set s;
  if exists (select 1 from public.cz_players p where p.uid = t.uid and p.seen_at > v_gone) then return t.uid; end if;
  if exists (select 1 from public.cz_players p where p.uid = t.deputy and p.seen_at > v_gone and not p.must_rename) then return t.deputy; end if;
  return t.uid;
end; $$;

-- ------------------------------------------------------------------ 网页用的
-- 谁是村长、公告、这周的小活动、投票开没开。大家隔几分钟问一次，所以只查几行
create or replace function public.cz_mayor_view() returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  me     uuid := (select auth.uid());
  v_day  int := public.cz_day();
  v_week int := public.cz_day() / 7;
  t      public.cz_mayor_terms;
  s      public.cz_mayor_set;
  act    uuid;
  v_note jsonb; v_fest jsonb; v_who jsonb; v_act jsonb;
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  t := public.cz_mayor_term(); act := public.cz_mayor_acting();
  select * into s from public.cz_mayor_set;
  select jsonb_build_object('uid', p.uid, 'name', p.name, 'look', p.look, 'town', p.town) into v_who from public.cz_players p where p.uid = t.uid;
  if act is distinct from t.uid then
    select jsonb_build_object('uid', p.uid, 'name', p.name, 'look', p.look, 'town', p.town) into v_act from public.cz_players p where p.uid = act;
  end if;
  -- 公告：最新的一条，贴三天；撕了的、不是现在管事那位（或村长本人）贴的不算
  select jsonb_build_object('day', n.day, 'uid', n.uid, 'text', n.text, 'at', n.at) into v_note from public.cz_mayor_notes n
    where n.day > v_day - 3 and n.day <= v_day and not n.down and n.uid in (t.uid, act) order by n.day desc limit 1;
  select jsonb_build_object('day', f.day, 'kind', f.kind) into v_fest from public.cz_mayor_fests f where f.week = v_week;
  return jsonb_build_object('ok', true, 'day', v_day, 'mayor', v_who, 'acting', v_act, 'how', t.how, 'votes', t.votes,
    'note', v_note, 'noted', exists (select 1 from public.cz_mayor_notes n where n.day = v_day), 'fest', v_fest,
    'vote_from', s.vote_from, 'voting', coalesce(v_week >= s.vote_from, false) and v_day % 7 >= 5,
    'voted', exists (select 1 from public.cz_mayor_votes v where v.week = v_week and v.voter = me));
end; $$;

-- 选票：能选谁、各有几票、我投了谁、我能不能投。打开面板才问
create or replace function public.cz_mayor_ballot() returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  me     uuid := (select auth.uid());
  v_day  int := public.cz_day();
  v_week int := public.cz_day() / 7;
  t      public.cz_mayor_terms;
  s      public.cz_mayor_set;
  v_open boolean;
  v_rows jsonb;
  v_min  uuid;
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  t := public.cz_mayor_term();
  select * into s from public.cz_mayor_set;
  v_open := coalesce(v_week >= s.vote_from, false) and v_day % 7 >= 5;
  if not v_open then return jsonb_build_object('ok', true, 'open', false, 'vote_from', s.vote_from); end if;
  select coalesce(jsonb_agg(jsonb_build_object('uid', c.uid, 'name', c.name, 'look', c.look, 'town', c.town, 'n', c.n) order by c.n desc, c.now_head desc, c.seen_at desc), '[]'::jsonb)
    into v_rows
    from (
      select p.uid, p.name, p.look, p.town, p.seen_at, coalesce(v.n, 0) as n, (p.uid is not distinct from t.uid) as now_head
      from public.cz_players p
      left join (select x.pick, count(*)::int as n from public.cz_mayor_votes x where x.week = v_week group by x.pick) v on v.pick = p.uid
      where v.n > 0 or p.uid = t.uid
        or (p.seen_at > now() - interval '7 days' and p.created_at <= now() - make_interval(days => s.min_days) and public.cz_mayor_bar(p.uid) is null)
      order by coalesce(v.n, 0) desc, (p.uid is not distinct from t.uid) desc, p.seen_at desc limit 300
    ) c;
  select v.pick into v_min from public.cz_mayor_votes v where v.week = v_week and v.voter = me;
  return jsonb_build_object('ok', true, 'open', true, 'vote_from', s.vote_from, 'rows', v_rows, 'mine', v_min, 'bar', public.cz_mayor_bar(me));
end; $$;

-- 投票 / 改投。回 {ok:true, pick} 或 {ok:false, code}：closed / self / no_pick（这个人现在不能选）/ no_player / rename / new / level
create or replace function public.cz_mayor_vote(p_pick uuid) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  me     uuid := (select auth.uid());
  v_day  int := public.cz_day();
  v_week int := public.cz_day() / 7;
  t      public.cz_mayor_terms;
  s      public.cz_mayor_set;
  v_bar  text;
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  select * into s from public.cz_mayor_set;
  if not (coalesce(v_week >= s.vote_from, false) and v_day % 7 >= 5) then return jsonb_build_object('ok', false, 'code', 'closed'); end if;
  v_bar := public.cz_mayor_bar(me);
  if v_bar is not null then return jsonb_build_object('ok', false, 'code', v_bar); end if;
  if p_pick = me then return jsonb_build_object('ok', false, 'code', 'self'); end if;
  t := public.cz_mayor_term();
  if p_pick is null or not exists (select 1 from public.cz_players p where p.uid = p_pick)
    or (p_pick is distinct from t.uid and (public.cz_mayor_bar(p_pick) is not null
        or not exists (select 1 from public.cz_players p where p.uid = p_pick and p.seen_at > now() - interval '7 days'))) then
    return jsonb_build_object('ok', false, 'code', 'no_pick');
  end if;
  insert into public.cz_mayor_votes as v (week, voter, pick, at) values (v_week, me, p_pick, public.cz_now_ms())
    on conflict (week, voter) do update set pick = excluded.pick, at = excluded.at where v.pick <> excluded.pick;   -- 再点一次同一个人：时间不往后挪
  return jsonb_build_object('ok', true, 'pick', p_pick);
end; $$;

-- 贴公告（一天一条）；传 null 就是把现在这条撕下来（撕了当天也不能再贴）
create or replace function public.cz_mayor_note(p_text text) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  me    uuid := (select auth.uid());
  t     text;
  v_day int := public.cz_day();
  v_at  bigint := public.cz_now_ms();
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  if public.cz_mayor_acting() is distinct from me then return jsonb_build_object('ok', false, 'code', 'not_mayor'); end if;
  if p_text is null then
    update public.cz_mayor_notes n set down = true where n.uid = me and n.day > v_day - 3;
    return jsonb_build_object('ok', true, 'note', null);
  end if;
  if (select p.must_rename from public.cz_players p where p.uid = me) then return jsonb_build_object('ok', false, 'code', 'rename'); end if;
  -- 和聊天、字条洗字的办法一样
  t := left(p_text, 400);
  t := regexp_replace(t, '[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\u00ad]', '', 'g');
  t := regexp_replace(t, '[\u0300-\u036f\u0483-\u0489\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]', '', 'g');
  t := regexp_replace(t, '[\u0001-\u001f\u007f-\u00a0\u2028\u2029\u2800\u3000\u3164\uffa0]', ' ', 'g');
  t := regexp_replace(t, '(https?://|www\.)\S+', '…', 'gi');
  t := btrim(regexp_replace(t, ' {2,}', ' ', 'g'));
  if t = '' then return jsonb_build_object('ok', false, 'code', 'empty'); end if;
  if char_length(t) > 40 then return jsonb_build_object('ok', false, 'code', 'too_long'); end if;
  if not public.cz_text_ok(t) then return jsonb_build_object('ok', false, 'code', 'bad_words'); end if;
  insert into public.cz_mayor_notes (day, uid, text, at) values (v_day, me, t, v_at) on conflict (day) do nothing;
  if not found then return jsonb_build_object('ok', false, 'code', 'today'); end if;
  return jsonb_build_object('ok', true, 'note', jsonb_build_object('day', v_day, 'uid', me, 'text', t, 'at', v_at));
end; $$;

-- 挑这周哪天开什么小活动：明天到这周日之间，一周一次，挑了不改
create or replace function public.cz_mayor_fest(p_day int, p_kind text) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  me     uuid := (select auth.uid());
  v_day  int := public.cz_day();
  v_week int := public.cz_day() / 7;
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  if public.cz_mayor_acting() is distinct from me then return jsonb_build_object('ok', false, 'code', 'not_mayor'); end if;
  if p_day is null or p_day <= v_day or p_day > v_week * 7 + 6 then return jsonb_build_object('ok', false, 'code', 'bad_day'); end if;
  if p_kind is null or p_kind not in ('rain', 'harvest', 'tide', 'firefly', 'ore', 'meteor', 'gold') then return jsonb_build_object('ok', false, 'code', 'bad_kind'); end if;
  insert into public.cz_mayor_fests (week, day, kind, uid, at) values (v_week, p_day, p_kind, me, public.cz_now_ms()) on conflict (week) do nothing;
  if not found then return jsonb_build_object('ok', false, 'code', 'picked'); end if;
  return jsonb_build_object('ok', true, 'fest', jsonb_build_object('day', p_day, 'kind', p_kind));
end; $$;

revoke all on function public.cz_mayor_xp(uuid), public.cz_mayor_bar(uuid), public.cz_mayor_term(), public.cz_mayor_acting() from public, anon, authenticated;
revoke all on function public.cz_mayor_view(), public.cz_mayor_ballot(), public.cz_mayor_vote(uuid), public.cz_mayor_note(text), public.cz_mayor_fest(int, text) from public, anon;
grant execute on function public.cz_mayor_view(), public.cz_mayor_ballot(), public.cz_mayor_vote(uuid), public.cz_mayor_note(text), public.cz_mayor_fest(int, text) to authenticated;
