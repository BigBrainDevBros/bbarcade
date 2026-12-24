/* 小城的联网开关。
   留空 = 所有人都是游客模式（进度存在自己的浏览器里）。
   服务器装好以后，把下面改成 Edge Function 的地址，登录了 bbarcade 账号的人就会进联网模式：
     window.TOWN_SERVER = 'https://<项目>.supabase.co/functions/v1/town';
   想临时关掉联网，改回空字符串就行，不用动别的。 */
window.TOWN_SERVER = '';

/* 圣诞装饰（地上薄雪、屋顶积雪、彩灯、花环、广场圣诞树、飘雪）。每年 12 月 1 日到 1 月 6 日（北京时间）自己摆上，过了自己收。
   想强行开或关，直接写 true / false。 */
window.TOWN_XMAS = (function () { var d = new Date(Date.now() + 8 * 3600000), m = d.getUTCMonth() + 1; return m === 12 || (m === 1 && d.getUTCDate() <= 6); })();

/* 背景音乐（assets/music/ 里的曲子，各处、早晚、四季各有各的）。只想关音乐、留着音效，就改成 false。 */
window.TOWN_MUSIC = true;
