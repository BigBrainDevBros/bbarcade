-- 撤回 zhapiville-bigtown.sql。整份在一个事务里：条件不够就报错，什么都不改。
-- 先搬回去：select public.cz_unmerge_towns('T2', 'T1');
-- 大镇开了以后新来的人可能住在街上（门牌 10 号以上），库没法替他们挑地方，这份会停下来说有几个人；先给他们换到 0..9 的空门牌再跑。
-- 只想让网页别再往街上安排新人、已经住下的不动：只跑 drop function public.cz_max_slot(); 就够了。
begin;
set local lock_timeout = '3s';
do $$ declare n int; begin
  if to_regclass('public.cz_merges') is not null then
    select count(*) into n from public.cz_merges where undone is null;
    if n > 0 then raise exception '还有 % 次搬家没有搬回去，先跑 cz_unmerge_towns', n; end if;
  end if;
  select count(*) into n from public.cz_players where slot > 9;
  if n > 0 then raise exception '还有 % 个人住在街上（门牌大于 9），先给他们换门牌', n; end if;
end $$;
drop function if exists public.cz_merge_towns(text, text);
drop function if exists public.cz_unmerge_towns(text, text);
drop function if exists public.cz_merge_hush(boolean);
drop function if exists public.cz_max_slot();
do $$ begin if to_regprocedure('public.bb_merge_back(bigint, boolean)') is null then drop function if exists public.bb_free_spot(text, int); end if; end $$;     -- 合并账号还在用的话留着：没有街的时候它就只看 0..9 号
drop table if exists public.cz_merge_notes, public.cz_merge_gifts, public.cz_merge_players, public.cz_merges;
alter table public.cz_players drop constraint if exists cz_players_slot, add constraint cz_players_slot check (slot between 0 and 9);
-- 买票：换回 zhapiville-eve-shop.sql 里那一份
create or replace function public.cz_ticket(p_op uuid, p_town text) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); r jsonb; home text; d int := public.cz_day();
begin
  r := public.cz_op_begin(p_op); if r is not null then return r; end if;
  select town into home from public.cz_players where uid = me;
  if home is null then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  if p_town is null or p_town !~ '^T[1-9][0-9]{0,3}$' or p_town = home
     or not exists (select 1 from public.cz_players where town = p_town) then return jsonb_build_object('ok', false, 'code', 'bad_ticket'); end if;
  delete from public.cz_tickets where uid = me and day < d - 7;      -- 只清自己过了期的，表不会越攒越大
  insert into public.cz_tickets (uid, town, day) values (me, p_town, d) on conflict (uid, town, day) do nothing;
  if not found then return public.cz_op_end(p_op, 'ticket', jsonb_build_object('ok', true, 'town', p_town, 'day', d, 'have', true)); end if;
  return public.cz_op_end(p_op, 'ticket', jsonb_build_object('ok', true, 'town', p_town, 'day', d));
end; $$;
notify pgrst, 'reload schema';
commit;
