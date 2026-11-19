import { Container, Graphics, Sprite, Text, Texture, type Application, type Ticker } from 'pixi.js';
import type { StreakProgress } from '@canli/core';
import type { AvatarUser, OverlayShell } from '@canli/core/client';

const SAFE = { top: 140, right: 140, bottom: 480 };
const TICKER = { x: 20, y: 1350, w: 900, h: 80 };
const TICKER_QUEUE_MAX = 6;
const COMBO_IDLE_MS = 3000;
const COMBO_MAX = 3;

const PALETTE = [0xef5350, 0xab47bc, 0x5c6bc0, 0x29b6f6, 0x26a69a, 0x9ccc65, 0xffca28, 0xff7043, 0x8d6e63, 0x78909c];

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const chars = parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] ?? '?').slice(0, 2);
  return chars.toLocaleUpperCase('tr-TR');
}

const images = new Map<string, Promise<HTMLImageElement | null>>();
const textures = new Map<string, Promise<Texture | null>>();

/** Loads avatars through the same-origin /avatar proxy; null if it can't be loaded. */
function loadImage(avatarUrl: string): Promise<HTMLImageElement | null> {
  let p = images.get(avatarUrl);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = `/avatar?u=${encodeURIComponent(avatarUrl)}`;
    });
    images.set(avatarUrl, p);
  }
  return p;
}

function loadTexture(avatarUrl: string): Promise<Texture | null> {
  let p = textures.get(avatarUrl);
  if (!p) {
    p = loadImage(avatarUrl).then((img) => (img ? Texture.from(img) : null));
    textures.set(avatarUrl, p);
  }
  return p;
}

const avatarColor = (user: AvatarUser) => PALETTE[hash(user.uniqueId || user.nickname) % PALETTE.length];

function avatarCanvas(user: AvatarUser, size: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const r = size / 2;
  const ring = Math.max(2, size * 0.05);
  const paint = (img: HTMLImageElement | null) => {
    g.clearRect(0, 0, size, size);
    g.save();
    g.beginPath();
    g.arc(r, r, r - ring / 2, 0, Math.PI * 2);
    g.clip();
    if (img) {
      g.drawImage(img, 0, 0, size, size);
    } else {
      g.fillStyle = `#${avatarColor(user).toString(16).padStart(6, '0')}`;
      g.fillRect(0, 0, size, size);
      g.fillStyle = '#ffffff';
      g.font = `bold ${Math.round(size * 0.38)}px Arial`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(initials(user.nickname || user.uniqueId || '?'), r, r * 1.06);
    }
    g.restore();
    g.lineWidth = ring;
    g.strokeStyle = '#ffffff';
    g.beginPath();
    g.arc(r, r, r - ring / 2, 0, Math.PI * 2);
    g.stroke();
  };
  paint(null);
  const loaded = user.avatarUrl
    ? loadImage(user.avatarUrl).then((img) => {
        if (img) paint(img);
        return !!img;
      })
    : Promise.resolve(false);
  return { canvas, loaded };
}

export interface ShellHandle {
  api: OverlayShell;
  root: Container;
  setPixelRatio(r: number): void;
  ticker(text: string): void;
  sound(id: string): void;
  combo(p: StreakProgress): void;
  setConnected(ok: boolean): void;
  message(text: string | null): void;
}

export function createShell(app: Application, opts: { muted: boolean; volume: number; quality: 'high' | 'low' }): ShellHandle {
  const root = new Container();
  const ui = new Container();
  app.stage.addChild(root, ui);

  // --- avatars -------------------------------------------------------------
  function avatar(user: AvatarUser, size: number): Container {
    const c = new Container();
    const r = size / 2;
    const bg = new Graphics().circle(r, r, r).fill({ color: avatarColor(user) });
    const label = new Text({
      text: initials(user.nickname || user.uniqueId || '?'),
      style: { fill: 0xffffff, fontSize: Math.round(size * 0.38), fontWeight: 'bold', fontFamily: 'Arial' },
    });
    label.anchor.set(0.5);
    label.position.set(r, r);
    const ring = new Graphics().circle(r, r, r).stroke({ width: Math.max(2, size * 0.05), color: 0xffffff, alpha: 0.9 });
    c.addChild(bg, label, ring);
    if (user.avatarUrl) {
      void loadTexture(user.avatarUrl).then((tex) => {
        if (!tex || c.destroyed) return;
        const sprite = new Sprite(tex);
        sprite.width = size;
        sprite.height = size;
        const mask = new Graphics().circle(r, r, r - 1).fill({ color: 0xffffff });
        sprite.mask = mask;
        c.addChildAt(mask, 1);
        c.addChildAt(sprite, 2);
        label.visible = false;
      });
    }
    return c;
  }

  // --- ticker band ---------------------------------------------------------
  const tickerBox = new Container();
  const tickerBg = new Graphics().roundRect(TICKER.x, TICKER.y, TICKER.w, TICKER.h, 22).fill({ color: 0x000000, alpha: 0.7 });
  const tickerMic = new Text({ text: '🎙', style: { fontSize: 40 } });
  tickerMic.position.set(TICKER.x + 18, TICKER.y + 16);
  const tickerText = new Text({
    text: '',
    style: { fill: 0xffffff, fontSize: 34, fontWeight: 'bold', fontFamily: 'Arial', wordWrap: true, wordWrapWidth: TICKER.w - 110 },
  });
  tickerText.anchor.set(0, 0.5);
  tickerText.position.set(TICKER.x + 80, TICKER.y + TICKER.h / 2);
  tickerBox.addChild(tickerBg, tickerMic, tickerText);
  tickerBox.alpha = 0;
  ui.addChild(tickerBox);
  const tickerQueue: string[] = [];
  let tickerUntil = 0;

  function ticker(text: string) {
    tickerQueue.push(text);
    while (tickerQueue.length > TICKER_QUEUE_MAX) tickerQueue.shift();
  }

  // --- combo ("kombo x{n}") ------------------------------------------------
  // Combos are flavour only, so they live below the ticker (TikTok's comment area) and never cover the game.
  const comboLayer = new Container();
  comboLayer.position.set(20, 1445);
  ui.addChild(comboLayer);
  const combos = new Map<string, { box: Container; text: Text; until: number }>();

  function combo(p: StreakProgress) {
    const key = `${p.user.userId}:${p.giftName}`;
    let entry = combos.get(key);
    if (!entry) {
      const box = new Container();
      const bg = new Graphics().roundRect(0, 0, 360, 64, 32).fill({ color: 0x000000, alpha: 0.6 });
      const av = avatar(p.user, 52);
      av.position.set(6, 6);
      const text = new Text({ text: '', style: { fill: 0xffd740, fontSize: 28, fontWeight: 'bold', fontFamily: 'Arial' } });
      text.position.set(68, 16);
      box.addChild(bg, av, text);
      comboLayer.addChild(box);
      entry = { box, text, until: 0 };
      combos.set(key, entry);
      while (combos.size > COMBO_MAX) {
        const [oldKey, old] = combos.entries().next().value!;
        old.box.destroy({ children: true });
        combos.delete(oldKey);
      }
    }
    entry.text.text = `${p.user.nickname.slice(0, 12)} kombo x${p.repeatCount}`;
    entry.until = performance.now() + COMBO_IDLE_MS;
    entry.box.scale.set(1.12);
  }

  // --- connection status + messages ---------------------------------------
  const dot = new Graphics().circle(14, 14, 8).fill({ color: 0xff1744 });
  dot.visible = false;
  ui.addChild(dot);
  const msg = new Text({
    text: '',
    style: { fill: 0xffffff, fontSize: 40, fontWeight: 'bold', fontFamily: 'Arial', align: 'center', wordWrap: true, wordWrapWidth: 800 },
  });
  msg.anchor.set(0.5);
  msg.position.set(470, 960);
  ui.addChild(msg);

  // --- sounds ---------------------------------------------------------------
  const sounds = new Map<string, HTMLAudioElement | null>();
  function sound(id: string) {
    if (opts.muted || !/^[\w-]+$/.test(id)) return;
    let base = sounds.get(id);
    if (base === null) return;
    if (!base) {
      base = new Audio(`/sfx/${id}.mp3`);
      base.preload = 'auto';
      base.onerror = () => sounds.set(id, null);
      sounds.set(id, base);
    }
    const a = base.cloneNode() as HTMLAudioElement;
    a.volume = opts.volume;
    a.play().catch(() => {});
  }

  // --- per-frame updates ----------------------------------------------------
  app.ticker.add((t: Ticker) => {
    const now = performance.now();
    if (now > tickerUntil && tickerQueue.length) {
      const next = tickerQueue.shift()!;
      tickerText.text = next;
      tickerUntil = now + Math.max(2600, next.length * 65);
    }
    const target = now < tickerUntil ? 1 : 0;
    tickerBox.alpha += (target - tickerBox.alpha) * Math.min(1, t.deltaMS / 150);

    let i = 0;
    for (const [key, c] of combos) {
      if (now > c.until) {
        c.box.destroy({ children: true });
        combos.delete(key);
        continue;
      }
      c.box.scale.set(1 + (c.box.scale.x - 1) * 0.85);
      c.box.y += (i * 74 - c.box.y) * 0.3;
      i++;
    }
  });

  // --- underlays (e.g. a three.js canvas below the transparent Pixi stage) --
  const underlays = new Map<HTMLElement, { x: number; y: number; w: number; h: number }>();
  app.canvas.style.position = 'relative';
  app.canvas.style.zIndex = '1';
  function layoutUnderlays() {
    const box = app.canvas.getBoundingClientRect();
    const s = box.width / 1080;
    for (const [el, r] of underlays) {
      el.style.left = `${box.left + r.x * s}px`;
      el.style.top = `${box.top + r.y * s}px`;
      el.style.width = `${r.w * s}px`;
      el.style.height = `${r.h * s}px`;
    }
  }
  window.addEventListener('resize', layoutUnderlays);
  function underlay(el: HTMLElement, rect: { x: number; y: number; w: number; h: number }) {
    el.style.position = 'fixed';
    el.style.zIndex = '0';
    el.style.pointerEvents = 'none';
    document.body.appendChild(el);
    underlays.set(el, rect);
    layoutUnderlays();
    return () => {
      underlays.delete(el);
      el.remove();
    };
  }

  let ratio = 1;
  const api: OverlayShell = {
    app,
    root,
    width: 1080,
    height: 1920,
    safe: SAFE,
    avatar,
    avatarCanvas,
    underlay,
    sound,
    volume: opts.muted ? 0 : opts.volume,
    quality: opts.quality,
    ticker,
    pixelRatio: () => ratio,
  };

  return {
    api,
    root,
    setPixelRatio: (r: number) => {
      ratio = r;
      layoutUnderlays();
    },
    ticker,
    sound,
    combo,
    setConnected: (ok) => {
      dot.visible = !ok;
    },
    message: (text) => {
      msg.text = text ?? '';
    },
  };
}
