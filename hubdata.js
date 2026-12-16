/* 由《长明》的牌表生成：首页展示用的牌面资料 */
window.BB = window.BB || {};
BB.COUNTS = {"cards":49,"relics":25,"enemies":24,"acts":3};
BB.ACTS = [{"name":"后台","sub":"第一折","blurb":"戏箱堆到梁上。没人收的偶，自己学会了动。","boss":"master","bossName":"旧班主的影子","art":{"k":"human","id":"master"}},{"name":"台口","sub":"第二折","blurb":"锣鼓还在响。台上的角儿早忘了自己在演谁。","boss":"faceless","bossName":"无面大将","art":{"k":"human","id":"faceless"}},{"name":"灯阁","sub":"第三折","blurb":"越往上越亮，也越烫。长明灯就在头顶。","boss":"lampkeeper","bossName":"掌灯人","art":{"k":"human","id":"lampkeeper"}}];
BB.CARDS = [{"id":"strike","name":"一刀","glyph":"刀","type":"atk","rar":"s","cost":1,"tn":"招","rn":"起始","desc":"造成 6 点伤害。"},
  {"id":"lead","name":"引线","glyph":"引","type":"atk","rar":"s","cost":1,"tn":"招","rn":"起始","desc":"造成 4 点伤害。给予 2 层牵丝。"},
  {"id":"cloud","name":"云手","glyph":"云","type":"skl","rar":"c","cost":1,"tn":"技","rn":"寻常","desc":"获得 8 点格挡。抽 1 张牌。"},
  {"id":"singe","name":"燎","glyph":"燎","type":"atk","rar":"c","cost":1,"tn":"招","rn":"寻常","desc":"造成 5 点伤害。给予 4 层灼。"},
  {"id":"shuttle","name":"飞梭","glyph":"梭","type":"atk","rar":"c","cost":0,"tn":"招","rn":"寻常","desc":"造成 4 点伤害。给予 1 层牵丝。"},
  {"id":"armor","name":"硬靠","glyph":"靠","type":"skl","rar":"u","cost":2,"tn":"技","rn":"精巧","desc":"获得 17 点格挡。"},
  {"id":"firetree","name":"火树","glyph":"树","type":"atk","rar":"u","cost":2,"tn":"招","rn":"精巧","desc":"对所有敌人造成 9 点伤害，并给予 4 层灼。"},
  {"id":"swallow","name":"吞火","glyph":"吞","type":"skl","rar":"u","cost":1,"tn":"技","rn":"精巧","desc":"获得 5 点格挡，再加上所有敌人灼层数的总和。"},
  {"id":"rhythm","name":"锣鼓经","glyph":"经","type":"pow","rar":"u","cost":1,"tn":"功","rn":"精巧","desc":"每回合你打出第 3 张牌时，抽 1 张牌并获得 1 点火。"},
  {"id":"edge","name":"走边","glyph":"边","type":"pow","rar":"u","cost":1,"tn":"功","rn":"精巧","desc":"获得 3 层身段。"},
  {"id":"puppet","name":"操偶","glyph":"偶","type":"skl","rar":"r","cost":1,"tn":"技","rn":"绝活","desc":"目标须有至少 3 层牵丝。收走 3 层，使其眩晕。焚。"},
  {"id":"thousand","name":"千手","glyph":"千","type":"atk","rar":"r","cost":-1,"tn":"招","rn":"绝活","desc":"花光所有火。每点火造成 9 点伤害 1 次。"},
  {"id":"bell","name":"金钟","glyph":"钟","type":"skl","rar":"r","cost":1,"tn":"技","rn":"绝活","desc":"获得 6 点格挡。然后使你的格挡翻倍。"},
  {"id":"weaver","name":"千丝","glyph":"丝","type":"pow","rar":"r","cost":1,"tn":"功","rn":"绝活","desc":"每当你给予牵丝，额外多给 2 层。"},
  {"id":"finale","name":"压轴","glyph":"轴","type":"atk","rar":"r","cost":2,"tn":"招","rn":"绝活","desc":"造成 42 点伤害。焚。"},
  {"id":"everlamp","name":"长明","glyph":"明","type":"pow","rar":"r","cost":2,"tn":"功","rn":"绝活","desc":"每回合开始时多 1 点火。"}];
