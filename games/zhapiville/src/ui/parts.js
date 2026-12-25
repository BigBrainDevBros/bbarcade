/* 界面 B 部分的模块清单。B 每写好一个文件，就把它的名字加进来（不带 .js）。
   index.js 启动时只 import 这里列着的文件——列着的才去加载，这样文件还没写的时候浏览器不会去请求一个 404。
   每个模块：export default function register(ui, game) { ui.registerPanel('market', (params) => openPanel({...})) }
   可选的有：market cook fishing look notice account help guide
   第二批：crafts（选专精 crafts + 工作台 craft）travel（电车站 tram + 摊位 stall）project rank social（好友 friends + 留言本 guestbook）。
   第三批：invite（邀请朋友 invite；城里只有真人玩家，靠它把朋友请来）。
   xmas：圣诞树下拆礼物。
   chat：左下角的聊天框（按 Y），不是面板，开着也能走路。
   today：今天的三件小事和窝里的蛋（左边一张小卡），隔了一阵回来时上面一条「你不在的时候」，都不是面板。
   way：指路。左上角的小卡、快捷栏右边的剑，不是面板；世界里的光带和牌子在 world/guide.js。
   lessons：一步一步教新玩家（快捷栏上面那一条、指着按钮的小手），课表在 src/guide/lessons.js；要排在 way 后面。
   story：开头剧情（opening.js 演）、信箱和上一个住户的信（letter.js 是那张信纸）；排在 lessons 后面。
   post：往别人家信箱塞字条、拆自己收到的；自家信箱那块木格子在 story.js，排在它后面。
   lux：广场上的无人小店，什么都卖、贵得要命；toll：别的镇野外门口的售票亭。
   keys：新人离拿到钥匙还差几步（顶上一把一段一段变金的钥匙），做完了放一段拿到钥匙（keyscene.js 演）；早就有房子的人看不见它。
   place：走进另一个地方时顶上正中的地名牌，自己走，不是面板。
   map：右上角的小地图（不是面板），按 M 打开的大地图（是面板）；画在 world/chart.js。
   settings：菜单里的「声音按键」那一页。
   menu：右上角三道杠打开的那张，一格一个大图标。
   村长（面板名 mayor）和交情（面板名 bonds）的位置在 book.js 里留好了：谁用这两个名字 registerPanel，翻页签上就自己多出来。
   village：村庄成长。左上角今天活动的小图标、活动的画（fest 面板）、集市棚换东西（swap 面板）、修好一项时的横幅、留言板上那一行。
   mayor：村长。一个面板（公告、投票、这一周的小活动），留言板上一行，投票那两天左上角一只小票箱，换人和贴公告时一条横幅。
   townhall：小镇管理。一张全镇的大图（townmap.js 画），谁住哪儿、街、公共地、扩建；自家的栅栏院门也在这儿换。
   不是面板的共用文件（townmap.js、info.js、fishcard.js、sheet2d.js、letter.js、opening.js）不登记，谁用谁 import。 */
export const PARTS = ['market', 'cook', 'fishing', 'look', 'notice', 'settings', 'menu', 'account', 'help', 'guide', 'crafts', 'travel', 'project', 'rank', 'social', 'invite', 'xmas', 'chat', 'pet', 'party', 'lux', 'toll', 'today', 'way', 'lessons', 'story', 'post', 'keys', 'place', 'map', 'village', 'mayor', 'townhall'];
