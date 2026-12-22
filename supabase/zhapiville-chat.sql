-- 扎啤小镇：聊天框。两个频道：全球（所有人）和村庄（自己这一镇的人）。
-- 只新建一张表 cz_chat 和两个函数；不改任何已有的东西。可以重复运行。
-- 要排在这两份后面跑：cozyville-town.sql（cz_players），和取名那一份（cz_text_ok、cz_players.must_rename）。
--
-- 规矩都在数据库里，不信浏览器：
--   · 名字、样子、住哪一镇，一律现查 cz_players；浏览器只说“发到全球还是村庄”和一句话。
--   · 一句最多 60 个字；控制字符、看不见的字、叠在一起的音标去掉，网址换成“…”。
--   · 屏蔽词和名字用同一份（cz_text_ok）。
--   · 两句至少隔 1.5 秒，20 秒最多 6 句；同一句话 30 秒内不能再发一遍。
--   · 村庄频道只有现在住在这一镇的人读得到。
--   · 只留 24 小时，每个频道最多留 200 句；发话的时候顺手清。
-- 没有任何人能直接读写这张表，都从下面两个函数走。
--
-- 撤销：drop function public.cz_chat_send(text, text), public.cz_chat_list(bigint); drop table public.cz_chat;

create table if not exists public.cz_chat (
  id   bigint generated always as identity primary key,
  uid  uuid not null references public.cz_players (uid) on delete cascade,
  room text not null,                          -- 'all' 或者镇号 T1、T2…
  text text not null,
  at   bigint not null,                        -- 毫秒，数据库的钟
  constraint cz_chat_room check (room = 'all' or room ~ '^T[1-9][0-9]{0,3}$'),
  constraint cz_chat_text check (char_length(text) between 1 and 60)
);
create index if not exists cz_chat_by_room on public.cz_chat (room, id desc);
create index if not exists cz_chat_by_uid on public.cz_chat (uid, at desc);
create index if not exists cz_chat_by_at on public.cz_chat (at);
alter table public.cz_chat enable row level security;
revoke all on public.cz_chat from public, anon, authenticated;

-- 发一句。p_room：'all' 或 'town'（哪一镇由库里定）
-- 回 {ok:true, id, room, text, at}，或者 {ok:false, code}；太快时多带一个 wait（毫秒）
create or replace function public.cz_chat_send(p_room text, p_text text) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  me     uuid := (select auth.uid());
  who    record;
  v_room text;
  t      text;
  v_now  bigint;
  v_last bigint;
  v_6th  bigint;
  v_id   bigint;
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  select p.town, p.must_rename into who from public.cz_players p where p.uid = me;
  if not found then return jsonb_build_object('ok', false, 'code', 'no_player'); end if;
  if who.must_rename then return jsonb_build_object('ok', false, 'code', 'rename'); end if;
  v_room := case p_room when 'all' then 'all' when 'town' then who.town end;
  if v_room is null then return jsonb_build_object('ok', false, 'code', 'room'); end if;

  t := left(coalesce(p_text, ''), 400);
  t := regexp_replace(t, '[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\u00ad]', '', 'g');                       -- 看不见的
  t := regexp_replace(t, '[\u0300-\u036f\u0483-\u0489\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]', '', 'g'); -- 叠上去的音标
  t := regexp_replace(t, '[\u0001-\u001f\u007f-\u00a0\u2028\u2029\u2800\u3000\u3164\uffa0]', ' ', 'g');            -- 控制字符、各种空白
  t := regexp_replace(t, '(https?://|www\.)\S+', '…', 'gi');
  t := btrim(regexp_replace(t, ' {2,}', ' ', 'g'));
  if t = '' then return jsonb_build_object('ok', false, 'code', 'empty'); end if;
  if char_length(t) > 60 then return jsonb_build_object('ok', false, 'code', 'too_long'); end if;
  if not public.cz_text_ok(t) then return jsonb_build_object('ok', false, 'code', 'bad_words'); end if;

  -- 一个一个来：同一个人连发数得准；编号小的一定先看得到，别人按“上次看到第几号”来取就不会漏
  perform pg_advisory_xact_lock(hashtextextended('cz_chat', 0));
  v_now := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  select c.at into v_last from public.cz_chat c where c.uid = me order by c.at desc limit 1;
  if v_last is not null and v_now - v_last < 1500 then
    return jsonb_build_object('ok', false, 'code', 'too_fast', 'wait', 1500 - (v_now - v_last));
  end if;
  select c.at into v_6th from public.cz_chat c where c.uid = me order by c.at desc offset 5 limit 1;
  if v_6th is not null and v_now - v_6th < 20000 then
    return jsonb_build_object('ok', false, 'code', 'too_fast', 'wait', 20000 - (v_now - v_6th));
  end if;
  if exists (select 1 from public.cz_chat c where c.uid = me and c.room = v_room and c.at > v_now - 30000 and c.text = t) then
    return jsonb_build_object('ok', false, 'code', 'same');
  end if;

  insert into public.cz_chat (uid, room, text, at) values (me, v_room, t, v_now) returning id into v_id;
  delete from public.cz_chat c where c.at < v_now - 86400000;
  delete from public.cz_chat c where c.room = v_room and c.id <= (select k.id from public.cz_chat k where k.room = v_room order by k.id desc offset 200 limit 1);
  return jsonb_build_object('ok', true, 'id', v_id, 'room', p_room, 'text', t, 'at', v_now);
end;
$$;

-- 取第 p_after 号以后的话，全球和自己这一镇各最多 50 句，旧的在前。名字和样子是现在的，不是当时的
create or replace function public.cz_chat_list(p_after bigint default 0) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  me     uuid := (select auth.uid());
  v_town text;
  v_from bigint := floor(extract(epoch from now()) * 1000)::bigint - 86400000;
  v_rows jsonb;
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  select p.town into v_town from public.cz_players p where p.uid = me;
  if not found then return jsonb_build_object('ok', false, 'code', 'no_player'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'room', m.r, 'uid', m.uid, 'name', p.name, 'look', p.look, 'town', p.town, 'text', m.text, 'at', m.at) order by m.id), '[]'::jsonb)
    into v_rows
    from (
      (select c.id, 'all'::text as r, c.uid, c.text, c.at from public.cz_chat c where c.room = 'all' and c.id > coalesce(p_after, 0) and c.at > v_from order by c.id desc limit 50)
      union all
      (select c.id, 'town'::text, c.uid, c.text, c.at from public.cz_chat c where c.room = v_town and c.id > coalesce(p_after, 0) and c.at > v_from order by c.id desc limit 50)
    ) m join public.cz_players p on p.uid = m.uid;
  return jsonb_build_object('ok', true, 'town', v_town, 'rows', v_rows);
end;
$$;

revoke all on function public.cz_chat_send(text, text) from public, anon;
revoke all on function public.cz_chat_list(bigint) from public, anon;
grant execute on function public.cz_chat_send(text, text) to authenticated;
grant execute on function public.cz_chat_list(bigint) to authenticated;
