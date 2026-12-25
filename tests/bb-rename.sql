-- 改用户名的数据库检查：只在本地空库上跑（先按 supabase/ 的顺序装好），线上别跑。任何一条不对就报错停下。
-- 用法：psql -v ON_ERROR_STOP=1 -d 本地库 -f tests/bb-rename.sql
begin;
create or replace function pg_temp.ck(ok boolean, what text) returns void language plpgsql as $$ begin if ok is not true then raise exception '✗ %', what; end if; raise notice '✓ %', what; end $$;
create or replace function pg_temp.reg(id uuid, name text) returns void language sql as $$
  insert into auth.users (id, email, raw_user_meta_data) values (id, public.bb_name_local(name) || '@x.test', jsonb_build_object('username', name));
  insert into auth.identities (provider_id, user_id, provider, identity_data) values (id::text, id, 'email', jsonb_build_object('email', public.bb_name_local(name) || '@x.test', 'sub', id::text, 'username', name)); $$;
create or replace function pg_temp.go(id uuid, name text) returns jsonb language plpgsql as $$ declare r jsonb; begin
  perform set_config('request.jwt.claim.sub', id::text, true); set local role authenticated; r := public.bb_rename(name); reset role; return r; end $$;
select pg_temp.reg('00000000-0000-4000-8000-000000000001', 'Luffy'), pg_temp.reg('00000000-0000-4000-8000-000000000002', '阿满');
update public.profiles set data = '{"shells":7}' where username = 'Luffy';
create temp table was as select updated_at, data from public.profiles where username = 'Luffy';
select pg_temp.ck(public.bb_name_local('Luffy_1') = 'p-luffy_005f1', '老写法：字母数字照旧，下划线换成 _005f');
select pg_temp.ck(public.bb_name_local('阿满') = 'p-_963f_6ee1', '老写法：汉字');
select pg_temp.ck(public.bb_name_local(repeat('镇', 24)) ~ '^q-[0-9a-f]{40}$', '长名字用指纹');
select pg_temp.ck(pg_temp.go('00000000-0000-4000-8000-000000000001', ' 草帽小子Luffy ') = '{"ok":true,"name":"草帽小子Luffy","old":"Luffy"}', '改名成功');
select pg_temp.ck((select email = public.bb_name_local('草帽小子Luffy') || '@x.test' and raw_user_meta_data ->> 'username' = '草帽小子Luffy' and raw_user_meta_data ->> 'was' = 'Luffy' from auth.users where id = '00000000-0000-4000-8000-000000000001'), '登录地址跟着换，域名不变');
select pg_temp.ck((select email = lower(public.bb_name_local('草帽小子Luffy') || '@x.test') and identity_data ->> 'sub' is not null from auth.identities where user_id = '00000000-0000-4000-8000-000000000001'), 'identities 里也换了，别的不动');
select pg_temp.ck((select p.data = w.data and p.updated_at = w.updated_at from public.profiles p, was w where p.id = '00000000-0000-4000-8000-000000000001' and p.username = '草帽小子Luffy'), '存档和它的时间戳一点没动');
select pg_temp.ck(pg_temp.go('00000000-0000-4000-8000-000000000002', 'luffy') ->> 'code' = 'taken', '旧名字替原主人留着，别人改不成它');
do $$ begin perform pg_temp.reg('00000000-0000-4000-8000-000000000003', 'LUFFY'); raise exception 'no' using errcode = 'P0001'; exception when unique_violation then raise notice '✓ 旧名字别人也注册不了'; end $$;
select pg_temp.ck(pg_temp.go('00000000-0000-4000-8000-000000000002', '草帽小子LUFFY') ->> 'code' = 'taken', '有人在用的名字改不成，不分大小写');
select pg_temp.ck(pg_temp.go('00000000-0000-4000-8000-000000000002', n) ->> 'code' = 'bad', '写法不对：' || n) from unnest(array['a--b', '-a', 'a.', 'a/b', '·', repeat('x', 25), '😀😀', '  ']) n;
select pg_temp.ck(public.bb_name_good(n), '写法行：' || n) from unnest(array['鱼', 'x', 'Big Brain Pro', '阿·满', 'a-b', 'v1.2', repeat('镇', 24)]) n;
select pg_temp.ck(public.bb_name_trim(E' \u3000Big \u00a0 Brain\tPro ') = 'Big Brain Pro', '多余的空格并成一个');
select pg_temp.ck(pg_temp.go('00000000-0000-4000-8000-000000000002', n) ->> 'code' = 'taken', '只和别人差个间隔也不行：' || n) from unnest(array['草帽小子 Luffy', '草帽·小子-luffy', 'Luf fy']) n;
do $$ begin perform pg_temp.reg('00000000-0000-4000-8000-000000000003', '草帽 小子 Luffy'); raise exception 'no' using errcode = 'P0001'; exception when unique_violation then raise notice '✓ 注册也一样'; end $$;
select pg_temp.ck(pg_temp.go('00000000-0000-4000-8000-000000000002', 'D.E V') ->> 'code' = 'name', '绕着写的 DEV 也不行');
select pg_temp.ck(pg_temp.go('00000000-0000-4000-8000-000000000002', 'DEV') ->> 'code' = 'name', 'DEV 留给开发者');
insert into public.cz_words (k, kind, scope) select left(md5(l.cs), 10), 'a', 'n' from public.cz_letters(public.cz_plain('zzbadzz'), 'r') l on conflict do nothing;
select pg_temp.ck(pg_temp.go('00000000-0000-4000-8000-000000000002', 'my_ZzBadZz_name') ->> 'code' = 'name', '屏蔽词照样拦');
select pg_temp.ck(pg_temp.go('00000000-0000-4000-8000-000000000002', 'zz.b-a d·z z') ->> 'code' = 'name', '屏蔽词拆开写也拦');
select pg_temp.ck(pg_temp.go('00000000-0000-4000-8000-000000000001', '草帽小子Luffy') ->> 'ok' = 'true' and (select count(*) = 1 from public.bb_renames), '没变就不算一次');
select pg_temp.ck(pg_temp.go('00000000-0000-4000-8000-000000000001', 'luffy') ->> 'ok' = 'true', '原主人能改回去');
select pg_temp.ck(pg_temp.go('00000000-0000-4000-8000-000000000001', 'LUFFY') ->> 'ok' = 'true', '只改大小写也行');
select pg_temp.ck(pg_temp.go('00000000-0000-4000-8000-000000000001', 'Zoro') ->> 'code' = 'often', '30 天第 4 次拦下');
update public.bb_renames set at = at - interval '31 days';
select pg_temp.ck(pg_temp.go('00000000-0000-4000-8000-000000000001', repeat('镇', 24)) ->> 'ok' = 'true', '过了 30 天又能改，24 个汉字也行');
select pg_temp.ck(pg_temp.go('00000000-0000-4000-8000-000000000002', '草帽小子Luffy') ->> 'ok' = 'true', '留满 30 天的旧名字放出来');
do $$ begin set local role anon; perform public.bb_rename('x1'); raise exception 'no'; exception when insufficient_privilege then raise notice '✓ 没登录的人叫不动'; end $$;
do $$ begin set local role authenticated; perform 1 from public.bb_renames; raise exception 'no'; exception when insufficient_privilege then raise notice '✓ 改名记录谁也读不到'; end $$;
rollback;
