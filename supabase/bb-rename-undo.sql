-- 撤回 bb-rename.sql：以后不能再改用户名，也不再替人留旧名字。已经改过的名字照旧有效、照旧登得上。
-- bb_renames（谁从什么名字改成什么）留着不删，免得丢了记录；确定不要了再手动 drop table public.bb_renames;
begin;
set local lock_timeout = '3s';
create or replace function public.handle_new_user() returns trigger
  language plpgsql security definer set search_path = '' as $$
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
$$;
drop function if exists public.bb_rename(text), public.bb_name_kept(text, uuid), public.bb_name_local(text);
drop function if exists public.bb_name_good(text), public.bb_name_key(text), public.bb_name_trim(text);
commit;
