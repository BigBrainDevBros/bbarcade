# bbarcade 后台和网站文件

2026-12-16 做的。bbarcade 的账号、《长明》的云存档、英雄榜和对台戏，后台都在 Supabase 的 **faceoff** 项目里。

## 一句话说明

- **账号**：bbarcade 账号就是 FaceOff 账号，同一个 Supabase 项目、同一套用户名规则。FaceOff 的老玩家用原来的用户名和密码直接登录；在 bbarcade 新注册的号也能登录 FaceOff。
- **Supabase 里只加了两张新表**：`cm_saves`（《长明》存档，只有本人读写）和 `cm_board`（英雄榜，谁都能读，只能写自己那一行）。FaceOff 原有的 8 张表、9 个账号和它们的数据都没动。
- **网址**：首页 `bbarcade.fun/`，游戏在 `/changming/`、`/faceoff/`。同一个域名下登录一次，首页和每个游戏都认得。

## 文件

| 文件 | 用处 |
| --- | --- |
| `supabase/schema.sql` | 建两张新表的脚本，已经在 faceoff 项目里执行过（迁移名 `bbarcade_changming_tables`）。文件开头写了怎么撤销。 |
| `site-kit/vendor/supabase.js` | Supabase 官方的浏览器库（2.120.1），放在自己站上，不依赖外部 CDN。 |
| `site-kit/bb-config.js` | 后台地址和公开钥匙（这把钥匙本来就是公开的，权限靠数据库规则管）。 |
| `site-kit/bb-auth.js` | 账号：登录、注册、退出。首页和每个游戏共用。 |
| `site-kit/hub/bb-account.js`、`bb-account.css` | 首页右上角的账号按钮（一枚游戏币）和登录面板。 |
| `site-kit/changming/cloud-bb.js` | 《长明》的云：存档、榜、对台戏房间，接到 Supabase。 |
| `site-kit/changming/net-bb.js` | 登录状态变了重新取存档；以前没登录时留下的进度，登录或注册后并进账号（局数、胜场相加，最高分取高的），云端收下了才删；每个账号在这台设备上各收各的，换号不会串；退出时先存再清。 |
| `site-kit/changming/gate.js`、`gate.css` | 《长明》的登录页，**必须登录才能玩**（2026-12-25 起，没有游客入口）。没登录、账号文件没加载出来、云端存档没取到，游戏都不开始；玩的时候退出登录（在哪一页退都算）会回到这里。 |
| `site-kit/changming/account-ui.js` | 《长明》戏牌里的账号和退出，用游戏自己的样式。登录和注册在 gate.js。 |
| `site-kit/faceoff/index.html` | `/faceoff/` 现在的样子：一页转到 FaceOff 现在的地址。 |
| `site-kit/404.html` | 找不到页面时显示的页。 |
| `site-kit/icon/` | 网站图标：一根摇杆，球头是一颗粉色的大脑。首页、《长明》、`/faceoff/` 和 404 页共用；《扎啤小镇》用它自己的。 |
| `tools/build.mjs` | 把两个页面的文件和上面这些拼成整站。 |
| `tools/icon.mjs` | 画 `site-kit/icon/` 里的图标：`node tools/icon.mjs <装有 @resvg/resvg-js 的 node_modules>`。最小的 16 像素那张是一格一格点出来的，不是大图缩的。 |
| `tests/run.mjs`、`tests/fake-supabase.js` | 用假后台把整站跑一遍的检查（80 项）。 |
| `tests/icon.mjs` | 检查每一页写的图标都找得到、大小对得上：`node tests/icon.mjs <拼好的文件夹>`，不用装东西。 |

## 怎么拼网站

```
node tools/build.mjs --hub <首页文件夹> --changming <长明文件夹> --out <新的空文件夹>
node tests/run.mjs <拼好的文件夹> <装有 jsdom 的 node_modules>
```

拼好的文件夹整个上传到网站托管就行，`index.html` 在最外层。

## 对两个页面的改动（都由 build.mjs 在拼好的那一份上做，原页面不动）

改动很小，而且不在 bbarcade 上时不起作用，所以也可以直接并进页面本身：

1. `changming/net.js` 一行：`const cl = root.claude;` → `const cl = (root.BB && root.BB.cloud) || root.claude;`
2. `changming/ui.js` 五个小口子：`chipHTML`、`accountNote`、`showProfile` 开头各加一行“有 `UI.xxx` 就用它”；开场右下角的 Claude 分享按钮和对台戏大厅里“要登录 Claude”的提示，换成“有 `UI.footExtra` / `UI.raceNote` 就用它”。
3. `changming/index.html`：多加载 7 个脚本和登录页的 `gate.css`；这几个文件的地址后面带 `?v=内容指纹`，换了新版浏览器不会拿旧的。`changming/main.js`：开锣前先等 `CM.gate()`，登录好、存档取到才往下走。
4. 两个 `index.html` 各加几行网站图标。清单文件只放首页：放到《长明》里，加到主屏幕后会打开首页。
5. 首页 `hub.js`、`index.html`：《长明》的入口从 claude.ai 的地址改成 `changming/`，在当前窗口打开；多加载账号按钮的样式和 4 个脚本。

页面以后改了，build.mjs 找不到原文会停下来报是哪一处，不会改错地方。

## 账号规则（和 FaceOff 的 `src/meta/account.js` 一致，测试里逐个对照过）

- 用户名 1 到 24 个字：字母、数字、下划线、汉字，中间可以隔一个空格、点、间隔号或短横；不分大小写。只差这些间隔的名字（Big Brain Bro 和 BigBrainBro）算同一个，后来的人用不了。换成内部地址时，老写法超过 62 个字符的长名字改用指纹（见 `site-kit/bb-auth.js` 的 `local`），FaceOff 两处要一样。
- 密码至少 6 位。**没有找回密码**（FaceOff 也没有）。
- 玩家只看得到用户名。用户名在后台换成一个内部地址：`p-` + 小写用户名（其他字符写成 `_` + 4 位编码）+ `@bigbraindevbros.github.io`，这个域名被拒时换 `@users.noreply.github.com`。
- 登录状态存在浏览器里，键名 `bb.auth`。FaceOff 用的是另一个键（`faceoff.auth.v1`），所以 FaceOff 里要再登录一次，账号是同一个。

## 《扎啤小镇》（Zhapiville，/zhapiville/，原名《小城》Cozyville，2026-12-22 改名）

改名只改玩家看得到的地方。文件夹 `site-kit/cozyville/`、文件名、样式名、数据库的 `cz_` 表、浏览器里存东西的键名都还是旧名：动了它们，老玩家的进度就找不到了。
旧地址 `/cozyville/` 是一页转过去的（`site-kit/cozyville/moved.html`），会带上网址后面的邀请参数；那个文件夹里其他旧文件先留着，改名前打开、还没刷新的页面还在用。
游戏源码在 `games/zhapiville/`。标志由 `python3 -I tools/zhapiville-logo.py games/zhapiville site-kit/cozyville/art` 画出来（四个字是按笔画搭的像素字，不是字库里的）。

《扎啤小镇》是像素小镇游戏，页面原样放在 `/zhapiville/`，**必须登录 bbarcade 账号才能玩**，进度存在账号里，换设备登录也在。

| 文件 | 用处 |
| --- | --- |
| `supabase/cozyville.sql` | 建 `cz_saves` 表的脚本（每个账号一行，只有本人读写，不能删），已在 faceoff 项目里执行（迁移名 `bbarcade_cozyville_saves`）。文件开头写了怎么撤销。 |
| `site-kit/cozyville/cloud-save.js` | 云存档。游戏原本把进度写进浏览器，这里换成一个“存到账号里”的存储：进城前先取云上的存档，之后每次改动隔两三秒存一次，关页面时再补一次。 |
| `site-kit/cozyville/gate.js`、`gate.css` | 进城前的登录页，用游戏自己的像素素材。没登录、存档没取到，游戏都不开始。 |
| `site-kit/cozyville/art/` | 登录页的背景、首页机器屏幕里的画和三个小图标，都是用游戏的素材拼的。 |
| `site-kit/hub/hub-cozyville.js`、`hub-cozyville.css` | 首页上《扎啤小镇》那台草绿色的游戏机。 |
| `tools/add-cozyville.mjs` | 把游戏和上面这些装进已经拼好的网站：`node tools/add-cozyville.mjs --game games/zhapiville --site <网站文件夹>`（加 `--no-hub` 就只放游戏、首页不动）。可以重复运行。 |
| `tools/cozyville-art.py` | 重新生成 `art/` 里的图：`python3 -I tools/cozyville-art.py games/zhapiville site-kit/cozyville/art`。 |
| `tests/cozyville.mjs` | 检查（45 项）：`node tests/cozyville.mjs <网站文件夹> <装有 jsdom 的 node_modules>`。 |
| `supabase/cozyville-town.sql` | “城里只有真人”用的表和规矩（`cz_players`、`cz_listings`、`cz_sales`、`cz_stalls`、`cz_gifts`、`cz_notes`、`cz_signs`、`cz_helps`、`cz_wild`，函数 `cz_buy`、`cz_towns`），已在 faceoff 项目里执行（迁移名 `cozyville_town_real_players`）。文件开头写了怎么撤销。 |
| `supabase/zhapiville-long-names.sql`、`supabase/bb-rename.sql` | 名字最长 24 个字；全站一个用户名，自己能改（函数 `bb_rename`，30 天 3 次，旧名字替原主人留 30 天）。按这个顺序在 `zhapiville-names.sql` 之后跑，**先跑脚本再发网页**。各有一份 `-undo.sql`。 |
| `tests/bb-rename.sql`、`tests/rename.mjs` | 改名的检查：前一个只在本机的 Postgres 上跑（跑完自动回滚），后一个用假的 Supabase 走一遍首页、《长明》和镇上的改名。 |
| `supabase/bb-merge.sql` | 合并账号：两个号都用密码登录过才能并，三个游戏的进度合到留下的那个号，30 天内能退回。在 `bb-rename.sql` 之后跑，**先跑脚本再发网页**；没跑的时候首页会说“还没开通”，别的不受影响。撤销用 `bb-merge-undo.sql`（两张记录表留着，免得丢了退路）。 |
| `tests/bb-merge.sql`、`tests/merge.mjs` | 合并账号的检查：前一个只在本机的 Postgres 上跑（跑完自动回滚），后一个用假的 Supabase 把首页面板从头走到尾：`node tests/merge.mjs <网站文件夹> <node_modules> [FaceOff 的 src/meta]`。 |
| `tests/cozyville-town.mjs`、`tests/fake-cz-db.js` | 联网那一面的检查（230 项，用一个照着 SQL 写的假数据库，模拟几个玩家）：`node tests/cozyville-town.mjs games/zhapiville`。不用 jsdom。 |

对游戏页面的改动只有四处，都由 add-cozyville.mjs 在网站那一份上做，原页面不动；页面以后改了、找不到原文，工具会停下来报是哪一处：

1. `index.html`：多加载账号和云存档的 5 个脚本、一份样式；登录页还开着时不报“加载太久”；页面头里加发链接时的预览（标题、一句话、图）。
2. `src/main.js`：先过登录页，再用云存档和账号的连接开游戏（`createGame({ mode: 'local', storage: CZ.storage, live: CZ.live })`）。
3. `src/game.js`：把 `storage` 传给存档层（存档层本来就留了这个口子）。
4. `src/ui/account.js`：账号页里的说明换成“进度跟着账号走”；退出登录前先把进度存上去。

作者署名“作者 Luffy · 与 Claude 协作”有三处：《扎啤小镇》登录页最底下、游戏里账号面板最底下（游戏没有设置面板）、首页最底下（`site-kit/hub/bb-credit.css`）。都由 add-cozyville.mjs 装上。

### 城里只有真人（2026-12-22）

游戏里原来的假邻居（NPC 居民、路人、摊主、交易行里自动来买的“邻居”）都拿掉了，城里只画登录了的真人玩家；没有别人在线，城里就是空的。

- **住进哪座城**：第一次进城时在 `cz_players` 里占一个位置（一座城 10 户）。从邀请链接来的，住进邀请人的城（满了就去别的城）；其余的住进人最多、还没满的城；都满了开一座新城。
- **互相看得见**：同一个地方的人走 Supabase Realtime 的公开频道 `cz:<地方>`（在场 + 位置广播）；Realtime 连不上时退回到隔几秒读一次库。
- **真人之间的事**：交易行（`cz_listings`，买走用 `cz_buy` 一步做完，货款进 `cz_sales` 等卖家上线领）、广场摊位、小镇工程的捐献、留言板、串门留言、帮浇水、野外稀有点先到先得，都是玩家之间的，没有任何自动的买家或捐献者。
- **邀请**：游戏里的“邀请朋友”面板给出 `https://bbarcade.fun/zhapiville/?from=<名字>&u=<账号 id>`。登录页（gate.js）接住这两个参数，显示“某某邀请你来扎啤小镇做邻居”，记在浏览器里（7 天内有效），登录后交给游戏；两个人自动成为好友。没有任何奖励。
- **信任边界**：和云存档一样，玩家自己的进度由自己的浏览器说了算。数据库的规矩只保证“只能改自己的、买卖不会卖重、不能冒充别人”；别人传来的名字、样子、地、家具在显示前都洗一遍。改了自己浏览器的人可以给自己刷东西，这一点没有防。
- 没登录的预览页（claude.ai 上那一页）里没有别的玩家，城里只有自己。

两台设备同时开着同一个账号时，后存的那台会发现云上的进度已经变了，停下来让玩家接着最新的玩，不会互相盖掉。没有网时进度先留在这台设备上，连上网再存。

## 还没有在真环境里验证的

写这些文件的地方连不上 Supabase，所以下面几件事要等网站上线后在浏览器里试一次：

- 用一个 FaceOff 老账号登录；新注册一个号（看 FaceOff 的资料行有没有自动建好）。
- 云存档、英雄榜在真后台上读写（数据库的权限规则已经单独测过：别人的存档读不到、别人的榜改不了、超范围的分数写不进）。
- 对台戏用的是 Supabase 的实时通道，需要项目里“实时”功能开着并允许公开频道（默认是开的）。
- 页面在浏览器里实际的样子，包括首页那枚币和登录面板。
- 页面用了 Google 字体，中国大陆的玩家可能加载不出来，会退回系统字体。

## 已知的限制

- 榜上的分数是玩家自己的浏览器报上来的，数据库只挡超范围的值，挡不住改分。要防作弊得把算分搬到服务器上，这次没做。
- Supabase 是免费版：项目一周没人用会暂停，要手动恢复。

## 以后把 FaceOff 真的搬到 /faceoff/

FaceOff 是纯静态网站，文件可以原样放进来：`node tools/build.mjs … --faceoff <FaceOff 仓库文件夹>`。但搬之前要想清楚：

- 没登录的玩家，段位、战绩、设置只存在旧地址（`bigbraindevbros.github.io`）的浏览器里，换了地址就看不到了。登录过的玩家，同步到账号里的进度会跟着账号走，设备上的设置不会。
- 所以更稳的顺序是：先让存档进云端、给老玩家时间登录一次，再搬地址；旧地址留一页提示。
- 这次没有改 FaceOff 的仓库和线上版本，`/faceoff/` 只是转过去。
