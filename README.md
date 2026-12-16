# bbarcade

小游戏厅 **bbarcade** 的网站和后台文件。网站在 <https://bbarcade.fun>。

- 首页在 `/`，每个游戏在自己的路径下：`/changming/`（《长明》）、`/faceoff/`（FaceOff，现在先转到它原来的地址）。
- 账号和 FaceOff 是同一个：同一个后台（Supabase）、同一套用户名规则。在首页登录一次，进每个游戏都认得。

## 这个仓库里有什么

| 分支 | 内容 |
| --- | --- |
| `gh-pages` | 网站本身，GitHub Pages 从这里发布。**不要手改**，它是拼出来的。 |
| `main` | 后台脚本和拼网站用的文件（下面这些）。 |

| 文件 | 用处 |
| --- | --- |
| `supabase/schema.sql` | 《长明》的存档表和英雄榜表，已经在后台执行过。文件开头写了怎么撤销。 |
| `site-kit/vendor/supabase.js` | Supabase 官方的浏览器库，放在自己站上，不依赖外部 CDN。 |
| `site-kit/bb-config.js` | 后台地址和公开钥匙（这把钥匙本来就是公开的，权限靠数据库规则管）。 |
| `site-kit/bb-auth.js` | 账号：登录、注册、退出。首页和每个游戏共用。 |
| `site-kit/hub/` | 首页右上角的账号按钮（一枚游戏币）和登录面板。 |
| `site-kit/changming/` | 《长明》的云存档、英雄榜、对台戏房间和登录界面。 |
| `site-kit/faceoff/index.html` | `/faceoff/` 现在的样子：一页转到 FaceOff 现在的地址。 |
| `tools/build.mjs` | 把首页和《长明》两个页面的文件，加上上面这些，拼成整站。 |
| `tests/` | 用假后台把整站跑一遍的检查。 |

## 更新网站

首页和《长明》的页面文件不在这个仓库里（它们是单独做的页面）。拿到两个页面的文件后：

```
node tools/build.mjs --hub <首页文件夹> --changming <长明文件夹> --out <新的空文件夹>
node tests/run.mjs <拼好的文件夹> <装有 jsdom 的 node_modules>
```

检查通过后，把拼好的文件夹里的内容放到 `gh-pages` 分支（保留 `CNAME` 和 `.nojekyll` 两个文件）。

`build.mjs` 对两个页面只做几处很小的改动（都写在它的 `PATCHES` 里）；页面改了导致找不到原文时，它会停下来报是哪一处，不会改错地方。

## 账号规则（和 FaceOff 的 `src/meta/account.js` 一致）

- 用户名 2 到 16 个字符：字母、数字、下划线、汉字；不分大小写。密码至少 6 位，没有找回密码。
- 玩家只看得到用户名。用户名在后台换成一个内部地址：`p-` + 小写用户名（其他字符写成 `_` + 4 位编码）+ `@bigbraindevbros.github.io`，这个域名被拒时换 `@users.noreply.github.com`。
- 登录状态存在浏览器里，键名 `bb.auth`。FaceOff 用的是另一个键，所以在 FaceOff 里要再登录一次，账号是同一个。

## 数据放在哪

- `cm_saves`：《长明》的存档，每个账号一行，只有本人读得到、写得了。
- `cm_board`：英雄榜，谁都能读，只能写自己那一行。
- 对台戏只用实时通道互相通报进度，不存任何东西。

## 以后把 FaceOff 搬到 /faceoff/

FaceOff 是纯静态网站，可以原样放进来：`node tools/build.mjs … --faceoff <FaceOff 仓库文件夹>`。
搬之前要注意：没登录的玩家，进度只存在旧地址的浏览器里，换了地址就看不到了。更稳的顺序是先让存档进云端、给老玩家时间登录一次，再搬地址。
