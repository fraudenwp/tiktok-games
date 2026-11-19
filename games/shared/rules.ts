import { Container, Graphics, Text } from 'pixi.js';

const HOLD_MS = 5000;
const FADE_MS = 300;

/** Rotating one-line "how to play" strip. Feed it the rule lines the server sends in the snapshot. */
export function createRulesStrip(rect: { x: number; y: number; w: number; h: number }) {
  const view = new Container();
  const bg = new Graphics()
    .roundRect(rect.x, rect.y, rect.w, rect.h, rect.h / 2)
    .fill({ color: 0x000000, alpha: 0.65 })
    .stroke({ width: 3, color: 0xffd740, alpha: 0.8 });
  const text = new Text({
    text: '',
    style: { fill: 0xffffff, fontSize: Math.round(rect.h * 0.52), fontWeight: 'bold', fontFamily: 'Arial' },
  });
  text.anchor.set(0.5);
  text.position.set(rect.x + rect.w / 2, rect.y + rect.h / 2);
  view.addChild(bg, text);
  view.visible = false;

  let lines: string[] = [];
  let key = '';
  let index = -1;
  let shownAt = -Infinity;

  return {
    view,
    setLines(next: string[]) {
      const k = next.join('\n');
      if (k === key) return;
      key = k;
      lines = next;
      index = -1;
      shownAt = -Infinity;
      view.visible = lines.length > 0;
    },
    update(now: number) {
      if (!lines.length) return;
      if (now - shownAt >= HOLD_MS) {
        index = (index + 1) % lines.length;
        shownAt = now;
        text.text = lines[index];
        text.scale.set(1);
        const max = rect.w - 40;
        if (text.width > max) text.scale.set(max / text.width);
      }
      const t = now - shownAt;
      text.alpha = Math.max(0, Math.min(1, t / FADE_MS, (HOLD_MS - t) / FADE_MS));
    },
  };
}
