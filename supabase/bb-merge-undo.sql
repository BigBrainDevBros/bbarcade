-- 撤回 bb-merge.sql：以后不能再合并账号。已经合并的号保持合并后的样子。
-- 注意顺序：先看 select id, keep_name, gone_name, at from bb_merges where undone_at is null; 有玩家还可能想退回的，留着别跑这一份。
-- 两张表（谁并了谁、合并以前的样子）留着不删，免得丢了退路；确定不要了再手动 drop table public.bb_merges, public.bb_merge_tickets;
begin;
set local lock_timeout = '3s';
do $$ declare t text; begin foreach t in array array['profiles', 'wallets', 'cm_saves', 'cm_board', 'cz_saves', 'cz_players'] loop execute format('drop trigger if exists bb_gone on public.%I', t); end loop; end $$;
drop function if exists public.bb_merge_offer(), public.bb_merge_look(text), public.bb_merge(text, jsonb), public.bb_merge_list(), public.bb_merge_back(bigint, boolean),
  public.bb_gone_check(), public.bb_put(text, jsonb, text), public.bb_board(uuid), public.bb_free_spot(text, int), public.bb_busy(uuid), public.bb_merge_check(uuid, text), public.bb_card(uuid), public.bb_rows(uuid),
  public.bb_move_back(jsonb, uuid, uuid), public.bb_move(text, text, uuid, uuid), public.bb_merge_tabs(), public.bb_merge_cz(jsonb, jsonb, uuid, uuid, text), public.bb_merge_cm(jsonb, jsonb, text), public.bb_merge_fo(jsonb, jsonb, public.wallets, text),
  public.bb_parse(text), public.bb_union(jsonb, jsonb), public.bb_tree(jsonb, jsonb, text), public.bb_arr(jsonb), public.bb_obj(jsonb), public.bb_num(jsonb);
commit;
