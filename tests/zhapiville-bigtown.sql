-- 大镇和合并账号凑在一起的数据库检查：只在本地空库上跑（supabase/ 里的都装好，最后是 zhapiville-townplan.sql、zhapiville-bigtown.sql），线上别跑。任何一条不对就报错停下。
-- 用法：psql -v ON_ERROR_STOP=1 -d 本地库 -f tests/zhapiville-bigtown.sql
begin;
create or replace function pg_temp.ck(ok boolean, what text) returns void language plpgsql as $$ begin if ok is not true then raise exception '✗ %', what; end if; raise notice '✓ %', what; end $$;
create or replace function pg_temp.id(n int) returns uuid language sql as $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create or replace function pg_temp.spot(t text, s int) returns text language sql as $$ select town || '/' || slot from public.bb_free_spot(t, s) $$;
create or replace function pg_temp.at(n int) returns text language sql as $$ select town || '/' || slot from public.cz_players where uid = pg_temp.id(n) $$;
create or replace function pg_temp.go(n int, q text) returns jsonb language plpgsql as $$ declare r jsonb; begin
  perform set_config('request.jwt.claim.sub', pg_temp.id(n)::text, true), set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(n), 'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', floor(extract(epoch from now())) - 5)))::text, true);
  set local role authenticated; execute 'select ' || q into r; reset role; return r; end $$;
create or replace function pg_temp.calm() returns void language plpgsql as $$ begin
  set local session_replication_role = replica; update public.profiles set updated_at = now() - interval '1 day'; update public.cz_saves set updated_at = now() - interval '1 day'; update public.cz_players set seen_at = now() - interval '1 day'; set local session_replication_role = origin; end $$;
create or replace function pg_temp.merge(keep int, gone int, house text) returns jsonb language plpgsql as $$ declare t text; begin
  perform pg_temp.calm(); t := pg_temp.go(gone, 'public.bb_merge_offer()') ->> 'ticket'; return pg_temp.go(keep, format('public.bb_merge(%L, %L)', t, jsonb_build_object('house', house))); end $$;

-- 和线上现在一样：T1 十户住满，T2 六户
insert into auth.users (id, email, raw_user_meta_data) select pg_temp.id(n), 'p-' || n || '@x.test', jsonb_build_object('username', '住户' || n) from generate_series(1, 20) n;
insert into public.cz_players (uid, name, town, slot, plot, home) select pg_temp.id(n), '住户' || n, case when n <= 10 then 'T1' else 'T2' end, case when n <= 10 then n - 1 else n - 11 end,
  jsonb_build_object('cells', jsonb_build_object('1,' || n % 6, jsonb_build_object('crop', '{"id":"rice"}'::jsonb))), jsonb_build_array(jsonb_build_object('id', 'f_lamp', 'x', n)) from generate_series(1, 16) n;
insert into public.cz_saves (user_id, save, saved_at, device) select pg_temp.id(n), jsonb_build_object('town.save.v1', jsonb_build_object('v', 1, 'uid', pg_temp.id(n), 'name', '住户' || n, 'coins', n * 100, 'xp', n)::text), 5000, 'd' from generate_series(1, 16) n;
create temp table was as select uid, town, slot, plot, home from public.cz_players;

select pg_temp.ck(pg_temp.spot('T1', 3) = 'T1/10', '镇中心住满：派到第一条街，不去 T2');
select pg_temp.ck(pg_temp.spot('T1', 13) = 'T1/13', '原来住街上：原来那个号空着就回原来那个号');
select pg_temp.ck(pg_temp.spot('T1', 25) = 'T1/10', '混排的街没有第 16 户：不会派进空气里');
insert into public.cz_town_plan (town, plan) values ('T1', '{"streets":{"1":{"layout":"duo"},"2":{"layout":"one"}}}');
select pg_temp.ck(pg_temp.spot('T1', 25) = 'T1/25' and pg_temp.spot('T1', 28) = 'T1/10' and pg_temp.spot('T1', 44) = 'T1/44' and pg_temp.spot('T1', 45) = 'T1/10', '两户连排认到第 18 户，独门独院认到第 15 户');
delete from public.cz_town_plan;
select pg_temp.ck(pg_temp.spot('T2', 2) = 'T2/6' and pg_temp.spot('T2', 9) = 'T2/9', 'T2 还没搬：照旧在 T2 找');
select pg_temp.ck(pg_temp.spot('T9999', 0) = 'T9999/0', '腾挪用的空地还在');
select pg_temp.ck(pg_temp.spot(null, 0) is null, '没有镇就没有结果');

-- 搬家前并一次账号（16 并进 1，住 1 的家），搬完家以后再退回
create temp table t (k text, v jsonb);
insert into t select 'a', pg_temp.merge(1, 16, 'mine');
select pg_temp.ck((select v ->> 'ok' = 'true' from t where k = 'a') and pg_temp.at(16) is null, '搬家前并了一个 T2 的号');
insert into t select 'mv', public.cz_merge_towns('T2', 'T1');
select pg_temp.ck((select v ->> 'people' = '5' from t where k = 'mv') and pg_temp.at(11) = 'T1/10' and pg_temp.at(15) = 'T1/14', '剩下五户搬进第一条街');
select pg_temp.ck((select bool_and(p.plot = w.plot and p.home = w.home) from public.cz_players p join was w using (uid) where p.uid <> pg_temp.id(1)), '地和屋里的东西一样没动');
select pg_temp.calm();
insert into t select 'ab', pg_temp.go(1, format('public.bb_merge_back(%s, true)', (select id from public.bb_merges where gone_uid = pg_temp.id(16))));
select pg_temp.ck((select v ->> 'ok' = 'true' from t where k = 'ab') and pg_temp.at(16) = 'T1/15' and pg_temp.at(1) = 'T1/0', '退回时 T2 已经搬空：回到大镇的街上，不会一个人住在野地里');
select pg_temp.ck((select p.plot = w.plot and p.home = w.home from public.cz_players p join was w using (uid) where p.uid = pg_temp.id(16)), '他的地和家具也都回来了');

-- 搬家后并账号：住街上那家，再退回
insert into t select 'b', pg_temp.merge(2, 12, 'theirs');
select pg_temp.ck((select v ->> 'ok' = 'true' from t where k = 'b') and pg_temp.at(2) = 'T1/11' and pg_temp.at(12) is null, '挑街上那座房子住，门牌跟过去');
select set_config('request.jwt.claim.sub', '', true);
insert into public.cz_players (uid, name, town, slot) values (pg_temp.id(17), '住户17', 'T1', 1);
select pg_temp.calm();
insert into t select 'bb', pg_temp.go(2, format('public.bb_merge_back(%s, true)', (select id from public.bb_merges where gone_uid = pg_temp.id(12) and undone_at is null)));
select pg_temp.ck((select v ->> 'ok' = 'true' from t where k = 'bb') and pg_temp.at(12) like 'T1/1_' and pg_temp.at(2) like 'T1/1_' and pg_temp.at(17) = 'T1/1', '退回：老门牌被人住了，两家都在街上有房子，后来的人不用搬');
select pg_temp.ck((select count(*) = count(distinct (town, slot)) and bool_and(slot <= 409) from public.cz_players), '没有两家撞在一个门牌上');

-- 反悔搬家
select pg_temp.ck((public.cz_unmerge_towns('T2', 'T1') ->> 'people')::int = 5 and pg_temp.at(11) = 'T2/0' and pg_temp.at(15) = 'T2/4', '搬回去：都回原来的门牌');
select pg_temp.ck((select bool_and(p.plot = w.plot and p.home = w.home) from public.cz_players p join was w using (uid)), '来回一趟，每一家的地和屋里都和最开始一样');
select pg_temp.ck(pg_temp.spot('T2', 5) = 'T2/5', '搬回去以后又照旧在 T2 找');
rollback;
