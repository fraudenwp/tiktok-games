import { Container, Graphics, Text, type Application, type Ticker } from 'pixi.js';
import type { LiveUser } from '@canli/core';
import type { GameRenderer, OverlayShell } from '@canli/core/client';
import { createRulesStrip } from '../../shared/rules';
import type { GiftTier } from '../server/config';
import type { HalayView, RoundResult } from '../server/engine';
import { createHalayAudio, type HalayAudio } from './audio';
import { createHalayScene, type HalayScene } from './scene3d';

// 3D wedding in BAND, Pixi HUD on top. Critical info stays in x < 940 and y < 1440 (TikTok UI).
const BAND = { x: 0, y: 300, w: 1080, h: 1000 };
const SAFE_RIGHT = 90;
const CX = 470;
const GOLD = 0xffd54f;

const GIFT_TITLE: Record<GiftTier, string> = {
  taki: 'ÇEYREK ALTIN TAKTI! 🪙',
  para: 'PARA SAÇTI! 💸',
  bilezik: 'BİLEZİK TAKTI! 💛',
  fisek: 'HAVAİ FİŞEK! 🎆',
  sahne: 'DÜĞÜN SAHİBİ! 👑',
};

function txt(size: number, color = 0xffffff, extra: Record<string, unknown> = {}) {
  return new Text({
    text: '',
    style: { fill: color, fontSize: size, fontWeight: 'bold', fontFamily: 'Arial', stroke: { color: 0x000000, width: 5 }, ...extra },
  });
}

function setText(t: Text, value: string) {
  if (t.text !== value) t.text = value;
}

/** Shrinks a text to fit `max` px wide (names can be long). */
function fit(t: Text, max: number) {
  t.scale.set(1);
  if (t.width > max) t.scale.set(max / t.width);
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

export function createRenderer(): GameRenderer<HalayView> {
  let app: Application | undefined;
  let shell: OverlayShell;
  let root: Container;
  let scene: HalayScene | null = null;
  let audio: HalayAudio | null = null;
  let removeUnderlay: (() => void) | null = null;
  let view: HalayView | null = null;

  const title = txt(46, GOLD);
  const sub = txt(26, 0xffe0f0);
  const timer = txt(54);
  const hypeBar = new Graphics();
  const hypeLabel = txt(22);

  const headCard = new Container();
  const headBg = new Graphics();
  const headAvatar = new Container();
  const headTitle = txt(28, GOLD);
  const headName = txt(44);
  const headCoins = txt(26, 0xffe082);
  let headKey = '';

  const givers = new Container();
  let giversKey = '';

  const spot = new Container();
  const spotBg = new Graphics();
  const spotAvatar = new Container();
  const spotName = txt(50);
  const spotTitle = txt(54, GOLD);
  let spotUntil = 0;

  const rules = createRulesStrip({ x: 30, y: BAND.y + BAND.h + 2, w: 880, h: 46 });
  const prompt = txt(56, 0xffffff, { align: 'center' });
  const banner = txt(64, GOLD);
  const soundHint = txt(24, 0xffffff);
  const results = new Container();
  let resultsRound = -1;
  const resultsCountdown = txt(30, 0xffe0f0);

  function buildHead(v: HalayView) {
    const head = v.dancers[0]?.user ?? null;
    const coins = head ? (v.givers.find((g) => g.user.userId === head.userId)?.coins ?? 0) : 0;
    const key = head ? `${head.userId}|${head.nickname}|${head.avatarUrl}|${coins}` : '';
    if (key === headKey) return;
    headKey = key;
    if (!head) return;
    headAvatar.removeChildren().forEach((c) => c.destroy({ children: true }));
    headAvatar.addChild(shell.avatar(head, 112));
    setText(headName, head.nickname.slice(0, 16));
    fit(headName, 290);
    setText(headCoins, coins > 0 ? `🪙 ${coins} coin takı` : 'Hediye at, mendil senin olsun!');
    fit(headCoins, 290);
  }

  function buildGivers(v: HalayView) {
    const list = v.givers.filter((g) => g.user.userId !== v.dancers[0]?.user.userId).slice(0, 2);
    const key = list.map((g) => `${g.user.userId}:${g.coins}`).join('|');
    if (key === giversKey) return;
    giversKey = key;
    givers.removeChildren().forEach((c) => c.destroy({ children: true }));
    if (!list.length) return;
    const bg = new Graphics().roundRect(0, 0, 440, 44 + list.length * 62, 22).fill({ color: 0x000000, alpha: 0.55 });
    const head = txt(24, GOLD);
    head.text = '💛 TAKI TAKANLAR';
    head.position.set(16, 8);
    givers.addChild(bg, head);
    list.forEach((g, i) => {
      const av = shell.avatar(g.user, 50);
      av.position.set(14, 42 + i * 62);
      const name = txt(30);
      name.text = `${g.user.nickname.slice(0, 14)}  🪙${g.coins}`;
      fit(name, 350);
      name.position.set(74, 50 + i * 62);
      givers.addChild(av, name);
    });
  }

  function showSpot(user: LiveUser, title: string) {
    spotAvatar.removeChildren().forEach((c) => c.destroy({ children: true }));
    const av = shell.avatar(user, 150);
    av.position.set(-75, -200);
    spotAvatar.addChild(av);
    setText(spotName, user.nickname.slice(0, 18));
    fit(spotName, 560);
    setText(spotTitle, title);
    fit(spotTitle, 600);
    spotBg.clear().roundRect(-320, -220, 640, 360, 36).fill({ color: 0x2a0a16, alpha: 0.82 }).stroke({ width: 6, color: GOLD });
    spotUntil = performance.now() + 2800;
    spot.scale.set(0.6);
  }

  function buildResults(r: RoundResult) {
    results.removeChildren().forEach((c) => c.destroy({ children: true }));
    const bg = new Graphics().roundRect(60, 360, 820, 880, 40).fill({ color: 0x1e0a1a, alpha: 0.94 }).stroke({ width: 6, color: GOLD });
    const head = txt(60, GOLD);
    head.text = '💍 DÜĞÜN BİTTİ!';
    head.anchor.set(0.5, 0);
    head.position.set(CX, 392);
    const info = txt(30, 0xffe0f0);
    info.text = `${r.joins} kişi halay çekti · ${r.totalCoins} coin takı takıldı`;
    info.anchor.set(0.5, 0);
    info.position.set(CX, 470);
    fit(info, 780);
    results.addChild(bg, head, info);
    if (r.head) {
      const crown = txt(70);
      crown.text = '🧣';
      crown.anchor.set(0.5, 1);
      crown.position.set(CX, 580);
      const av = shell.avatar(r.head.user, 200);
      av.position.set(CX - 100, 580);
      const name = txt(50, GOLD);
      name.text = `HALAYBAŞI: ${r.head.user.nickname.slice(0, 16)}`;
      name.anchor.set(0.5, 0);
      name.position.set(CX, 795);
      fit(name, 780);
      const coins = txt(38);
      coins.text = `${r.head.coins} coin takı`;
      coins.anchor.set(0.5, 0);
      coins.position.set(CX, 860);
      results.addChild(crown, av, name, coins);
      r.givers.slice(1).forEach((g, i) => {
        const x = i === 0 ? 230 : 710;
        const a = shell.avatar(g.user, 100);
        a.position.set(x - 50, 930);
        const t = txt(28, 0xffffff, { align: 'center' });
        t.text = `${g.user.nickname.slice(0, 12)}\n🪙 ${g.coins}`;
        t.anchor.set(0.5, 0);
        t.position.set(x, 1036);
        results.addChild(a, t);
      });
    } else {
      const none = txt(44, 0xffffff, { align: 'center' });
      none.text = 'Bu düğünde takı takılmadı 💃\nSıradakinde mendil senin olsun!';
      none.anchor.set(0.5, 0);
      none.position.set(CX, 640);
      results.addChild(none);
    }
    resultsCountdown.anchor.set(0.5, 0);
    resultsCountdown.position.set(CX, 1170);
    results.addChild(resultsCountdown);
  }

  const onTick = (t: Ticker) => {
    const now = performance.now();
    const beat = audio?.beat() ?? now / 250;
    scene?.render(now, t.deltaMS, beat);
    rules.update(now);
    const on = now < spotUntil;
    spot.alpha += ((on ? 1 : 0) - spot.alpha) * Math.min(1, t.deltaMS / 120);
    spot.scale.set(spot.scale.x + (1 - spot.scale.x) * Math.min(1, t.deltaMS / 90));
    soundHint.visible = !!audio?.blocked() && shell.volume > 0;
    hypeLabel.scale.set(view?.fever ? 1 + 0.06 * Math.abs(Math.sin((beat / 2) * Math.PI)) : 1);
  };

  return {
    mount(a, s) {
      app = a;
      shell = s;
      root = new Container();
      shell.root.addChild(root);

      scene = createHalayScene(shell, BAND.w, BAND.h, SAFE_RIGHT);
      removeUnderlay = shell.underlay(scene.canvas, BAND);
      audio = createHalayAudio(shell.volume);

      const bg = new Graphics()
        .rect(0, 0, 1080, BAND.y)
        .fill({ color: 0x1a0f24 })
        .rect(0, BAND.y + BAND.h, 1080, 1920 - BAND.y - BAND.h)
        .fill({ color: 0x1a0f24 });
      const header = new Graphics().roundRect(30, 136, 880, 156, 30).fill({ color: 0x000000, alpha: 0.7 }).stroke({ width: 3, color: GOLD, alpha: 0.6 });
      title.text = '💃 MAHALLE DÜĞÜNÜ';
      title.position.set(56, 148);
      sub.position.set(60, 204);
      timer.anchor.set(1, 0);
      timer.position.set(884, 146);
      hypeLabel.anchor.set(0.5);
      hypeLabel.position.set(CX, 262);
      soundHint.text = '🔇 Ses için ekrana bir kez tıkla';
      soundHint.position.set(36, 96);
      root.addChild(bg, header, title, sub, timer, hypeBar, hypeLabel, soundHint);

      headBg.roundRect(0, 0, 440, 142, 30).fill({ color: 0x000000, alpha: 0.62 }).stroke({ width: 4, color: GOLD });
      headAvatar.position.set(14, 15);
      headTitle.text = '🧣 HALAYBAŞI';
      headTitle.position.set(140, 12);
      headName.position.set(140, 46);
      headCoins.position.set(140, 100);
      headCard.addChild(headBg, headAvatar, headTitle, headName, headCoins);
      headCard.position.set(24, BAND.y + 14);
      headCard.visible = false;
      givers.position.set(24, BAND.y + 166);
      // attribution required by the music's CC BY 4.0 licence
      const credit = txt(17, 0xffffff, { stroke: { color: 0x000000, width: 3 } });
      credit.text = '🎵 Müzik: klankbeeld · freesound.org (CC BY 4.0)';
      credit.alpha = 0.75;
      credit.anchor.set(1, 1);
      credit.position.set(915, BAND.y + BAND.h - 6);
      root.addChild(headCard, givers, rules.view, credit);

      spotTitle.anchor.set(0.5, 0);
      spotTitle.position.set(0, 26);
      spotName.anchor.set(0.5, 0);
      spotName.position.set(0, -44);
      spot.addChild(spotBg, spotAvatar, spotName, spotTitle);
      // over the stage, so the big front dancers and their names stay visible
      spot.position.set(CX, BAND.y + 430);
      spot.alpha = 0;
      prompt.text = 'Yorum yaz, halaya katıl! 💃\nHediye at, geline takı tak!';
      prompt.anchor.set(0.5);
      prompt.position.set(CX, BAND.y + 520);
      banner.text = 'DURAKLATILDI';
      banner.anchor.set(0.5);
      banner.position.set(CX, BAND.y + 440);
      banner.visible = false;
      results.visible = false;
      root.addChild(spot, prompt, banner, results);

      app.ticker.add(onTick);
    },

    onSnapshot(v) {
      view = v;
      scene?.sync(v);
      audio?.setPlaying(v.phase === 'playing' && !v.paused);
      audio?.setFever(v.fever);
      rules.setLines(v.rules ?? []);
      setText(timer, `⏱ ${clock(v.remainingSec)}`);
      setText(sub, `${v.round}. düğün · 👥 ${v.dancers.length} kişi halayda · 🪙 ${v.totalCoins} takı`);
      fit(sub, 820);

      const w = 820;
      const k = v.fever ? 1 : Math.min(1, v.hype / 100);
      hypeBar
        .clear()
        .roundRect(60, 248, w, 28, 14)
        .fill({ color: 0xffffff, alpha: 0.18 })
        .roundRect(60, 248, Math.max(28, w * k), 28, 14)
        .fill({ color: v.fever ? 0xff3d00 : 0xff7043 });
      setText(hypeLabel, v.fever ? '🔥 COŞKU! HALAY HIZLANDI 🔥' : `❤️ Beğen, coşku dolsun · %${v.hype}`);

      const playing = v.phase === 'playing';
      buildHead(v);
      buildGivers(v);
      headCard.visible = playing && v.dancers.length > 0;
      givers.visible = playing;
      prompt.visible = playing && v.dancers.length === 0;
      banner.visible = v.paused;
      results.visible = v.phase === 'results' && !!v.result;
      if (results.visible && v.result && v.result.round !== resultsRound) {
        resultsRound = v.result.round;
        buildResults(v.result);
      }
      setText(resultsCountdown, `Yeni düğün ${v.remainingSec} sn sonra başlıyor`);
    },

    onFx(fx, payload) {
      scene?.fx(fx, payload);
      const p = (payload ?? {}) as { tier?: GiftTier; user?: LiveUser; gifter?: boolean };
      switch (fx) {
        case 'gift':
          if (p.tier) {
            audio?.gift(p.tier);
            if (p.user) showSpot(p.user, GIFT_TITLE[p.tier]);
          }
          break;
        case 'hop':
          audio?.hop();
          break;
        case 'join':
          audio?.join();
          break;
        case 'head':
          if (p.gifter) audio?.head();
          break;
        case 'fever':
          audio?.fever();
          break;
        case 'share':
        case 'follow':
          audio?.share();
          break;
        case 'round_end':
          audio?.roundEnd();
          break;
      }
    },

    unmount() {
      app?.ticker.remove(onTick);
      removeUnderlay?.();
      scene?.dispose();
      audio?.dispose();
      scene = null;
      audio = null;
      root?.destroy({ children: true });
    },
  };
}
