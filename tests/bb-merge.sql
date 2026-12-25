-- 合并账号的数据库检查：只在本地空库上跑（先按 supabase/ 的顺序装好），线上别跑。任何一条不对就报错停下。
-- 用法：psql -v ON_ERROR_STOP=1 -d 本地库 -f tests/bb-merge.sql
begin;
create or replace function pg_temp.ck(ok boolean, what text) returns void language plpgsql as $$ begin if ok is not true then raise exception '✗ %', what; end if; raise notice '✓ %', what; end $$;
create or replace function pg_temp.id(n int) returns uuid language sql as $$ select ('00000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create or replace function pg_temp.reg(n int, name text) returns void language sql as $$
  insert into auth.users (id, email, raw_user_meta_data) values (pg_temp.id(n), public.bb_name_local(name) || '@x.test', jsonb_build_object('username', name)); insert into auth.sessions (user_id) values (pg_temp.id(n)); $$;
-- 以某个玩家的身份叫一个函数。age = 多少秒以前输的密码
create or replace function pg_temp.go(n int, q text, age int default 5) returns jsonb language plpgsql as $$ declare r jsonb; begin
  perform set_config('request.jwt.claim.sub', pg_temp.id(n)::text, true), set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(n), 'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', floor(extract(epoch from now())) - age)))::text, true);
  set local role authenticated; execute 'select ' || q into r; reset role; return r; end $$;
create or replace function pg_temp.sv(p uuid, k text) returns jsonb language sql as $$ select (save ->> k)::jsonb from public.cz_saves where user_id = p $$;
-- 把“刚刚动过”拨回去，不然全算正玩着
create or replace function pg_temp.calm() returns void language plpgsql as $$ begin
  set local session_replication_role = replica;
  update public.profiles set updated_at = now() - interval '1 day'; update public.cm_saves set updated_at = now() - interval '1 day'; update public.cz_saves set updated_at = now() - interval '1 day'; update public.cz_players set seen_at = now() - interval '1 day';
  set local session_replication_role = origin; end $$;

select pg_temp.reg(1, '草帽小子'), pg_temp.reg(2, '小号'), pg_temp.reg(3, '邻居甲'), pg_temp.reg(4, '空号'), pg_temp.reg(5, '开发'), pg_temp.reg(6, '邻居乙');
update public.profiles set is_dev = true where id = pg_temp.id(5);
update public.profiles set data = '{"career":{"matches":10,"kills":50,"byMap":{"dust":4}},"knife":"k1","paints":["p1"],"knives":["k1"],"tut":{"a":1},
  "acct":{"id":"A","sk":"SA","name":"草帽小子","rank":{"rp":100,"base":{"rp":90,"seq":3},"peak":160},"stats":{"matches":8,"streak":2,"bestStreak":5},"history":[{"d":10}],"updatedAt":5},
  "zm":{"rec":{"runs":[{"date":"2026-12-20","wave":5}],"best":{"wave":5}},"day":{"2026-12-20":{"wave":5,"kills":9,"tries":1}}}}' where id = pg_temp.id(1);
update public.profiles set data = '{"career":{"matches":3,"kills":7,"byMap":{"dust":1,"ice":2}},"knife":"k9","paints":["p1","p2"],"knives":["k9"],"tut":{"b":1},"sync":[1],
  "acct":{"id":"B","sk":"SB","name":"小号","rank":{"rp":300,"base":{"rp":280,"seq":9},"peak":310},"stats":{"matches":3,"streak":1,"bestStreak":3},"history":[{"d":20}],"updatedAt":9},
  "zm":{"rec":{"runs":[{"date":"2026-12-21","wave":8}],"best":{"wave":8}},"day":{"2026-12-20":{"wave":7,"kills":1,"tries":2},"2026-12-21":{"wave":8,"kills":3,"tries":1}},"run":{"w":3}}}' where id = pg_temp.id(2);
insert into public.wallets (user_id, shells, earned, paints, knives, once, sign_last, sign_streak, sign_total) values
  (pg_temp.id(1), 100, 500, '{p1}', '{k1}', '{o1}', '2026-12-20', 3, 9), (pg_temp.id(2), 40, 60, '{p1,p2}', '{k9}', '{o1,o2}', '2026-12-24', 1, 4);
insert into public.wallet_log (user_id, kind, delta, balance) values (pg_temp.id(1), 'x', 100, 100), (pg_temp.id(2), 'x', 40, 40);
insert into public.cm_saves (user_id, profile, run, run_at) values
  (pg_temp.id(1), '{"name":"草帽小子","sigil":"草","runs":4,"wins":1,"best":700,"bestFloor":17,"bestWon":1,"daily":{"day":"20261220","score":50}}', '甲局', 7),
  (pg_temp.id(2), '{"name":"小号","sigil":"小","runs":2,"wins":0,"best":900,"bestFloor":12,"daily":{"day":"20261224","score":30,"floor":4,"won":0}}', '乙局', 3);
insert into public.cm_board (user_id, name, best) values (pg_temp.id(1), '草帽小子', 700), (pg_temp.id(2), '小号', 900);
insert into public.cz_players (uid, name, town, slot, week, score, plot, home) values
  (pg_temp.id(1), '草帽小子', 'T1', 0, 10, 100, '{"cells":{"1,1":{}}}', '[{"id":"f_bed","x":1,"y":1}]'), (pg_temp.id(2), '小号', 'T1', 4, 10, 30, '{"cells":{"2,2":{}}}', '[{"id":"f_sofa","x":2,"y":2}]'),
  (pg_temp.id(3), '邻居甲', 'T1', 1, 10, 5, '{"cells":{}}', '[]'), (pg_temp.id(6), '邻居乙', 'T2', 1, 10, 5, '{"cells":{}}', '[]');
update public.cz_players set invited_by = pg_temp.id(2) where uid in (pg_temp.id(1), pg_temp.id(3));
insert into public.cz_saves (user_id, save, saved_at, device) values
 (pg_temp.id(1), jsonb_build_object('town.save.v1', '{"v":1,"uid":"A","name":"草帽小子","coins":1000,"xp":200,"inv":{"wood":5,"seed_corn":1},"stats":{"fish":2},"best":{"carp":30},"craftUp":{"smith":2},"learned":["smith"],"crafts":["smith"],"perks":["p"],"home":{"items":[{"id":"f_bed","x":1,"y":1},{"id":"f_lamp","x":2,"y":1}]},"plot":{"cells":{"1,1":{"crop":{"id":"rice"}}}},"season":{"id":7,"score":10},"pet":{"egg":{"kind":"plain","warm":2},"next":[],"own":[{"id":"cat","c":1}],"out":0,"bank":1},"party":{"best":{"race":9}},"createdAt":500}',
   'town.social.v1', jsonb_build_object('friends', jsonb_build_array(pg_temp.id(2), pg_temp.id(3)), 'project', '{"gifts":{"well":{"wood":3}},"seen":1}'::jsonb)::text, 'town.ops.v1', '{"done":["o1"],"past":["a"]}', 'town.guide.v1', '{"x":1}'), 5000, 'd1'),
 (pg_temp.id(2), jsonb_build_object('town.save.v1', '{"v":1,"uid":"B","name":"小号","coins":234,"xp":900,"inv":{"wood":7,"stone":9998},"stats":{"fish":3,"trees":1},"best":{"carp":44,"eel":5},"craftUp":{"smith":1,"cook":3},"learned":["cook"],"crafts":["cook"],"perks":["q"],"home":{"items":[{"id":"f_bed","x":1,"y":1},{"id":"f_sofa","x":2,"y":2},{"id":"f_sofa","x":3,"y":2}]},"plot":{"cells":{"2,2":{"crop":{"id":"corn"}},"3,3":{"tilled":true}}},"season":{"id":7,"score":4},"pet":{"egg":{"kind":"gold","warm":4},"next":["silver"],"own":[{"id":"cat","c":1},{"id":"dog","c":2}],"out":1,"bank":2},"party":{"best":{"race":3,"jump":6}},"createdAt":300}',
   'town.social.v1', jsonb_build_object('friends', jsonb_build_array(pg_temp.id(1), pg_temp.id(6)), 'project', '{"gifts":{"well":{"wood":2,"stone":1}}}'::jsonb)::text, 'town.ops.v1', '{"done":["o2"],"past":["b"],"since":77}', 'town.sales.v1', '{"pending":[{"item":"wood","n":1}],"done":[5]}'), 9000, 'd2');
insert into public.cz_gifts (town, key, item, uid, name, n) values ('T1', 'well', 'wood', pg_temp.id(1), 'a', 3), ('T1', 'well', 'wood', pg_temp.id(2), 'b', 2), ('T1', 'well', 'stone', pg_temp.id(2), 'b', 1);
insert into public.cz_listings (seller, seller_name, item, qty, price, at) values (pg_temp.id(1), 'a', 'wood', 1, 5, 0), (pg_temp.id(2), 'b', 'wood', 2, 6, 0);
insert into public.cz_sales (seller, item, n, gross, at) values (pg_temp.id(2), 'wood', 1, 9, 1);
insert into public.cz_post (to_uid, from_uid, text, day, at) values (pg_temp.id(3), pg_temp.id(1), '甲写的', 1, 1), (pg_temp.id(3), pg_temp.id(2), '乙写的', 1, 1), (pg_temp.id(3), pg_temp.id(2), '乙第二天写的', 2, 1), (pg_temp.id(1), pg_temp.id(2), '写给自己另一个号', 1, 1);
insert into public.cz_ops (uid, op, kind, res) values (pg_temp.id(2), gen_random_uuid(), 'buy', '{"ok":true}');
create temp table was as select n, public.bb_rows(pg_temp.id(n)) as r from generate_series(1, 6) n;
create temp table posts as select id, to_uid, from_uid, text from public.cz_post;
create temp table t (k text primary key, v jsonb);

-- 谁能开条子
select pg_temp.ck(pg_temp.go(2, 'public.bb_merge_offer()', 700) ->> 'code' = 'fresh', '密码是十分钟以前输的：要重新输');
select pg_temp.ck(pg_temp.go(5, 'public.bb_merge_offer()') ->> 'code' = 'dev', '开发者的号不能并掉');
do $$ begin set local role anon; perform public.bb_merge_offer(); raise exception 'no'; exception when insufficient_privilege then raise notice '✓ 没登录的人叫不动'; end $$;
do $$ begin set local role authenticated; perform 1 from public.bb_merges; raise exception 'no'; exception when insufficient_privilege then raise notice '✓ 合并记录谁也读不到'; end $$;
do $$ begin set local role authenticated; perform 1 from public.bb_merge_tickets; raise exception 'no'; exception when insufficient_privilege then raise notice '✓ 条子谁也读不到'; end $$;
do $$ declare f text; begin foreach f in array array['bb_rows(gen_random_uuid())', 'bb_card(gen_random_uuid())', 'bb_put(''profiles'', ''{}'', ''id'')', 'bb_move(''cz_post'', ''to_uid'', gen_random_uuid(), gen_random_uuid())', 'bb_move_back(''{}'', gen_random_uuid(), gen_random_uuid())', 'bb_board(gen_random_uuid())', 'bb_busy(gen_random_uuid())', 'bb_merge_check(gen_random_uuid(), '''')'] loop
  begin set local role authenticated; execute 'select public.' || f; raise exception 'no'; exception when insufficient_privilege then raise notice '✓ 玩家叫不动里面的零件：%', split_part(f, '(', 1); end; end loop; end $$;
insert into t select 'k', pg_temp.go(2, 'public.bb_merge_offer()');
select pg_temp.ck((select v ->> 'ticket' ~ '^[0-9a-f]{64}$' from t where k = 'k') and not exists (select 1 from public.bb_merge_tickets, t where hash = v ->> 'ticket'), '拿到条子，库里只有指纹');
create or replace function pg_temp.tk() returns text language sql as $$ select quote_literal(v ->> 'ticket') from t where k = 'k' $$;
select pg_temp.ck(pg_temp.go(1, 'public.bb_merge_look(''zz'')') ->> 'code' = 'used', '乱写的条子不认');
select pg_temp.ck(pg_temp.go(2, 'public.bb_merge_look(' || pg_temp.tk() || ')') ->> 'code' = 'self', '不能并到自己身上');
select pg_temp.ck(pg_temp.go(5, 'public.bb_merge_look(' || pg_temp.tk() || ')') ->> 'code' = 'dev', '也不能并进开发者的号');

-- 看两边各有什么
insert into t select 'look', pg_temp.go(1, 'public.bb_merge_look(' || pg_temp.tk() || ')');
select pg_temp.ck((select v #>> '{mine,name}' = '草帽小子' and v #>> '{theirs,name}' = '小号' and v #>> '{mine,fo,matches}' = '10' and v #>> '{mine,fo,shells}' = '100' and v #>> '{theirs,cm,best}' = '900' and v #>> '{theirs,cm,run}' = 'true' and v #>> '{theirs,cz,xp}' = '900' and v #>> '{theirs,cz,pets}' = '2' and v #>> '{theirs,cz,slot}' = '4' and v #>> '{theirs,cz,things}' = '2' from t where k = 'look'), '两张卡上的数对');
select pg_temp.ck((select jsonb_array_length(v -> 'busy') > 0 from t where k = 'look') and pg_temp.go(1, 'public.bb_merge(' || pg_temp.tk() || ')') ->> 'code' = 'busy', '刚动过存档：先不并');
select pg_temp.calm();
select pg_temp.ck(pg_temp.go(1, 'public.bb_merge_look(' || pg_temp.tk() || ')') -> 'busy' = '[]', '歇下来了');
create or replace function pg_temp.back(who int, d text) returns jsonb language sql as $$ select pg_temp.go(who, 'public.bb_merge_back(' || (select id from public.bb_merges order by id desc limit 1) || ', ' || d || ')') $$;
grant select on t to authenticated;
savepoint fresh;

-- 合并：住小号的房子，《长明》留小号那一局
insert into t select 'm', pg_temp.go(1, 'public.bb_merge(' || pg_temp.tk() || ', ''{"house":"theirs","run":"theirs"}'')');
select pg_temp.ck((select v ->> 'ok' = 'true' from t where k = 'm'), '合并成功');
select pg_temp.ck((select shells = 140 and earned = 560 and paints @> '{p1,p2}' and cardinality(paints) = 2 and knives @> '{k1,k9}' and cardinality(once) = 2 and sign_last = '2026-12-24' and sign_streak = 1 from public.wallets where user_id = pg_temp.id(1)), 'FaceOff 弹壳、涂装、刀、签到');
select pg_temp.ck((select data #>> '{career,matches}' = '13' and data #>> '{career,byMap,dust}' = '5' and data #>> '{career,byMap,ice}' = '2' and data ->> 'knife' = 'k1' and data #>> '{shells}' = '140' and not data ? 'sync' and data -> 'tut' = '{"a":1,"b":1}' from public.profiles where id = pg_temp.id(1)), 'FaceOff 生涯加起来，手里的刀还是自己的');
select pg_temp.ck((select data #>> '{acct,rank,rp}' = '300' and data #>> '{acct,rank,base,rp}' = '280' and data #> '{acct,history}' = '[{"d":20}]' and data #>> '{acct,rank,peak}' = '310' and data #>> '{acct,id}' = 'A' and data #>> '{acct,sk}' = 'SA' and data #>> '{acct,name}' = '草帽小子' and data #>> '{acct,stats,matches}' = '11' and data #>> '{acct,stats,bestStreak}' = '5' and data #>> '{acct,stats,streak}' = '1' from public.profiles where id = pg_temp.id(1)), 'FaceOff 段位整份跟高的，身份还是自己的');
select pg_temp.ck((select jsonb_array_length(data #> '{zm,rec,runs}') = 2 and data #>> '{zm,rec,best,wave}' = '8' and data #>> '{zm,day,2026-12-20,wave}' = '7' and data #>> '{zm,day,2026-12-20,tries}' = '3' and data #>> '{zm,day,2026-12-21,wave}' = '8' and data #>> '{zm,run,w}' = '3' from public.profiles where id = pg_temp.id(1)), 'FaceOff 僵尸记录');
select pg_temp.ck((select profile ->> 'runs' = '6' and profile ->> 'wins' = '1' and profile ->> 'best' = '900' and profile ->> 'bestFloor' = '12' and profile ->> 'bestWon' = '0' and profile #>> '{daily,day}' = '20261224' and profile ->> 'sigil' = '草' and run = '乙局' and run_at > 7 from public.cm_saves where user_id = pg_temp.id(1)), '《长明》局数、最高分、挑的那一局');
select pg_temp.ck((select count(*) = 1 and max(best) = 900 and max(wins) = 1 and max(name) = '草帽小子' from public.cm_board), '《长明》榜上只剩一行');
select pg_temp.ck((select town = 'T1' and slot = 4 and score = 130 and home = '[{"id":"f_sofa","x":2,"y":2}]' and invited_by is null from public.cz_players where uid = pg_temp.id(1)) and not exists (select 1 from public.cz_players where uid = pg_temp.id(2)) and not exists (select 1 from public.cz_players where town = 'T1' and slot = 0), '镇上搬到小号那座，自己的老房子空出来');
select pg_temp.ck((select invited_by = pg_temp.id(1) from public.cz_players where uid = pg_temp.id(3)), '小号请来的人算自己请的');
select pg_temp.ck((select s ->> 'coins' = '1234' and s ->> 'xp' = '1100' and s #>> '{stats,fish}' = '5' and s #>> '{best,carp}' = '44' and s #>> '{craftUp,smith}' = '2' and s #>> '{craftUp,cook}' = '3' and s ->> 'createdAt' = '300' and s ->> 'uid' = pg_temp.id(1)::text and s ->> 'name' = '草帽小子' and s #>> '{season,score}' = '14' and s -> 'crafts' = '["cook"]' and s -> 'learned' = '["cook", "smith"]' and s #>> '{party,best,race}' = '9' from pg_temp.sv(pg_temp.id(1), 'town.save.v1') s), '扎啤：铜板、经验、统计、手艺');
select pg_temp.ck((select s -> 'inv' = '{"wood":12,"stone":9998,"seed_corn":1,"seed_rice":1,"f_lamp":1}' from pg_temp.sv(pg_temp.id(1), 'town.save.v1') s), '扎啤：背包加起来，老房子的灯进背包，地里的稻子换成种子');
select pg_temp.ck((select jsonb_array_length(s #> '{home,items}') = 3 and s #>> '{plot,cells,2,2,crop,id}' is null and s #>> '{pet,egg,kind}' = 'gold' and s #> '{pet,own}' = '[{"id":"cat","c":1},{"id":"dog","c":2}]' and s #> '{pet,next}' = '["silver"]' and s #>> '{pet,bank}' = '5' from pg_temp.sv(pg_temp.id(1), 'town.save.v1') s), '扎啤：住的那座原样，小动物不重样');
select pg_temp.ck((select s -> 'friends' = jsonb_build_array(pg_temp.id(6), pg_temp.id(3)) and s #>> '{project,gifts,well,wood}' = '5' from pg_temp.sv(pg_temp.id(1), 'town.social.v1') s) and pg_temp.sv(pg_temp.id(1), 'town.ops.v1') = '{"done":["o2","o1"],"past":["b","a"],"since":77}' and jsonb_array_length(pg_temp.sv(pg_temp.id(1), 'town.sales.v1') -> 'pending') = 1 and pg_temp.sv(pg_temp.id(1), 'town.guide.v1') = '{"x":1}', '扎啤：好友、捐的料、没领的货款');
select pg_temp.ck((select array_agg(n order by item) = '{1,5}' and count(distinct uid) = 1 from public.cz_gifts) and (select count(*) = 2 from public.cz_listings where seller = pg_temp.id(1)) and (select count(*) = 1 from public.cz_sales where seller = pg_temp.id(1)) and (select count(*) = 1 from public.cz_ops where uid = pg_temp.id(1)), '捐的、挂的单、卖的钱都过来了');
select pg_temp.ck((select count(*) = 2 and count(*) filter (where from_uid = pg_temp.id(1)) = 2 from public.cz_post), '撞车的信和写给自己的信收起来');
select pg_temp.ck((select banned_until > now() + interval '10 years' from auth.users where id = pg_temp.id(2)) and not exists (select 1 from auth.sessions where user_id = pg_temp.id(2)) and exists (select 1 from auth.sessions where user_id = pg_temp.id(1)), '并掉的号登录不了');
do $$ begin perform set_config('request.jwt.claim.sub', pg_temp.id(2)::text, true); set local role authenticated; insert into public.cz_saves (user_id, save, saved_at) values (pg_temp.id(2), '{}', 1); raise exception 'no' using errcode = '22000'; exception when raise_exception then raise notice '✓ 并掉的号手里没过期的凭证也写不进存档：%', sqlerrm; end $$;
do $$ begin perform set_config('request.jwt.claim.sub', pg_temp.id(2)::text, true); set local role authenticated; update public.profiles set data = '{"x":1}' where id = pg_temp.id(2); raise exception 'no' using errcode = '22000'; exception when raise_exception then raise notice '✓ 资料也写不进：%', sqlerrm; end $$;
select pg_temp.ck(pg_temp.go(1, 'public.bb_merge_look(' || pg_temp.tk() || ')') ->> 'code' = 'used', '条子只能用一次');
select pg_temp.ck(pg_temp.go(2, 'public.bb_merge_offer()') ->> 'code' = 'merged', '并掉的号不能再开条子');
do $$ begin perform pg_temp.reg(7, '小号'); raise exception 'no' using errcode = '22000'; exception when unique_violation then raise notice '✓ 并掉的名字别人注册不了'; end $$;

-- 退回
select pg_temp.ck(pg_temp.go(3, 'public.bb_merge_list()') = '[]' and jsonb_array_length(pg_temp.go(1, 'public.bb_merge_list()')) = 1, '只看得到自己并过的');
select pg_temp.ck(pg_temp.back(3, 'true') ->> 'code' = 'none', '别人不能替我退');
select pg_temp.ck(pg_temp.back(1, 'false') ->> 'name' = '小号' and (select undone_at is null from public.bb_merges), '先问一声，不动手');
update public.wallets set shells = shells + 11 where user_id = pg_temp.id(1);
insert into public.cz_listings (seller, seller_name, item, qty, price) values (pg_temp.id(1), 'a', 'stone', 3, 5); update public.cz_listings set at = at + 60000 where item = 'stone';
insert into public.cz_gifts (town, key, item, uid, name, n) values ('T1', 'well', 'coal', pg_temp.id(1), 'a', 8); update public.cz_gifts set n = n + 4 where item = 'wood';
insert into public.cz_players (uid, name, town, slot) values (pg_temp.id(4), '空号', 'T1', 0);   -- 老房子的位置有人住了
select pg_temp.calm();
insert into t select 'b', pg_temp.back(1, 'true');
select pg_temp.ck((select v ->> 'ok' = 'true' from t where k = 'b'), '退回成功');
select pg_temp.ck(public.bb_rows(pg_temp.id(n)) -> k #- '{updated_at}' #- '{seen_at}' = r -> k #- '{updated_at}' #- '{seen_at}', '一字不差：' || n || ' ' || k) from was, unnest(array['wallets', 'cm_board']) k where n in (1, 2);
select pg_temp.ck((x #> '{profiles,data}') - 'undo' = r #> '{profiles,data}' and x #> '{profiles,data}' ? 'undo' and (x #> '{cm_saves,profile}') - 'undo' = r #> '{cm_saves,profile}' and x #> '{cm_saves,run}' = r #> '{cm_saves,run}' and x #> '{cz_saves,save}' = r #> '{cz_saves,save}' and (x #>> '{cz_saves,saved_at}')::bigint > (r #>> '{cz_saves,saved_at}')::bigint, '三个游戏的存档回到那一刻：' || n) from (select n, r, public.bb_rows(pg_temp.id(n)) x from was where n in (1, 2)) q;
select pg_temp.ck((select town = 'T1' and slot = 4 and home = '[{"id":"f_sofa","x":2,"y":2}]' and score = 30 from public.cz_players where uid = pg_temp.id(2)), '小号回到自己家');
select pg_temp.ck((select town = 'T1' and slot = 2 and home = '[{"id":"f_bed","x":1,"y":1}]' and score = 100 and invited_by = pg_temp.id(2) from public.cz_players where uid = pg_temp.id(1)), '自己的老位置有人住了，挪到同镇的空位，屋里原样');
select pg_temp.ck((select invited_by = pg_temp.id(2) from public.cz_players where uid = pg_temp.id(3)), '请来的人也改回去');
select pg_temp.ck(not exists (select 1 from posts p full join public.cz_post q using (id) where p.text is distinct from q.text or p.from_uid <> q.from_uid or p.to_uid <> q.to_uid), '信一封不少');
select pg_temp.ck((select count(*) = 1 from public.cz_listings where seller = pg_temp.id(1)) and (select count(*) = 1 from public.cz_listings where seller = pg_temp.id(2)) and (select count(*) = 1 from public.cz_sales where seller = pg_temp.id(2)) and (select count(*) = 1 from public.cz_ops where uid = pg_temp.id(2)), '挂的单各归各的，合并以后挂的撤掉');
select pg_temp.ck((select n = 7 from public.cz_gifts where uid = pg_temp.id(1) and item = 'wood') and (select count(*) = 2 and sum(n) = 3 from public.cz_gifts where uid = pg_temp.id(2)) and exists (select 1 from public.cz_gifts where item = 'coal' and uid = pg_temp.id(1)), '捐的各归各的，合并以后捐的算自己的');
select pg_temp.ck((select banned_until is null from auth.users where id = pg_temp.id(2)) and pg_temp.go(1, 'public.bb_merge_list()') = '[]', '小号又能登录了');
select pg_temp.ck((select (after #>> '{wallets,shells}') = '151' from public.bb_merges), '退回以前的样子也留了一份');
select pg_temp.ck(pg_temp.back(1, 'true') ->> 'code' = 'none', '不能退两次');

-- 换一种：住自己家，《长明》留自己的一局；带上村长那几张表（有的话）
rollback to savepoint fresh;
insert into t select 'm', pg_temp.go(1, 'public.bb_merge(' || pg_temp.tk() || ', ''{"house":"mine"}'')');
select pg_temp.ck((select v ->> 'ok' = 'true' from t where k = 'm') and (select slot = 0 and score = 130 from public.cz_players where uid = pg_temp.id(1)) and (select run = '甲局' from public.cm_saves where user_id = pg_temp.id(1)), '住自己家，留自己那一局');
select pg_temp.ck((select s -> 'inv' = '{"wood":12,"stone":9998,"seed_corn":2,"f_sofa":2}' and s #>> '{pet,egg,kind}' = 'plain' and s #> '{pet,next}' = '["gold","silver"]' and s #>> '{pet,bank}' = '7' from pg_temp.sv(pg_temp.id(1), 'town.save.v1') s), '两张沙发进背包，小号窝里的蛋排队');
select pg_temp.calm();
select pg_temp.ck(pg_temp.back(1, 'true') ->> 'ok' = 'true', '这样也退得回来');
select pg_temp.ck((select slot = 0 from public.cz_players where uid = pg_temp.id(1)) and (select slot = 4 from public.cz_players where uid = pg_temp.id(2)), '两家都在原位');

-- 只有一边玩过
rollback to savepoint fresh;
insert into t select 'k2', pg_temp.go(2, 'public.bb_merge_offer()');
insert into t select 'm', pg_temp.go(4, 'public.bb_merge((select v ->> ''ticket'' from t where k = ''k2''))');
select pg_temp.ck((select v ->> 'ok' = 'true' from t where k = 'm') and (select town = 'T1' and slot = 4 and name = '空号' from public.cz_players where uid = pg_temp.id(4)) and (select shells = 40 from public.wallets where user_id = pg_temp.id(4)) and (select data #>> '{acct,rank,rp}' = '300' and data #>> '{acct,name}' = '空号' from public.profiles where id = pg_temp.id(4)) and (select run = '乙局' from public.cm_saves where user_id = pg_temp.id(4)) and pg_temp.sv(pg_temp.id(4), 'town.save.v1') ->> 'xp' = '900', '并进一个空号：全部搬过去');
select pg_temp.calm();
select pg_temp.ck(pg_temp.back(4, 'true') ->> 'ok' = 'true', '空号也能退');
select pg_temp.ck(not exists (select 1 from public.cz_players where uid = pg_temp.id(4)) and not exists (select 1 from public.wallets where user_id = pg_temp.id(4)) and not exists (select 1 from public.cz_saves where user_id = pg_temp.id(4)) and (select slot = 4 from public.cz_players where uid = pg_temp.id(2)) and (select count(*) = 3 from public.cz_post where from_uid = pg_temp.id(2)), '退回以后空号还是空的');
rollback to savepoint fresh;
insert into t select 'k4', pg_temp.go(4, 'public.bb_merge_offer()');
insert into t select 'm', pg_temp.go(1, 'public.bb_merge((select v ->> ''ticket'' from t where k = ''k4''))');
select pg_temp.ck((select v ->> 'ok' = 'true' from t where k = 'm') and (select shells = 100 from public.wallets where user_id = pg_temp.id(1)) and (select data #>> '{career,matches}' = '10' from public.profiles where id = pg_temp.id(1)), '并掉一个空号：自己的一点没变');

-- 次数、坏存档
update public.bb_merges set undone_at = now();
insert into public.bb_merges (keep_uid, gone_uid, keep_name, gone_name, before, undone_at) select pg_temp.id(1), pg_temp.id(4), 'a', 'b', '{}', now() from generate_series(1, 2);
insert into t select 'k6', pg_temp.go(6, 'public.bb_merge_offer()');
select pg_temp.ck(pg_temp.go(1, 'public.bb_merge_look((select v ->> ''ticket'' from t where k = ''k6''))') ->> 'code' = 'often', '30 天里第 4 次拦下');
update public.cz_saves set save = '{"town.save.v1":"{坏了"}' where user_id = pg_temp.id(2); select pg_temp.calm();
select pg_temp.ck(pg_temp.go(3, 'public.bb_merge(' || pg_temp.tk() || ')') ->> 'code' = 'broken' and exists (select 1 from public.cz_players where uid = pg_temp.id(2)) and (select shells = 40 from public.wallets where user_id = pg_temp.id(2)), '有一份存档读不懂：整件事不做，什么都没动');
update public.bb_merge_tickets set at = now() - interval '11 minutes';
select pg_temp.ck(pg_temp.go(3, 'public.bb_merge_look(' || pg_temp.tk() || ')') ->> 'code' = 'used', '条子过了十分钟作废');
rollback;
