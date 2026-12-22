/* 输入：键盘（WASD / 方向键走路，E / 空格交互）、鼠标和触屏（点哪儿走哪儿、点东西就过去用）。
   世界每一帧来问：axis() 现在往哪走、pressed(code) 这一帧有没有按下、takeTaps() 这一帧点了哪儿。 */
export function createInput(canvas) {
  const down = new Set();
  const hit = new Set();
  const taps = [];
  const pointer = { x: -1, y: -1, inside: false };
  const typing = (e) => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable); };

  window.addEventListener('keydown', (e) => {
    if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!down.has(e.code)) hit.add(e.code);
    down.add(e.code);
    if (e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Tab') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => down.delete(e.code));
  window.addEventListener('blur', () => down.clear());
  document.addEventListener('visibilitychange', () => { if (document.hidden) down.clear(); });

  /* 点击：按下和抬起离得近才算“点”，免得拖动也触发 */
  let start = null;
  canvas.addEventListener('pointerdown', (e) => { start = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true; });
  canvas.addEventListener('pointermove', (e) => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true; pointer.touch = e.pointerType === 'touch'; });
  canvas.addEventListener('pointerleave', () => { pointer.inside = false; });
  canvas.addEventListener('pointerup', (e) => {
    if (start && start.id === e.pointerId && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 12 && performance.now() - start.t < 600) taps.push({ x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' });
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
    pressed(code) { return hit.has(code); },
    takeTaps() { return taps.splice(0); },
    endFrame() { hit.clear(); },
    /* 测试用：假装按了一下 */
    fake(code) { hit.add(code); },
    reset() { down.clear(); hit.clear(); taps.length = 0; },
  };
}
