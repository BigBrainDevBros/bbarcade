/* 玩家写给别人看的字（留言板、留言本）的清洗。服务器和游客模式用同一份。
   做的事：去掉控制字符和零宽字符、把换行压成空格、去掉首尾空白、连续重复的字最多留 3 个、
   网址（http、www.、xxx.com 之类）换成“…”、尖括号这类 HTML 字符去掉，最后截到 max 个字。 */

const CTRL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;
const URL_RE = /(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]{2,}\.(?:com|net|org|cn|io|me|xyz|top|cc|tv|gg|app|link|site|info|co)(?:\/\S*)?/gi;

/** → 清洗后的字符串（可能是空串，调用方判断空了就拒） */
export function cleanText(text, max = 60) {
  if (typeof text !== 'string') return '';
  let s = text.slice(0, max * 8).replace(/[\r\n\t]+/g, ' ').replace(CTRL, '');
  s = s.replace(URL_RE, '…');
  s = s.replace(/[<>`]/g, '');
  // 连续重复：同一个字（或标点）最多 3 个，“哈哈哈哈哈哈” → “哈哈哈”
  s = Array.from(s).reduce((o, ch) => (o.length >= 3 && o[o.length - 1] === ch && o[o.length - 2] === ch && o[o.length - 3] === ch ? o : o.concat(ch)), []).join('');
  s = s.replace(/\s{2,}/g, ' ').trim();
  const arr = Array.from(s);
  return arr.length > max ? arr.slice(0, max).join('') : s;
}
