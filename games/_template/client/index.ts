import { Container, Graphics, Text, type Application, type Ticker } from 'pixi.js';
import type { GameRenderer, OverlayShell } from '@canli/core/client';
import type { TemplateView } from '../server/index';

const COLORS = [0xff5252, 0x448aff, 0xffd740, 0x69f0ae, 0xe040fb, 0x40c4ff, 0xff6e40, 0xb2ff59, 0xffab40, 0x7c4dff];
const AREA = { left: 60, right: 920, top: 420, bottom: 1330 };

interface Bar {
  root: Container;
  fill: Graphics;
  label: Text;
  value: Text;
  avatar: Container;
  color: number;
  width: number;
  height: number;
  target: number;
  pulse: number;
}

export function createRenderer(): GameRenderer<TemplateView> {
  let app: Application | undefined;
  let shell: OverlayShell;
  let root: Container;
  let title: Text;
  let total: Text;
  const bars = new Map<string, Bar>();

  const onTick = (t: Ticker) => {
    for (const b of bars.values()) {
      b.height += (b.target - b.height) * Math.min(1, t.deltaMS / 150);
      b.pulse = Math.max(0, b.pulse - t.deltaMS / 400);
      b.fill.clear().roundRect(-b.width / 2, -b.height, b.width, Math.max(1, b.height), 12).fill({ color: b.color });
      b.avatar.scale.set(1 + b.pulse * 0.3);
      b.avatar.position.set(-48 * b.avatar.scale.x, -b.height - 110);
      b.value.position.set(0, -b.height - 120);
    }
  };

  function getBar(view: TemplateView['columns'][number]): Bar {
    const existing = bars.get(view.user.userId);
    if (existing) return existing;
    const r = new Container();
    const fill = new Graphics();
    const label = new Text({ text: view.user.nickname, style: { fill: 0xffffff, fontSize: 30, fontWeight: 'bold', fontFamily: 'Arial' } });
    const value = new Text({ text: '', style: { fill: 0xffffff, fontSize: 34, fontWeight: 'bold', fontFamily: 'Arial' } });
    label.anchor.set(0.5, 0);
    label.position.set(0, 14);
    value.anchor.set(0.5, 1);
    const avatar = shell.avatar(view.user, 96);
    r.addChild(fill, label, value, avatar);
    root.addChild(r);
    const b: Bar = { root: r, fill, label, value, avatar, color: 0xffffff, width: 100, height: 0, target: 0, pulse: 0 };
    bars.set(view.user.userId, b);
    return b;
  }

  return {
    mount(a, s) {
      app = a;
      shell = s;
      root = new Container();
      shell.root.addChild(root);
      const bg = new Graphics().rect(0, 0, 1080, 1920).fill({ color: 0x101828 });
      title = new Text({ text: '', style: { fill: 0xffffff, fontSize: 72, fontWeight: 'bold', fontFamily: 'Arial' } });
      title.anchor.set(0.5, 0);
      title.position.set(490, 190);
      total = new Text({ text: '', style: { fill: 0xffd740, fontSize: 44, fontWeight: 'bold', fontFamily: 'Arial' } });
      total.anchor.set(0.5, 0);
      total.position.set(490, 290);
      const base = new Graphics().rect(AREA.left, AREA.bottom, AREA.right - AREA.left, 6).fill({ color: 0xffffff, alpha: 0.6 });
      root.addChild(bg, title, total, base);
      app.ticker.add(onTick);
    },

    onSnapshot(view) {
      title.text = view.title;
      total.text = `Toplam ${view.totalCoins} coin${view.paused ? ' · DURAKLATILDI' : ''}`;
      const slot = (AREA.right - AREA.left) / Math.max(1, view.columns.length);
      const keep = new Set(view.columns.map((c) => c.user.userId));
      for (const [id, b] of bars) {
        if (keep.has(id)) continue;
        b.root.destroy({ children: true });
        bars.delete(id);
      }
      view.columns.forEach((c, i) => {
        const b = getBar(c);
        b.root.position.set(AREA.left + slot * (i + 0.5), AREA.bottom);
        b.color = COLORS[i % COLORS.length];
        b.width = Math.min(140, slot - 24);
        b.target = Math.min(1, c.coins / view.goalCoins) * (AREA.bottom - AREA.top - 140);
        b.value.text = String(c.coins);
      });
    },

    onFx(fx, payload) {
      if (fx !== 'bump') return;
      const b = bars.get((payload as { userId: string }).userId);
      if (b) b.pulse = 1;
    },

    unmount() {
      app?.ticker.remove(onTick);
      root?.destroy({ children: true });
      bars.clear();
    },
  };
}
