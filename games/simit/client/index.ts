import { Container, Graphics, Text, type Application, type Ticker } from 'pixi.js';
import type { LiveUser } from '@canli/core';
import type { GameRenderer, OverlayShell } from '@canli/core/client';
import type { RoundResult, SimitViewState } from '../server/engine';
import { createSimitScene, type SimitScene } from './scene3d';

// 3D Bosphorus in BAND, Pixi HUD on top. Critical info stays in x < 940 and y < 1440 (TikTok UI).
const BAND = { x: 0, y: 300, w: 1080, h: 1000 };
const SAFE_RIGHT = 90;
const CX = 470;
const SEA = 0x0b2a3d;

function txt(size: number, color = 0xffffff, extra: Record<string, unknown> = {}) {
  return new Text({
    text: '',
    style: { fill: color, fontSize: size, fontWeight: 'bold', fontFamily: 'Arial', stroke: { color: 0x000000, width: 4 }, ...extra },
  });
}

function setText(t: Text, value: string) {
  if (t.text !== value) t.text = value;
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

export function createRenderer(): GameRenderer<SimitViewState> {
  let app: Application | undefined;
  let shell: OverlayShell;
  let root: Container;
  let scene: SimitScene | null = null;
  let removeUnderlay: (() => void) | null = null;

  const title = txt(46, 0xffd54f);
  const voyage = txt(26, 0xcfe8ff);
  const timer = txt(54);
  const routeFrom = txt(24);
  const routeTo = txt(24);
  const route = new Graphics();
  const ferryIcon = txt(40);
  const board = new Container();
  const boardBg = new Graphics();
  const boardTitle = txt(26, 0xffd54f);
  const boardRows = new Container();
  let boardKey = '';
  let boardHeight = 0;
  const flockText = txt(24, 0xe3f2fd);
  const help = txt(23);
  const card = new Container();
  const cardBg = new Graphics();
  const cardAvatar = new Container();
  const cardText = txt(38, 0xffd54f);
  let cardUntil = 0;
  const prompt = txt(52, 0xffffff, { align: 'center' });
  const banner = txt(64, 0xffd54f);
  const results = new Container();
  let resultsRound = -1;
  const resultsCountdown = txt(30, 0xcfe8ff);

  function buildBoard(v: SimitViewState) {
    const key = v.standings.map((s) => `${s.user.userId}:${s.score}`).join('|');
    if (key === boardKey) return;
    boardKey = key;
    boardRows.removeChildren().forEach((c) => c.destroy({ children: true }));
    v.standings.forEach((s, i) => {
      const row = new Container();
      row.position.set(16, 54 + i * 58);
      const av = shell.avatar(s.user, 46);
      const name = txt(26, i === 0 ? 0xffd54f : 0xffffff);
      name.text = `${i === 0 ? '👑 ' : `${i + 1}. `}${s.user.nickname.slice(0, 13)}`;
      name.position.set(58, 8);
      const score = txt(28);
      score.text = `🥯 ${s.score}`;
      score.anchor.set(1, 0);
      score.position.set(370, 6);
      row.addChild(av, name, score);
      boardRows.addChild(row);
    });
    boardHeight = 54 + Math.max(1, v.standings.length) * 58 + 8;
    boardBg.clear().roundRect(0, 0, 390, boardHeight, 22).fill({ color: 0x000000, alpha: 0.55 });
  }

  function showCard(user: LiveUser, text: string) {
    cardAvatar.removeChildren().forEach((c) => c.destroy({ children: true }));
    const av = shell.avatar(user, 84);
    av.position.set(-300, -42);
    cardAvatar.addChild(av);
    setText(cardText, text);
    cardBg.clear().roundRect(-320, -56, 640, 112, 56).fill({ color: 0x000000, alpha: 0.62 }).stroke({ width: 4, color: 0xffd54f });
    cardUntil = performance.now() + 2400;
    card.scale.set(0.7);
  }

  function buildResults(r: RoundResult, v: SimitViewState) {
    results.removeChildren().forEach((c) => c.destroy({ children: true }));
    const bg = new Graphics().roundRect(60, 360, 820, 880, 40).fill({ color: 0x06202f, alpha: 0.93 }).stroke({ width: 6, color: 0xffd54f });
    const head = txt(56, 0xffd54f);
    head.text = `⛴ ${v.route.to.toLocaleUpperCase('tr-TR')} İSKELESİ`;
    head.anchor.set(0.5, 0);
    head.position.set(CX, 392);
    const sub = txt(30, 0xcfe8ff);
    sub.text = `${r.round}. sefer bitti · ${r.thrown} simit atıldı, ${r.caught} tanesi kapıldı`;
    sub.anchor.set(0.5, 0);
    sub.position.set(CX, 466);
    if (sub.width > 780) sub.scale.set(780 / sub.width);
    results.addChild(bg, head, sub);

    if (r.winner) {
      const crown = txt(70);
      crown.text = '👑';
      crown.anchor.set(0.5, 1);
      crown.position.set(CX, 560);
      const av = shell.avatar(r.winner.user, 190);
      av.position.set(CX - 95, 560);
      const name = txt(46, 0xffd54f);
      name.text = `SİMİT KRALI: ${r.winner.user.nickname.slice(0, 16)}`;
      name.anchor.set(0.5, 0);
      name.position.set(CX, 765);
      const score = txt(38);
      score.text = `${r.winner.score} simit`;
      score.anchor.set(0.5, 0);
      score.position.set(CX, 822);
      results.addChild(crown, av, name, score);
      r.podium.slice(1).forEach((p, i) => {
        const x = i === 0 ? 210 : 730;
        const a = shell.avatar(p.user, 100);
        a.position.set(x - 50, 600);
        const t = txt(26, 0xffffff, { align: 'center' });
        t.text = `${i + 2}. ${p.user.nickname.slice(0, 12)}\n${p.score} simit`;
        t.anchor.set(0.5, 0);
        t.position.set(x, 708);
        results.addChild(a, t);
      });
    } else {
      const none = txt(44);
      none.text = 'Bu sefer kimse simit kapamadı 🕊';
      none.anchor.set(0.5, 0);
      none.position.set(CX, 640);
      results.addChild(none);
    }

    const lines: string[] = [];
    if (r.generous) lines.push(`En cömert: ${r.generous.user.nickname} (${r.generous.coins} coin)`);
    const kings = v.board.kings
      .slice(0, 3)
      .map((e, i) => `${i + 1}. ${e.nickname} (${e.value})`)
      .join('  ');
    if (kings) lines.push(`Günün simit kralları: ${kings}`);
    const info = txt(28, 0xffffff, { align: 'center', wordWrap: true, wordWrapWidth: 760 });
    info.text = lines.join('\n');
    info.anchor.set(0.5, 0);
    info.position.set(CX, 900);
    resultsCountdown.anchor.set(0.5, 0);
    resultsCountdown.position.set(CX, 1170);
    results.addChild(info, resultsCountdown);
  }

  const onTick = (t: Ticker) => {
    const now = performance.now();
    scene?.render(now, t.deltaMS);
    const cardOn = now < cardUntil;
    card.alpha += ((cardOn ? 1 : 0) - card.alpha) * Math.min(1, t.deltaMS / 120);
    card.scale.set(card.scale.x + (1 - card.scale.x) * Math.min(1, t.deltaMS / 100));
    card.visible = card.alpha > 0.02;
    if (prompt.visible) prompt.alpha = 0.65 + Math.sin(now / 300) * 0.35;
  };

  return {
    mount(a, s) {
      app = a;
      shell = s;
      root = new Container();
      shell.root.addChild(root);

      scene = createSimitScene(shell, BAND.w, BAND.h, SAFE_RIGHT);
      removeUnderlay = shell.underlay(scene.canvas, BAND);

      const bg = new Graphics()
        .rect(0, 0, 1080, BAND.y)
        .fill({ color: SEA })
        .rect(0, BAND.y + BAND.h, 1080, 1920 - BAND.y - BAND.h)
        .fill({ color: SEA });
      const top = new Graphics().roundRect(30, 140, 880, 150, 30).fill({ color: 0x000000, alpha: 0.6 });
      title.text = '🥯 SİMİT KAPMACA';
      title.position.set(60, 152);
      voyage.position.set(64, 208);
      timer.anchor.set(1, 0);
      timer.position.set(880, 150);
      routeFrom.position.set(60, 248);
      routeTo.anchor.set(1, 0);
      routeTo.position.set(880, 248);
      ferryIcon.text = '⛴';
      ferryIcon.anchor.set(0.5, 0.5);
      root.addChild(bg, top, title, voyage, timer, route, routeFrom, routeTo, ferryIcon);

      board.position.set(24, BAND.y + 16);
      boardTitle.text = 'SİMİT KRALLARI';
      boardTitle.position.set(16, 12);
      board.addChild(boardBg, boardTitle, boardRows);
      root.addChild(board, flockText);

      help.text = "💬 Yorum = martı ol   🎁 Hediye = simit at   ❤️ Beğeni = hızlan   'kap' = atıl";
      help.anchor.set(0.5, 0.5);
      help.position.set(CX, BAND.y + BAND.h + 24);
      if (help.width > 860) help.scale.set(860 / help.width);
      const helpBg = new Graphics().roundRect(30, BAND.y + BAND.h + 4, 880, 40, 20).fill({ color: 0x000000, alpha: 0.5 });
      root.addChild(helpBg, help);

      cardText.anchor.set(0, 0.5);
      cardText.position.set(-200, 0);
      card.addChild(cardBg, cardAvatar, cardText);
      card.position.set(CX, BAND.y + BAND.h - 110);
      card.alpha = 0;
      prompt.text = 'Yorum yaz, martı ol! 🕊\nHediye at, simit yağsın!';
      prompt.anchor.set(0.5);
      prompt.position.set(CX, BAND.y + 430);
      banner.text = 'DURAKLATILDI';
      banner.anchor.set(0.5);
      banner.position.set(CX, BAND.y + 500);
      banner.visible = false;
      results.visible = false;
      root.addChild(card, prompt, banner, results);

      app.ticker.add(onTick);
    },

    onSnapshot(v) {
      scene?.sync(v);
      setText(voyage, `${v.round}. sefer · ${v.gulls.length}/${v.maxGulls} martı`);
      setText(timer, `⏱ ${clock(v.remainingSec)}`);
      setText(routeFrom, v.route.from);
      setText(routeTo, v.route.to);
      const x0 = 60 + routeFrom.width + 20;
      const x1 = 880 - routeTo.width - 20;
      const px = x0 + (x1 - x0) * v.progress;
      route
        .clear()
        .roundRect(x0, 258, x1 - x0, 10, 5)
        .fill({ color: 0xffffff, alpha: 0.25 })
        .roundRect(x0, 258, Math.max(10, px - x0), 10, 5)
        .fill({ color: 0x4fc3f7 });
      ferryIcon.position.set(px, 250);

      const playing = v.phase === 'playing';
      buildBoard(v);
      board.visible = playing && v.standings.length > 0;
      setText(flockText, v.gulls.length ? `🕊 ${v.gulls.length} martı vapurun peşinde` : '');
      flockText.visible = playing;
      flockText.position.set(26, BAND.y + 16 + (board.visible ? boardHeight + 8 : 0));

      prompt.visible = playing && v.gulls.length === 0;
      banner.visible = v.paused;

      results.visible = v.phase === 'results' && !!v.result;
      if (results.visible && v.result && v.result.round !== resultsRound) {
        resultsRound = v.result.round;
        buildResults(v.result, v);
      }
      setText(resultsCountdown, `Yeni sefer ${v.remainingSec} sn sonra kalkıyor`);
    },

    onFx(fx, payload) {
      scene?.fx(fx, payload);
      const p = (payload ?? {}) as { user?: LiveUser; count?: number; tier?: string };
      if (fx === 'throw' && p.user) {
        const label = p.tier === 'tray' ? 'SİMİT TEPSİSİ!' : `${p.count} simit attı!`;
        showCard(p.user, `${p.user.nickname.slice(0, 12)} · ${label}`);
      }
    },

    unmount() {
      app?.ticker.remove(onTick);
      removeUnderlay?.();
      scene?.dispose();
      scene = null;
      root?.destroy({ children: true });
    },
  };
}
