import { Container, Graphics, Text, type Application, type Ticker } from 'pixi.js';
import type { LiveUser } from '@canli/core';
import type { GameRenderer, OverlayShell } from '@canli/core/client';
import { createRulesStrip } from '../../shared/rules';
import type { GiftTier } from '../server/config';
import { TEMPO_LABEL, type HoronView, type RoundResult } from '../server/engine';
import { createHoronAudio, type HoronAudio } from './audio';
import { createHoronScene, type HoronScene } from './scene3d';

// 3D yayla in BAND, Pixi HUD on top. Critical info stays in x < 940 and y < 1440 (TikTok UI).
const BAND = { x: 0, y: 300, w: 1080, h: 1000 };
const SAFE_RIGHT = 90;
const CX = 470;
const GOLD = 0xffd54f;
const GREEN = 0x0f2a1c;
const TEMPO_COLOR = [0x90caf9, 0x66bb6a, 0xffa726, 0xff3d00];

const GIFT_TITLE: Record<GiftTier, string> = {
  hamsi: 'HAMSİ YAĞDIRDI! 🐟',
  kemence: 'KEMENÇE COŞTU! 🎻',
  tulum: 'TULUM GELDİ! 🎶',
  yayla: 'YAYLA ŞENLİĞİ! 🎆',
  efsane: 'HORON EFSANESİ! 👑',
};
const POLL_ICON: Record<string, string> = {
  hamsi: '🐟',
  misir: '🌽',
  kemence: '🎻',
  tulum: '🎶',
  cay: '🍵',
  kahve: '☕',
  yagmur: '🌧',
  gunes: '☀️',
  kuymak: '🍳',
  borek: '🥧',
  yayla: '⛰',
  deniz: '🌊',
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

function fit(t: Text, max: number) {
  t.scale.set(1);
  if (t.width > max) t.scale.set(max / t.width);
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

export function createRenderer(): GameRenderer<HoronView> {
  let app: Application | undefined;
  let shell: OverlayShell;
  let root: Container;
  let scene: HoronScene | null = null;
  let audio: HoronAudio | null = null;
  let removeUnderlay: (() => void) | null = null;
  let view: HoronView | null = null;

  const title = txt(46, GOLD);
  const sub = txt(26, 0xe8f5e9);
  const timer = txt(54);
  const tempoBar = new Graphics();
  const tempoLabel = txt(22);

  const headCard = new Container();
  const headAvatar = new Container();
  const headName = txt(42);
  const headCoins = txt(24, 0xffe082);
  let headKey = '';

  // "Yorumla yönet": live counters of the crowd commands, so viewers see their comments count
  const cmdPanel = new Container();
  const cmdBars = new Graphics();
  const cmdRows = (['speed', 'kneel', 'shimmy'] as const).map((k, i) => {
    const label = txt(28);
    label.text = k === 'speed' ? '⚡ "sıkıştır"' : k === 'kneel' ? '🔻 "çök"' : '〰 "titre"';
    label.position.set(18, 50 + i * 46);
    const count = txt(26, 0xffe082);
    count.anchor.set(1, 0);
    count.position.set(424, 52 + i * 46);
    cmdPanel.addChild(label, count);
    return { k, count };
  });
  const cmdTitle = txt(24, GOLD);
  const cmdHint = txt(20, 0xc8e6c9);
  const finaleBox = new Container();
  const finaleTitle = txt(34, 0xff5252);
  const finaleInfo = txt(26, 0xffffff, { align: 'center' });

  const pollCard = new Container();
  const pollBg = new Graphics();
  const pollQ = txt(30, GOLD);
  const pollA = txt(28);
  const pollB = txt(28);
  const pollBars = new Graphics();
  const pollTime = txt(22, 0xc8e6c9);
  const pollResult = txt(34, GOLD, { align: 'center', wordWrap: true, wordWrapWidth: 400 });
  let pollResultUntil = 0;

  const spot = new Container();
  const spotBg = new Graphics();
  const spotAvatar = new Container();
  const spotName = txt(50);
  const spotTitle = txt(54, GOLD);
  let spotUntil = 0;

  const pop = txt(84, GOLD, { stroke: { color: 0x000000, width: 10 } });
  let popUntil = 0;
  let popScale = 1;

  const rules = createRulesStrip({ x: 30, y: BAND.y + BAND.h + 2, w: 880, h: 46 });
  const prompt = txt(54, 0xffffff, { align: 'center' });
  const banner = txt(64, GOLD);
  const soundHint = txt(24, 0xffffff);
  const results = new Container();
  let resultsRound = -1;
  const resultsCountdown = txt(30, 0xe8f5e9);

  function showPop(text: string, color = GOLD, ms = 1600) {
    setText(pop, text);
    pop.style.fill = color;
    pop.scale.set(1);
    popScale = pop.width > 860 ? 860 / pop.width : 1;
    pop.scale.set(popScale * 0.6);
    popUntil = performance.now() + ms;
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
    spotBg.clear().roundRect(-320, -220, 640, 360, 36).fill({ color: GREEN, alpha: 0.85 }).stroke({ width: 6, color: GOLD });
    spotUntil = performance.now() + 2800;
    spot.scale.set(0.6);
  }

  function buildHead(v: HoronView) {
    const head = v.dancers[0]?.user ?? null;
    const coins = head ? (v.givers.find((g) => g.user.userId === head.userId)?.coins ?? 0) : 0;
    const key = head ? `${head.userId}|${head.nickname}|${head.avatarUrl}|${coins}` : '';
    if (key === headKey || !head) return;
    headKey = key;
    headAvatar.removeChildren().forEach((c) => c.destroy({ children: true }));
    headAvatar.addChild(shell.avatar(head, 104));
    setText(headName, head.nickname.slice(0, 16));
    fit(headName, 290);
    setText(headCoins, coins > 0 ? `🪙 ${coins} coin` : 'Hediye at, başa sen geç!');
    fit(headCoins, 290);
  }

  function drawCommands(v: HoronView) {
    cmdBars.clear();
    cmdRows.forEach(({ k, count }, i) => {
      const n = v.votes[k];
      const kk = Math.min(1, n / v.votes.need);
      const y = 84 + i * 46;
      cmdBars.roundRect(18, y, 406, 9, 4).fill({ color: 0xffffff, alpha: 0.18 });
      if (kk > 0) cmdBars.roundRect(18, y, Math.max(9, 406 * kk), 9, 4).fill({ color: k === 'speed' ? 0xffa726 : k === 'kneel' ? 0x4fc3f7 : 0xce93d8 });
      setText(count, `${n}/${v.votes.need}`);
    });
  }

  function drawPoll(v: HoronView, now: number) {
    const p = v.poll;
    const showResult = !p && now < pollResultUntil;
    pollCard.visible = v.phase === 'playing' && (!!p || showResult);
    pollQ.visible = pollA.visible = pollB.visible = pollBars.visible = pollTime.visible = !!p;
    pollResult.visible = showResult;
    if (!p) return;
    setText(pollQ, `❓ ${p.q}`);
    fit(pollQ, 400);
    const total = Math.max(1, p.a.count + p.b.count);
    setText(pollA, `1 · ${p.a.label}  ${p.a.count}`);
    setText(pollB, `2 · ${p.b.label}  ${p.b.count}`);
    fit(pollA, 400);
    fit(pollB, 400);
    pollBars
      .clear()
      .roundRect(20, 100, 400, 12, 6)
      .fill({ color: 0xffffff, alpha: 0.18 })
      .roundRect(20, 100, Math.max(6, (400 * p.a.count) / total), 12, 6)
      .fill({ color: 0x66bb6a })
      .roundRect(20, 164, 400, 12, 6)
      .fill({ color: 0xffffff, alpha: 0.18 })
      .roundRect(20, 164, Math.max(6, (400 * p.b.count) / total), 12, 6)
      .fill({ color: 0x42a5f5 });
    setText(pollTime, `Yaz: "${p.a.label.toLocaleLowerCase('tr-TR')}" ya da "${p.b.label.toLocaleLowerCase('tr-TR')}" · ${p.remainingSec} sn`);
    fit(pollTime, 400);
  }

  function buildResults(r: RoundResult) {
    results.removeChildren().forEach((c) => c.destroy({ children: true }));
    const bg = new Graphics().roundRect(60, 360, 820, 880, 40).fill({ color: GREEN, alpha: 0.94 }).stroke({ width: 6, color: GOLD });
    const head = txt(58, GOLD);
    head.text = '🏆 HORON BİTTİ!';
    head.anchor.set(0.5, 0);
    head.position.set(CX, 390);
    const info = txt(28, 0xe8f5e9);
    info.text = `${r.joins} kişi horona girdi · en hızlı: ${TEMPO_LABEL[r.maxTempo]} · ${r.totalCoins} coin`;
    info.anchor.set(0.5, 0);
    info.position.set(CX, 466);
    fit(info, 780);
    results.addChild(bg, head, info);
    const usta = r.ustalar[0];
    if (usta) {
      const av = shell.avatar(usta, 190);
      av.position.set(CX - 95, 520);
      const name = txt(48, GOLD);
      name.text = `HORON USTASI: ${usta.nickname.slice(0, 16)}`;
      name.anchor.set(0.5, 0);
      name.position.set(CX, 722);
      fit(name, 780);
      const why = txt(26, 0xe8f5e9);
      why.text = "Son Horon'da en son ayakta kalan";
      why.anchor.set(0.5, 0);
      why.position.set(CX, 782);
      results.addChild(av, name, why);
    }
    const row: { label: string; user: LiveUser; detail: string }[] = [];
    if (r.head) row.push({ label: '🧣 HORONBAŞI', user: r.head.user, detail: `${r.head.coins} coin` });
    r.ustalar.slice(1, 3).forEach((u, i) => row.push({ label: `${i + 2}. dayanan`, user: u, detail: '' }));
    const shown = row.slice(0, 3);
    shown.forEach((p, i) => {
      const x = shown.length === 1 ? CX : 200 + (i * 540) / (shown.length - 1);
      const a = shell.avatar(p.user, 96);
      a.position.set(x - 48, 850);
      const t = txt(26, 0xffffff, { align: 'center' });
      t.text = `${p.label}\n${p.user.nickname.slice(0, 12)}${p.detail ? `\n${p.detail}` : ''}`;
      t.anchor.set(0.5, 0);
      t.position.set(x, 952);
      results.addChild(a, t);
    });
    if (!usta && !shown.length) {
      const none = txt(42, 0xffffff, { align: 'center' });
      none.text = 'Bu horonda kimse dayanamadı 😅\nSıradakinde sen ol!';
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
    const beat = audio?.beat() ?? now / 230;
    scene?.render(now, t.deltaMS, beat);
    rules.update(now);
    const k = Math.min(1, t.deltaMS / 110);
    spot.alpha += ((now < spotUntil ? 1 : 0) - spot.alpha) * k;
    spot.scale.set(spot.scale.x + (1 - spot.scale.x) * Math.min(1, t.deltaMS / 90));
    pop.alpha += ((now < popUntil ? 1 : 0) - pop.alpha) * k;
    pop.scale.set(pop.scale.x + (popScale - pop.scale.x) * Math.min(1, t.deltaMS / 80));
    soundHint.visible = !!audio?.blocked() && shell.volume > 0;
    if (view) {
      drawPoll(view, now);
      tempoLabel.scale.set(view.tempo >= 3 && view.phase === 'playing' ? 1 + 0.07 * Math.abs(Math.sin((beat / 2) * Math.PI)) : 1);
      finaleTitle.scale.set(view.phase === 'finale' ? 1 + 0.06 * Math.abs(Math.sin(beat * Math.PI * 0.5)) : 1);
    }
  };

  return {
    mount(a, s) {
      app = a;
      shell = s;
      root = new Container();
      shell.root.addChild(root);

      scene = createHoronScene(shell, BAND.w, BAND.h, SAFE_RIGHT);
      removeUnderlay = shell.underlay(scene.canvas, BAND);
      audio = createHoronAudio(shell.volume);

      const bg = new Graphics()
        .rect(0, 0, 1080, BAND.y)
        .fill({ color: GREEN })
        .rect(0, BAND.y + BAND.h, 1080, 1920 - BAND.y - BAND.h)
        .fill({ color: GREEN });
      const header = new Graphics().roundRect(30, 136, 880, 156, 30).fill({ color: 0x000000, alpha: 0.7 }).stroke({ width: 3, color: GOLD, alpha: 0.6 });
      title.text = '🌲 YAYLA HORONU';
      title.position.set(56, 148);
      sub.position.set(60, 204);
      timer.anchor.set(1, 0);
      timer.position.set(884, 146);
      tempoLabel.anchor.set(0.5);
      tempoLabel.position.set(CX, 262);
      soundHint.text = '🔇 Ses için ekrana bir kez tıkla';
      soundHint.position.set(36, 96);
      root.addChild(bg, header, title, sub, timer, tempoBar, tempoLabel, soundHint);

      const headBg = new Graphics().roundRect(0, 0, 440, 136, 30).fill({ color: 0x000000, alpha: 0.62 }).stroke({ width: 4, color: GOLD });
      const headTitle = txt(26, GOLD);
      headTitle.text = '🧣 HORONBAŞI';
      headTitle.position.set(132, 10);
      headAvatar.position.set(14, 16);
      headName.position.set(132, 42);
      headCoins.position.set(132, 96);
      headCard.addChild(headBg, headAvatar, headTitle, headName, headCoins);
      headCard.position.set(24, BAND.y + 14);
      headCard.visible = false;

      const cmdBg = new Graphics().roundRect(0, 0, 440, 222, 26).fill({ color: 0x000000, alpha: 0.58 }).stroke({ width: 3, color: 0x81c784, alpha: 0.8 });
      cmdTitle.text = '💬 YORUMLA YÖNET (herkes yazsın!)';
      cmdTitle.position.set(18, 12);
      fit(cmdTitle, 404);
      cmdHint.text = '"hoppa" zıpla · "öne" öne geç · anket: 1 / 2';
      cmdHint.position.set(18, 190);
      fit(cmdHint, 404);
      cmdPanel.addChildAt(cmdBg, 0);
      cmdPanel.addChild(cmdBars, cmdTitle, cmdHint);
      cmdPanel.position.set(24, BAND.y + 162);

      const finBg = new Graphics().roundRect(0, 0, 440, 160, 26).fill({ color: 0x3e0000, alpha: 0.75 }).stroke({ width: 4, color: 0xff5252 });
      finaleTitle.text = '🏆 SON HORON!';
      finaleTitle.anchor.set(0.5, 0);
      finaleTitle.position.set(220, 14);
      finaleInfo.anchor.set(0.5, 0);
      finaleInfo.position.set(220, 64);
      finaleBox.addChild(finBg, finaleTitle, finaleInfo);
      finaleBox.position.set(24, BAND.y + 162);
      finaleBox.visible = false;

      pollBg.roundRect(0, 0, 440, 236, 26).fill({ color: 0x000000, alpha: 0.64 }).stroke({ width: 4, color: 0x42a5f5 });
      pollQ.position.set(20, 14);
      pollA.position.set(20, 62);
      pollB.position.set(20, 126);
      pollTime.position.set(20, 196);
      pollResult.anchor.set(0.5);
      pollResult.position.set(220, 118);
      pollCard.addChild(pollBg, pollQ, pollA, pollBars, pollB, pollTime, pollResult);
      pollCard.position.set(478, BAND.y + 14);
      pollCard.visible = false;
      root.addChild(headCard, cmdPanel, finaleBox, pollCard, rules.view);

      spotTitle.anchor.set(0.5, 0);
      spotTitle.position.set(0, 26);
      spotName.anchor.set(0.5, 0);
      spotName.position.set(0, -44);
      spot.addChild(spotBg, spotAvatar, spotName, spotTitle);
      spot.position.set(CX, BAND.y + 520);
      spot.alpha = 0;
      pop.anchor.set(0.5);
      pop.position.set(CX, BAND.y + 640);
      pop.alpha = 0;
      prompt.text = 'Yorum yaz, horona katıl! 🌲\n"hoppa" yaz, zıpla!';
      prompt.anchor.set(0.5);
      prompt.position.set(CX, BAND.y + 560);
      banner.text = 'DURAKLATILDI';
      banner.anchor.set(0.5);
      banner.position.set(CX, BAND.y + 440);
      banner.visible = false;
      results.visible = false;
      root.addChild(spot, pop, prompt, banner, results);

      app.ticker.add(onTick);
    },

    onSnapshot(v) {
      view = v;
      scene?.sync(v);
      audio?.setPlaying(v.phase !== 'results' && !v.paused);
      audio?.setTempo(v.tempo);
      rules.setLines(v.rules ?? []);
      setText(timer, `⏱ ${clock(v.remainingSec)}`);
      setText(sub, `${v.round}. horon · 👥 ${v.dancers.length} kişi · 🪙 ${v.totalCoins} coin`);
      fit(sub, 820);

      // tempo meter: 4 segments
      tempoBar.clear();
      for (let i = 0; i < 4; i++) {
        const on = i <= v.tempo;
        tempoBar.roundRect(60 + i * 207, 248, 199, 28, 14).fill({ color: on ? TEMPO_COLOR[i] : 0xffffff, alpha: on ? 0.95 : 0.15 });
      }
      setText(tempoLabel, v.phase === 'finale' ? `🏆 SON HORON · ${v.standing} kişi ayakta` : `${TEMPO_LABEL[v.tempo]} · ❤️ beğen, "sıkıştır" yaz`);
      fit(tempoLabel, 800);

      const playing = v.phase === 'playing';
      const finale = v.phase === 'finale';
      buildHead(v);
      headCard.visible = v.phase !== 'results' && v.dancers.length > 0;
      cmdPanel.visible = playing;
      if (playing) drawCommands(v);
      finaleBox.visible = finale;
      if (finale) setText(finaleInfo, `Yaz yaz yaz! Yorum = güç 💪\nAyakta: ${v.standing} kişi · ${v.remainingSec} sn`);
      prompt.visible = playing && v.dancers.length === 0;
      banner.visible = v.paused;
      results.visible = v.phase === 'results' && !!v.result;
      if (results.visible && v.result && v.result.round !== resultsRound) {
        resultsRound = v.result.round;
        buildResults(v.result);
      }
      setText(resultsCountdown, `Yeni horon ${v.remainingSec} sn sonra`);
    },

    onFx(fx, payload) {
      scene?.fx(fx, payload);
      const p = (payload ?? {}) as { tier?: GiftTier; user?: LiveUser; gifter?: boolean; level?: number; up?: boolean; kind?: string; key?: string; label?: string; pct?: number };
      switch (fx) {
        case 'gift':
          if (p.tier) {
            audio?.gift(p.tier);
            if (p.user) showSpot(p.user, GIFT_TITLE[p.tier]);
          }
          break;
        case 'tempo':
          if (p.up) {
            audio?.tempoUp();
            if (view?.phase === 'playing') showPop(`⚡ ${TEMPO_LABEL[p.level ?? 1]}`, TEMPO_COLOR[p.level ?? 1]);
          } else audio?.tempoDown();
          break;
        case 'move':
          audio?.move(p.kind ?? '');
          showPop(p.kind === 'kneel' ? '🔻 DİZ ÇÖK!' : '〰 HEP BİRLİKTE TİTRE!', p.kind === 'kneel' ? 0x4fc3f7 : 0xce93d8);
          break;
        case 'poll_start':
          audio?.pollStart();
          break;
        case 'poll_end':
          audio?.pollEnd();
          setText(pollResult, `${POLL_ICON[p.key ?? ''] ?? '🎉'} ${p.label} kazandı!\n%${p.pct}`);
          pollResultUntil = performance.now() + 5000;
          break;
        case 'finale_start':
          audio?.finale();
          showPop('🏆 SON HORON!', 0xff5252, 2600);
          break;
        case 'tired':
          audio?.tired();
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
        case 'forward':
          audio?.forward();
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
