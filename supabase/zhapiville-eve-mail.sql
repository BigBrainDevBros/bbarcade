-- 扎啤小镇：给邻居家的信箱塞字条。
-- 只新建一张表 cz_post（取名那份里已经有个叫 cz_letters 的函数，不撞它）和四个函数；不改任何已有的东西（屋里的留言本 cz_signs 是另一回事，不动）。可以重复运行。
-- 要排在这几份后面跑：cozyville-town.sql（cz_players、cz_day）、zhapiville-names.sql（cz_text_ok、must_rename）。
-- 没跑这份之前网页照常：点别人家的信箱只会说一句“信箱还没开张”。
--
-- 规矩都在数据库里，不信浏览器：
--   · 谁写的，看登录的是谁；名字和样子读信的时候现查 cz_players，浏览器说的不算。
--   · 一人一天给同一户最多一条。“今天”是 cz_day()：台北时间凌晨 4 点换日，和游戏里、和留言本 cz_signs 用的是同一天。
--     浏览器根本不报日期，表上还有唯一约束（收信户、写信人、日期）兜底。
--   · 不能写给自己；1 到 60 个字；控制字符、看不见的字去掉，网址换成“…”；屏蔽词和名字、聊天用同一份（cz_text_ok）。
--   · 收信人才能看、能标记看过、能扔；写信人只看得到自己今天塞给这一户的那条。别人什么都读不到。
--   · 一户最多压 50 封没看的，再塞回 full；看过的只留最近 50 封。没看过的从来不删。
--   · 扔掉只是对收信人藏起来，过了当天才真的删：不然扔掉以后，同一个人当天就能再塞一条。
-- 没有任何人能直接读写这张表，都从下面四个函数走。
--
-- 撤销：drop function public.cz_post_put(uuid, text), public.cz_post_list(), public.cz_post_sent(uuid), public.cz_post_mark(bigint[], boolean); drop table public.cz_post;

create table if not exists public.cz_post (
  id       bigint generated always as identity primary key,
  to_uid   uuid not null references public.cz_players (uid) on delete cascade,
  from_uid uuid not null references public.cz_players (uid) on delete cascade,
  text     text not null,
  day      int not null,                        -- 哪天塞的（cz_day）
  at       bigint not null,                     -- 毫秒，数据库的钟
  seen     boolean not null default false,
  tossed   boolean not null default false,      -- 收信人扔了
  constraint cz_post_one unique (to_uid, from_uid, day),
  constraint cz_post_self check (to_uid <> from_uid),
  constraint cz_post_text check (char_length(text) between 1 and 60)
);
create index if not exists cz_post_box on public.cz_post (to_uid, id desc);
create index if not exists cz_post_mine on public.cz_post (from_uid, day);
alter table public.cz_post enable row level security;
revoke all on public.cz_post from public, anon, authenticated;

-- 塞一条。回 {ok:true, id, text, at}，或者 {ok:false, code}；今天塞过了（today）时带上那一条的 text 和 at
create or replace function public.cz_post_put(p_to uuid, p_text text) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  me     uuid := (select auth.uid());
  v_ren  boolean;
  t      text;
  v_day  int := public.cz_day();
  v_at   bigint := public.cz_now_ms();
  v_id   bigint;
  old    record;
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  select p.must_rename into v_ren from public.cz_players p where p.uid = me;
  if not found then return jsonb_build_object('ok', false, 'code', 'no_player'); end if;
  if v_ren then return jsonb_build_object('ok', false, 'code', 'rename'); end if;
  if p_to is null then return jsonb_build_object('ok', false, 'code', 'no_home'); end if;
  if p_to = me then return jsonb_build_object('ok', false, 'code', 'self'); end if;
  if not exists (select 1 from public.cz_players p where p.uid = p_to) then return jsonb_build_object('ok', false, 'code', 'no_home'); end if;

  -- 和聊天洗字的办法一样
  t := left(coalesce(p_text, ''), 400);
  t := regexp_replace(t, '[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\u00ad]', '', 'g');
  t := regexp_replace(t, '[\u0300-\u036f\u0483-\u0489\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]', '', 'g');
  t := regexp_replace(t, '[\u0001-\u001f\u007f-\u00a0\u2028\u2029\u2800\u3000\u3164\uffa0]', ' ', 'g');
  t := regexp_replace(t, '(https?://|www\.)\S+', '…', 'gi');
  t := btrim(regexp_replace(t, ' {2,}', ' ', 'g'));
  if t = '' then return jsonb_build_object('ok', false, 'code', 'empty'); end if;
  if char_length(t) > 60 then return jsonb_build_object('ok', false, 'code', 'too_long'); end if;
  if not public.cz_text_ok(t) then return jsonb_build_object('ok', false, 'code', 'bad_words'); end if;

  -- 同一户的信箱一个一个塞：数得准，不会一起挤过 50 封
  perform pg_advisory_xact_lock(hashtextextended('cz_post:' || p_to::text, 0));
  select l.text, l.at into old from public.cz_post l where l.to_uid = p_to and l.from_uid = me and l.day = v_day;
  if found then return jsonb_build_object('ok', false, 'code', 'today', 'text', old.text, 'at', old.at); end if;
  if (select count(*) from public.cz_post l where l.to_uid = p_to and not l.seen and not l.tossed) >= 50 then
    return jsonb_build_object('ok', false, 'code', 'full');
  end if;
  insert into public.cz_post (to_uid, from_uid, text, day, at) values (p_to, me, t, v_day, v_at) returning id into v_id;

  -- 顺手收拾这一户：扔掉的、看过又排在 50 封以外的。今天的都留着（要靠它们认“今天塞过了”），没看过的不碰
  delete from public.cz_post l where l.to_uid = p_to and l.day < v_day and l.tossed;
  delete from public.cz_post l where l.to_uid = p_to and l.day < v_day and l.seen
    and l.id <= (select k.id from public.cz_post k where k.to_uid = p_to and not k.tossed order by k.id desc offset 50 limit 1);
  return jsonb_build_object('ok', true, 'id', v_id, 'text', t, 'at', v_at);
end;
$$;

-- 我家信箱：最多 50 封，没看过的一定都在里面。sent 是我今天已经塞过的那些户
create or replace function public.cz_post_list() returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  me     uuid := (select auth.uid());
  v_day  int := public.cz_day();
  v_rows jsonb;
  v_sent jsonb;
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  if not exists (select 1 from public.cz_players p where p.uid = me) then return jsonb_build_object('ok', false, 'code', 'no_player'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'uid', m.from_uid, 'name', p.name, 'look', p.look, 'town', p.town, 'text', m.text, 'at', m.at, 'seen', m.seen) order by m.id desc), '[]'::jsonb)
    into v_rows
    from (select l.* from public.cz_post l where l.to_uid = me and not l.tossed order by l.seen, l.id desc limit 50) m
    join public.cz_players p on p.uid = m.from_uid;
  select coalesce(jsonb_agg(l.to_uid), '[]'::jsonb) into v_sent from public.cz_post l where l.from_uid = me and l.day = v_day;
  return jsonb_build_object('ok', true, 'day', v_day, 'rows', v_rows, 'sent', v_sent);
end;
$$;

-- 我今天塞给这一户的那条（没塞过 note 就是 null）
create or replace function public.cz_post_sent(p_to uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  me     uuid := (select auth.uid());
  v_note jsonb;
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  select jsonb_build_object('text', l.text, 'at', l.at) into v_note from public.cz_post l
    where l.to_uid = p_to and l.from_uid = me and l.day = public.cz_day();
  return jsonb_build_object('ok', true, 'note', v_note);
end;
$$;

-- 收信人标记：看过了；p_toss 是 true 就是扔掉。只动得了自己信箱里的，回改了几封
create or replace function public.cz_post_mark(p_ids bigint[], p_toss boolean default false) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  n  int;
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  if coalesce(cardinality(p_ids), 0) > 100 then return jsonb_build_object('ok', false, 'code', 'too_many'); end if;
  update public.cz_post l set seen = true, tossed = l.tossed or coalesce(p_toss, false)
    where l.to_uid = me and l.id = any (coalesce(p_ids, '{}'::bigint[]));
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'n', n);
end;
$$;

revoke all on function public.cz_post_put(uuid, text) from public, anon;
revoke all on function public.cz_post_list() from public, anon;
revoke all on function public.cz_post_sent(uuid) from public, anon;
revoke all on function public.cz_post_mark(bigint[], boolean) from public, anon;
grant execute on function public.cz_post_put(uuid, text) to authenticated;
grant execute on function public.cz_post_list() to authenticated;
grant execute on function public.cz_post_sent(uuid) to authenticated;
grant execute on function public.cz_post_mark(bigint[], boolean) to authenticated;
