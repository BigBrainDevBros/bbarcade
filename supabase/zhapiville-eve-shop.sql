-- bbarcade /《扎啤小镇》(Zhapiville)：去别的镇野外的门票。
-- 先跑过 cozyville.sql、cozyville-town.sql、cozyville-ops.sql 再跑这份。只新增：一张票据表、一个买票的函数、cz_wild 上多一条插入规矩。
-- 不改旧表的列，不动旧规矩，没刷新的旧页面照常能玩。可以重复运行。
--
-- 以前 cz_wild 只许给自己镇占东西（"cz_wild take"，还在）。多出来的这条规矩：手里有今天这个镇的票，也许给那个镇占。
-- 铜板在云存档里（cz_saves 的 jsonb），库里没有账，所以“钱扣了没有”库里管不到：这里只管“有没有票、是不是今天的、是哪个镇的”。
-- 钱由网页的规则扣（rules/ticket.js），带操作号，回信丢了会照 cz_ops 补扣，不会扣两次。
--
-- 撤销：drop policy "cz_wild take with ticket" on public.cz_wild;
--       drop function public.cz_ticket(uuid, text);
--       drop table public.cz_tickets;
--       （撤掉以后网页自己回到“还没开放”，别的都不受影响）

create table if not exists public.cz_tickets (
  uid  uuid not null references public.cz_players (uid) on delete cascade,
  town text not null,
  day  int  not null,                             -- public.cz_day()：04:00 换日
  at   timestamptz not null default now(),
  primary key (uid, town, day),
  constraint cz_tickets_town check (town ~ '^T[1-9][0-9]{0,3}$')
);
alter table public.cz_tickets enable row level security;
-- 只能看自己的；写只有 cz_ticket 这一条路
revoke all on public.cz_tickets from anon, authenticated;
grant select on public.cz_tickets to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'cz_tickets' and policyname = 'cz_tickets read own') then
    create policy "cz_tickets read own" on public.cz_tickets for select to authenticated using ((select auth.uid()) = uid);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'cz_wild' and policyname = 'cz_wild take with ticket') then
    create policy "cz_wild take with ticket" on public.cz_wild for insert to authenticated
      with check (
        (select auth.uid()) = uid
        and day = (select public.cz_day())
        and exists (select 1 from public.cz_tickets t where t.uid = (select auth.uid()) and t.town = cz_wild.town and t.day = cz_wild.day)
      );
  end if;
end $$;

-- 买一张今天的票。哪天由库说了算；自己镇不用票，没人住的镇没有票；今天已经有了就原样说有（have），网页不再收钱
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
revoke all on function public.cz_ticket(uuid, text) from public, anon;
grant execute on function public.cz_ticket(uuid, text) to authenticated;
