/* 输入：键盘（WASD / 方向键走路，E / 空格交互）、鼠标和触屏（点哪儿走哪儿、点东西就过去用）。
   世界每一帧来问：axis() 现在往哪走、pressed(code) 这一帧有没有按下、takeTaps() 这一帧点了哪儿。 */
const HOLD_MS = 260;      /* 左键按多久算“按住” */
export function createInput(canvas) {
  const down = new Set();
  const hit = new Set();
  const taps = [];
  const pointer = { x: -1, y: -1, inside: false };
  const typing = (e) => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable); };

  /* 两个 Shift 一起按、只松一个时，有的系统不报另一个松开了：看 shiftKey，别让人一直跑停不下来 */
  const shiftUp = (e) => { if (e.shiftKey === false) { down.delete('ShiftLeft'); down.delete('ShiftRight'); } };
  window.addEventListener('keydown', (e) => {
    shiftUp(e);
    if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!down.has(e.code)) hit.add(e.code);
    down.add(e.code);
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => { down.delete(e.code); shiftUp(e); });
  window.addEventListener('blur', () => { down.clear(); held = null; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { down.clear(); held = null; } });

  /* 点击：按下和抬起离得近才算“点”，免得拖动也触发 */
  let start = null;
  /* 按住左键：{ x, y, t, long 按够久了没有, used 这一按已经干过活了（松手就不再算点一下）, over 这一按停了 }；在窗口外头松手也算松 */
  let held = null;
  const letGo = (e) => { if (held && e.pointerId === held.id) held = null; };
  for (const n of ['pointerup', 'pointercancel']) window.addEventListener(n, letGo);
  window.addEventListener('pointermove', (e) => { if (e.buttons === 0) letGo(e); });
  canvas.addEventListener('pointerdown', (e) => { start = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true;
    held = !e.button && e.pointerType !== 'touch' ? { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, long: false, used: false, over: false } : null; });
  canvas.addEventListener('pointermove', (e) => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true; pointer.touch = e.pointerType === 'touch'; });
  canvas.addEventListener('pointerleave', () => { pointer.inside = false; });
  canvas.addEventListener('pointerup', (e) => {
    if (start && start.id === e.pointerId && !(held && held.used) && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 12 && performance.now() - start.t < 600) taps.push({ x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' });
    start = null;
    if (e.pointerType === 'touch') pointer.inside = false;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  return {
    pointer,
    axis() {
      let x = 0, y = 0;
      if (down.has('KeyA') || down.has('ArrowLeft')) x -= 1;
      if (down.has('KeyD') || down.has('ArrowRight')) x += 1;
      if (down.has('KeyW') || down.has('ArrowUp')) y -= 1;
      if (down.has('KeyS') || down.has('ArrowDown')) y += 1;
      return { x, y };
    },
    held(code) { return down.has(code); },
    shift() { return down.has('ShiftLeft') || down.has('ShiftRight'); },
    pressed(code) { return hit.has(code); },
    /* 左键正按着吗（没按 = null）。按够久了 long 才是 true，免得平常点一下也算 */
    hold() { if (held && !held.long && performance.now() - held.t >= HOLD_MS) held.long = true; return held; },
    takeTaps() { return taps.splice(0); },
    endFrame() { hit.clear(); },
    /* 测试用：假装按了一下 */
    fake(code) { hit.add(code); },
    reset() { held = null; down.clear(); hit.clear(); taps.length = 0; },
  };
}
