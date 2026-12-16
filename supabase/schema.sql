-- bbarcade / 《长明》 的后台表。放在 FaceOff 的 Supabase 项目里（bbarcade 账号 = FaceOff 账号）。
-- 只新建 cm_ 开头的表、策略和一个小函数；不改 FaceOff 现有的任何表、函数和数据。
-- 可以重复运行。撤销：drop table public.cm_board, public.cm_saves; drop function public.cm_touch();

-- 每个账号一行：戏牌（艺名、印记、战绩）和进行中的那一局
create table if not exists public.cm_saves (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  profile    jsonb not null default '{}'::jsonb,
  run        text,
  run_at     bigint not null default 0,
  updated_at timestamptz not null default now(),
  constraint cm_saves_profile_size check (pg_column_size(profile) <= 8192),
  constraint cm_saves_run_size check (run is null or octet_length(run) <= 262144),
  constraint cm_saves_run_at_range check (run_at between 0 and 9000000000000000)
);

-- 英雄榜：每个账号一行，所有人可读，只有本人能写自己那一行
create table if not exists public.cm_board (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  name        text not null default '',
  sigil       text not null default '影',
  best        integer not null default 0,
  best_floor  integer not null default 0,
  best_won    boolean not null default false,
  wins        integer not null default 0,
  runs        integer not null default 0,
  daily_day   text,
  daily_score integer not null default 0,
  daily_floor integer not null default 0,
  daily_won   boolean not null default false,
  updated_at  timestamptz not null default now(),
  constraint cm_board_name_len check (char_length(name) <= 12),
  constraint cm_board_sigil_len check (char_length(sigil) <= 2),
  constraint cm_board_best_range check (best between 0 and 99999),
  constraint cm_board_floor_range check (best_floor between 0 and 99),
  constraint cm_board_wins_range check (wins between 0 and 1000000),
  constraint cm_board_runs_range check (runs between 0 and 1000000),
  constraint cm_board_day_format check (daily_day is null or daily_day ~ '^[0-9]{8}$'),
  constraint cm_board_dscore_range check (daily_score between 0 and 99999),
  constraint cm_board_dfloor_range check (daily_floor between 0 and 99)
);
create index if not exists cm_board_best_idx on public.cm_board (best desc);
create index if not exists cm_board_daily_idx on public.cm_board (daily_day, daily_score desc);

-- 写入时间由数据库来盖，不信客户端
create or replace function public.cm_touch() returns trigger
  language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.cm_touch() from public, anon, authenticated;

drop trigger if exists cm_saves_touch on public.cm_saves;
create trigger cm_saves_touch before insert or update on public.cm_saves
  for each row execute function public.cm_touch();
drop trigger if exists cm_board_touch on public.cm_board;
create trigger cm_board_touch before insert or update on public.cm_board
  for each row execute function public.cm_touch();

alter table public.cm_saves enable row level security;
alter table public.cm_board enable row level security;

revoke all on public.cm_saves from anon, authenticated;
revoke all on public.cm_board from anon, authenticated;
grant select, insert, update on public.cm_saves to authenticated;
grant select on public.cm_board to anon, authenticated;
grant insert, update on public.cm_board to authenticated;

drop policy if exists "cm_saves read own" on public.cm_saves;
create policy "cm_saves read own" on public.cm_saves for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "cm_saves insert own" on public.cm_saves;
create policy "cm_saves insert own" on public.cm_saves for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "cm_saves update own" on public.cm_saves;
create policy "cm_saves update own" on public.cm_saves for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "cm_board read all" on public.cm_board;
create policy "cm_board read all" on public.cm_board for select to anon, authenticated
  using (true);
drop policy if exists "cm_board insert own" on public.cm_board;
create policy "cm_board insert own" on public.cm_board for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "cm_board update own" on public.cm_board;
create policy "cm_board update own" on public.cm_board for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
