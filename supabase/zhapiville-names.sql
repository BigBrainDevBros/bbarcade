-- 扎啤小镇：名字和聊天的屏蔽词。种族歧视、黄色的词不许用；大小写、空格、符号、数字代字母、重复字母、全角、繁体、常见谐音都算。
-- 先跑过 cozyville-town.sql（真人小镇）再跑这份。只新增，不改 FaceOff 的任何东西；可以重复运行（词表整份换新）。
--
-- 词表 cz_words 里只有“指纹”（md5 的前 10 位），看不到原词：仓库是公开的，词表不该摊给所有人看。原文在项目自己的文件夹里。
-- 谁也读不到这张表，只能问“这个能不能用”，答案只有行或不行，不说是哪个词。
--   cz_name_ok(名字)  名字能不能用。没登录也能问（注册页要用）
--   cz_text_ok(一句话) 聊天、留言能不能发，比名字松一点。登录了才能问
-- 玩家档案 cz_players：不合规的名字存不进去，会换成“新邻居”，并记下 must_rename（得换个名字）。不报错：
--   还没刷新的旧页面每次交资料都带着名字，报错会让它整份资料都交不上来。
-- 以后加词（只有数据库管理员能跑）：select public.cz_word_add('词', 'at'); select public.cz_names_sweep();
--
-- 撤销：drop trigger cz_players_name_check on public.cz_players; drop function public.cz_name_check(), public.cz_names_sweep(),
--         public.cz_word_add(text, text), public.cz_name_ok(text), public.cz_text_ok(text), public.cz_hit(text, boolean),
--         public.cz_letters(text, text), public.cz_plain(text);
--       drop table public.cz_words;  alter table public.cz_players drop column must_rename;

create table if not exists public.cz_words (
  k     text not null,             -- 指纹
  kind  text not null,             -- a 出现就算；w 单独成词才算；o 放行（盖住误伤）
  scope text not null,             -- t 名字和聊天都管；n 只管名字
  need  text not null default '',  -- 哪几个字母必须是连着两个以上（like 的写法），'' = 不要求
  primary key (k, kind, scope, need),
  constraint cz_words_kind check (kind in ('a', 'w', 'o') and scope in ('t', 'n'))
);
alter table public.cz_words enable row level security;
revoke all on public.cz_words from public, anon, authenticated;

-- 去掉花样：全角变半角、去掉音标和看不见的字符、长得像的外文字母和繁体字换成常见的
create or replace function public.cz_plain(p_text text) returns text
  language sql immutable parallel safe set search_path = '' as $$
  select translate(translate(
    regexp_replace(normalize(coalesce(p_text, ''), nfkd), '[\u0300-\u036f\u00ad\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufe00-\ufe0f\ufeff]', '', 'g'),
    'ØøıłƒɑɡΑΒΕΖΗΙΚΜΝΟΡΤΥΧαβγεηικορστυχωϲЅІЈАВГЕКМНОПРСТУХЦШЬЭавгекмнопрстухцшьэѕіјӏԁԍԛԝ',
    'ooilfagabezhikmnoptyxabyenikopotuxwcsijabrekmhonpctyxuwbeabrekmhonpctyxuwbesijidgqw'),
    '亂伱個倫傘優內処劍務勞勢匯問單噴國圖妳姦婦媽屍幹強後愛慾懶懷戀戶換擊擼槍樓樣機殺準滅滾漢澀烏獸癡砲種穢箇節約納級絕給緒羅羣腳莖蓮蕩藥處號裏裡視觀誘調談豬貞貨賊賣賤質車輪這邊門陰陸陽隂雞靈韓頭顏飛騷體鯤鳳鷄麗黃龜',
    '乱你个伦伞优内处剑务劳势汇问单喷国图你奸妇妈尸干强后爱欲懒怀恋户换击撸枪楼样机杀准灭滚汉涩乌兽痴炮种秽个节约纳级绝给绪罗群脚茎莲荡药处号里里视观诱调谈猪贞货贼卖贱质车轮这边门阴陆阳阴鸡灵韩头颜飞骚体鲲凤鸡丽黄龟');
$$;

-- 拆成一个个字母（字），同一个字母连着几个并成一个。p_v 是读法：
--   r 照原样；i、l 数字和符号当字母读（1 读成 i 或 l）；f 汉字按谐音读
-- cs 并好的字；dbl 每一位是不是连着两个以上；gaps 每一位前面隔着什么：0 没隔开，1 能当成词的开头，2 隔开了（不能连起来算）
create or replace function public.cz_letters(p_text text, p_v text) returns table (cs text, dbl text, gaps text)
  language sql immutable parallel safe set search_path = '' as $$
  with a as (
    select n, c, ascii(c) as u, case
      when ascii(c) between 97 and 122 then 'l' when ascii(c) between 65 and 90 then 'U' when ascii(c) between 48 and 57 then 'd'
      when c in ('@', '$', '€') then 's' when c in ('!', '*', '|', '+') then 'p' when ascii(c) in (9, 10, 13, 32) then ' '
      when c in (',', '.', '?', ';', ':', '。', '、', '…') then '.'
      when ascii(c) between 192 and 8191 or ascii(c) between 12353 and 57343 or ascii(c) between 63744 and 64255 or ascii(c) between 131072 and 262143 then 'h'
      else '-' end as t
    from string_to_table(p_text, null) with ordinality as x(c, n)
  ), b as (
    select n, c, case when t = 'p' and not (lag(t) over w in ('l', 'U', 'd', 's', 'p') and lead(t) over w in ('l', 'U', 'd', 's', 'p')) then case c when '!' then '.' else '-' end else t end as t
    from a window w as (order by n)
  ), b2 as (
    select n, c, t, count(*) filter (where t = ' ') over w as sp, count(*) filter (where t = '.') over w as pu from b window w as (order by n)
  ), k as (
    select n, t, sp, pu, case t when 'h' then 'h' when 'l' then 'a' when 'U' then 'a' else 'd' end as g,
      case p_v when 'i' then translate(lower(c), '0123456789@$€!*|+', 'oizeasgtbgaseiiit')
               when 'l' then translate(lower(c), '0123456789@$€!*|+', 'olzeasbtbqaseiult')
               when 'f' then translate(lower(c), '作倪八几叭叽吗吧唧啥嘛坐墙妮寄尖尼币把拟搔曰曹月机杀槽比毕沙泡泥烧煎煞玛码笆笔粑糙艹芭草莎赣酿马骂麻', '做你巴鸡巴鸡妈巴鸡傻妈做强你鸡奸你逼巴你骚日操约鸡傻操逼逼傻炮你骚奸傻妈妈巴逼巴操操巴操傻干娘妈妈妈')
               else lower(c) end as ch
    from b2 where t in ('l', 'U', 'd', 'h') or (t in ('s', 'p') and p_v in ('i', 'l'))
  ), k2 as (
    select *, lag(ch) over w as pch, lag(t) over w as pt, lag(g) over w as pg, case
      when lag(n) over w is null then 1 when n - lag(n) over w = 1 then 0
      when g = 'h' and lag(g) over w = 'h' then case when pu > lag(pu) over w then 2 else 1 end
      when sp > lag(sp) over w then 2 else 1 end as sep
    from k window w as (order by n)
  ), k3 as (
    select *, sum(least(sep, 1)) over (order by n) as tok from k2
  ), k4 as (
    select *, count(*) over (partition by tok) as size from k3
  ), k5 as (
    -- 一个一个隔开写的字母（f o o）当成连着的
    select *, case when sep > 0 and size = 1 and g <> 'h' and lag(size) over w = 1 and pg <> 'h' then 0 else sep end as gap from k4 window w as (order by n)
  ), k6 as (
    select *, sum(case when gap = 0 and ch = pch then 0 else 1 end) over (order by n) as run from k5
  ), r as (
    select run, min(ch) as ch, count(*) as many, (array_agg(case when pch is null then '1' when gap > 0 then gap::text when g <> pg or (t = 'U' and pt = 'l') then '1' else '0' end order by n))[1] as gap
    from k6 group by run
  )
  select coalesce(string_agg(ch, '' order by run), ''), coalesce(string_agg(case when many > 1 then '1' else '0' end, '' order by run), ''), coalesce(string_agg(gap, '' order by run), '') from r;
$$;

-- 有没有不许用的词。每一种读法里，把每一小段的指纹拿去对词表
create or replace function public.cz_hit(p_text text, p_name boolean) returns boolean
  language plpgsql stable security definer set search_path = '' set jit = off as $$
begin
  return exists (
    with v as materialized (
      select x.v, l.cs, l.dbl, l.gaps, char_length(l.cs) as n
      from (values ('r', true), ('i', p_text ~ '[0-9@$€!*|+]'), ('l', p_text ~ '[0-9@$€!*|+]'), ('f', p_name and p_text ~ '[\u4e00-\u9fff]')) as x(v, on_),
        lateral public.cz_letters(p_text, x.v) as l where x.on_
    ), g as materialized (
      select v.v, s, len, substr(v.dbl, s, len) as d, left(md5(case when v.v = 'f' then 'f:' else '' end || substr(v.cs, s, len)), 10) as k,
        substr(v.gaps, s, 1) <> '0' and (s + len > v.n or substr(v.gaps, s + len, 1) <> '0') as whole
      from v, generate_series(1, v.n) as s, generate_series(1, least(18, v.n - s + 1)) as len
      where position('2' in substr(v.gaps, s + 1, len - 1)) = 0
    ), m as materialized (
      select g.v, g.s, g.len, w.kind from g join public.cz_words as w on w.k = g.k
      where (w.need = '' or g.d like w.need) and (w.kind <> 'w' or g.whole) and (p_name or w.scope = 't')
    )
    select 1 from m as b where b.kind <> 'o'
      and not exists (select 1 from m as o where o.kind = 'o' and o.v = b.v and o.s <= b.s and o.s + o.len >= b.s + b.len));
end; $$;

create or replace function public.cz_text_ok(p_text text) returns boolean
  language sql stable security definer set search_path = '' as $$
  select not public.cz_hit(public.cz_plain(left(p_text, 300)), false);
$$;
-- 名字查两遍：照原样一遍，把空格和符号都去掉再一遍
create or replace function public.cz_name_ok(p_name text) returns boolean
  language sql stable security definer set search_path = '' as $$
  select not public.cz_hit(t, true) and not public.cz_hit(regexp_replace(t, '[^0-9A-Za-z@$€!*|+\u00c0-\u1fff\u3041-\udfff\uf900-\ufaff]', '', 'g'), true)
  from (select public.cz_plain(left(p_name, 40)) as t) as x;
$$;

-- 加一个词。p_code：第一格 a / w / o，第二格 t / n，末尾加 f = 按谐音比
create or replace function public.cz_word_add(p_word text, p_code text) returns void
  language sql volatile security invoker set search_path = '' as $$
  insert into public.cz_words (k, kind, scope, need)
  select left(md5(case when p_code like '__f' then 'f:' else '' end || l.cs), 10), substr(p_code, 1, 1), substr(p_code, 2, 1),
    case when l.dbl like '%1%' then translate(l.dbl, '0', '_') else '' end
  from public.cz_letters(public.cz_plain(p_word), case when p_code like '__f' then 'f' else 'r' end) as l
  where l.cs <> '' on conflict do nothing;
$$;

revoke all on function public.cz_plain(text), public.cz_letters(text, text), public.cz_hit(text, boolean), public.cz_word_add(text, text) from public, anon, authenticated;
revoke all on function public.cz_name_ok(text), public.cz_text_ok(text) from public, anon, authenticated;
grant execute on function public.cz_name_ok(text) to anon, authenticated;
grant execute on function public.cz_text_ok(text) to authenticated;

-- ------------------------------------------------------------------ 词表（指纹）
-- 每一行：类别，后面一串指纹；带“连着两个”要求的写成 指纹.第几位
do $do$
declare r text[]; w text; d text := $w$
an 00b4ff64d8 01ca7690a7 0312f497f9 036047d7d7 03ee1922b7 04673d563e 05419508c3 05757eea99 072f76e071 0908d76492 097bf3aa59 0eba1bcdb4 0ed3904836 0ef2d51bf6 0f84ee4a34 0f9e754bff
an 0fa5c7d0a7.00101000000 11648a8f84 124a8d948e.00100010 1275cb3cbc 14285a10ed 14f7018015 1520c2e69f 15f595b037.0010000000000 163753a591 178f152b38 17b350d620 17da736c36 194c8286db.000000010 1f8ab8fabd 2121f4be6d 254b70a0f0.010000
an 2563b25d2b 26f6dc7006.00000010 28da87d597.001010000 294856bf53 29cdd81c56 2b906df545.0100000 2bb37de4d9 2d75ab412d 2e55e7bded 30a23716b5.01 316928e0d2 31c38f2f34 32f93a2140 339f052894.0010010 33f55c563b 3414da4959
an 3435881326.00001 343e9cc11f 34c0291291 3561872d0a 38a2e923b2 395caa8a75.010000 3b1dffb9c9 3b985b8eca 3db1e4db16 3dfa3e337e 4189fffc06 42742758ea 428753548c 44d7ba05df 4604fc0e79.01 47ca66fbab
an 4abd73f401 4c282cd925 4c3b687c71 4da3a43371 4f3e340010.000001000000 53ecdd3945 55fa1e5380 5707de1865 59e769c35d.0000010 5ae40f80dc.0010001 5cbee56a3d 5d21b9d2f4 5d25ae1da5 5d624de5bf 611de41feb 617236abb9
an 61e72ed6c1 62008eb478 626b9f0a32.00100 63939cdec2 650f828692.00010000 6570161b57 65c30532d9 6631482151 673b0a75de.000010 69066c4b6e 698ed9ccff 6c084185ca 6d3b256772.00001 6f86235aae 6fd2295c7a 71ac19033c
an 7243603c2d 76d78a0ed7 770f15bf23 7716fb4379 77ceb9ee40 796f220341 7b11f63e90 7d7c188e3e 7e83ab322f 7f743a0b72 7fe68478b0 84402604c7 84f89ff10e.000000010 854595fd6f 887cd8e1d2 890ec24e1d
an 89e55d4f58 8a5982de35.00001 8d86a2b92d 8fde001437.0100 907c08bad9 907ee68e55.10000 918f064afd 94e8d2819b 96a2aa6823 97456486fe 97e0e24447 982c25ab3f 989c0a8a49 98a72e2b19 98f991cdb2.000001 9918ef9050
an 9b11ea7bda 9d553f774d 9f1e90ce10 9fa45bcd93 a10b9a45d9 a1398a379f a15c48618c.00010000 a292698c98 a2eec69cea a393bae49d a4d4ce4ab0 a5613f4599 a97fdb99d4.00001000 a9e806daad aa3a45e15e acd8e4b631
an ae205696f5 b187f5e6c8 b8afe29c73 b912f1327e b9941f5dc8 baa363d51a bb088f3c79.0100000 bb1a895587 bc64ef7177 be089b09cb bea3aa8131.00101000000 c078276c58 c0e6aef482 c0f05e7f85 c11dc58fa7.0010000 c39d4ff68d
an c3f175cef7 c587b2d22c c7e12febd8 c7f7e5223a c85b05079f c90c36f2a9 ca7ff3b028 cab0d7dd57.0010000 cac2186ca0 cb2e71fbeb.0000001 cde8a743d3 cfee9c8d95 d04d5b3ec7 d15b0ff178 d321218999 d51e5658d7
an d5ae08e8e6 d6d66eaf56 d8cb34d492 d93f050b70 dae29909a7 db575150f0.0100000 dba00d5e3b dc84eb78e1 dcb7d3389d dce662efcd dd09232c3c.000001 dea25b0af6 df8ad45b35 dfe5f8e801 e2521adb10 e37994a1ef.00000000010
an e524ee76b5 e66efdee04 e6a9530a66 e6e677a23d ec02751f65 ec3385991e edaa52674d f15ab4afb3 f17e5912eb f2cbe6890a f46e67a86d f5b24b4ebc.000000010 f5b40931fd f5de3b5c66 f62de4df53 f6d5966e9a.00010000
an f7c145efc7 f7c35a9cfd f97ee44aef fa3c70fecc fa892a48d3 fb3194ca16 fc2ea18731 fd4c2f8c97 fe325cf304 ff84a00979.001000000
at 026a388661 02c3f5e79e 03d624ff8b 03f61981ff 04e5b60e52.0010000 092c34b673.00100 09f1bd5045 0a1a789636.00100000000 0e523cf4bc 0f1d8ced8b.0010 102766b0f5 1249d9797b 13645987f2 13cb8d4662 1451eff438 159823ea24
at 15a40ea0c5 15d03d522d 16e6f475b6 17be1b33f3.00100 1825e1e9c6 1858cfec6f 189efd7c96 1cd586bdcc 1d993eed97 1dea8427d5 1f09ca028d 1f6bdc7792 2277d75399.001 241fe60165 24ce72bdc5 24fe7df047
at 257017b398 28169ad4b8 284f66f358 28984177b7 2b9df7fdd6 2bcd43aba4 2c107fd444 2e09c46b04 2f3f423ba8 31742ce13d 34017d23b7 352f265400.00100 359479e50a 3686019559 36b6bdb065 36c0290689
at 373a92edb6.010000000 37eee4e91c 38480f9b88 3927db2398 3c21a27401 3c413854f1 3dd196f539.000001 3dd7be08d8 4022d584bf 402cc33bcd 409b1fd6ab 409cf45d30 411f9e2585.0010000000 41966f86af 4287b7ca65 42c38d0c93
at 43d5f1e888.01001 458883ae58 460119b8df 47b6d46242 4854b59c33 48dccc7b3e 49fe610c24 4ac2fe7fd1 4b7eece554 4e3bd04cd1 4e98c72ab9 4fc09a5d94 547dbe2fb1.000001 54adc7b9f2.00100 5724a8a363 595aec1e57
at 597a966f74 5a7c31dfae 5add9b0137 5d45b85e2b.00100 5eddd9b3e9 5ee982b5fa 5fb10d8ea7 6163458a00 62797876b9 631d309bcc 6355ae1fb9.0000000010 63c3735f1c 64ab68cf59.001000 6514406283 68e15af9cc 6925808158
at 698b7237cb.010000 6b2e288a20 6c51eb8036 6d43b39a0b 6d507f81d2 6d6827e8ad 6d89f7c6bd 6f02776acf.00100 71af870246 72b61e3108 735e43f028 7a0b7b0898 7a9cd6ab5c 7b34202868 7bc66d4625 7bd20bee53
at 7ed57ac3f9.001 7ed64b7881 80efb464ce 81e10b53f8 81fd91458e 8332189037 83be89643c 848908bf8a 857d98cf77 8a1971de35.0010 8b8f8912ba 8bd634bb8a 8ccdc8885c 8d449cf4db 8e338ee891 8f00ac85d5
at 8f81b50a96 90067f6dfb 9123d513af 919e54d3d2 92db9d5391.001000000 92f2609f2f.0010 9363f48f4f 94fde8f10d 957f4352d6 960d74d3b2 96530e4345 9684fd614b 97c913b4dd 98d03c8eba 98ff5e157d 9975410663
at 9aee3d6689.0000010 9ba4ab1670 9eda8d6347 9f623d0f0e a09302313b a1ffd40666 a2411ad124 a32d1f97fd.00100 a37620bc56 a5a9fbca7b a6a1d2bac4 a71d950d6c a859fc5c5d a991d76365 a9edfb68b6 aa32406e8c
at ab5e94f757.00100 ac5b075f6c ad0e9d5ed0 ad3a315a94 ae622cb2ba.00100 aeb60fb176 b019e4c994.0010 b1f540f8b9 b2156b82c6 b2e089c8d4 b48137fa99 b4969563c8 b6325a8029.0010000 b84e3cba2b b8579f2f03 b98b17230a
at baf0463ad0 baf9fc9de5 bb3a565998 bbc31cb01b bc1f44a33e bd1e3e31ea.001 bdc8b7c145 bea47bbf5c bff6cf005a c016d21774 c02b7d24a0 c2fc2f6443 c4e27d9b94 c5b68fcfba c62cb08963 c6bc6b507e
at c849f9c638 c8e114fb83 cab08a68e2 cbc52212bf cc6e43d887 cf9a879316 d01b8230a0 d2039849d1 d344c7e7f5 d608a05a43 d62301d83b d650d5deb5 d6654fa32c d6a25a30d8 d7ac957657 d8499f5e39
at d942aaab09 d9ac6c4e13.000001 da28371034 dad9e90fb2 dbaaaa00da dd97792af0.001000 de8f6fef93 e07e6ff886 e15c9af040.001000 e19684a716 e392090240 e3f6c25093 e62a73b624 e683c87d46 e761b051b8 e94ce6aa72
at eb79afe1d4.000001 ec986063bf ee2a23af40 ef52426249 f03b8c5a2c f0c46d76be f36d6e8ffc f3d08770a6 f705393301 f77415e3d0 f779d9d18a f87e59dc05 fa08ce1a44.0010 fa3cb35399 fafc99f400 fcc3999476
at fd6827cb58 fe6df48685 ff21bc4372
ot 03c3b74075 072fcd7722 078c1005f4 0b1677b508 0c5fb0d360 0c62ab206b 0d5eba13c8 0f36365ebf 10b5e23caa 120218c825 120bc4e389 1b4ce31ca6 1bab61643d 1d2fd358c7 1dda152bb8 2415d86bcc
ot 241e904508 281f76ff02 2aac8abb32 2cace9a7b6 2ce98e6ebe 2d5a1a8331 2fc109a805 317cacfb39 3268406e14 34f1acc367 3595d26fef 35b1b22989 38a27a9e52 3a2b3fba66 3e06831728 4285d97a76
ot 4323378a27 438b663a41 47338e380b 4d6db54c23 4dae6e3dc8 4e8adebb28 4e8b977afa 4ef563a8e6 4f9bdcc446.001000 508081c413 508def647a 57002216d5 5a663e6438 5bcdfee356 62366eae34 62ba2d71d8
ot 63878b510c 66619e7217 67580bcd6f 676d77c4df 6786f63d54 67de64fd16 69d894978f 6c50cc7870 7267e93e7b 72a68cd7c1 72f7b12bdc 76a84bf002 78f33f60d5.00100 7a220d428c 7a6e3e7dd3.00100 7cdc32d0de
ot 7f1ccb3746 7f7b781a74 86a1fc2ffa 87a1e0dfd8 8868e60ed4 8a11ca13e1 8a6e35aaff 8a9c365ea1 8ac6929213 8bfaaf2c45 8d147e2e89 8e6b855e5d 8ed1afd704 8f9cc122ec 90fe06b9ce 95298ce04c
ot 99764a2dc4 9b1ff2f116.0010000 9c72fa6085 9d90170e84 9db85c93e2 9f4c32357e a682a6706d a7cd609a6b a9ce030cfa adef88657f af36384510 af43a4396e b15a88ded9 b325f3695e b3d801015b b51659f4dd
ot b53bdf83a6 bb189d5896 bc0492dd39 bc5cc372c7 be7e311978 beb7248d3d c7c314839a c908579582 cd57252a1d cfac5a149a cff645a5a9 d4be53098a d60b76de7b d9d4061b62.000100 db0565eaa1 db66cdf9a9
ot dc7d0fd921 dfcbe96c68 e0210505b5 e1135b4b88 e223e05817 e959527363 e980ef51ee ecbf0ad1ae efb42a3c26 f01fa0e468 f0e6a917b4 f1002edd58 f1bb47f6f2 f331b0c34d f38e961294 f404079415
ot f5cc0807a5 f65952c9c7.0101 fa0168e065 fc9a8f21d7 fde47c1c94 fe01411e35 fe3e366c20.010100 fff6ae04de
wn 0422c67690 0753350b3b 095291d662 0a478fd4ff.010 0ade91adf2 0eddcd85fe 0fafe0242e 0ff4abdc3b 10e03f5f31 153c537605 17ebbe2c69 1842a0c302.010000 1a16e4f86e 1a4a0873b7 1a5028c09f 269b42acb3
wn 2a1853335c 2b6d39e4dc 2bc1297789.010 2dfc97e5e0 348a448a51 394fb76141 3a14281141 414c7ad556 414c7ad556.00001 42e99de3c4 44b4fd259f.0000100 4648b90345 4a705d6b66 58ad61f0a0 5ee3ca63ca 5ffedc3384
wn 60984176ab 60ca956257.00100 64b038101c 681ff9a441 68bef64716 6b959dc08e.01000 6cedee396c 724a2aaf46 7d95328edc 7ed201fa20.010 7f55a0ed8b 80d74b916a 8147cef727 81c8eb975d 89eb09ea75 920e119533
wn 921c224aba.0010 9268d0b2d1 92f2609f2f 942e8b43fb 942f26fca7 945805e27b 974a170caf 9a9c933853 9ba9bb81b2 9d67df3d6d 9e5cff2393 a083619bb3 a122348687.0010 a1e6f2a233 a5db77269e a5e4baf07c
wn a6be98c8ae ac3b2418cd ac8e0c9833 ad77ec643a b198de6bcd b67cabcef9 b78b885cd2 b9da657f3b bf1f178a61 bf21a14d8b c15d670171 c3b61e8f81 c4a6c07a8a c67bc498a5 c7074be75a.1 c74ac70f6e
wn ce2f1b8a09 d01eb4a2e7 d42a5263a6 d6e97f1ec0 d70b9e9b00 d8eec7e65b d8eec7e65b.0100 da43c2e0bb dd09232c3c dd423e15ea dd572801d8 ddfe270eb6 e5ca51105f e6a0c1183f e7fd967593 e95161070c
wn ed568ded72 eec38a6d10.0100 ef2712b1bb.1 ef3d0c75be f0d376ba2a f0e96c990c f19915aa13 f270accfd9 f30784a6de f3b3567de9 f5ab462e06 f655980f35 f65952c9c7.0100 f970e2767d.01
wt 038e807e75 066fc7b468 0b6c9d3540 0b747186a6 0fa9d94de8 11a0b0bfa1 1e9fe6b2f9 1ec9e05676.001000 2047a58fb1 22ac12e595 26da6a6925 2a9af3318b 2b5a15d9f8 2d2b0783a2 2ea76074f4 2ee9684e3b
wt 2f7ab4f1d7 332db70882 347341c085 359f96973c 3bf618f84a 3c3662bcb6 3c88b51b66 3e12ec4d99 46d0cb1bff 4817b42788 4f9bdcc446 51c4088924 52fb9dccfe 5435cfddc7 576031f7b5 58ff839f4f.0010000
wt 5a32ff6d1d 5f3e89efb2 60b7719aec.001000 69b4d5ce9d 6c8de65cfa 6c8de65cfa.001 6d892e8e39 706c3ea58b 7243603c2d 77bab07014 78f33f60d5 7a6e3e7dd3 8121a5aaa8 862fe672b3 87a6565ddb.0100 89116b7f25
wt 89e55d4f58 8e81eae714 8f417880f0.001000 8fde001437.0100 93869cea3b 967697183e 983946e78b 98a72e2b19 9bc27fab7e.010 9cf5fe74d0 9f9d51bc70.010 a11c1e7006 a6680eaa57.00010 a9603eec66 adbf67b0c5 b52b073595
wt b59f8f3854 b9e5b80be4.0001000 bd8260abc2 c0481d3089.0010 c29b0f2822 c592eff562 cd0787bfba.00100 cee8289955 d15b0ff178 db4d8af844 dcb56c4529.0010 dcb56c4529 e1a95f7d9e e4294ba150 e80e6257f4 e97b03344e
wt ef35541565 efde81f569 f7c35a9cfd f97ee44aef fdf8b2f3fe fe325cf304 fea321ba42
$w$;
begin
  if md5(regexp_replace(d, '\s+', ' ', 'g')) <> '103fa972a8ba445d5f460ffdf674d336' then raise exception 'cz_words: 词表抄错了'; end if;
  delete from public.cz_words;
  for r in select regexp_split_to_array(trim(l), '\s+') from string_to_table(d, chr(10)) as l where trim(l) <> '' loop
    foreach w in array r[2:] loop
      insert into public.cz_words (k, kind, scope, need)
      values (split_part(w, '.', 1), substr(r[1], 1, 1), substr(r[1], 2, 1), translate(split_part(w, '.', 2), '0', '_')) on conflict do nothing;
    end loop;
  end loop;
end $do$;

-- ------------------------------------------------------------------ 玩家档案：不合规的名字存不进去
alter table public.cz_players add column if not exists must_rename boolean not null default false;   -- 数据库自己盖的，网页写不了
create or replace function public.cz_name_check() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.name is not distinct from old.name then return new; end if;
  if not public.cz_name_ok(new.name) then new.name := '新邻居'; new.must_rename := true;
  elsif new.name <> '新邻居' then new.must_rename := false; end if;
  return new;
end; $$;
revoke all on function public.cz_name_check() from public, anon, authenticated;
create or replace trigger cz_players_name_check before insert or update of name on public.cz_players for each row execute function public.cz_name_check();

-- 把已经在用的名字查一遍：不合规的换成“新邻居”，抄在单子、留言、摊位、捐献账上的名字一起换。返回换了几个人
create or replace function public.cz_names_sweep() returns int
  language plpgsql volatile security invoker set search_path = '' as $$
declare n int;
begin
  update public.cz_players set name = '新邻居', must_rename = true where not public.cz_name_ok(name);
  get diagnostics n = row_count;
  update public.cz_listings set seller_name = '新邻居' where not public.cz_name_ok(seller_name);
  update public.cz_helps set by_name = '新邻居' where not public.cz_name_ok(by_name);
  update public.cz_sales set buyer_name = '新邻居' where not public.cz_name_ok(buyer_name);
  update public.cz_signs set name = '新邻居' where not public.cz_name_ok(name);
  update public.cz_notes set name = '新邻居' where not public.cz_name_ok(name);
  update public.cz_stalls set name = '新邻居' where not public.cz_name_ok(name);
  update public.cz_gifts set name = '新邻居' where not public.cz_name_ok(name);
  return n;
end; $$;
revoke all on function public.cz_names_sweep() from public, anon, authenticated;
select public.cz_names_sweep();
