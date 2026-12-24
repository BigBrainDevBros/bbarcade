-- 扎啤小镇：做完新手教学才占门牌（一个镇只有 10 户，注册完站一下就走的不该占一户）。
-- 先跑过 cozyville.sql（云存档）和 cozyville-town.sql（真人小镇）再跑这份。只新增一个小函数和一个触发器，
-- 不改表、不改权限，库里已经有门牌的人一行都不碰（只看“新插入”，改名字、搬镇、交资料都不经过它）。可以重复运行。
--
-- 网页那边已经是“四步做完才来插这一行”，不跑这份也照样好用；这份是多一道：来领门牌的时候，库里看一眼他自己的云存档，
--   没有存档、或者一点都没玩过            → 不给，报 no_key
--   存档里记着“还在借住”，四步还没做完    → 不给，报 no_key
--   玩过的（有经验、有做过的事、有手艺）  → 给。老玩家、没刷新的旧网页都走这一条
-- 防不住的：云存档是玩家自己的浏览器写的，有心人可以写一份“做完了”的假存档再来领。这里只拦得住顺手的、写坏了的，拦不住存心作假的。
-- 存档的样子认不出来（以后改了格式）一律放行：宁可漏一个，不能把真的玩家关在门外。
--
-- 什么时候跑：新网页上线以后（最好过一两个小时）。先跑也不会坏：没刷新的旧网页上刚注册的新人，要等收了第一颗萝卜、存上云才分到门牌。
-- 撤销：drop trigger cz_players_key on public.cz_players;  drop function public.cz_key_check(), public.cz_key_ok(uuid);

-- 这个人的云存档说他能领门牌了吗
create or replace function public.cz_key_ok(p_uid uuid) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
declare raw text; st jsonb; l jsonb; s jsonb; pet jsonb; did jsonb; played boolean;
begin
  select v.save ->> 'town.save.v1' into raw from public.cz_saves v where v.user_id = p_uid;
  if raw is null then return false; end if;
  begin
    st := raw::jsonb;
    if jsonb_typeof(st) is distinct from 'object' then return true; end if;
    l := st -> 'lodge'; s := coalesce(st -> 'stats', '{}'::jsonb);
    if l is null or jsonb_typeof(l) <> 'object' then
      -- 没有“借住”这一格：老玩家、旧网页。和 rules/deed.js 的 isNewcomer 一样：有一点进度就算玩过
      played := coalesce((st ->> 'xp')::numeric, 0) > 0
        or (jsonb_typeof(st -> 'crafts') = 'array' and jsonb_array_length(st -> 'crafts') > 0)
        or exists (select 1 from jsonb_each(s) e where jsonb_typeof(e.value) = 'number' and (e.value #>> '{}')::numeric > 0);
      return played;
    end if;
    -- 还在借住：四步都要做完（和 rules/deed.js 的 KEY_STEPS 一样：摘萝卜、卖掉、摸摸蛋、种一颗浇点水）
    pet := coalesce(st -> 'pet', '{}'::jsonb); did := coalesce(l -> 'did', '[]'::jsonb);
    return coalesce((s ->> 'harvested')::numeric, 0) > 0
      and coalesce((s ->> 'sold')::numeric, 0) > 0
      and (coalesce((pet #>> '{egg,warm}')::numeric, 0) > 0 or coalesce((pet ->> 'patDay')::numeric, -1) >= 0
        or (jsonb_typeof(pet -> 'own') = 'array' and jsonb_array_length(pet -> 'own') > 0))
      and ((did ? 'plant' and did ? 'water') or coalesce(st #> '{trial,done}', '[]'::jsonb) ? 'farm' or coalesce((s ->> 'harvested')::numeric, 0) > 10);
  exception when others then return true;
  end;
end; $$;
revoke all on function public.cz_key_ok(uuid) from public, anon, authenticated;

create or replace function public.cz_key_check() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  -- 只管玩家自己从网页来领的；在后台手动加人、搬人（没有 auth.uid()）不拦
  if (select auth.uid()) is not null and not public.cz_key_ok(new.uid) then raise exception 'no_key' using errcode = 'P0001'; end if;
  return new;
end; $$;
revoke all on function public.cz_key_check() from public, anon, authenticated;
create or replace trigger cz_players_key before insert on public.cz_players for each row execute function public.cz_key_check();
