# 扎啤小镇的背景音乐

十四首都是给这个游戏新写的：旋律、和声、配器都是原创，没有用、也没有照着别的游戏或别人的曲子写。
做法是把谱子写成代码，用真乐器的录音采样离线奏出来、混好，再压成 mp3（44.1 kHz，立体声，112 kbps）。
谱子和做声音的程序在团队的共享文件夹 `cozyville/music-2026-12-24/`。

| 文件 | 曲名 | 什么时候放 |
| --- | --- | --- |
| town | 扎啤小镇 | 镇上，白天。全游戏的主题 |
| spring | 种子下地 | 春天，白天 |
| summer | 晒谷场 | 夏天，白天 |
| autumn | 柿子红了 | 秋天，白天 |
| winter | 雪落在瓦上 | 冬天，白天；雪山第二首 |
| dusk | 收摊 | 傍晚 |
| night | 灯笼河 | 晚上；开头的故事 |
| night2 | 打更以后 | 深夜；深林第二首 |
| plaza | 逢集 | 广场，白天 |
| wild | 野径 | 野外 |
| deep | 雾里的老树 | 深林 |
| snow | 雪山驿道 | 雪山 |
| home | 灶台边 | 自己家里（主题的慢板） |
| xmas | 挂红灯的那条街 | 圣诞节前后 |

放哪首、怎么换，在 `src/engine/music.js`。换了录音记得把那里的 `V` 加一。

## 乐器录音从哪来

- **VSCO 2 Community Edition**（Versilian Studios），CC0 1.0（公有领域）：长笛、单簧管、双簧管、巴松、圆号、独奏小提琴、大提琴组、低音提琴拨弦、竖琴、马林巴、立式钢琴。<https://github.com/sgossner/VSCO-2-CE>
- **MuseScore General**（S. Christian Collins 改编自 Frank Wen 的 Fluid R3，单声道版 Michael Cowgill），MIT 许可：弦乐合奏、拨弦、吉他、尤克里里、曼陀林、钢琴、手风琴、钟琴、钢片琴、陶笛、竖笛、合唱、定音鼓和打击乐等。许可全文见下。
- 铺底的柔音和玻璃音：自己用程序合成的。

### MuseScore General 的许可

```
https://github.com/sgossner/VCSL (CC0) by Sam Gossner

Ensemble strings from Versilian Studios Chamber Orchestra (VSCO) 2.1.1
Community Edition (CC0) by Sam Gossner, Simon Dalzell, Elan Hickler/Soundemote

Adaptation for MuseScore_General Copyright © 2018-2021 S. Christian Collins
Debian packaging, Metronome/documentation © 2018-2021 mirabilos <m@mirbsd.org>

Fluid (R3) Mono GM soundfont (MIT):

Mono version Copyright © 2014-2017 Michael Cowgill
Temple Blocks instrument Copyright © 2002 Ethan Winer
Drumline Cymbals Copyright © 2016 Michael Schorsch

(Original Stereo version) Fluid (R3) GM SoundFont (MIT):

Copyright © 2000-2002, 2008 Frank Wen <getfrank@gmail.com>
Inclusion into Debian derivatives © 2008 Toby Smithe

Fluid was constructed in part from samples found in the public
domain that I [Frank Wen] edited/cleaned/remixed/programmed and
largely from recordings of my own and in conjunction with the
people below who helped along the way: Suren M. Seron,
Scott Hanan, Steve Aupperle, Chris Gillman, Alex Taubr,
Chris Prola, Andrew Klenk, Winfried Hubbe, Dylan, Tim, Gort,
Uros Katic, Ethan Winer (http://www.ethanwiner.com)

Permission is hereby granted, free of charge, to any person
obtaining a copy of this software and associated documentation
files (the "Software"), to deal in the Software without
restriction, including without limitation the rights to use,
copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following
conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES
OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR
OTHER DEALINGS IN THE SOFTWARE.
```
