-- 扎啤小镇：中文脏话也拦，留言和告示跟聊天一样查。接在 zhapiville-names.sql 和 zhapiville-chat.sql 后面跑，可以重复运行。
-- 只做三件事：词表里添一批指纹；查词函数少误伤数字（“8008 金币”“5B 班”不算）；cz_notes、cz_signs 写进来之前查一遍。
-- 不改任何已经存着的内容，不碰 FaceOff。被拦时报错 bad_words，不说是哪个词。
-- zhapiville-names.sql 会把词表清空重填，所以那份重跑以后，这份也要再跑一遍。
-- 撤销：drop trigger if exists cz_notes_words on public.cz_notes; drop trigger if exists cz_signs_words on public.cz_signs;
--       drop function if exists public.cz_text_check(); 再把 zhapiville-names.sql 跑一遍（词表和查词函数就回到原来的样子）。

create or replace function public.cz_hit(p_text text, p_name boolean) returns boolean
  language plpgsql stable security definer set search_path = '' set jit = off as $$
begin
  return exists (
    with v as materialized (
      select x.v, l.cs, l.dbl, l.gaps, char_length(l.cs) as n
      from (values ('r', true), ('i', p_text ~ '[0-9@$€!*|+]'), ('l', p_text ~ '[0-9@$€!*|+]'), ('f', p_name and p_text ~ '[\u4e00-\u9fff]')) as x(v, on_),
        lateral public.cz_letters(case when x.v in ('i', 'l') and not p_name  -- 单独的数字就是数字
          then regexp_replace(p_text, '(?<![0-9A-Za-z@])[0-9]{2,}(?![0-9A-Za-z@])', '0', 'g') else p_text end, x.v) as l where x.on_
    ), g as materialized (
      select v.v, s, len, substr(v.dbl, s, len) as d, left(md5(case when v.v = 'f' then 'f:' else '' end || substr(v.cs, s, len)), 10) as k,
        substr(v.gaps, s, 1) <> '0' and (s + len > v.n or substr(v.gaps, s + len, 1) <> '0') as whole
      from v, generate_series(1, v.n) as s, generate_series(1, least(18, v.n - s + 1)) as len
      where position('2' in substr(v.gaps, s + 1, len - 1)) = 0
    ), m as materialized (
      select g.v, g.s, g.len, w.kind from g join public.cz_words as w on w.k = g.k
      where (g.len > 2 or w.need <> '' or g.v in ('r', 'f')) and (w.need = '' or g.d like w.need) and (w.kind <> 'w' or g.whole) and (p_name or w.scope = 't')
    )
    select 1 from m as b where b.kind <> 'o'
      and not exists (select 1 from m as o where o.kind = 'o' and o.v = b.v and o.s <= b.s and o.s + o.len >= b.s + b.len));
end; $$;

-- 词表（指纹）
do $do$
declare r text[]; w text; d text := $w$
at 009784ded6 06b2e217b1 08be6a7e17 0a0dd5fd8d 0e27e06873 1205c462d9 13b7d463fb 14c41f36bb 1d1c6bb45b 1daa3a6dac 232cb78848 24d5248d5c 2c338dcb94 2ee39a130f 2f233858e1 30a444467d
at 30acd1cb7b 3567d399cf 3672b4d7ff 370939ef29 3d759b2650 4056907eb3 40b51ec361 40c3bd4f7f 414390a069 43aaa9a20d 43eb3df898 468651f4a4 47ca66fbab 492fee3f53 558de6cc2b 567bcc7f34
at 567d096f22 567f4238e2 577c406e0b 59880039de 59ac225bc4 5d624de5bf 6034f731f3 60949d8fe0 69ade97935 6a65f06e49 6c08031136 6fb4da20b7 71c5b1a4c9 725b28c946 73c5047f23 7716fb4379
at 775513bca5 777a387e6a 77a69a4d17 7d4f7ff652 84859e5341 857fbf6871 85ecd678ed 864fa5b096 8bdcdbe9c1 8e7eb2145c 8ed323d13c 8f3c04c49a 908ffa2550 930f7f2712 9347678d51 935f456926
at 9592278bdf 968a9848ba 9803375250 9bcefabe26 9c0ebc37a5 9c3640ab9d 9e62eec94d a0617a101a a3b4022f94 a4d4ce4ab0 a75f4f83e7 a8e2996a46 ad17076dd5 ad6be69370 ae205696f5 aeda4ad26c
at aefd4c7b98 b482df1cfa bafda1ba42 bb54456e55 bba5a3315e bbeac85a58 bc6afca529 bcdb28431a c06be98b0d c10a1396c5 c1de0ed5e9 c39d4ff68d c3f175cef7 c799b6128f c9c3159337 caaec285d2
at cd1a22dfe6 cda0d5835b ce6394ba85 d3aabd3bff d5eb8d6ea9 d62a786826 d7e65724cb d8ef3271fb d99449ae7a dacfc5aa63 dea25b0af6 e2521adb10 e5aceed60e e98a996430 efa40c39a4 fad2eb8a27
at fd8de85b7a fff25c219f
ot 01080ffcc9 016a182d57 01918cdbd9 01bc095ee6 0229c9c2a2 025b80041b 02f2b3d354 034b74c16f 036872d5ae 03f7e4e351 0450667524 04ec927951 05a4fd4cf4 060ece12e1 06f619d56a 070cf1b592
ot 075e611d26 07aeffb8b8 07d25fa3f3 07ecc2eed5 089e8c569d 092d6d6daa 09364bb57c 096060ca30 09fa3b62c6 0a761fd6f3 0a9594c560 0aa2713d3e 0b75c26225 0ba92ff5b2 0bbfd99e5e 0c05cdf966
ot 0c19cdfc5e 0c70546f26 0ca7a4d5b7 0cfb020856 0d361042ba 0d460ed818 0d7f36a496 0e427b3341 0f39b6995a 0fa47d9750 0fbe2ed266 0fccf7e253 0fd2d33233 101cca5550 10cffb10ca 11036e3109
ot 11a5377f58 12855dbbc0 12bbc9b381 135bda5d6a 14756d21ed 1525dc0c8d 154fdbcc42 157c62009a 162ba7bda6 17628aa52a 17ce361114 180817a52a 185ad9d4a5 18905c8c10 1991e7383f 19deb6c8b8
ot 1a1d22871f 1ab3766d3f 1af4000c79 1bbe7416fe 1cba60af2d 1ce60174a6 1cfe7e7b29 1d3be26bd2 1d6276aa14 1e48b93775 1e8f288e2b 1ee5bae563 1f190fb0e6 1f69029f7b 20a20c4fbb 21223aa00d
ot 214a760d3b 21ef64a16c 23578a5c25 246994075f 247e53dc99 25290487d4 254547e822 25b5a39e52 25d97afc46 26230e1080 26c19dbc4f 2766ca6438 27c4c754a5 28155d9ae1 284a4ca728 287697e445
ot 294b56a534 2a1976e6e7 2a39ca939c 2bf0837ed4 2c3d71ba9a 2c4e0d6f7c 2cb2296a24 2ce094eba2 2d99ebc9f1 2e51da91fc 2eceb7a74a 2ee5761c8f 2f3c1cfc55 2feb36713f 3068f776c5 307dec9862
ot 30941f8443 3131404ec4 3160fa5b97 3169cb165d 3223c22d33 3261afac4d 3365095ea2 349adf8984 34a188238f 3504e69566 350b5c0c35 3514a17533 351b6e2e13 355d42fdb9 35c13744c4 35fedce1f3
ot 36349d2abe 3645624053 36eadb46cc 37ff009323 3921ca21fa 392842c2f7 3948c77e29 39b82117bd 39bb573b4c 3abc2fcc79 3b3072940a 3b60ba4f46 3b6ec05516 3bd312d431 3bd77ee536 3c8d2ad47a
ot 3d1969c06a 3d3b07f932 3e7f5aa393 3f2d428090 3f40d94943 3f80aa9c39 3fdd50f047 3ff6802fc1 4008b05741 406eb623af 40b8fe475a 40c2efa86f 40e271d969 41da2ac49f 4222cebb55 423fc07bbd
ot 4284fa873e 42868a86ba 42a6891683 42b2704b62 4304fdc31e 434ffe334a 4371ba1dde 4374efd128 43d69fcdda 43ed35cfa5 4414c085bd 4485328eae 44be729f45 44cdd098a9 45966a5f62 45e62207a3
ot 45fe9011e6 46e1ea2b04 4718e65511 47879f658a 484b4f53d3 48df527405 490c04be58 4928836788 49a4074b6b 4a8f3d07ef 4b04c4943b 4b4416e7fa 4b9aeed533 4bfc264c9d 4c1a20e663 4d9abd4dc6
ot 4dba43e9a0 4e2dbd0033 4e67edd869 4ec9a03bd0 4eec30e9d7 4f04fb3ad5 4f6b583e89 50332846c9 5060c9af69 50bbbf5394 5137d99269 51801f913b 5214f1aa9e 529ac36b30 5341d587b7 5370fd96cf
ot 53d60b44c7 54091ca97b 54c258f7b6 54e8bbcd52 55436e9eff 5546b43083 55990eeb8f 565391b8d8 56e74bfd21 56f3872016 570ac6866f 57458b6632 58eca8d27e 59829e1d16 5a8c47b0f5 5aeec19851
ot 5aeffd0df1 5b5543b4ab 5ba56bb2e5 5c15a20b8b 5c6de65e52 5c7df20992 5cb1867663 5ce7fa2a71 5cfae2f66a 5d6486fab2 5da9b0ab5b 5f3bacca63 5f78b2e9d3 603e730986 60f836665f 616466a116
ot 61baad93ad 6215350fa0 626262538a 62d0c56a10 6353efbd8a 6385b7b8e0 64fa6d5611 6508e5e505 652b12aaed 6666a57d6a 669990f6d2 673ba762fe 6740bd484a 67d7653b2c 685d757b70 6878fab99a
ot 689cd2558c 690d3d8213 693289390e 69dc1c397d 6a108fe2e6 6a64a743d7 6a65c80a9a 6ada424a36 6b12a41733 6b410ce925 6b92a75a0a 6bc9b7d7c9 6c74a5a62d 6d92bd3525 6dc5900440 6e014344ed
ot 6e1afb3718 6e29ec253f 6fbf0dfc75 7027dffa3a 7028e04bc6 70d7a6f474 716ac7421b 71c78cd567 71f8976fbc 727107684a 72f37a7cd5 72fc1a3d58 7343378f9a 73b1298b8a 73cfbb8166 74ea1f80bd
ot 763d64222c 772dffa114 780bea75c9 7813adfe5d 7873b19069 79183cf552 79529c0d0b 79ddaad971 7a0fc17e1e 7ad4d11f04 7b21830169 7b3537e198 7bbbf8c83e 7bfc61c41e 7c16637e1b 7c2101cd38
ot 7cb770f0c5 7d223bcac8 7da3df4ad6 7da8e5d3df 7e80f430c5 7f2d01eeb4 7f4657a6fe 7f4d492f74 7f70608694 7fb6fe238f 800a54f4ed 80bc7793ef 81240e20e8 812cdb8251 820929e76d 82abf18779
ot 82e9338b60 8309456729 835493aac6 83d2a5e723 841f00791b 8538bd3403 860105c87b 8618c278a6 8671e71841 871bef6be1 872edadb5f 8741007d90 8799c39dbf 87ef34f053 8817b5cb78 88a0deaa07
ot 88a0eea607 89269c473e 897a5b02cf 89985f3080 8a23fd930d 8a25267c15 8a2a88ec99 8a50166af1 8b1d9a208a 8b2017ed8f 8b5a8a5964 8b68d97840 8ba11cafa4 8bb57269dc 8bcf8fa529 8c4e42c307
ot 8d4738b88a 8dcd302c3c 8e1e2e99c4 8e9f26fc09 8ec06086fa 8ee20f375e 8f2cbb4b28 8f71f219f0 8f7908e9c1 9008f60aca 902b96ab20 910937c3d8 914bcd0e70 9166485433 9197341d6d 91cd3bad5c
ot 91f0131678 928bb9c1db 92cd5b9f77 92dc6b8fb3 92e58a4001 93125122ca 93236f6625 9343bbf16c 937572c9d5 93e4e44ecd 9478993086 94d25dd4f5 94d8bb9049 94f173408c 9558693e4c 95d61714fe
ot 95d686a948 960bc9ea32 967463e395 96a69d1888 96d167054c 96e34b1f15 970551a063 9709b4e122 9797ed888d 97c24f481f 980f9a93d9 983d2bbc3d 9876dfdf0e 989d7a38f7 99a3ca957e 99c6712be6
ot 9a0f45442d 9a5fbf7dcd 9a91dad1bb 9a9e77e50f 9add5311d0 9b9744c57a 9b9fc0adaa 9be9f5bcda 9c6d31d38f 9c97a8da8e 9caa70b8c3 9cafa04894 9cb664486d 9cc6d7ee6b 9cd5e3865c 9e5f458042
ot 9e6db95f27 9e8d6603f4 9ef40558c2 9f369ea0e0 9f4d87df03 a02e00c000 a0b6d5c92b a161fd78e0 a1c943541d a1f8f9cd59 a3240f1d22 a32c830377 a3356de678 a4ac0e878a a50d94c59b a5344ef783
ot a56ee5674a a58b42c118 a5e8aaa389 a6fce6fcf6 a7c7176291 a856e690c4 a879f174cc a88b06b21e a8a5db911d a9f0109af8 aa1d972544 aaea1fc398 aaede1a380 ab1596e15f ab45419454 ac4c8272bc
ot ac7a4ff92d ac951c36be aced879799 ad535c22a5 ad7aef87b3 adf8e69479 ae30f2542d af17993db7 af9ba16c17 b00aa7351c b00b15bb90 b00d555b4a b02801b9e4 b1a66c344d b1b1d71456 b205b625f7
ot b2c719e66d b3539bd77c b39d0cd172 b3e9ac4dca b4296cc860 b46d0bb0f3 b5a189f5d9 b5c6cea4fe b69fd345b4 b6bc728ab7 b77c9e6b8a b78eaa37cc b78ec628a0 b7caf9bd87 b82c3c31fe b868f8cd5e
ot b8a4905cc3 b901570406 b913b2632d b96174d413 b96dadd291 ba1db0ad62 bb0c8cfcb0 bb13a74ce5 bb52737f74 bbc5a56c9d bbc61ea9c3 bc3f780acc bc58a3f507 bca310d870 bda575192c bda6790b91
ot bdf2f5aec5 be0196e0d3 be1ed3258d be3c0618ce be428872a6 be440c08b6 bec08d31fc bedf817b4c befd4886c8 bf2a35f6f9 bfa6d12007 bfea842062 c11524a2db c11994e631 c1b10037ba c1c8503fd1
ot c1f11d1c37 c22ab49ea0 c2525e8574 c28503ab93 c29c424679 c2f3db3665 c363052d3a c3743d2243 c49c17c955 c4c5887232 c4f9d64169 c4fc8c0d65 c50342a4e4 c51bf45cb9 c521a36bfe c549f8069a
ot c6af46f107 c7481c8889 c79d0f7f20 c87993e874 c926c21c5b c9688c617e c9bda2d2cd ca5f7641ca cb20511ccb cb99cb0e8c cbde615dc3 cbf278fe4c cbfc019357 cc15ecbdb5 cc3cb612bd cc6140ff1e
ot cc876a31ee ccdda32546 cdb02ff416 cdfea2c59c ce49bc9bc9 ceff058258 cf2b54794d cf4251a2f7 cf44267cd4 d003df64d1 d096d7573c d0a0ec52c2 d0a27b06f8 d0b0a7c67a d0c62559f6 d1f302b4d1
ot d264d6ebd1 d2a1efbf42 d2a74d4b0f d2be178e24 d2d3304a70 d2ea6231a4 d32adbd764 d32f5960ab d3d452130d d3f14a0ebc d40d1c092e d466a810b7 d47b0335ec d5229c6b3f d5ba5650b6 d61dfe4527
ot d66333abf7 d681b80da9 d6f905dce5 d71e6037dd d7501e2dc9 d82e685c19 d849e10dc0 d88c5f430f d93595c601 d93b612199 d9f96e6070 dabdcdd320 dad6de806e dbcfa14e2d dc1c6dcd14 dc5aa98658
ot dccdf036e2 dd9e4d7798 df7d69e97c dfe6765f7c e06f3aec80 e1b06646e9 e24dfa16eb e2c3d2fc4c e2dd7d5a8b e3da48dd68 e41c6d54c3 e44a7d9ede e498128d0b e4ed97e493 e5a7f3a66f e5acb2f8e8
ot e5db58c14d e60a150de3 e662f0fcfc e6a084b562 e6b408968e e6c18a140a e712e753c1 e73dd2d88b e750bd4f5c e879b3775c e8e65ff105 e93f0a29dd e99a6d6d47 e9ca689c00 e9cc85d304 ea14adf0b7
ot eab2823531 eae71f8f3f eb68330ec3 ec1e945ed9 ec1f54a104 ec2ae456fc edcf27596d ee6758f48d eeb6aff8f1 ef3934bd7a ef3b10f7d6 efeb03574a f04ba5c4b1 f097f24fdc f0bcda8064 f0d5996ffa
ot f16556854e f177b7f151 f190585da1 f197e7fb2c f1c5e312d3 f1e2c1acf7 f204b04f8b f2ae6e9e7e f2b4273e03 f2df80e0bb f35cb6910a f361635a7f f376ffd56c f3f32f3bf6 f43ebd23c3 f443f130db
ot f47213757f f4dc2db28c f4dfc850ab f54280129d f593d045d6 f5b3d430dc f5ed896ba0 f64afabe13 f6a2381352 f6f9cba96d f7118f53c5 f71e83eea7 f7620afb87 f7a59b82eb f82e138486 f87370f5f4
ot f8be83bd88 f8f159679c f9075e1aae f984356ed3 f993e5e867 fad6742af8 fbd4d15710 fc34a7db55 fc5912a91c fd762e947f fd810f594a ff3e2f7490 ff615751ed ffbeeaa5e1 ffcf6ed455
wt 04f919e75d 095291d662 0cc1f4e625 0e09bdf2c7 0edd5a4ce0 0eddcd85fe 1a16e4f86e 1f2dfa567d.10 21d6cba94c 237577f0b6 26148d621e 316928e0d2 340377d899 35a903b377 395caa8a75.010000 414c7ad556
wt 414c7ad556.00001 42e99de3c4 5808d9b95d.0100000 7186b5f3b3 7d7c188e3e 920e119533 9da4fe1d78 a9daab1fe1 adf50b321e ae0811433c bbf4cf5c9c bf21a14d8b c734d98b9a ca7ff3b028 d51e5658d7 dd09232c3c
wt f4f6172eb2
$w$;
begin
  if md5(regexp_replace(d, '\s+', ' ', 'g')) <> '4bdc802c5c18c3a6ab62cd2ed6b4f42d' then raise exception 'cz_words: 词表抄错了'; end if;
  for r in select regexp_split_to_array(trim(l), '\s+') from string_to_table(d, chr(10)) as l where trim(l) <> '' loop
    foreach w in array r[2:] loop
      insert into public.cz_words (k, kind, scope, need)
      values (split_part(w, '.', 1), substr(r[1], 1, 1), substr(r[1], 2, 1), translate(split_part(w, '.', 2), '0', '_')) on conflict do nothing;
    end loop;
  end loop;
end $do$;

-- 留言和告示：写进来之前查
create or replace function public.cz_text_check() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if not public.cz_text_ok(new.text) then raise exception 'bad_words' using errcode = 'P0001'; end if;
  return new;
end; $$;
revoke all on function public.cz_text_check() from public, anon, authenticated;
create or replace trigger cz_notes_words before insert or update of text on public.cz_notes for each row execute function public.cz_text_check();
create or replace trigger cz_signs_words before insert or update of text on public.cz_signs for each row execute function public.cz_text_check();
