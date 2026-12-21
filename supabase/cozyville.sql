-- bbarcade /《小城》(Cozyville) 的云存档。放在 FaceOff 的 Supabase 项目里（bbarcade 账号 = FaceOff 账号）。
-- 只新建 cz_ 开头的一张表、它的策略和一个小函数；不改 FaceOff 和《长明》现有的任何表、函数和数据。
-- 可以重复运行。撤销：drop table public.cz_saves; drop function public.cz_touch();

-- 每个账号一行：整份进度（游戏里的三块存档放在一个 JSON 里），只有本人读得到、写得了
create table if not exists public.cz_saves (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  save       jsonb not null default '{}'::jsonb,
  saved_at   bigint not null default 0,          -- 玩家设备上最后一次存档的时间（毫秒），用来比新旧
  device     text not null default '',           -- 最后写入的那个页面的随机编号，用来发现“另一台设备在玩”
  updated_at timestamptz not null default now(),
  constraint cz_saves_save_is_object check (jsonb_typeof(save) = 'object'),
  constraint cz_saves_save_size check (octet_length(save::text) <= 786432),
  constraint cz_saves_saved_at_range check (saved_at between 0 and 9000000000000000),
  constraint cz_saves_device_len check (char_length(device) <= 40)
);

-- 写入时间由数据库来盖，不信客户端
create or replace function public.cz_touch() returns trigger
  language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.cz_touch() from public, anon, authenticated;

drop trigger if exists cz_saves_touch on public.cz_saves;
create trigger cz_saves_touch before insert or update on public.cz_saves
  for each row execute function public.cz_touch();

alter table public.cz_saves enable row level security;

revoke all on public.cz_saves from anon, authenticated;
grant select, insert, update on public.cz_saves to authenticated;

drop policy if exists "cz_saves read own" on public.cz_saves;
create policy "cz_saves read own" on public.cz_saves for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "cz_saves insert own" on public.cz_saves;
create policy "cz_saves insert own" on public.cz_saves for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "cz_saves update own" on public.cz_saves;
create policy "cz_saves update own" on public.cz_saves for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
