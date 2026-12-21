/* 小城的联网开关。
   留空 = 所有人都是游客模式（进度存在自己的浏览器里）。
   服务器装好以后，把下面改成 Edge Function 的地址，登录了 bbarcade 账号的人就会进联网模式：
     window.TOWN_SERVER = 'https://<项目>.supabase.co/functions/v1/town';
   想临时关掉联网，改回空字符串就行，不用动别的。 */
window.TOWN_SERVER = '';

/* 圣诞装饰（地上薄雪、屋顶积雪、彩灯、花环、广场圣诞树、飘雪）。过完节改成 false 就全部收起来。 */
window.TOWN_XMAS = true;

/* 背景音乐（八音盒、软钢琴，夜里有雪橇铃）。只想关音乐、留着音效，就改成 false。 */
window.TOWN_MUSIC = true;
