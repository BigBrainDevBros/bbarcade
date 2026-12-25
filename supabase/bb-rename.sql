-- 改用户名（全站一个账号：bbarcade 首页、扎啤小镇、《长明》、FaceOff）。
-- 要在 zhapiville-names.sql（词表 cz_name_ok）和 zhapiville-long-names.sql（24 个字）之后跑；可以重复跑。
--
--   bb_rename(新名字) → { ok, name, old } 或 { ok: false, code, next }
--     code：auth 没登录 / bad 写法不对 / name 不许用 / taken 有人用了 / often 改得太勤（next = 哪天能再改）
--
-- 账号的编号（uid）不变，所以存档、钱包、排行榜、镇上的房子都原样跟着人走；换掉的只有：
--   auth.users.email 和 auth.identities 里的登录地址（用户名换算出来的假邮箱）、user_metadata.username、profiles.username。密码不动。
-- 名字的写法（bb_name_good）：1 到 24 个字，汉字、字母、数字、下划线，中间可以隔一个空格、点、间隔号或短横。
-- 像不像（bb_name_key）：去掉间隔、不分大小写以后一样的，算同一个名字，免得有人叫 Big Brain Bro 去冒充 BigBrainBro。
--   只拦后来的人：早就注册好的名字一个都不动。
-- 规矩：30 天里最多改 3 次；换下来的旧名字替原主人留 30 天，别人这段时间注册不了也改不成它，免得有人冒充。
-- bb_name_local 必须和 site-kit/bb-auth.js 的 local()、FaceOff 的 src/meta/account.js 一字不差，否则改完名就登不上了
--   （tests/rename.mjs 拿两边对过）。
-- 撤销：bb-rename-undo.sql（已经改过的名字不会变回去，也不需要：新名字照样登得上）。

begin;
set local lock_timeout = '3s';

create table if not exists public.bb_renames (
  id       bigint generated always as identity primary key,
  uid      uuid not null references auth.users (id) on delete cascade,
  old_name text not null,
  new_name text not null,
  at       timestamptz not null default now()
);
create index if not exists bb_renames_old on public.bb_renames (lower(old_name), at);
create index if not exists bb_renames_uid on public.bb_renames (uid, at);
alter table public.bb_renames enable row level security;
revoke all on public.bb_renames from public, anon, authenticated;

-- 用户名 → 登录地址 @ 前面那一段
create or replace function public.bb_name_local(p_name text) returns text
  language sql immutable set search_path = '' as $$
  select case when length(l) > 62 then 'q-' || left(encode(sha256(convert_to(s, 'UTF8')), 'hex'), 40) else l end
  from (select s, 'p-' || coalesce(string_agg(case when c ~ '^[a-z0-9]$' then c else '_' || lpad(to_hex(ascii(c)), 4, '0') end, '' order by i), '') as l
        from (select lower(btrim(p_name)) as s) n left join lateral regexp_split_to_table(n.s, '') with ordinality t(c, i) on true
        group by s) x;
$$;

-- 名字的写法对不对。和 site-kit/bb-auth.js 的 nameError、FaceOff 的 src/meta/account.js 相同
create or replace function public.bb_name_good(p_name text) returns boolean
  language sql immutable set search_path = '' as $$
  select char_length(p_name) between 1 and 24
     and p_name ~ '^[A-Za-z0-9_\u4e00-\u9fff]([ .\u00b7-]?[A-Za-z0-9_\u4e00-\u9fff])*$';
$$;
-- 比名字用的样子：去掉间隔、不分大小写
create or replace function public.bb_name_key(p_name text) returns text
  language sql immutable set search_path = '' as $$ select lower(regexp_replace(p_name, '[\s.\u00a0\u00b7\u3000-]+', '', 'g')); $$;
-- 前后的空格去掉，中间连着的空格并成一个
create or replace function public.bb_name_trim(p_name text) returns text
  language sql immutable set search_path = '' as $$ select btrim(regexp_replace(coalesce(p_name, ''), '[\s\u00a0\u3000]+', ' ', 'g')); $$;

-- 这个名字是不是正替别人留着
create or replace function public.bb_name_kept(p_name text, p_uid uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bb_renames r
    where public.bb_name_key(r.old_name) = public.bb_name_key(p_name) and r.at > now() - interval '30 days' and r.uid is distinct from p_uid);
$$;

create or replace function public.bb_rename(p_name text) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  me    uuid := auth.uid();
  v     text := public.bb_name_trim(p_name);
  old   text;
  mail  text;
  times timestamptz[];
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'auth'); end if;
  if not public.bb_name_good(v) then return jsonb_build_object('ok', false, 'code', 'bad'); end if;
  select username into old from public.profiles where id = me for update;
  if old is null then return jsonb_build_object('ok', false, 'code', 'auth'); end if;
  if v = old then return jsonb_build_object('ok', true, 'name', v, 'old', old); end if;
  if public.bb_name_key(v) = 'dev' or not public.cz_name_ok(v) then return jsonb_build_object('ok', false, 'code', 'name'); end if;
  select array_agg(at order by at) into times from public.bb_renames where uid = me and at > now() - interval '30 days';
  if coalesce(cardinality(times), 0) >= 3 then
    return jsonb_build_object('ok', false, 'code', 'often', 'next', times[cardinality(times) - 2] + interval '30 days');
  end if;
  if public.bb_name_kept(v, me) or exists (select 1 from public.profiles where public.bb_name_key(username) = public.bb_name_key(v) and id <> me) then
    return jsonb_build_object('ok', false, 'code', 'taken');
  end if;
  update auth.users u
     set email = public.bb_name_local(v) || '@' || split_part(u.email, '@', 2),
         raw_user_meta_data = coalesce(u.raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('username', v, 'was', old),
         updated_at = now()
   where u.id = me returning u.email into mail;
  update auth.identities
     set identity_data = identity_data || jsonb_build_object('email', mail, 'username', v), updated_at = now()
   where user_id = me and provider = 'email';
  update public.profiles set username = v where id = me;
  insert into public.bb_renames (uid, old_name, new_name) values (me, old, v);
  return jsonb_build_object('ok', true, 'name', v, 'old', old);
exception when unique_violation then
  return jsonb_build_object('ok', false, 'code', 'taken');
end;
$$;

revoke all on function public.bb_name_local(text), public.bb_name_good(text), public.bb_name_key(text), public.bb_name_trim(text), public.bb_name_kept(text, uuid), public.bb_rename(text) from public, anon, authenticated;
grant execute on function public.bb_rename(text) to authenticated;

-- 注册：留给原主人的旧名字、和别人只差间隔的名字注册不了。其余和 zhapiville-long-names.sql 里的一样
create or replace function public.handle_new_user() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  uname text := nullif(public.bb_name_trim(new.raw_user_meta_data ->> 'username'), '');
begin
  if uname is null then
    uname := 'player_' || substr(new.id::text, 1, 8);
  end if;
  if public.bb_name_kept(uname, new.id) then raise exception 'name kept for its last owner' using errcode = '23505'; end if;
  if exists (select 1 from public.profiles where public.bb_name_key(username) = public.bb_name_key(uname)) then
    raise exception 'name too close to another' using errcode = '23505';
  end if;
  insert into public.profiles (id, username, is_dev)
  values (new.id, left(uname, 24), lower(uname) = 'dev');
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

commit;
