-- 撤掉镇规划（zhapiville-townplan.sql）：两张表和三个函数。网页不用改，全镇回到本来的规划；谁家的东西都不受影响。
-- 村长定过的街名、风景会一起没有。想留一份，先：select town, plan from public.cz_town_plan;
drop function if exists public.cz_town_set(text, jsonb, int);
drop function if exists public.cz_town_view(text);
drop function if exists public.cz_town_streets(text, jsonb);
drop table if exists public.cz_town_log;
drop table if exists public.cz_town_plan;
