-- 扎啤小镇：圣诞树下的礼物。每个账号一年一份，三样里随机一样，北京时间 2026-12-31 24:00 截止。
-- 只新建一张表 cz_xmas 和两个函数；不改任何已有的东西。可以重复运行。
--
-- 为什么抽签放在数据库：在浏览器里抽，刷新、换设备、重新开始玩都能再抽一次。
-- 流程：cz_xmas_claim() 第一次问的时候抽好、记下来，以后再问都是同一样（截止以后也还问得到，回话丢了不会丢礼物）；
--       游戏把东西放进背包、存上云以后，再 cz_xmas_got() 说一声“收到了”。收到过的不会再给第二份。
-- 没有任何人能直接写这张表，本人只能读自己那一行。
--
-- 撤销：drop function public.cz_xmas_claim(), public.cz_xmas_got(); drop table public.cz_xmas;

create table if not exists public.cz_xmas (
  uid  uuid not null references auth.users (id) on delete cascade,
  year smallint not null,
  gift text not null,
  got  boolean not null default false,        -- 已经放进背包、存上云了
  at   timestamptz not null default now(),
  primary key (uid, year),
  constraint cz_xmas_year check (year between 2026 and 2100),
  constraint cz_xmas_gift check (gift in ('hat_santa', 'f_snowglobe', 'f_train'))
);
alter table public.cz_xmas enable row level security;
revoke all on public.cz_xmas from public, anon, authenticated;
grant select on public.cz_xmas to authenticated;
drop policy if exists "cz_xmas read own" on public.cz_xmas;
create policy "cz_xmas read own" on public.cz_xmas for select to authenticated using ((select auth.uid()) = uid);

create or replace function public.cz_xmas_claim() returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  r  public.cz_xmas%rowtype;
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'no_auth'); end if;
  select * into r from public.cz_xmas where uid = me and year = 2026;
  if not found then
    if now() < timestamptz '2026-12-01 00:00:00+08' then return jsonb_build_object('ok', false, 'code', 'soon'); end if;
    if now() >= timestamptz '2027-01-01 00:00:00+08' then return jsonb_build_object('ok', false, 'code', 'over'); end if;
    insert into public.cz_xmas (uid, year, gift)
      values (me, 2026, (array['hat_santa', 'f_snowglobe', 'f_train'])[1 + floor(random() * 3)::int])
      on conflict (uid, year) do nothing;     -- 两台设备同时点：只有一个抽成，下面读到的是同一样
    select * into r from public.cz_xmas where uid = me and year = 2026;
  end if;
  return jsonb_build_object('ok', true, 'gift', r.gift, 'got', r.got);
end;
$$;

create or replace function public.cz_xmas_got() returns boolean
  language plpgsql security definer set search_path = '' as $$
begin
  update public.cz_xmas set got = true where uid = (select auth.uid()) and year = 2026;
  return found;
end;
$$;

revoke all on function public.cz_xmas_claim() from public, anon;
revoke all on function public.cz_xmas_got() from public, anon;
grant execute on function public.cz_xmas_claim() to authenticated;
grant execute on function public.cz_xmas_got() to authenticated;
