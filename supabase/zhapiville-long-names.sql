-- 用户名和游戏里的名字：最长从 16 个字（《长明》榜上 12 个字）放宽到 24 个字。
-- 只放宽上限：不加表、不加列、不动任何一行数据；老名字、老账号照旧。可以重复跑。
-- 顺序：先跑这一份，再发网页。先发网页的话，17 个字以上的名字会被库拒掉（存档照存，但进不了镇）。
-- 撤回：跑 zhapiville-long-names-undo.sql。那时候要是已经有人用了 17 个字以上的名字，那张表会报错、整份不生效（不会截断谁的名字）；
--       要么先请他们改名，要么只退网页、库留着放宽的样子（旧网页在放宽的库上照常跑）。
begin;
set local lock_timeout = '3s';
alter table public.cz_players drop constraint if exists cz_players_name_len, add constraint cz_players_name_len check (char_length(name) between 1 and 24);
alter table public.cz_helps drop constraint if exists cz_helps_name, add constraint cz_helps_name check (char_length(by_name) between 1 and 24);
alter table public.cz_signs drop constraint if exists cz_signs_len, add constraint cz_signs_len check (char_length(name) between 1 and 24 and char_length(text) between 1 and 40);
alter table public.cz_notes drop constraint if exists cz_notes_len, add constraint cz_notes_len check (char_length(name) between 1 and 24 and char_length(text) between 1 and 60);
alter table public.cz_listings drop constraint if exists cz_listings_name, add constraint cz_listings_name check (char_length(seller_name) between 1 and 24);
alter table public.cz_stalls drop constraint if exists cz_stalls_name, add constraint cz_stalls_name check (char_length(name) between 1 and 24);
alter table public.cz_gifts drop constraint if exists cz_gifts_name, add constraint cz_gifts_name check (char_length(name) between 1 and 24);
alter table public.cm_board drop constraint if exists cm_board_name_len, add constraint cm_board_name_len check (char_length(name) <= 24);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare
  uname text := nullif(trim(new.raw_user_meta_data ->> 'username'), '');
begin
  if uname is null then
    uname := 'player_' || substr(new.id::text, 1, 8);
  end if;
  insert into public.profiles (id, username, is_dev)
  values (new.id, left(uname, 24), lower(uname) = 'dev');
  return new;
end;
$function$;

create or replace function public.fo_report(p_ticket uuid, p_name text, p_kind text, p_score integer, p_room text, p_detail jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  uid uuid := auth.uid();
  who uuid;
begin
  if uid is null then return jsonb_build_object('ok', false, 'error', 'auth'); end if;
  if p_kind is null or p_kind !~ '^[a-z_]{2,24}$' then return jsonb_build_object('ok', false, 'error', 'kind'); end if;
  if (select count(*) from public.cheat_reports where reporter = uid and created_at > now() - interval '1 day') >= 30 then
    return jsonb_build_object('ok', false, 'error', 'rate');
  end if;
  if p_ticket is not null then select user_id into who from public.tickets where id = p_ticket; end if;
  insert into public.cheat_reports (reporter, suspect, suspect_name, kind, score, room, detail)
  values (uid, who, left(coalesce(p_name, ''), 24), p_kind, least(greatest(coalesce(p_score, 0), 0), 100), left(coalesce(p_room, ''), 64),
          case when p_detail is not null and pg_column_size(p_detail) < 8192 then p_detail else '{}'::jsonb end);
  return jsonb_build_object('ok', true);
end;
$function$;
commit;
