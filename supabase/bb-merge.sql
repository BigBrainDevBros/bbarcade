-- 合并账号：同一个人有两个号，把一个并进另一个，三个游戏的进度都留着。
-- 在 bb-rename.sql 之后跑（别的表也都要在）；可以重复跑。撤销：bb-merge-undo.sql。
--
-- 一共四步，玩家自己在 bbarcade 首页做完，谁也不能替别人做：
--   bb_merge_offer()                 用要并掉的那个号登录（刚输过密码）后叫，拿到一张 10 分钟、只能用一次的条子
--   bb_merge_look(条子)              用要留下的那个号叫：两边各有什么，给玩家看，什么都不改
--   bb_merge(条子, { house, run })   真的合并。house = 住谁家（'mine' 留下的号 / 'theirs' 并掉的号），run = 《长明》没演完的留哪一局
--   bb_merge_back(编号, 真的退吗)    30 天内反悔：两个号都回到合并那一刻。第二个参数是 false 时只说会怎样，不动手
-- 两个号的密码都对过，才拿得到条子又用得了条子：这就是“两个号都是我的”的证明。
--
-- 怎么并：
--   数得出来的加起来（铜板、经验、弹壳、背包、战绩、局数、胜场），记录取高的（最高分、最大的鱼、段位），
--   收集来的合在一起（涂装、刀、家具、小动物、手艺、信、好友），设置按留下的号。
--   镇上只能有一座房子：玩家挑一座；另一座里的家具收进背包，地里的庄稼换成种子，房子空出来给别人。
-- 合并以前两个号的样子整份记在 bb_merges.before 里，退回就照它来。并掉的号登录不了，名字还替它留着。
--
-- 出错的 code：auth 没登录 / fresh 要刚输过密码 / used 条子过期或用过 / self 同一个号 / dev 开发者的号 / banned 停用的号 /
--   merged 已经并掉的号 / often 30 天里并过 3 次 / busy 还有一边正玩着（最近 90 秒动过存档）/ broken 有一份存档读不懂 / late 过了 30 天 / none 没有这一次

begin;
set local lock_timeout = '3s';

create table if not exists public.bb_merge_tickets (
  hash text primary key,                                   -- 只存指纹，条子本身不落库
  uid  uuid not null references auth.users (id) on delete cascade,
  at   timestamptz not null default now()
);
create table if not exists public.bb_merges (
  id        bigint generated always as identity primary key,
  keep_uid  uuid not null references auth.users (id) on delete cascade,
  gone_uid  uuid not null references auth.users (id) on delete cascade,
  keep_name text not null,
  gone_name text not null,
  choices   jsonb not null default '{}',
  at        timestamptz not null default now(),
  undone_at timestamptz,
  before    jsonb not null,                                -- 合并以前两个号的样子
  moved     jsonb not null default '{}',                   -- 改挂到留下的号名下的行（原样）
  after     jsonb                                          -- 退回以前的样子：退错了还能人工找回来
);
create unique index if not exists bb_merges_gone on public.bb_merges (gone_uid) where undone_at is null;
create index if not exists bb_merges_keep on public.bb_merges (keep_uid, at);
alter table public.bb_merge_tickets enable row level security;
alter table public.bb_merges enable row level security;
revoke all on public.bb_merge_tickets, public.bb_merges from public, anon, authenticated;

-- ---------------------------------------------------------------- 小工具（都是纯计算）
create or replace function public.bb_num(j jsonb) returns numeric language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(j) = 'number' then (j #>> '{}')::numeric else 0 end; $$;
create or replace function public.bb_obj(j jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(j) = 'object' then j else '{}'::jsonb end; $$;
create or replace function public.bb_arr(j jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(j) = 'array' then j else '[]'::jsonb end; $$;
-- 两棵数字树并成一棵：how = 'sum' 加起来、'max' 取大的。不是数字的，留 a 的
create or replace function public.bb_tree(a jsonb, b jsonb, how text) returns jsonb
  language plpgsql immutable set search_path = '' as $$
declare k text; o jsonb;
begin
  if b is null or b = 'null'::jsonb then return a; end if;
  if a is null or a = 'null'::jsonb then return b; end if;
  if jsonb_typeof(a) = 'number' and jsonb_typeof(b) = 'number' then
    return to_jsonb(case when how = 'sum' then public.bb_num(a) + public.bb_num(b) else greatest(public.bb_num(a), public.bb_num(b)) end);
  end if;
  if jsonb_typeof(a) <> 'object' or jsonb_typeof(b) <> 'object' then return a; end if;
  o := a;
  for k in select jsonb_object_keys(b) loop o := jsonb_set(o, array[k], public.bb_tree(a -> k, b -> k, how)); end loop;
  return o;
end; $$;
-- 两个名单合成一个：先 a 后 b，一样的只留一次
create or replace function public.bb_union(a jsonb, b jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(v order by i), '[]'::jsonb) from (
    select v, min(i) as i from jsonb_array_elements(public.bb_arr(a) || public.bb_arr(b)) with ordinality t(v, i) group by v) x; $$;
-- 存在字符串里的 JSON；空的当 {}，写坏了的报错
create or replace function public.bb_parse(p text) returns jsonb language plpgsql immutable set search_path = '' as $$
begin
  if p is null or p = '' then return '{}'::jsonb; end if;
  return public.bb_obj(p::jsonb);
exception when others then raise exception 'broken save' using errcode = 'BB001';
end; $$;

-- ---------------------------------------------------------------- FaceOff：a 留下的号，b 并掉的号（profiles.data）
create or replace function public.bb_merge_fo(a jsonb, b jsonb, w public.wallets, nm text) returns jsonb
  language plpgsql immutable set search_path = '' as $$
declare o jsonb; x jsonb; y jsonb; r jsonb; s jsonb;
begin
  a := public.bb_obj(a); b := public.bb_obj(b);
  o := (b - 'sync' - 'undo') || a;
  if a ? 'career' or b ? 'career' then o := o || jsonb_build_object('career', public.bb_tree(a -> 'career', b -> 'career', 'sum')); end if;
  if a ? 'tut' or b ? 'tut' then o := o || jsonb_build_object('tut', public.bb_obj(b -> 'tut') || public.bb_obj(a -> 'tut')); end if;
  o := o || jsonb_build_object('paints', public.bb_union(a -> 'paints', b -> 'paints'), 'knives', public.bb_union(a -> 'knives', b -> 'knives'));
  if w.user_id is not null then o := o || jsonb_build_object('shells', w.shells, 'earned', w.earned);
  else o := o || jsonb_build_object('shells', public.bb_num(a -> 'shells') + public.bb_num(b -> 'shells'), 'earned', public.bb_num(a -> 'earned') + public.bb_num(b -> 'earned')); end if;
  if coalesce(b #>> '{sign,last}', '') > coalesce(a #>> '{sign,last}', '') then o := jsonb_set(o, '{sign}', b -> 'sign'); end if;
  -- 段位：整份跟着分高的那个号（分数要和它自己的战绩对得上，不能两边相加），最高段位取高的，统计加起来
  x := a -> 'acct'; y := b -> 'acct';
  if jsonb_typeof(y #> '{rank,rp}') = 'number' then
    if jsonb_typeof(x #> '{rank,rp}') is distinct from 'number' then r := y;
    else
      r := case when public.bb_num(y #> '{rank,rp}') > public.bb_num(x #> '{rank,rp}') then y else x end;
      s := public.bb_tree(x -> 'stats', y -> 'stats', 'sum');
      if s ? 'streak' then s := s || jsonb_build_object('streak', coalesce(r #> '{stats,streak}', '0'::jsonb)); end if;
      if s ? 'bestStreak' then s := s || jsonb_build_object('bestStreak', greatest(public.bb_num(x #> '{stats,bestStreak}'), public.bb_num(y #> '{stats,bestStreak}'))); end if;
      r := r || jsonb_strip_nulls(jsonb_build_object('id', x -> 'id', 'sk', x -> 'sk', 'face', x -> 'face')) || jsonb_build_object('stats', s, 'updatedAt', greatest(public.bb_num(x -> 'updatedAt'), public.bb_num(y -> 'updatedAt')) + 1);
      r := jsonb_set(r, '{rank,peak}', to_jsonb(greatest(public.bb_num(x #> '{rank,peak}'), public.bb_num(y #> '{rank,peak}'))));
    end if;
    o := jsonb_set(o, '{acct}', r || jsonb_build_object('name', nm));
  end if;
  -- 僵尸模式：最近 50 局、最好的一局、每天最好的一次；没打完的一局留下的号优先
  x := public.bb_obj(a -> 'zm'); y := public.bb_obj(b -> 'zm');
  if x <> '{}' or y <> '{}' then
    s := y || x;
    if x ? 'rec' and y ? 'rec' then
      s := s || jsonb_build_object('rec', public.bb_obj(x -> 'rec') || jsonb_strip_nulls(jsonb_build_object(
        'runs', (select coalesce(jsonb_agg(v order by v ->> 'date' desc nulls last), '[]'::jsonb) from (select v from jsonb_array_elements(public.bb_union(x #> '{rec,runs}', y #> '{rec,runs}')) v order by v ->> 'date' desc nulls last limit 50) q),
        'best', case when public.bb_num(y #> '{rec,best,wave}') > public.bb_num(x #> '{rec,best,wave}') then y #> '{rec,best}' else coalesce(nullif(x #> '{rec,best}', 'null'), y #> '{rec,best}') end)));
    end if;
    if x ? 'day' and y ? 'day' then
      s := s || jsonb_build_object('day', (select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from (
        select k, case when p is null then q when q is null then p else
            (case when (public.bb_num(q -> 'wave'), public.bb_num(q -> 'kills')) > (public.bb_num(p -> 'wave'), public.bb_num(p -> 'kills')) then q else p end) || jsonb_build_object('tries', public.bb_num(p -> 'tries') + public.bb_num(q -> 'tries')) end as v
        from (select k, x -> 'day' -> k as p, y -> 'day' -> k as q from jsonb_object_keys(public.bb_obj(x -> 'day') || public.bb_obj(y -> 'day')) k order by k desc limit 60) d) e));
    end if;
    o := jsonb_set(o, '{zm}', s);
  end if;
  -- 一行最多 64 KB：装不下先放掉回放细节，再放掉没打完的那一局
  if octet_length(o::text) > 58000 then o := o - 'telemetry'; end if;
  if octet_length(o::text) > 58000 then o := o #- '{zm,run}'; end if;
  return o;
end; $$;

-- ---------------------------------------------------------------- 《长明》的戏牌（cm_saves.profile）
create or replace function public.bb_merge_cm(a jsonb, b jsonb, nm text) returns jsonb
  language plpgsql immutable set search_path = '' as $$
declare o jsonb; top jsonb; k text; da jsonb; db jsonb;
begin
  a := public.bb_obj(a); b := public.bb_obj(b);
  if b = '{}' then return a; end if;
  o := (b - 'undo') || a;
  foreach k in array array['runs', 'wins'] loop o := o || jsonb_build_object(k, least(1000000, public.bb_num(a -> k) + public.bb_num(b -> k))); end loop;
  top := case when public.bb_num(b -> 'best') > public.bb_num(a -> 'best') then b else a end;
  foreach k in array array['best', 'bestFloor', 'bestWon'] loop o := o || jsonb_build_object(k, coalesce(top -> k, '0'::jsonb)); end loop;
  foreach k in array array['asc', 'bestAsc', 'at'] loop if a ? k or b ? k then o := o || jsonb_build_object(k, greatest(public.bb_num(a -> k), public.bb_num(b -> k))); end if; end loop;
  da := nullif(a -> 'daily', 'null'); db := nullif(b -> 'daily', 'null');
  if db is not null and (da is null or (db ->> 'day', public.bb_num(db -> 'score')) > (da ->> 'day', public.bb_num(da -> 'score'))) then o := o || jsonb_build_object('daily', db); end if;
  if coalesce(a ->> 'name', '') = '' then o := o || jsonb_build_object('name', nm); end if;
  return o;
end; $$;

-- ---------------------------------------------------------------- 扎啤小镇的存档：s 住的那座房子那份，t 另一份
create or replace function public.bb_merge_cz(s jsonb, t jsonb, a uuid, b uuid, nm text) returns jsonb
  language plpgsql immutable set search_path = '' as $$
declare
  o jsonb; x jsonb; y jsonb; m jsonb; inv jsonb; k text; j jsonb; mine text := a::text; gone text := b::text;
begin
  o := t || s;
  -- 主存档
  x := public.bb_parse(s ->> 'town.save.v1'); y := public.bb_parse(t ->> 'town.save.v1');
  m := case when x = '{}' then y else x end;
  if x <> '{}' and y <> '{}' then
    m := m || jsonb_build_object(
      'coins', least(99999999, floor(greatest(0, public.bb_num(x -> 'coins')) + greatest(0, public.bb_num(y -> 'coins')))),
      'xp', greatest(0, public.bb_num(x -> 'xp')) + greatest(0, public.bb_num(y -> 'xp')),
      'stats', public.bb_tree(public.bb_obj(x -> 'stats'), public.bb_obj(y -> 'stats'), 'sum'),
      'best', public.bb_tree(public.bb_obj(x -> 'best'), public.bb_obj(y -> 'best'), 'max'),
      'craftUp', public.bb_tree(public.bb_obj(x -> 'craftUp'), public.bb_obj(y -> 'craftUp'), 'max'),
      'learned', public.bb_union(x -> 'learned', public.bb_union(y -> 'learned', y -> 'crafts')),
      'perks', public.bb_union(x -> 'perks', y -> 'perks'),
      'wardrobe', jsonb_build_object('shirt', public.bb_union(x #> '{wardrobe,shirt}', y #> '{wardrobe,shirt}'), 'pants', public.bb_union(x #> '{wardrobe,pants}', y #> '{wardrobe,pants}'), 'hat', public.bb_union(x #> '{wardrobe,hat}', y #> '{wardrobe,hat}')),
      'story', public.bb_obj(x -> 'story') || jsonb_build_object('read', public.bb_union(x #> '{story,read}', y #> '{story,read}')));
    if jsonb_typeof(y -> 'createdAt') = 'number' then m := m || jsonb_build_object('createdAt', least(coalesce((x ->> 'createdAt')::numeric, 9e15), public.bb_num(y -> 'createdAt'))); end if;
    if x -> 'crafts' is null or jsonb_array_length(public.bb_arr(x -> 'crafts')) = 0 then m := m || jsonb_build_object('crafts', public.bb_arr(y -> 'crafts'), 'learned', public.bb_union(x -> 'learned', y -> 'learned')); end if;
    if coalesce(x -> 'xmas', 'null') = 'null' and y ? 'xmas' then m := m || jsonb_build_object('xmas', y -> 'xmas'); end if;
    if public.bb_obj(x -> 'season') -> 'id' = public.bb_obj(y -> 'season') -> 'id' then m := jsonb_set(m, '{season,score}', to_jsonb(public.bb_num(x #> '{season,score}') + public.bb_num(y #> '{season,score}'))); end if;
    if y ? 'party' then m := jsonb_set(m || jsonb_build_object('party', public.bb_obj(m -> 'party')), '{party,best}', public.bb_tree(public.bb_obj(x #> '{party,best}'), public.bb_obj(y #> '{party,best}'), 'max')); end if;
    -- 背包：两边的加上另一座房子里的家具（床和衣柜每家都有，不算）和地里还长着的庄稼（换回种子）
    inv := public.bb_tree(public.bb_obj(x -> 'inv'), public.bb_obj(y -> 'inv'), 'sum');
    for k in select i ->> 'id' from jsonb_array_elements(public.bb_arr(y #> '{home,items}')) i where i ->> 'id' not in ('f_bed', 'f_wardrobe')
      union all select 'seed_' || (c.value #>> '{crop,id}') from jsonb_each(public.bb_obj(y #> '{plot,cells}')) c where c.value #>> '{crop,id}' is not null
    loop inv := inv || jsonb_build_object(k, public.bb_num(inv -> k) + 1); end loop;
    m := m || jsonb_build_object('inv', (select coalesce(jsonb_object_agg(e.key, least(9999, floor(public.bb_num(e.value)))), '{}'::jsonb) from jsonb_each(inv) e where public.bb_num(e.value) >= 1));
    -- 小动物：一样的只留一只；另一边窝里的蛋排到队里
    if y ? 'pet' then
      j := public.bb_obj(x -> 'pet');
      m := m || jsonb_build_object('pet', j || jsonb_build_object(
        'own', (select coalesce(jsonb_agg(v order by i), '[]'::jsonb) from (select distinct on (v ->> 'id', v ->> 'c') v, i from jsonb_array_elements(public.bb_arr(j -> 'own') || public.bb_arr(y #> '{pet,own}')) with ordinality t(v, i) order by v ->> 'id', v ->> 'c', i) q),
        'next', public.bb_arr(j -> 'next') || case when y #>> '{pet,egg,kind}' is not null and (y #>> '{pet,egg,kind}' <> 'plain') then jsonb_build_array(y #> '{pet,egg,kind}') else '[]'::jsonb end || public.bb_arr(y #> '{pet,next}'),
        'bank', least(99, public.bb_num(j -> 'bank') + public.bb_num(y #> '{pet,bank}') + public.bb_num(y #> '{pet,egg,warm}'))));
      if public.bb_num(m #> '{pet,out}') < 0 and jsonb_array_length(m #> '{pet,own}') > 0 then m := jsonb_set(m, '{pet,out}', '0'); end if;
    end if;
  end if;
  if m <> '{}' then o := o || jsonb_build_object('town.save.v1', (m || jsonb_build_object('uid', mine, 'name', nm))::text); end if;
  -- 好友、捐过的工程、请来的人
  x := public.bb_parse(s ->> 'town.social.v1'); y := public.bb_parse(t ->> 'town.social.v1');
  if x <> '{}' or y <> '{}' then
    j := y || x || jsonb_build_object(
      'friends', (public.bb_union(x -> 'friends', y -> 'friends') - mine) - gone,
      'invited', (public.bb_union(x -> 'invited', y -> 'invited') - mine) - gone,
      'project', public.bb_obj(x -> 'project') || jsonb_build_object('gifts', public.bb_tree(public.bb_obj(x #> '{project,gifts}'), public.bb_obj(y #> '{project,gifts}'), 'sum')),
      'signed', public.bb_obj(y -> 'signed') || public.bb_obj(x -> 'signed'));
    if public.bb_obj(x -> 'folk') <> '{}' or public.bb_obj(y -> 'folk') <> '{}' then j := j || jsonb_build_object('folk', ((public.bb_obj(y -> 'folk') || public.bb_obj(x -> 'folk')) - mine) - gone); end if;
    o := o || jsonb_build_object('town.social.v1', j::text);
  end if;
  -- 算过的账、没领的货款：两边都算，免得哪一笔算两遍或者漏掉
  x := public.bb_parse(s ->> 'town.ops.v1'); y := public.bb_parse(t ->> 'town.ops.v1');
  if x <> '{}' or y <> '{}' then
    j := jsonb_build_object('done', public.bb_union(x -> 'done', y -> 'done'), 'past', public.bb_union(x -> 'past', y -> 'past'));
    if public.bb_num(x -> 'since') > 0 or public.bb_num(y -> 'since') > 0 then j := j || jsonb_build_object('since', least(nullif(public.bb_num(x -> 'since'), 0), nullif(public.bb_num(y -> 'since'), 0))); end if;
    o := o || jsonb_build_object('town.ops.v1', j::text);
  end if;
  x := public.bb_parse(s ->> 'town.sales.v1'); y := public.bb_parse(t ->> 'town.sales.v1');
  if x <> '{}' or y <> '{}' then
    o := o || jsonb_build_object('town.sales.v1', (x || jsonb_build_object('pending', public.bb_arr(x -> 'pending') || public.bb_arr(y -> 'pending'), 'done', public.bb_union(x -> 'done', y -> 'done')))::text);
  end if;
  return o;
end; $$;

-- ---------------------------------------------------------------- 挂在账号名下的行
-- 哪些表的哪一栏写着是谁的。表还没建（村长那几张）就跳过
create or replace function public.bb_merge_tabs() returns table (tab text, col text) language sql immutable set search_path = '' as $$
  values ('wallet_log', 'user_id'), ('gift_claims', 'user_id'), ('tickets', 'user_id'), ('cheat_reports', 'reporter'), ('cheat_reports', 'suspect'),
    ('cz_ops', 'uid'), ('cz_sales', 'seller'), ('cz_xmas', 'uid'), ('cz_chat', 'uid'), ('cz_notes', 'uid'), ('cz_listings', 'seller'),
    ('cz_post', 'to_uid'), ('cz_post', 'from_uid'), ('cz_signs', 'to_uid'), ('cz_signs', 'from_uid'), ('cz_helps', 'to_uid'), ('cz_helps', 'from_uid'),
    ('cz_stalls', 'uid'), ('cz_tickets', 'uid'), ('cz_wild', 'uid'),
    ('cz_mayor_votes', 'voter'), ('cz_mayor_votes', 'pick'), ('cz_mayor_terms', 'uid'), ('cz_mayor_terms', 'deputy'), ('cz_mayor_notes', 'uid'), ('cz_mayor_fests', 'uid'); $$;

-- 把一栏里的 p_from 换成 p_to。撞车的（同一天给同一家塞过信）换不过去就删掉，原样记下来
create or replace function public.bb_move(p_tab text, p_col text, p_from uuid, p_to uuid) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare r record; moved jsonb := '[]'; dropped jsonb := '[]';
begin
  if to_regclass('public.' || p_tab) is null then return null; end if;
  for r in execute format('select t.ctid as c, to_jsonb(t) as j from public.%I t where t.%I = $1', p_tab, p_col) using p_from loop
    begin
      execute format('update public.%I set %I = $1 where ctid = $2', p_tab, p_col) using p_to, r.c;
      moved := moved || r.j;
    exception when unique_violation or check_violation then
      execute format('delete from public.%I where ctid = $1', p_tab) using r.c;
      dropped := dropped || r.j;
    end;
  end loop;
  if moved = '[]' and dropped = '[]' then return null; end if;
  return jsonb_build_object('tab', p_tab, 'col', p_col, 'moved', moved, 'dropped', dropped);
end; $$;
-- 换回去：当时换过来、现在还在的那些；当时撞车删掉的补回来
create or replace function public.bb_move_back(p jsonb, p_from uuid, p_to uuid) returns void
  language plpgsql volatile security definer set search_path = '' as $$
declare t text := p ->> 'tab'; c text := p ->> 'col'; pk text[]; j jsonb; w jsonb; cols text;
begin
  if to_regclass('public.' || t) is null then return; end if;
  select array_agg(a.attname::text) into pk from pg_catalog.pg_index i join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey) where i.indrelid = to_regclass('public.' || t) and i.indisprimary;
  for j in select jsonb_array_elements(p -> 'moved') loop
    select jsonb_object_agg(k, case when k = c then to_jsonb(p_from) else j -> k end) into w from unnest(pk) k;
    begin execute format('update public.%I x set %I = $1 where x.%I = $2 and to_jsonb(x) @> $3', t, c, c) using p_to, p_from, w;
    exception when unique_violation or check_violation then null; end;
  end loop;
  select string_agg(quote_ident(a.attname), ',') into cols from pg_catalog.pg_attribute a where a.attrelid = to_regclass('public.' || t) and a.attnum > 0 and not a.attisdropped and a.attgenerated = '';
  for j in select jsonb_array_elements(p -> 'dropped') loop
    begin execute format('insert into public.%I (%s) overriding system value select %s from jsonb_populate_record(null::public.%I, $1) on conflict do nothing', t, cols, cols, t) using j;
    exception when foreign_key_violation or check_violation or raise_exception then null; end;
  end loop;
end; $$;

-- 一个号在各张“一个账号一行”的表里的样子
create or replace function public.bb_rows(p uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'profiles', (select to_jsonb(t) from public.profiles t where t.id = p),
    'wallets', (select to_jsonb(t) from public.wallets t where t.user_id = p),
    'cm_saves', (select to_jsonb(t) from public.cm_saves t where t.user_id = p),
    'cm_board', (select to_jsonb(t) from public.cm_board t where t.user_id = p),
    'cz_saves', (select to_jsonb(t) from public.cz_saves t where t.user_id = p),
    'cz_players', (select to_jsonb(t) from public.cz_players t where t.uid = p),
    'cz_gifts', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.cz_gifts t where t.uid = p),
    'invited', (select coalesce(jsonb_agg(t.uid), '[]'::jsonb) from public.cz_players t where t.invited_by = p)); $$;

-- 给玩家看的：这个号里有什么
create or replace function public.bb_card(p uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb := public.bb_rows(p); d jsonb; c jsonb; m jsonb; pl jsonb;
begin
  d := public.bb_obj(r #> '{profiles,data}'); c := public.bb_parse(r #>> '{cz_saves,save,town.save.v1}'); m := public.bb_obj(r #> '{cm_saves,profile}'); pl := public.bb_obj(r -> 'cz_players');
  return jsonb_build_object('name', r #> '{profiles,username}', 'since', r #> '{profiles,created_at}',
    'fo', case when d = '{}' and nullif(r -> 'wallets', 'null') is null then null else jsonb_build_object(
      'matches', greatest(public.bb_num(d #> '{career,matches}'), public.bb_num(d #> '{acct,stats,matches}')), 'kills', public.bb_num(d #> '{career,kills}'), 'rp', public.bb_num(d #> '{acct,rank,rp}'),
      'shells', coalesce(r #> '{wallets,shells}', to_jsonb(public.bb_num(d -> 'shells'))), 'paints', jsonb_array_length(public.bb_arr(coalesce(r #> '{wallets,paints}', d -> 'paints'))), 'knives', jsonb_array_length(public.bb_arr(coalesce(r #> '{wallets,knives}', d -> 'knives'))),
      'wave', public.bb_num(d #> '{zm,rec,best,wave}')) end,
    'cm', case when m = '{}' then null else jsonb_build_object('runs', public.bb_num(m -> 'runs'), 'wins', public.bb_num(m -> 'wins'), 'best', public.bb_num(m -> 'best'), 'run', coalesce(r #>> '{cm_saves,run}', '') <> '') end,
    'cz', case when c = '{}' and pl = '{}' then null else jsonb_build_object('xp', greatest(0, public.bb_num(c -> 'xp')), 'coins', greatest(0, public.bb_num(c -> 'coins')), 'pets', jsonb_array_length(public.bb_arr(c #> '{pet,own}')),
      'things', (select count(*) from jsonb_array_elements(public.bb_arr(c #> '{home,items}')) i where i ->> 'id' not in ('f_bed', 'f_wardrobe')), 'town', pl -> 'town', 'slot', pl -> 'slot') end);
end; $$;

-- ---------------------------------------------------------------- 第一步：要并掉的号开条子
create or replace function public.bb_merge_offer() returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := auth.uid(); t text; amr jsonb; at0 numeric;
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'auth'); end if;
  -- 要刚输过密码：别人的号开着没关，不能拿去并掉
  amr := nullif(current_setting('request.jwt.claims', true), '')::jsonb -> 'amr';
  select max(public.bb_num(e -> 'timestamp')) into at0 from jsonb_array_elements(public.bb_arr(amr)) e where e ->> 'method' = 'password';
  if at0 is null or at0 < extract(epoch from now()) - 600 then return jsonb_build_object('ok', false, 'code', 'fresh'); end if;
  if exists (select 1 from public.bb_merges where gone_uid = me and undone_at is null) then return jsonb_build_object('ok', false, 'code', 'merged'); end if;
  if exists (select 1 from public.profiles where id = me and is_dev) then return jsonb_build_object('ok', false, 'code', 'dev'); end if;
  if exists (select 1 from public.profiles where id = me and banned) then return jsonb_build_object('ok', false, 'code', 'banned'); end if;
  t := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  delete from public.bb_merge_tickets where uid = me or at < now() - interval '1 hour';
  insert into public.bb_merge_tickets (hash, uid) values (encode(sha256(convert_to(t, 'UTF8')), 'hex'), me);
  return jsonb_build_object('ok', true, 'ticket', t);
end; $$;

-- 这张条子能不能用：能用时 uid = 要并掉的号
create or replace function public.bb_merge_check(me uuid, p_ticket text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare them uuid;
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'auth'); end if;
  select uid into them from public.bb_merge_tickets where hash = encode(sha256(convert_to(coalesce(p_ticket, ''), 'UTF8')), 'hex') and at > now() - interval '10 minutes';
  if them is null then return jsonb_build_object('ok', false, 'code', 'used'); end if;
  if them = me then return jsonb_build_object('ok', false, 'code', 'self'); end if;
  if (select count(*) from public.profiles where id in (me, them)) <> 2 then return jsonb_build_object('ok', false, 'code', 'auth'); end if;
  if exists (select 1 from public.profiles where id in (me, them) and is_dev) then return jsonb_build_object('ok', false, 'code', 'dev'); end if;
  if exists (select 1 from public.profiles where id in (me, them) and banned) then return jsonb_build_object('ok', false, 'code', 'banned'); end if;
  if exists (select 1 from public.bb_merges where gone_uid in (me, them) and undone_at is null) then return jsonb_build_object('ok', false, 'code', 'merged'); end if;
  if (select count(*) from public.bb_merges where keep_uid = me and at > now() - interval '30 days') >= 3 then return jsonb_build_object('ok', false, 'code', 'often'); end if;
  return jsonb_build_object('ok', true, 'uid', them);
end; $$;
-- 90 秒内动过存档：多半还开着
create or replace function public.bb_busy(p uuid) returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(g), '{}') from (
    select 'faceoff' as g from public.profiles where id = p and updated_at between now() - interval '90 seconds' and now() + interval '5 seconds' and data <> '{}'
    union all select 'changming' from public.cm_saves where user_id = p and updated_at > now() - interval '90 seconds'
    union all select 'zhapiville' where exists (select 1 from public.cz_saves where user_id = p and updated_at > now() - interval '90 seconds') or exists (select 1 from public.cz_players where uid = p and seen_at > now() - interval '90 seconds' and scene <> '')) x; $$;

create or replace function public.bb_merge_look(p_ticket text) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := auth.uid(); c jsonb; them uuid;
begin
  c := public.bb_merge_check(me, p_ticket);
  if not (c ->> 'ok')::boolean then return c; end if;
  them := (c ->> 'uid')::uuid;
  return jsonb_build_object('ok', true, 'mine', public.bb_card(me), 'theirs', public.bb_card(them), 'busy', to_jsonb(public.bb_busy(me) || public.bb_busy(them)));
exception when sqlstate 'BB001' then return jsonb_build_object('ok', false, 'code', 'broken');
end; $$;

-- ---------------------------------------------------------------- 房子：在一个肯定没人住的地方腾挪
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

create or replace function public.bb_board(p uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
declare s jsonb; d jsonb; nm text;
begin
  select public.bb_obj(profile) into s from public.cm_saves where user_id = p;
  if s is null or s = '{}' or not (public.bb_num(s -> 'best') > 0 or nullif(s -> 'daily', 'null') is not null) then return; end if;
  select username into nm from public.profiles where id = p;
  d := case when s #>> '{daily,day}' ~ '^\d{8}$' then s -> 'daily' end;
  insert into public.cm_board (user_id, name, sigil, best, best_floor, best_won, wins, runs, daily_day, daily_score, daily_floor, daily_won)
  values (p, left(coalesce(nullif(s ->> 'name', ''), nm), 24), left(coalesce(nullif(s ->> 'sigil', ''), '影'), 2), public.fo_num(s -> 'best', 0, 99999), public.fo_num(s -> 'bestFloor', 0, 99), coalesce(s ->> 'bestWon', '0') not in ('0', 'false'),
    public.fo_num(s -> 'wins', 0, 1000000), public.fo_num(s -> 'runs', 0, 1000000), d ->> 'day', public.fo_num(d -> 'score', 0, 99999), public.fo_num(d -> 'floor', 0, 99), coalesce(d ->> 'won', '0') not in ('0', 'false'))
  on conflict (user_id) do update set name = excluded.name, sigil = excluded.sigil, best = excluded.best, best_floor = excluded.best_floor, best_won = excluded.best_won, wins = excluded.wins, runs = excluded.runs,
    daily_day = excluded.daily_day, daily_score = excluded.daily_score, daily_floor = excluded.daily_floor, daily_won = excluded.daily_won;
end; $$;

-- ---------------------------------------------------------------- 合并
create or replace function public.bb_merge(p_ticket text, p_choices jsonb default '{}') returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); them uuid; c jsonb; a jsonb; b jsonb; mv jsonb := '[]'; w public.wallets%rowtype; bp public.cz_players%rowtype; ap public.cz_players%rowtype;
  nm text; house text; j jsonb; x record; pa jsonb; pb jsonb; mid bigint; ts bigint;
begin
  c := public.bb_merge_check(me, p_ticket);
  if not (c ->> 'ok')::boolean then return c; end if;
  them := (c ->> 'uid')::uuid;
  perform 1 from public.profiles where id in (me, them) order by id for update;   -- 同一时刻只有一个合并动这两个号
  c := public.bb_merge_check(me, p_ticket);
  if not (c ->> 'ok')::boolean then return c; end if;
  c := to_jsonb(public.bb_busy(me) || public.bb_busy(them));
  if c <> '[]' then return jsonb_build_object('ok', false, 'code', 'busy', 'busy', c); end if;
  perform 1 from public.cz_players where uid in (me, them) order by uid for update;
  a := public.bb_rows(me); b := public.bb_rows(them);
  nm := a #>> '{profiles,username}';
  delete from public.bb_merge_tickets where uid = them;

  -- FaceOff：钱包、资料
  select * into w from public.wallets where user_id = me;
  if nullif(b -> 'wallets', 'null') is not null then
    if w.user_id is null then insert into public.wallets (user_id) values (me); end if;
    update public.wallets k set
      shells = least(2000000000, k.shells::bigint + o.shells), earned = least(2000000000, k.earned::bigint + o.earned),
      paints = array(select distinct unnest(k.paints || o.paints)), knives = array(select distinct unnest(k.knives || o.knives)), once = array(select distinct unnest(k.once || o.once)),
      sign_last = greatest(k.sign_last, o.sign_last), sign_total = greatest(k.sign_total, o.sign_total),
      sign_streak = case when o.sign_last > k.sign_last or k.sign_last is null then o.sign_streak when o.sign_last = k.sign_last then greatest(k.sign_streak, o.sign_streak) else k.sign_streak end,
      day = greatest(k.day, o.day), day_earned = case when o.day > k.day or k.day is null then o.day_earned when o.day = k.day then least(1000000, k.day_earned + o.day_earned) else k.day_earned end,
      last_match_at = greatest(k.last_match_at, o.last_match_at), updated_at = now()
    from public.wallets o where k.user_id = me and o.user_id = them returning k.* into w;
    delete from public.wallets where user_id = them;
    insert into public.wallet_log (user_id, kind, ref, delta, balance) values (me, 'merge', them::text, public.bb_num(b #> '{wallets,shells}')::int, w.shells);
  end if;
  update public.profiles set data = public.bb_merge_fo(a #> '{profiles,data}', b #> '{profiles,data}', w, nm), updated_at = now() where id = me and (b #> '{profiles,data}') is distinct from '{}'::jsonb;
  update public.profiles set data = '{}', updated_at = now() where id = them;

  -- 《长明》
  if nullif(b -> 'cm_saves', 'null') is not null then
    pa := a -> 'cm_saves'; pb := b -> 'cm_saves';
    j := case when coalesce(pb ->> 'run', '') <> '' and (coalesce(pa ->> 'run', '') = '' or p_choices ->> 'run' = 'theirs') then pb else pa end;   -- 没演完的一局
    insert into public.cm_saves (user_id, profile, run, run_at) values (me, public.bb_merge_cm(pa -> 'profile', pb -> 'profile', nm), nullif(j ->> 'run', ''), coalesce((j ->> 'run_at')::bigint, 0))
    on conflict (user_id) do update set profile = excluded.profile, run = excluded.run, run_at = case when excluded.run is distinct from public.cm_saves.run then greatest(excluded.run_at, public.cm_saves.run_at + 1) else public.cm_saves.run_at end;
    delete from public.cm_saves where user_id = them;
    delete from public.cm_board where user_id = them;
    perform public.bb_board(me);
  end if;

  -- 扎啤小镇：先定住谁家，再搬名下的东西，最后并存档
  select * into ap from public.cz_players where uid = me;
  select * into bp from public.cz_players where uid = them;
  house := case when bp.uid is null then 'mine' when ap.uid is null then 'theirs' when p_choices ->> 'house' in ('mine', 'theirs') then p_choices ->> 'house'
    when public.bb_num(public.bb_parse(b #>> '{cz_saves,save,town.save.v1}') -> 'xp') > public.bb_num(public.bb_parse(a #>> '{cz_saves,save,town.save.v1}') -> 'xp') then 'theirs' else 'mine' end;
  if bp.uid is not null then
    if house = 'theirs' then
      update public.cz_players p set (town, slot) = (select f.town, f.slot from public.bb_free_spot('T9999', 0) f) where p.uid = them;   -- 房子腾出来
      if ap.uid is null then
        insert into public.cz_players (uid, name, look, town, slot, plot, home, week, score, last_week, last_score, invited_by, created_at)
        values (me, nm, bp.look, bp.town, bp.slot, bp.plot, bp.home, bp.week, bp.score, bp.last_week, bp.last_score, nullif(bp.invited_by, me), bp.created_at);
      else
        update public.cz_players set town = bp.town, slot = bp.slot, plot = bp.plot, home = bp.home, scene = '' where uid = me;
      end if;
    end if;
    if ap.uid is not null then
      update public.cz_players set
        score = least(1000000000, case when bp.week > week then bp.score when bp.week = week then score::bigint + bp.score else score end),
        week = greatest(week, bp.week),
        last_score = least(1000000000, case when bp.last_week > last_week then bp.last_score when bp.last_week = last_week then last_score::bigint + bp.last_score else last_score end),
        last_week = greatest(last_week, bp.last_week), created_at = least(created_at, bp.created_at), scene = '' where uid = me;
    end if;
    insert into public.cz_gifts as g (town, key, item, uid, name, n) select town, key, item, me, name, n from public.cz_gifts where uid = them
      on conflict (town, key, item, uid) do update set n = least(100000, g.n + excluded.n);
    delete from public.cz_gifts where uid = them;
    update public.cz_players set invited_by = case when uid = me then null else me end, scene = case when seen_at < now() - interval '90 seconds' then '' else scene end where invited_by = them;
  end if;
  for x in select * from public.bb_merge_tabs() loop
    j := public.bb_move(x.tab, x.col, them, me);
    if j is not null then mv := mv || j; end if;
  end loop;
  delete from public.cz_players where uid = them;
  if nullif(b -> 'cz_saves', 'null') is not null then
    pa := public.bb_obj(a #> '{cz_saves,save}'); pb := public.bb_obj(b #> '{cz_saves,save}');
    j := case when house = 'theirs' then public.bb_merge_cz(pb, pa, me, them, coalesce(ap.name, nm)) else public.bb_merge_cz(pa, pb, me, them, coalesce(ap.name, nm)) end;
    ts := greatest(floor(extract(epoch from now()) * 1000)::bigint, public.bb_num(a #> '{cz_saves,saved_at}')::bigint + 1, public.bb_num(b #> '{cz_saves,saved_at}')::bigint + 1);
    insert into public.cz_saves (user_id, save, saved_at, device) values (me, j, ts, 'merge') on conflict (user_id) do update set save = excluded.save, saved_at = excluded.saved_at, device = excluded.device;
    delete from public.cz_saves where user_id = them;
  end if;

  insert into public.bb_merges (keep_uid, gone_uid, keep_name, gone_name, choices, before, moved)
  values (me, them, nm, b #>> '{profiles,username}', jsonb_build_object('house', house, 'run', p_choices -> 'run'), jsonb_build_object('mine', a, 'theirs', b), mv) returning id into mid;
  -- 并掉的号：登录不了，已经登录的设备也退出来
  update auth.users set banned_until = '2999-01-01' where id = them;
  delete from auth.sessions where user_id = them;
  return jsonb_build_object('ok', true, 'id', mid, 'mine', public.bb_card(me), 'gone', b #> '{profiles,username}', 'until', now() + interval '30 days');
exception when sqlstate 'BB001' then return jsonb_build_object('ok', false, 'code', 'broken');
end; $$;

-- 我并过哪些号、还能不能退
create or replace function public.bb_merge_list() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.gone_name, 'at', m.at, 'until', m.at + interval '30 days') order by m.id desc), '[]'::jsonb)
  from public.bb_merges m where m.keep_uid = auth.uid() and m.undone_at is null and m.at > now() - interval '30 days'; $$;

-- ---------------------------------------------------------------- 退回
create or replace function public.bb_put(p_tab text, p_row jsonb, p_key text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare cols text;
begin
  if p_row is null or p_row = 'null'::jsonb then return; end if;
  select string_agg(quote_ident(attname), ',') into cols from pg_catalog.pg_attribute where attrelid = to_regclass('public.' || p_tab) and attnum > 0 and not attisdropped and p_row ? attname;
  execute format('delete from public.%I where %I = ($1 ->> $2)::uuid', p_tab, p_key) using p_row, p_key;
  execute format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1)', p_tab, cols, cols, p_tab) using p_row;
end; $$;

create or replace function public.bb_merge_back(p_id bigint, p_do boolean default false) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := auth.uid(); m public.bb_merges%rowtype; them uuid; a jsonb; b jsonb; c jsonb; j jsonb; k text; mark bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint; spot record; g jsonb; ms bigint;
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'auth'); end if;
  select * into m from public.bb_merges where id = p_id and keep_uid = me and undone_at is null for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'none'); end if;
  if m.at < now() - interval '30 days' then return jsonb_build_object('ok', false, 'code', 'late'); end if;
  if exists (select 1 from public.bb_merges where keep_uid = me and undone_at is null and id > m.id) then return jsonb_build_object('ok', false, 'code', 'order'); end if;   -- 后并的先退
  a := m.before -> 'mine'; b := m.before -> 'theirs'; them := m.gone_uid; ms := floor(extract(epoch from m.at) * 1000)::bigint;
  if p_do is not true then return jsonb_build_object('ok', true, 'now', public.bb_card(me), 'at', m.at, 'name', m.gone_name); end if;
  perform 1 from public.profiles where id in (me, them) order by id for update;
  c := to_jsonb(public.bb_busy(me));
  if c <> '[]' then return jsonb_build_object('ok', false, 'code', 'busy', 'busy', c); end if;
  update public.bb_merges set undone_at = now(), after = public.bb_rows(me) where id = m.id;   -- 先松开并掉的号，下面才写得进去

  -- 一人一行的表照原样放回去。undo 这个记号告诉别的设备：云端这份是退回来的，别拿本机的往上加
  update public.profiles set data = public.bb_obj(a #> '{profiles,data}') || jsonb_build_object('undo', mark), updated_at = now() where id = me;
  update public.profiles set data = public.bb_obj(b #> '{profiles,data}') || jsonb_build_object('undo', mark), updated_at = now() where id = them;
  delete from public.wallets where user_id = me; delete from public.cm_saves where user_id = me; delete from public.cm_board where user_id = me;
  foreach k in array array['wallets', 'cm_board'] loop perform public.bb_put(k, a -> k, 'user_id'); perform public.bb_put(k, b -> k, 'user_id'); end loop;
  foreach j in array array[a -> 'cm_saves', b -> 'cm_saves'] loop
    if nullif(j, 'null') is not null then perform public.bb_put('cm_saves', j || jsonb_build_object('profile', case when public.bb_obj(j -> 'profile') = '{}' then '{}'::jsonb else (j -> 'profile') || jsonb_build_object('undo', mark) end, 'run_at', public.bb_num(j -> 'run_at') + 1), 'user_id'); end if;
  end loop;
  select greatest(mark, coalesce(max(saved_at), 0) + 1) into mark from public.cz_saves where user_id = me;
  delete from public.cz_saves where user_id = me;
  foreach j in array array[a -> 'cz_saves', b -> 'cz_saves'] loop
    if nullif(j, 'null') is not null then perform public.bb_put('cz_saves', j || jsonb_build_object('saved_at', mark, 'device', 'merge'), 'user_id'); end if;
  end loop;

  -- 镇上：各回各家；原来的位置被别人住了，就在同一个镇找空位，再没有就去别的镇
  if nullif(b -> 'cz_players', 'null') is not null then
    if nullif(a -> 'cz_players', 'null') is null then
      update public.cz_players set (town, slot) = (select f.town, f.slot from public.bb_free_spot('T9999', 0) f) where uid = me;
    else
      update public.cz_players set (town, slot) = (select f.town, f.slot from public.bb_free_spot('T9999', 0) f) where uid = me;
      select * into spot from public.bb_free_spot(a #>> '{cz_players,town}', (a #>> '{cz_players,slot}')::int);
      update public.cz_players set town = spot.town, slot = spot.slot, plot = a #> '{cz_players,plot}', home = a #> '{cz_players,home}', scene = '',
        week = (a #>> '{cz_players,week}')::int, score = (a #>> '{cz_players,score}')::int, last_week = (a #>> '{cz_players,last_week}')::int, last_score = (a #>> '{cz_players,last_score}')::int, invited_by = (a #>> '{cz_players,invited_by}')::uuid where uid = me;
    end if;
    select * into spot from public.bb_free_spot(b #>> '{cz_players,town}', (b #>> '{cz_players,slot}')::int);
    perform public.bb_put('cz_players', (b -> 'cz_players') || jsonb_build_object('town', spot.town, 'slot', spot.slot, 'scene', '', 'invited_by', case when (b #>> '{cz_players,invited_by}')::uuid in (select uid from public.cz_players) then b #> '{cz_players,invited_by}' end), 'uid');
    -- 合并以后新挂的单、新摆的摊撤掉：背包已经回到那时候了，不然东西会多出来
    delete from public.cz_listings where seller = me and at > ms and not exists (select 1 from jsonb_array_elements(m.moved) q, jsonb_array_elements(q -> 'moved') r where q ->> 'tab' = 'cz_listings' and (r ->> 'id')::bigint = cz_listings.id);
    for g in select jsonb_array_elements(b -> 'cz_gifts') loop
      update public.cz_gifts set n = n - (g ->> 'n')::int where uid = me and town = g ->> 'town' and key = g ->> 'key' and item = g ->> 'item' and n > (g ->> 'n')::int;
      if not found then delete from public.cz_gifts where uid = me and town = g ->> 'town' and key = g ->> 'key' and item = g ->> 'item'; end if;
      insert into public.cz_gifts select * from jsonb_populate_record(null::public.cz_gifts, g) on conflict do nothing;
    end loop;
    update public.cz_players set invited_by = them, scene = case when seen_at < now() - interval '90 seconds' then '' else scene end where uid <> them and uid::text in (select jsonb_array_elements_text(b -> 'invited')) and (invited_by = me or uid = me);
  end if;
  for j in select v from jsonb_array_elements(m.moved) with ordinality t(v, i) order by i desc loop perform public.bb_move_back(j, me, them); end loop;
  -- 合并以后做的、还没算进背包的账不再补算
  delete from public.cz_ops where uid = me and not acked and at > m.at;
  if nullif(a -> 'cz_players', 'null') is null then delete from public.cz_players where uid = me; end if;
  update auth.users set banned_until = null where id = them;
  return jsonb_build_object('ok', true, 'name', m.gone_name, 'mine', public.bb_card(me), 'theirs', public.bb_card(them));
end; $$;

-- ---------------------------------------------------------------- 并掉的号不能再写：登录凭证最多还能活一小时，这段时间里拦住
create or replace function public.bb_gone_check() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.bb_merges where gone_uid = (to_jsonb(new) ->> tg_argv[0])::uuid and undone_at is null) then
    raise exception 'account merged' using errcode = 'P0001', hint = 'merged';
  end if;
  return new;
end; $$;
create or replace trigger bb_gone before insert or update on public.profiles   for each row execute function public.bb_gone_check('id');
create or replace trigger bb_gone before insert or update on public.wallets    for each row execute function public.bb_gone_check('user_id');
create or replace trigger bb_gone before insert or update on public.cm_saves   for each row execute function public.bb_gone_check('user_id');
create or replace trigger bb_gone before insert or update on public.cm_board   for each row execute function public.bb_gone_check('user_id');
create or replace trigger bb_gone before insert or update on public.cz_saves   for each row execute function public.bb_gone_check('user_id');
create or replace trigger bb_gone before insert or update on public.cz_players for each row execute function public.bb_gone_check('uid');

revoke all on function public.bb_num(jsonb), public.bb_obj(jsonb), public.bb_arr(jsonb), public.bb_tree(jsonb, jsonb, text), public.bb_union(jsonb, jsonb), public.bb_parse(text),
  public.bb_merge_fo(jsonb, jsonb, public.wallets, text), public.bb_merge_cm(jsonb, jsonb, text), public.bb_merge_cz(jsonb, jsonb, uuid, uuid, text), public.bb_merge_tabs(), public.bb_move(text, text, uuid, uuid), public.bb_move_back(jsonb, uuid, uuid),
  public.bb_rows(uuid), public.bb_card(uuid), public.bb_merge_check(uuid, text), public.bb_busy(uuid), public.bb_free_spot(text, int), public.bb_board(uuid), public.bb_put(text, jsonb, text), public.bb_gone_check(),
  public.bb_merge_offer(), public.bb_merge_look(text), public.bb_merge(text, jsonb), public.bb_merge_list(), public.bb_merge_back(bigint, boolean) from public, anon, authenticated;
grant execute on function public.bb_merge_offer(), public.bb_merge_look(text), public.bb_merge(text, jsonb), public.bb_merge_list(), public.bb_merge_back(bigint, boolean) to authenticated;

commit;
