/* 在 node 里载入《长明》的规则（data.js + engine.js），不碰页面。每次调用得到一份独立的 CM。 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

export const GAME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'changming');

export function loadCM(dir = GAME) {
  const ctx = vm.createContext({ console, Math, Date, JSON, Object, Array, Number, String, Promise, setTimeout, clearTimeout });
  for (const f of ['data.js', 'engine.js']) vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
  return ctx.CM;
}
